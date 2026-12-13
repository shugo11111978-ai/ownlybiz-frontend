import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
function block(start,end){const i=html.indexOf(start),j=html.indexOf(end,i);assert(i>=0&&j>i,start);return html.slice(i,j);}
const transcript=block('  function clientMessageTime(message){','  window._obShowNoActiveExpertLiveSession =');
const delivery=block('\tfunction applyPanelMessageDelivery(row, status, error){','  function prepareExpertMessagePanel(');
const wsSource=block('  function routeWsMessage(evt, roleName, expertDecision){','  function wireWs(');
const pollSource=block('  var clientSessionSyncPending = null;','  function startClientPoller(');
const sendSource=block('  function bindClientChatControls(){','  window.clientEndSession =');
const cleanupSource=block('  function clearClientSessionDom(){','  function clearAccountScopedClientSessionRuntime(');
const outbox=html.match(/<script id="ownlybiz-chat-outbox-v2">([\s\S]*?)<\/script>/)[1];
const conversation=readFileSync(new URL('../assets/session-conversation.js',import.meta.url),'utf8');
// Exact REST contract from backend routes/sessions.js safeClientMessageId.
const nativeMessageIdPattern=/^ob-msg-[a-z0-9-]{8,120}$/i;

class Element {
  constructor(){this.children=[];this.parentNode=null;this.attrs={};this.style={};this.value='';this.disabled=false;this.scrollTop=100;this.clientHeight=400;this.classList={add(){},remove(){},contains(){return false;}};}
  get scrollHeight(){return 1200+this.children.length*50;}
  setAttribute(key,value){this.attrs[key]=String(value);}
  getAttribute(key){return this.attrs[key]??null;}
  appendChild(row){if(row.parentNode)row.remove();this.children.push(row);row.parentNode=this;return row;}
  insertBefore(row,before){if(row===before)return row;if(row.parentNode)row.remove();const index=before?this.children.indexOf(before):-1;this.children.splice(index<0?this.children.length:index,0,row);row.parentNode=this;return row;}
  removeChild(row){const i=this.children.indexOf(row);if(i>=0)this.children.splice(i,1);row.parentNode=null;}
  remove(){this.parentNode?.removeChild(this);}
  replaceChildren(){this.children.forEach(row=>row.parentNode=null);this.children=[];}
  addEventListener(){}
  querySelector(selector){if(selector==='[data-ob-message-failed]')return this.children.find(row=>row.getAttribute('data-ob-message-failed'));return null;}
}
function memory(){const data=new Map();return {getItem:key=>data.get(key)||null,setItem:(key,value)=>data.set(key,String(value)),removeItem:key=>data.delete(key)};}
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}
const settle=async()=>{for(let i=0;i<4;i++)await new Promise(resolve=>setImmediate(resolve));};
function harness({withOutbox=false}={}){
  let owner='client-a',credential='token-a',generation=0;
  const box=new Element(),input=new Element(),button=new Element();
  const elements=new Map([['paid-chat-messages',box],['paid-chat-input',input],['send',button]]);
  const apiCalls=[],fetchCalls=[],toasts=[],timers=[];
  const sessionStorage=memory(),localStorage=memory();
  const r={console,Map,Set,WeakSet,AbortController,Date,Math,Number,String,Array,Object,Promise,URL,atob,
    __OB_TEST_HOOKS__:{},sessionStorage,localStorage,location:{pathname:'/qa-expert',search:''},navigator:{onLine:true},
    document:{readyState:'loading',addEventListener(){},getElementById:id=>elements.get(id)||null,createElement:()=>new Element(),querySelector:selector=>selector==='#screen-A4 .chat-send'?button:null,querySelectorAll:()=>[]},
    _obActiveSessId:'room-a',_sessId:'room-a',role:()=> 'client',myId:()=>owner,tok:()=>credential,clientTokenCurrent:token=>!!token&&token===credential,
    OB_CLIENT_CONTEXT:{capture:()=>({credential,generation}),isCurrent:context=>context.credential===credential&&context.generation===generation},
    addEventListener(){},setInterval(){return 1;},clearInterval(){},setTimeout(fn,ms){timers.push({fn,ms});return timers.length;},clearTimeout(){},
    api(path,options){if(options?.method==='POST'&&path.endsWith('/message'))assert(nativeMessageIdPattern.test(JSON.parse(options.body).client_message_id),'fallback message ID must satisfy the real REST contract');const pending=deferred();apiCalls.push({path,options,...pending});return pending.promise;},
    fetch(url,options){if(options?.method==='POST'&&url.endsWith('/message'))assert(nativeMessageIdPattern.test(JSON.parse(options.body).client_message_id),'outbox message ID must satisfy the real REST contract');const pending=deferred();fetchCalls.push({url,options,...pending});return pending.promise;},
    toastMsg:(...args)=>toasts.push(args),toast:(...args)=>toasts.push(args),
    obReduceClientSessionTerminal:()=>false,applyClientSessionUi(){},handleSessionStarted(){},
    durablePanelMessageKey:msg=>String(msg.client_message_id||msg.clientMessageId||msg.id||msg.message_id||''),
    expertRealtime:null,scheduleDedupe(){},refreshClientSessionCredential(){},
  };
  r.window=r;vm.createContext(r);vm.runInContext(conversation,r);
  r._obAppendMsg=(_panel,content,mine,time)=>{
    const scroll=r.OBSessionConversation.beforeAppend(box),row=new Element();row.textContent=content;row.mine=mine;row.time=time;box.appendChild(row);r.OBSessionConversation.afterAppend(box,scroll,mine);
  };
  vm.runInContext(delivery+transcript+wsSource+pollSource+sendSource+cleanupSource,r);
  function identity(nextOwner=owner,nextCredential=credential){owner=nextOwner;credential=nextCredential;generation++;sessionStorage.setItem('ob_t',credential);sessionStorage.setItem('ob_u',JSON.stringify({id:owner,role:'client'}));}
  identity();r.bindClientChatControls();
  if(withOutbox){vm.runInContext(outbox,r);timers.find(timer=>timer.ms===200).fn();assert.equal(r.sendPaidMsg.__obOutboxGuarded,true,'exercise actual installed wrapper');}
  return {r,box,input,apiCalls,fetchCalls,toasts,identity,elements,rows:()=>box.children.filter(row=>row.getAttribute('data-ob-msg-key'))};
}
const message=(id,sender='client-a',sequence=1,extras={})=>({id,session_id:'room-a',sender_id:sender,content:'A useful question',sent_at:1790800000+sequence,room_sequence:sequence,...extras});
function history(h,messages){return h.r.routeWsMessage({type:'joined',session_id:'room-a',history:messages},'client');}
function live(h,msg){return h.r.routeWsMessage({type:'message',...msg},'client');}
function response(call,data){call.resolve({ok:true,status:200,json:async()=>data});}

