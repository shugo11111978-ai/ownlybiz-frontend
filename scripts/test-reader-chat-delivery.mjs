import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const frontend = new URL('../', import.meta.url);
const html = readFileSync(new URL('index.html', frontend), 'utf8');
const backend = process.env.TEST_BACKEND_ROOT || fileURLToPath(new URL('../backend/', frontend));
const websocket = readFileSync(path.join(backend, 'websocket/chat.js'), 'utf8');
const http = readFileSync(path.join(backend, 'routes/sessions.js'), 'utf8');
function section(source, start, end) {
  const first = source.indexOf(start), last = source.indexOf(end, first + start.length);
  assert.ok(first >= 0 && last > first, start);
  return source.slice(first, last);
}
const outboxTag = '<script id="ownlybiz-chat-outbox-v2">';
const outbox = section(html, outboxTag, '</script>').slice(outboxTag.length);
const send = section(html, '  function miniSuiteMessageErrorStatus', '  window.obMiniSuiteStartMedia');
const historyMerge = section(html, '  function mergeMiniSuiteHistory(', '  function closeMiniSuiteSession(');
const receive = section(html, '      ws.onmessage = function(event){\n        if(ws!==miniSuiteState.ws', '      ws.onclose = function()');
const validHttpId = vm.runInNewContext(`(${section(http, 'function safeClientMessageId(', 'function toNumber(')})`);

function fixture({socketReady = true, request} = {}) {
  const writes = [], rest = [], timers = new Map();
  const input = {value:'Reader reply'};
  const ws = {_obMiniJoin:{id:'session-1',phase:'joined'},send: frame => writes.push(JSON.parse(frame))};
  const state = {openSession:{id:'session-1',expert_id:'reader-1'},messages:[],sessions:[],ws,wsAuthenticated:true};
  const browser = {document:{getElementById:() => input}, miniSuiteState:state, ws, context:1,
    miniSuiteContext:() => 1, miniSuiteContextCurrent:current => current === 1,
    miniSuiteSocketReady:() => socketReady, renderMiniSuite(){}, miniSuiteSessionIsTerminal:()=>false,resolveMiniSuiteSocketWaiters(){},
    miniApi:(url, options) => {rest.push({url,options}); return request(options);},
    setTimeout(fn, ms){const key = Symbol(); timers.set(key,{fn,ms});return key;},
    clearTimeout(key){timers.delete(key);}, setInterval(){}, addEventListener(){}, AbortController,
    location:{pathname:'/mini-suite/test'}, onload:null};
  browser.window = browser;
  vm.runInNewContext(outbox + '\n' + send + '\n' + historyMerge + '\n' + receive, browser);
  function receiveFrame(data) {ws.onmessage({data:JSON.stringify({session_id:'session-1',...(data.type==='joined'?{terminal:false,subscribed:true,session:{id:'session-1',status:'active'}}:{}),...data})});}
  function expire() { for (const [key,timer] of timers) if (timer.ms===12000) {timers.delete(key);timer.fn();} }
  return {send:browser.obMiniSuiteSendMessage,receiveFrame,expire,ws,input,state,writes,rest};
}

// Run the deployed server's validation, persistence call, ACK and duplicate/broadcast logic.
// Only the store and transports are replaced by in-memory test doubles.
function server({reject=false}={}) {
  const rows = new Map(), replies = [], delivered = [];
  const sandbox = {sessionRepository:{getSessionById:async id=>({id}),insertMessage:async item=>{
    if(reject)throw Object.assign(Error('inactive'),{code:'session_message_session_not_active'});
    const created=!rows.has(item.id);
    if(created)rows.set(item.id,{id:item.id,content:item.content,sent_at:item.sentAt,room_sequence:1});
    return {created,message:rows.get(item.id)};
  }},userIsSessionParticipant:()=>true,connectionUserKey:()=> 'reader-1',clearParticipantBackgroundCheck(){},
  sessionActorId:()=> 'reader-1',sessionActorName:()=> 'Reader',realtimeEventIdentity:{messageEventId:m=>m.id},
  send:(_ws,event)=>replies.push(event),sendToSession:(_id,event)=>delivered.push(event),realtimeMetrics:{increment(){}}};
  const source = section(websocket,'function safeClientMessageId(', 'function actionRateCategory(')
    +section(websocket,'function normalizeMessageInsertResult(', 'async function handleTyping(')
    +section(websocket,'async function handleMessage(', 'async function handleRtcQuality(');
  vm.runInNewContext(source,sandbox);
  return {rows,replies,delivered,send:frame=>sandbox.handleMessage({user:{id:'reader-1'}},frame)};
}

test('reader frame passes both server validators, reaches the peer once and reconciles ACK, echo and history',async()=>{
  const f=fixture(),s=server(); f.send();f.send();
  assert.equal(f.writes.length,1);assert.equal(f.rest.length,0);
  const frame=f.writes[0],id=frame.client_message_id;
  assert.equal(validHttpId(id),id);assert.equal(f.state.messages[0].delivery_status,'pending');
  await s.send(frame);await s.send(frame);
  assert.equal(s.rows.size,1);assert.equal(s.delivered.length,1);assert.equal(s.delivered[0].content,'Reader reply');
  assert.deepEqual(s.replies.map(r=>r.duplicate),[false,true]);
  for(const reply of s.replies)f.receiveFrame(reply);
  f.receiveFrame(s.delivered[0]);f.expire();assert.equal(f.state.messages[0].delivery_status,'sent');
  f.receiveFrame({type:'joined',history:s.delivered});assert.equal(f.state.messages.length,1);assert.equal(f.state.messages[0].id,id);
});

