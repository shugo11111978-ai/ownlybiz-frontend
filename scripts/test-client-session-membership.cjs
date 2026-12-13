'use strict';
// Executes the actual signaling owner and canonical integration in memory. No network/browser/providers.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
function between(a,b){const start=html.indexOf(a),end=html.indexOf(b,start);assert(start>=0&&end>start);return html.slice(start,end);}
let checks=0;
function eq(a,b,message){assert.deepEqual(a,b,message);checks++;}
function harness(){
 let now=0,nextTimer=0,nonce=0,hidden=false,generation=1,sid='session-a',terminal=false,mediaStarts=0;
 const timers=new Map(),sockets=[],events=[],session={id:sid,client_id:'client-a',status:'active',channel:'video',started_at:123};
 class Socket{
  constructor(open=false){this.readyState=open?1:0;this.sent=[];this.listeners=new Map();this.onmessage=null;this.closed=0;}
  addEventListener(n,f){if(!this.listeners.has(n))this.listeners.set(n,new Set());this.listeners.get(n).add(f);}
  removeEventListener(n,f){this.listeners.get(n)?.delete(f);}
  emit(n,value){for(const f of [...this.listeners.get(n)||[]])f(value);}
  open(){this.readyState=1;this.emit('open');}
  send(value){this.sent.push(JSON.parse(value));}
  receive(data){this.onmessage?.({data:JSON.stringify(data)});}
  close(){this.closed++;this.readyState=3;this.emit('close');}
 }
 const context={accountId:'client-a',role:'client',token:'synthetic',generation};
 const options={capture:()=>({...context,generation}),current:(c,s)=>c.generation===generation&&s===sid&&!terminal,
 hidden:()=>hidden,later:(fn,ms)=>{const id=++nextTimer;timers.set(id,{fn,at:now+ms});return id;},cancel:id=>timers.delete(id),
 requestId:()=>`membership_nonce_${++nonce}`,acquire:()=>{const ws=new Socket();sockets.push(ws);return ws;},release:ws=>events.push(['release',ws]),
 dispatch:event=>events.push(['dispatch',JSON.parse(event.data).type]),interrupted:()=>events.push(['interrupted']),confirmed:()=>events.push(['confirmed']),rejected:()=>events.push(['rejected']),
 isTerminal:(d,s)=>d.session_id===s&&d.type==='session_ended'};
 const sandbox={};vm.createContext(sandbox);vm.runInContext(between('  function createClientSessionMembership(options){','  var clientSessionMembership='),sandbox);
 const runtime=sandbox.createClientSessionMembership(options);
 function advance(ms){const end=now+ms;let guard=0;while(true){const next=[...timers].sort((a,b)=>a[1].at-b[1].at)[0];if(!next||next[1].at>end)break;if(++guard>100)throw Error('unbounded timer loop');now=next[1].at;timers.delete(next[0]);next[1].fn();}now=end;}
 function auth(ws=sockets.at(-1)){ws.open();ws.receive({type:'authed',user:{id:'client-a',role:'client'}});}
 function ack(ws=sockets.at(-1),overrides={}){const request=ws.sent.filter(x=>x.type==='session_resume').at(-1);ws.receive({type:'session_resume_ack',session_id:'session-a',session:{...session},request_id:request?.request_id,...overrides});}
 return {runtime,sandbox,options,sockets,events,timers,session,Socket,advance,auth,ack,
 setHidden:value=>{hidden=value;},changeIdentity:()=>{generation++;},changeSession:()=>{sid='session-b';},end:()=>{terminal=true;},
 startMedia:()=>{if(!mediaStarts)mediaStarts++;},mediaStarts:()=>mediaStarts};
}
{
 const h=harness();let ready=0;h.runtime.ensure('session-a',()=>ready++);h.auth();
 eq(ready,0,'open/auth does not imply live membership or start media');
 h.ack(undefined,{request_id:'wrong_nonce_000000'});eq(ready,0,'wrong nonce cannot mark joined');
 h.ack(undefined,{session:{...h.session,client_id:'other-client'}});eq(ready,0,'wrong canonical participant cannot mark joined');
 h.ack();eq(ready,1,'exact canonical membership ACK releases initial callback once');h.ack();eq(ready,1,'duplicate ACK cannot repeat callback');
 h.advance(15000);eq(h.sockets[0].sent.filter(x=>x.type==='session_resume').length,2,'independent foreground membership probe runs without HTTP polling');
 h.ack();eq(ready,1,'periodic ACK never restarts media');h.runtime.stop();eq(h.timers.size,0,'stop clears every owner timer');
}
{
 const h=harness();h.runtime.ensure('session-a',h.startMedia);h.auth();h.ack();const old=h.sockets[0],late=old.onmessage,lateClose=[...old.listeners.get('close')][0];
 old.close();h.advance(500);h.auth();h.ack();eq(h.sockets.length,2,'closed API socket reconnects even when media remains active');eq(h.mediaStarts(),1,'API recovery does not restart existing media');
 const next=h.sockets[1];lateClose();late({data:JSON.stringify({type:'session_ended',session_id:'session-a'})});
 eq(next.closed,0,'late close from previous socket cannot close replacement');eq(h.events.filter(e=>e[0]==='dispatch').length,0,'old socket terminal frame cannot mutate current UI');h.runtime.stop();
}
{
 const h=harness();h.runtime.ensure('session-a',h.startMedia);h.auth();h.advance(5000);eq(h.mediaStarts(),0,'missing join/resume ACK never starts media');h.advance(500);eq(h.sockets.length,2,'silent-open socket is replaced after finite ACK deadline');h.runtime.stop();
}
{
 const h=harness();h.runtime.ensure('session-a');h.auth();h.ack();h.advance(15000);const ws=h.sockets[0],oldRequest=ws.sent.at(-1).request_id;
 h.setHidden(true);h.runtime.background();h.advance(30000);eq(ws.sent.at(-1).request_id,oldRequest,'hidden page emits no foreground heartbeat to defeat background policy');
 h.setHidden(false);h.runtime.foreground();const newRequest=ws.sent.at(-1).request_id;assert.notEqual(newRequest,oldRequest);
 const before=h.events.filter(e=>e[0]==='confirmed').length;h.ack(ws,{request_id:oldRequest});eq(h.events.filter(e=>e[0]==='confirmed').length,before,'pre-background late ACK cannot clear resumed warning');
 h.ack();eq(h.events.filter(e=>e[0]==='confirmed').length,before+1,'return foreground requests fresh authoritative resume');h.runtime.stop();
}
{
 const h=harness();h.runtime.ensure('session-a');h.setHidden(true);h.runtime.background();h.sockets[0].open();eq(h.sockets[0].sent.length,0,'socket open while hidden does not send auth/join behind background event');
 h.setHidden(false);h.runtime.foreground();eq(h.sockets[0].sent[0].type,'auth','return foreground authenticates connection that opened hidden');h.runtime.stop();
}
{
 const h=harness();h.runtime.ensure('session-a');h.setHidden(true);h.runtime.background();h.setHidden(false);h.runtime.foreground();h.advance(5000);h.advance(500);eq(h.sockets.length,2,'foreground while CONNECTING reinstates finite handshake deadline');h.runtime.stop();
}
for(const change of ['changeIdentity','changeSession','end']){
 const h=harness();let ready=0;h.runtime.ensure('session-a',()=>ready++);h.auth();h[change]();h.ack();h.advance(5000);
 eq(ready,0,change+' fences pending ACK callback');eq(h.sockets.length,1,change+' cannot spawn replacement');eq(h.timers.size,0,change+' tears down pending timers');
}
{
 const h=harness();h.runtime.ensure('session-a');h.auth();h.ack();h.sockets[0].receive({type:'session_ended',session_id:'session-a'});h.advance(60000);
 eq(h.events.filter(e=>e[0]==='dispatch').length,1,'terminal frame reaches existing canonical reducer exactly once');eq(h.sockets.length,1,'terminal event stops retries');eq(h.timers.size,0,'terminal event removes timers');
}
{
 const h=harness();const ws=new h.Socket(true);h.options.acquire=()=>{h.sockets.push(ws);return ws;};h.runtime.ensure('session-a',h.startMedia);
 ws.receive({type:'error',code:'already_authenticated'});eq(h.mediaStarts(),0,'already authenticated alone cannot prove adopted socket identity');h.ack();eq(h.mediaStarts(),1,'adoption requires canonical owned client/session ACK');h.runtime.stop();
}
{
 const h=harness();h.runtime.ensure('session-a');h.auth();h.ack();const old=h.sockets[0];old.readyState=2;let received;
 h.runtime.ensure('session-a',ws=>{received=ws;});eq(received,undefined,'ready flag cannot hand out CLOSING socket before close event');h.advance(500);h.auth();h.ack();eq(received,h.sockets[1],'queued native callback receives only replacement OPEN socket');h.runtime.stop();
}
// Execute the real canonical ensure path: repeated HTTP-driven invocations share the same owner,
// while signaling probes/reconnects continue even if no subsequent HTTP poll succeeds.
{
 const h=harness();Object.assign(h.sandbox,{window:{_obClientSessionSnapshot:h.session},refreshClientSessionCredential(){},expertRealtime:null,clientSessionMembership:h.runtime});
 vm.runInContext(between('  function ensureWs(roleName, sid, done){','  function setClientFreeUi'),h.sandbox);
 for(let i=0;i<3;i++)h.sandbox.ensureClientWsJoined('session-a',h.startMedia);
 eq(h.sockets.length,1,'canonical repeated poll/UI calls share one socket owner');h.auth();h.ack();eq(h.mediaStarts(),1,'canonical media callback stays idempotent');
 h.advance(15000);h.advance(5000);h.advance(500);eq(h.sockets.length,2,'missing HTTP polling does not disable signaling recovery');h.runtime.stop();
}
{
 const h=harness(),tasks=[];let done=0,joins=0;
 Object.assign(h.sandbox,{window:{_obClientSessionSnapshot:{...h.session,channel:'chat'}},refreshClientSessionCredential(){},expertRealtime:null,clientSessionMembership:h.runtime,
 tok:()=> 'synthetic',transportContextCurrent:()=>true,wireWs:ws=>ws,WebSocket:h.Socket,WS_URL:'synthetic',sendJoin:()=>joins++,setTimeout:fn=>tasks.push(fn),setInterval(){throw Error('unexpected connecting legacy path');}});
 vm.runInContext(between('  function ensureWs(roleName, sid, done){','  function setClientFreeUi'),h.sandbox);
 h.sandbox.ensureClientWsJoined('session-a',()=>done++);h.sandbox.window._obClientWs.onopen();tasks.forEach(fn=>fn());
 eq(h.sockets.length,0,'chat stays on legacy transport, outside media membership owner');eq(joins,1,'legacy chat join retained');eq(done,1,'legacy chat callback retained');
}
// Use the actual credential adapter and canonical predicate; rotation must not convert chat/mini to media.
for(const mini of [false,true]){
 const h=harness();h.runtime.ensure('session-a');h.auth();h.ack();let adapter;
 Object.assign(h.sandbox,{clientSessionMembership:h.runtime,window:{_obActiveSessId:'session-a',_obClientSessionSnapshot:{...h.session,channel:mini?'video':'chat'},obIsMiniSuiteRoute:()=>mini,OB_CLIENT_CONTEXT:{register:(name,value)=>{adapter=value;}}}});
 vm.runInContext(between("  if(window.OB_CLIENT_CONTEXT)window.OB_CLIENT_CONTEXT.register('client-session-membership'",'  function transportContextCurrent'),h.sandbox);
 adapter.credentialRotated();eq(h.sockets.length,1,'credential rotation preserves '+(mini?'mini':'chat')+' scope');eq(h.sockets[0].closed,1,'rotation releases former owned media socket');eq(h.sockets[0]._obClientSessionMembership,undefined,'released socket cannot block future legacy joins');eq(h.timers.size,0,'out-of-scope rotation leaves no owner timers');
}
{
 const h=harness();h.runtime.ensure('session-a');h.auth();h.ack();
 Object.assign(h.sandbox,{window:{_obClientSessionSnapshot:{...h.session,id:'session-b',channel:'chat'},_obClientWs:null},refreshClientSessionCredential(){},expertRealtime:null,clientSessionMembership:h.runtime,
 tok:()=> 'synthetic',transportContextCurrent:()=>true,wireWs:ws=>ws,WebSocket:h.Socket,WS_URL:'synthetic',setTimeout(){},setInterval(){},sendJoin(){}});
 vm.runInContext(between('  function ensureWs(roleName, sid, done){','  function setClientFreeUi'),h.sandbox);
 h.sandbox.ensureClientWsJoined('session-b');eq(h.sockets[0].closed,1,'switch to chat releases old media owner before legacy socket creation');eq(h.sandbox.window._obClientWs.closed,0,'old owner cleanup cannot close newly selected legacy socket');
}
{
 const h=harness();let callback=0;Object.assign(h.sandbox,{_role:'client',sid:'session-a',window:{_obEnsureOwnedClientSessionMembership:(sid,cb)=>h.runtime.ensure(sid,cb)}});
 vm.runInContext(between('  function _ensureRtcWs(cb){','  function _send(d){'),h.sandbox);
 h.sandbox._ensureRtcWs(ws=>{assert.equal(ws,h.sockets.at(-1));ws.send(JSON.stringify({type:'rtc_offer',session_id:'session-a'}));callback++;});eq(h.sockets.length,1,'native RTC delegates to same membership owner instead of creating competing socket');eq(callback,0,'native signaling callback waits for authoritative membership');h.auth();h.ack();eq(callback,1,'native signaling callback released after fresh ACK');eq(h.sockets[0].sent.at(-1).type,'rtc_offer','native callback receives exact live socket and can send signal');
 h.sandbox._ensureRtcWs(ws=>{assert.equal(ws,h.sockets[0]);ws.send(JSON.stringify({type:'rtc_ice'}));});eq(h.sockets[0].sent.at(-1).type,'rtc_ice','already-ready callback also receives live socket');h.runtime.stop();
}
// Execute the real warning-clearing predicate, including peer attribution and media-health gate.
{
 const cleared=[],window={OB_RTC:{getSid:()=> 'session-a',getChannel:()=> 'video',getMediaHealth:()=>({required_live:true})},obReportPrivateMediaProgress:(...args)=>{cleared.push(args);return true;}};
 const box={window,role:()=> 'expert',setText(){}};vm.createContext(box);vm.runInContext(between('  var membershipConnectionWarnings=','  function showSessionConnectionStatus'),box);
 box.membershipConnectionWarnings['session-a']={actor:'other-client',reason:'participant_media_reconnect_grace'};
 eq(box.clearMembershipConnectionStatus('session-a','client','client-a'),false,'own ACK cannot clear missing peer warning');
 box.membershipConnectionWarnings['session-a']={actor:'client-a',reason:'client_background_timeout'};
 window.OB_RTC.getMediaHealth=()=>({required_live:false});eq(box.clearMembershipConnectionStatus('session-a','client','client-a'),false,'membership ACK cannot claim failed media recovered');
 eq(box.membershipConnectionWarnings['session-a'].confirmedActor,'client-a','matching ACK retains actor confirmation while media is not ready');
 window._obActiveSessId='session-a';window._obExpertRealtime={rtcSessionId:'session-a'};
 vm.runInContext(between('  window._obRtcConnected = function(sid, ch){','  window.obReportPrivateMediaProgress = function'),box);
 window.OB_RTC.getMediaHealth=()=>({required_live:true});window._obRtcConnected('session-a','video');eq(cleared.length,1,'actual media-connected callback clears previously confirmed expert warning');
 box.membershipConnectionWarnings['session-a']={actor:'client-a',reason:'participant_media_reconnect_grace'};
 window._obRtcConnected('session-a','video');eq(cleared.length,1,'new warning resets prior membership confirmation');
}
// Instantiate the actual production adapter, not just the factory with arrow timers.
// These Window-shaped timers reject the receiver that browser native methods reject.
function productionTimerHarness(source){
 const h=harness(),timerCalls={schedule:0,cancel:0},window={_obActiveSessId:'session-a',_sessId:'session-a',_obClientSessionSnapshot:h.session};
 function schedule(fn,ms){if(this!==window)throw new TypeError('WINDOW_TIMER_RECEIVER');timerCalls.schedule++;return h.options.later(fn,ms);}
 function cancel(id){if(this!==window)throw new TypeError('WINDOW_TIMER_RECEIVER');timerCalls.cancel++;h.options.cancel(id);}
 window.setTimeout=schedule;window.clearTimeout=cancel;
 window.OB_CLIENT_CONTEXT={capture:()=>h.options.capture(),isCurrent:c=>h.options.current(c,'session-a')};
 Object.assign(h.sandbox,{window,document:{hidden:false},setTimeout:schedule,clearTimeout:cancel,
  crypto:{randomUUID:()=>h.options.requestId()},myId:()=> 'client-a',clientRecentlyEndedLocal:()=>false,recentlyTerminalSession:()=>false,
  WebSocket:function(){return h.options.acquire();},WS_URL:'wss://synthetic.invalid/ws',wireWs:ws=>ws,
  routeWsMessage:event=>h.options.dispatch(event),showSessionConnectionStatus:()=>h.options.interrupted(),
  clearMembershipConnectionStatus:()=>h.options.confirmed(),syncClientSession:()=>h.options.rejected()});
 const begin=source.indexOf('  var clientSessionMembership=createClientSessionMembership({');
 const end=source.indexOf('  window._obResumeClientSessionMembership=',begin);
 assert(begin>=0&&end>begin);vm.runInContext(source.slice(begin,end),h.sandbox);
 return {...h,runtime:h.sandbox.clientSessionMembership,timerCalls,window};
}
let baselineTimerReceiverRejected=false;
if(process.argv.length>2){
 assert.equal(process.argv.length,4);assert.equal(process.argv[2],'--baseline');
 const previous=productionTimerHarness(fs.readFileSync(path.resolve(process.argv[3]),'utf8'));
 assert.throws(()=>previous.runtime.ensure('session-a'),error=>error instanceof TypeError&&error.message==='WINDOW_TIMER_RECEIVER');
 eq(previous.sockets.length,1,'frozen baseline installs socket before invalid deadline receiver throws');
 eq(previous.timers.size,0,'frozen baseline fails to arm handshake timer');
 previous.runtime.stop();baselineTimerReceiverRejected=true;checks++;
}
{
 const h=productionTimerHarness(html);let ready=0;
 h.runtime.ensure('session-a',ws=>{eq(ws,h.sockets.at(-1),'real adapter callback gets exact owned socket');ready++;h.startMedia();});
 eq(h.timers.size,1,'production adapter arms initial deadline with Window receiver');
 h.auth();eq(h.sockets[0].sent.filter(x=>x.type==='session_resume').length,1,'production auth sends nonce-bound resume');
 eq(h.timers.size,1,'resume ACK deadline replaces handshake timer');h.ack();eq(ready,1,'fresh ACK releases canonical callback once');
 eq(h.timers.size,1,'ACK schedules independent heartbeat');h.advance(15000);
 eq(h.sockets[0].sent.filter(x=>x.type==='session_resume').length,2,'actual adapter heartbeat runs without canonical GET');h.ack();
 const old=h.sockets[0];old.close();eq(h.window._obClientWs,null,'closed owned socket alias released');
 h.advance(499);eq(h.sockets.length,1,'retry remains bounded by500ms');h.advance(1);
 eq(h.sockets.length,2,'actual production timer adapter reconnects after500ms without GET');h.auth();h.ack();
 eq(h.mediaStarts(),1,'signaling retry retains existing media');eq(ready,1,'recovery ACK does not repeat initial callback');
 h.advance(15000);eq(h.sockets[1].sent.filter(x=>x.type==='session_resume').length,2,'replacement keeps independent heartbeat');h.ack();
 assert(h.timerCalls.schedule>0&&h.timerCalls.cancel>0);checks++;
 h.runtime.stop();eq(h.timers.size,0,'actual adapter stop cancels all Window-owned timers');eq(h.window._obClientWs,null,'stop releases replacement alias');
 h.advance(60000);eq(h.sockets.length,2,'stopped production owner cannot spawn another socket');
}
console.log(JSON.stringify({status:'PASS',checks,baselineTimerReceiverRejected,network:false,browser:false}));