test('REST message identifier contract rejects the old fallback and QA prefixes',()=>{
  assert(nativeMessageIdPattern.test('ob-msg-12345678-abcdefgh'));
  assert(!nativeMessageIdPattern.test('ob-client-12345678-abcdefgh'));
  assert(!nativeMessageIdPattern.test('qa-package-cutoff-12345678-1234-4234-9234-123456789abc'));
});

test('refresh restores both senders; joined, poll, live and ACK converge to two canonical rows',async()=>{
  const h=harness(),own=message('own'),expert=message('expert','expert-a',2);
  assert.equal(history(h,[expert,own]),true);
  assert.deepEqual(h.rows().map(row=>[row.getAttribute('data-ob-msg-key'),row.mine]),[['own',true],['expert',false]]);
  const poll=h.r.syncClientSession('room-a');h.apiCalls[0].resolve({session:{id:'room-a'},messages:[own,expert]});await poll;
  live(h,own);live(h,expert);h.r.routeWsMessage({type:'message_ack',session_id:'room-a',id:'own',room_sequence:1},'client');
  assert.equal(h.rows().length,2);assert.equal(h.box.scrollTop,100,'historical own messages preserve reading position');
  assert(h.rows().every(row=>row.getAttribute('data-ob-delivery-status')==='sent'));
  const reload=harness();history(reload,[own,expert]);assert.equal(reload.rows().length,2,'fresh JS/DOM reconstructs own messages from server only');
});