test('server rejection matches only its own optimistic row',async()=>{
  const f=fixture(),s=server({reject:true}); f.send();f.input.value='Second';f.send();
  await s.send(f.writes[0]);assert.equal(s.replies[0].code,'session_message_session_not_active');
  f.receiveFrame(s.replies[0]);assert.deepEqual(f.state.messages.map(row=>row.delivery_status),['failed','pending']);
  f.expire();assert.deepEqual(f.state.messages.map(row=>row.delivery_status),['failed','unconfirmed']);assert.equal(f.rest.length,0);
});

test('missing ACK or uncorrelated error never resends and late authoritative evidence confirms the same row',()=>{
  const f=fixture();f.send();f.receiveFrame({type:'error',status:500});f.expire();
  f.receiveFrame({type:'joined',history:[]});assert.equal(f.state.messages[0].delivery_status,'unconfirmed');
  f.receiveFrame({type:'message_ack',client_message_id:f.writes[0].client_message_id});
  assert.equal(f.state.messages[0].delivery_status,'sent');assert.equal(f.state.messages.length,1);assert.equal(f.writes.length,1);assert.equal(f.rest.length,0);
});

test('failed socket dispatch never switches to HTTP; offline HTTP uses one accepted ID and an abort deadline',async()=>{
  const online=fixture();online.ws.send=()=>{throw Error('closed');};online.send();
  assert.equal(online.state.messages[0].delivery_status,'unconfirmed');assert.equal(online.rest.length,0);
  const offline=fixture({socketReady:false,request:async({body})=>({success:true,id:validHttpId(body.client_message_id)})});
  await offline.send();assert.equal(offline.state.messages[0].delivery_status,'sent');assert.equal(offline.rest.length,1);assert.equal(offline.writes.length,0);
  const stalled=fixture({socketReady:false,request:({signal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('aborted'))))});
  const pending=stalled.send();stalled.expire();await pending;
  assert.equal(stalled.rest.length,1);assert.equal(stalled.writes.length,0);assert.equal(stalled.state.messages[0].delivery_status,'unconfirmed');
});

for (const role of ['expert','client']) {
  test(`ordinary ${role} still queues one account-scoped message with a server-valid ID`,()=>{
    const saved=new Map([['ob_u',JSON.stringify({role,id:'existing-account'})],['ob_t','test-only']]);
    const storage={getItem:key=>saved.get(key)||null,setItem:(key,value)=>saved.set(key,value)};
    const context={location:{pathname:'/'},navigator:{onLine:false},addEventListener(){},setInterval(){},setTimeout(){},sessionStorage:storage,localStorage:storage};
    context.window=context;vm.runInNewContext(outbox,context);
    const input={value:'Queued'};
    assert.equal(context.OB_CHAT_OUTBOX.send('chat','ordinary-session',input.value,input),true);
    const [item]=JSON.parse(saved.get('ob_chat_outbox_v2'));
    assert.equal(input.value,'');assert.equal(item.principal_key,role+'|existing-account');assert.equal(validHttpId(item.id),item.id);
  });
}

test('reader chat displays distinct pending, rejection and uncertain outcomes',()=>{
  const renderer=readFileSync(new URL('assets/reader-workspace.js',frontend),'utf8');
  const start="keyed(messages, currentState.messages || [], 'message:', ";
  const callback=section(renderer,start,'});updateChatAlerts(s)').slice(start.length)+'}';
  const render=vm.runInNewContext('('+callback+')',{s:{expert_id:'reader-1'},time:()=>1,
    el:(tag,text)=>({tag,text,dataset:{},children:[],append(...nodes){this.children.push(...nodes);}})});
  const labels={pending:'Sending…',unconfirmed:'Delivery unconfirmed',failed:'Delivery failed',sent:undefined};
  for(const [status,label] of Object.entries(labels)){
    const bubble=render({sender_id:'reader-1',content:'Hello',delivery_status:status});
    assert.equal(bubble.children.find(node=>node.tag==='small')?.text,label);
  }
});

test('credential teardown releases pending delivery when the same reader retains the session',()=>{
  const f=fixture();f.send();const ws=f.state.ws;
  const scope={miniSuiteState:f.state,clearTimeout,rejectMiniSuiteSocketWaiters(){},window:{_expertWs:ws}};
  vm.runInNewContext(section(html,'  function clearMiniSuiteJoin(', '  function retryMiniSuiteJoin(')+section(html,'  function teardownMiniSuiteTransport(', '  function scrubMiniSuitePrincipalSurface('),scope);
  scope.teardownMiniSuiteTransport('credential changed',false);
  assert.equal(f.state.messages[0].delivery_status,'unconfirmed');assert.equal(f.state.ws,null);
  assert.equal(f.rest.length,0);assert.equal(f.writes.length,1);
});