test('identical text and time remain separate by identity; reversed sequence is canonical',()=>{
  const h=harness();const a=message('a','client-a',1,{sent_at:1790800000}),b=message('b','client-a',2,{sent_at:1790800000});
  live(h,b);live(h,a);history(h,[b,a]);assert.deepEqual(h.rows().map(row=>row.getAttribute('data-ob-msg-key')),['a','b']);
});

test('300-message unchanged history performs no row or ordering writes while changed canonical data still reconciles',()=>{
  const h=harness(),messages=Array.from({length:300},(_,i)=>message('long-'+i,i%2?'expert-a':'client-a',i+1));
  history(h,messages);const original=h.rows().slice();let writes=0;
  for(const method of ['appendChild','insertBefore']){const saved=h.box[method].bind(h.box);h.box[method]=(...args)=>{writes++;return saved(...args);};}
  original.forEach(row=>{const saved=row.setAttribute.bind(row);row.setAttribute=(...args)=>{writes++;return saved(...args);};});
  history(h,messages.map(item=>({...item})));
  assert.equal(writes,0,'repeated polls do not touch row attributes, append or reorder DOM');
  assert.deepEqual(h.rows(),original,'canonical row identity and listeners survive');
  h.r.routeWsMessage({type:'message_ack',session_id:'room-a',id:'server-alias',client_message_id:'long-0',room_sequence:1},'client');
  assert.equal(writes,0,'metadata-only alias can reconcile without DOM writes');
  assert.equal(h.r.obClientChatMessageConfirmed('room-a','server-alias'),true);
  live(h,message('long-0','client-a',301,{content:'Updated canonical content'}));
  assert.equal(h.rows().length,300);assert.equal(h.rows().at(-1).textContent,'Updated canonical content');assert(writes>0);
});

test('attachment and typing nodes survive in-place ordering; scroll-up stays and local send follows',()=>{
  const h=harness(),file=new Element(),typing=new Element();file.setAttribute('data-ob-attachment-id','file-1');file.setAttribute('data-ob-sent-at',String(1790800002000));file.listener=()=> 'same observer';
  h.box.appendChild(file);h.box.appendChild(typing);history(h,[message('later','expert-a',3),message('earlier','client-a',1)]);
  assert.deepEqual(h.box.children.filter(row=>row!==typing),[h.rows()[0],file,h.rows()[1]]);assert.equal(file.listener(),'same observer');assert(h.box.children.includes(typing));assert.equal(h.box.scrollTop,100);
  h.r.appendPanelMessage('paid-chat-messages',message('local','client-a',4,{delivery_status:'pending'}),true);assert.equal(h.box.scrollTop,h.box.scrollHeight);
});

test('partial/older polls retain newer live messages and reject mixed foreign-session rows',async()=>{
  const h=harness();history(h,[message('first')]);live(h,message('newer','expert-a',2));
  const poll=h.r.syncClientSession('room-a');h.apiCalls[0].resolve({session:{id:'room-a'},messages:[message('first'),message('foreign','client-a',3,{session_id:'room-b'})]});await poll;
  assert.deepEqual(h.rows().map(row=>row.getAttribute('data-ob-msg-key')),['first','newer']);
});

for(const wsFirst of [false,true])test(`fallback POST ${wsFirst?'after':'before'} WS reconciles one optimistic bubble`,async()=>{
  const h=harness();h.input.value='My actual question';const pending=h.r.sendPaidMsg(),body=JSON.parse(h.apiCalls[0].options.body);
  assert(body.client_message_id);assert.equal(h.rows().length,1);assert.equal(h.rows()[0].getAttribute('data-ob-delivery-status'),'pending');
  const canonical=message(body.client_message_id,'client-a',8,{content:body.content});if(wsFirst)live(h,canonical);
  h.apiCalls[0].resolve({id:body.client_message_id,sent_at:canonical.sent_at,room_sequence:8});await pending;if(!wsFirst)live(h,canonical);
  history(h,[canonical]);assert.equal(h.rows().length,1);assert.equal(h.rows()[0].textContent,body.content);assert.equal(h.rows()[0]._obClientMessageSequence,8);assert.equal(h.rows()[0].getAttribute('data-ob-delivery-status'),'sent');
});

test('aliases reconcile metadata-only ACK; failed marker clears on later canonical truth',async()=>{
  const h=harness();h.input.value='Question';const send=h.r.sendPaidMsg(),id=JSON.parse(h.apiCalls[0].options.body).client_message_id;h.apiCalls[0].reject(new Error('Offline'));await send;
  assert.equal(h.rows()[0].getAttribute('data-ob-delivery-status'),'failed');assert(h.rows()[0].querySelector('[data-ob-message-failed]'));
  h.r.routeWsMessage({type:'message_ack',session_id:'room-a',id:'canonical-id',client_message_id:id,room_sequence:2},'client');
  live(h,message('canonical-id','client-a',2,{content:'Question'}));assert.equal(h.rows().length,1);assert.equal(h.rows()[0].getAttribute('data-ob-delivery-status'),'sent');assert(!h.rows()[0].querySelector('[data-ob-message-failed]'));assert.equal(h.box._obClientTranscript.entries[0].message.delivery_error,'');
});

test('confirmed canonical message is not downgraded by late local transport failure',async()=>{
  const h=harness();h.input.value='Question';const send=h.r.sendPaidMsg(),id=JSON.parse(h.apiCalls[0].options.body).client_message_id;live(h,message(id,'client-a',2,{content:'Question'}));h.apiCalls[0].reject(new Error('Late transport failure'));await send;
  assert.equal(h.rows().length,1);assert.equal(h.rows()[0].getAttribute('data-ob-delivery-status'),'sent');
  assert.equal(h.toasts.length,0,'no false failure after authoritative success');
});

for(const transition of ['identity','rotation','identity-roundtrip','session'])test(`stale poll and fallback success/failure ignored after ${transition}`,async()=>{
  for(const fail of [false,true]){
    const h=harness();const poll=h.r.syncClientSession('room-a');h.input.value='Private question';const send=h.r.sendPaidMsg();
    if(transition==='identity')h.identity('client-b','token-b');if(transition==='rotation')h.identity('client-a','token-next');if(transition==='identity-roundtrip'){h.identity('client-b','token-b');h.identity('client-a','token-a');}if(transition==='session'){h.r._obActiveSessId='room-b';h.r._sessId='room-b';}
    h.box.replaceChildren();h.apiCalls[0].resolve({session:{id:'room-a'},messages:[message('private')]});
    if(fail)h.apiCalls[1].reject(new Error('Old private failure'));else h.apiCalls[1].resolve({id:'private',room_sequence:9});await Promise.all([poll,send]);
    assert.equal(h.rows().length,0);assert.equal(h.toasts.length,0);
  }
});

for(const wsFirst of [false,true])test(`real installed outbox ${wsFirst?'WS before ACK':'ACK before WS'} uses one stable ID and preserves queue semantics`,async()=>{
  const h=harness({withOutbox:true});h.input.value='Outbox question';assert.equal(h.r.sendPaidMsg(),true);assert.equal(h.apiCalls.length,0);assert.equal(h.fetchCalls.length,1);
  const body=JSON.parse(h.fetchCalls[0].options.body),canonical=message(body.client_message_id,'client-a',7,{content:body.content});assert.equal(h.r.__OB_TEST_HOOKS__.chatOutbox.read().length,1);
  if(wsFirst)live(h,canonical);response(h.fetchCalls[0],{id:body.client_message_id,sent_at:canonical.sent_at,room_sequence:7});await settle();if(!wsFirst)live(h,canonical);
  history(h,[canonical]);assert.equal(h.rows().length,1);assert.equal(h.rows()[0]._obClientMessageSequence,7);assert.equal(h.rows()[0].getAttribute('data-ob-delivery-status'),'sent');assert.equal(h.r.__OB_TEST_HOOKS__.chatOutbox.read().length,0);
});

test('actual outbox retry keeps stable ID, then reconciles canonical row without duplicates',async()=>{
  const h=harness({withOutbox:true});h.input.value='Retry me';h.r.sendPaidMsg();const body=JSON.parse(h.fetchCalls[0].options.body);h.fetchCalls[0].reject(new Error('Offline'));await settle();
  assert.equal(h.r.__OB_TEST_HOOKS__.chatOutbox.read().length,1);const flush=h.r.__OB_TEST_HOOKS__.chatOutbox.flush();assert.equal(JSON.parse(h.fetchCalls[1].options.body).client_message_id,body.client_message_id);
  response(h.fetchCalls[1],{id:body.client_message_id,sent_at:1790800001,room_sequence:1});await flush;assert.equal(h.rows().length,1);assert.equal(h.r.__OB_TEST_HOOKS__.chatOutbox.read().length,0);
});

for(const transport of ['network','rejection'])test(`actual outbox canonical success wins over later ${transport} failure`,async()=>{
  for(const retry of [false,true]){
    const h=harness({withOutbox:true});h.input.value='Already delivered';h.r.sendPaidMsg();const body=JSON.parse(h.fetchCalls[0].options.body);
    let call=h.fetchCalls[0],flush;
    if(retry){call.reject(new Error('Offline'));await settle();h.toasts.length=0;flush=h.r.__OB_TEST_HOOKS__.chatOutbox.flush();call=h.fetchCalls[1];}
    live(h,message(body.client_message_id,'client-a',3,{content:body.content}));
    if(transport==='network')call.reject(new Error('Delayed network failure'));else call.resolve({ok:false,status:409,json:async()=>({error:'Delayed failure'})});
    if(flush)await flush;await settle();assert.equal(h.rows().length,1);assert.equal(h.rows()[0].getAttribute('data-ob-delivery-status'),'sent');assert.equal(h.toasts.length,0);assert.equal(h.r.__OB_TEST_HOOKS__.chatOutbox.read().length,0);
  }
});

for(const transition of ['identity','rotation','identity-roundtrip','session'])test(`actual outbox stale response does not render after ${transition}`,async()=>{
  for(const outcome of ['success','rejected','network']){
    const h=harness({withOutbox:true});h.input.value='Private outbox question';h.r.sendPaidMsg();
    if(transition==='identity')h.identity('client-b','token-b');if(transition==='rotation')h.identity('client-a','token-next');if(transition==='identity-roundtrip'){h.identity('client-b','token-b');h.identity('client-a','token-a');}if(transition==='session'){h.r._obActiveSessId='room-b';h.r._sessId='room-b';}
    h.box.replaceChildren();if(outcome==='network')h.fetchCalls[0].reject(new Error('Old network failure'));else if(outcome==='rejected')h.fetchCalls[0].resolve({ok:false,status:400,json:async()=>({error:'Old private failure'})});else response(h.fetchCalls[0],{id:'old',room_sequence:9});await settle();
    assert.equal(h.rows().length,0);assert.equal(h.toasts.length,0);
  }
});

test('client identity teardown drops transcript maps as well as DOM and drafts',()=>{
  const h=harness();history(h,[message('private')]);assert(h.box._obClientTranscript);h.box._obSeen={private:true};h.input.value='Private';h.r.clearClientSessionDom();
  assert.equal(h.rows().length,0);assert.equal(h.box._obClientTranscript,undefined);assert.equal(h.box._obSeen,undefined);assert.equal(h.input.value,'');
});
