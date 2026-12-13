import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const reader=readFileSync(new URL('../assets/reader-workspace.js',import.meta.url),'utf8');
const sound=readFileSync(new URL('../assets/call-experience.js',import.meta.url),'utf8');
function part(source,begin,end){
  const a=source.indexOf(begin),b=source.indexOf(end,a+begin.length);
  assert.ok(a>=0 && b>a,begin);
  return source.slice(a,b);
}
const block=(a,b)=>part(html,a,b);
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function pending(){let resolve,reject;const promise=new Promise((r,j)=>{resolve=r;reject=j;});return {promise,resolve,reject};}
function call(channel='voice'){
  const accept=pending(),permission=pending(),sockets=[],writes=[],starts=[],captures=[],alerts=[],ends=[];
  const session={id:'s1',channel,status:'pending'},requests=new Map(),timers=new Set(),surface={style:{}};
  const mount={moves:0,appendChild(node){this.moves++;node.parentNode=this;}};
  const state={token:'reader',tokenGeneration:1,principalKey:'Nova',sessions:[session],sessionActions:requests,
    deviceRequest:null,mediaStartGeneration:0,mediaSessionId:'',mediaRetryId:'',messages:[],wsWaiters:[]};
  const track={ended:false,stop(){this.ended=true;}};
  const context={miniSuiteState:state,API_ROOT:'https://fixture.invalid/api',document:{getElementById:()=>mount},
    navigator:{mediaDevices:{getUserMedia(options){captures.push(options);return permission.promise;}}},
    miniSuiteToken:()=>state.token,miniSuiteContext:()=>({generation:state.tokenGeneration,principalKey:state.principalKey}),
    miniSuiteContextCurrent:c=>c.generation===state.tokenGeneration&&c.principalKey===state.principalKey,
    miniSuiteSessionIsTerminal:s=>['ended','completed'].includes(s.status),isMiniSuiteRoute:()=>true,
    miniRtcSurface:()=>surface,rememberMiniRtcHome(){},configureMiniRtcSurface(){},restoreMiniRtcSurface(){},
    renderMiniSuite(){if(state.openSession&&state.openSession.channel!=='chat')context.mountMiniRtcSurface(channel);},
    loadMiniSuite:async()=>{},notify:m=>alerts.push(m),obIsMiniSuiteRoute:()=>true,
    miniApi(path,options){writes.push({path,method:options?.method,token:state.token});return path.endsWith('/accept')?accept.promise:Promise.resolve({session:{...session,status:'ended'}});},
    setTimeout(fn,ms){const id={fn,ms};timers.add(id);return id;},clearTimeout:id=>timers.delete(id),
    WebSocket:class {frames=[];readyState=1;constructor(){sockets.push(this);}send(s){this.frames.push(JSON.parse(s));}},
    OB_RTC:{_obSetNextStartGuard(){},start(id,ch,role){starts.push([id,ch,role]);return Promise.resolve(true);},
      getSid:()=>starts.at(-1)?.[0],getRole:()=>'expert',cleanup(){ends.push('cleanup');}},
    OB_READER_WORKSPACE:{endCall(id){ends.push(id);return context.obMiniSuiteSessionAction(id,'end');}}};
  context.window=context;
  vm.runInNewContext([
    block('  function mountMiniRtcSurface','  function miniSuiteSessionIsTerminal'),
    block('  function miniSuiteSocketReady','  window._obMiniSuiteResumeRealtime'),
    block('  window.obMiniSuiteSessionAction','  window.obMiniSuiteBookingStatus'),
    block('  window.obMiniSuiteStartMedia = function','  window.obMiniSuiteSaveProfile'),
    block('  function rejectMiniSuiteSocketWaiters','  function teardownMiniSuiteTransport')
  ].join('\n'),context);
  function frame(type,extra={}){sockets.at(-1).onmessage({data:JSON.stringify({type,...extra})});}
  function joined(){const session=state.openSession;frame('joined',{session_id:session.id,subscribed:true,terminal:false,session,history:[]});}
  function auth(confirm=true){sockets.at(-1).onopen();frame('authed');if(confirm && state.openSession)joined();}
  function tick(ms){for(const timer of [...timers])if(timer.ms===ms){timers.delete(timer);timer.fn();}}

  async function answer(){const work=context.obMiniSuiteSessionAction('s1','accept');accept.resolve({session:{...session,status:'active'}});await work;auth();}
  return {context,state,track,permission,accept,writes,starts,captures,sockets,mount,surface,alerts,ends,auth,answer,frame,joined,tick,stream:{getTracks:()=>[track]}};
}
for(const channel of ['voice','video']){
  test(channel+' Answer captures once in gesture, accepts once, and starts only after server accept and reader socket authentication',async()=>{
    const f=call(channel);
    const first=f.context.obMiniSuiteSessionAction('s1','accept');
    assert.equal(first,f.context.obMiniSuiteSessionAction('s1','accept'));assert.equal(f.captures.length,1);
    assert.equal(Boolean(f.captures[0].video),channel==='video');assert.equal(f.writes.length,0);
    f.permission.resolve(f.stream);await flush();assert.equal(f.writes.length,1);assert.equal(f.writes[0].token,'reader');assert.equal(f.starts.length,0);
    f.accept.resolve({session:{id:'s1',channel,status:'active'}});await first;await flush();assert.equal(f.starts.length,0);
    f.auth();await flush();assert.deepEqual(f.starts,[['s1',channel,'expert']]);
    assert.equal(f.mount.moves,1);f.context.renderMiniSuite();f.context.renderMiniSuite();assert.equal(f.mount.moves,1);
    assert.equal(f.surface.parentNode,f.mount);assert.equal(f.context._obExpertMediaReadyStream,f.stream);
    assert.equal(await f.context.obMiniSuiteStartMedia(),true);assert.equal(f.captures.length,1);
    assert.deepEqual(f.sockets[0].frames.map(x=>x.type),['auth','join']);
    for(let n=0;n<8;n++)assert.equal(f.context.OB_MINI_CALL.socket('s1'),f.sockets[0]);
    assert.equal(f.sockets[0].frames.length,2);assert.equal(f.context.OB_MINI_CALL.socket('stranger'),null);
    f.frame('session_started',{sessionId:'wrong',started_at:10});assert.equal(f.state.openSession.started_at,undefined);
    f.frame('session_started',{sessionId:'s1',started_at:20});assert.equal(f.state.openSession.started_at,20);
    f.sockets[0].onclose();f.context.connectMiniSuiteSocket();f.auth();assert.deepEqual(f.sockets[1].frames.map(x=>x.type),['auth','join']);
    f.state.openSession={id:'s2',channel,status:'active'};assert.equal(f.context.OB_MINI_CALL.socket('s2'),null);f.joined();assert.equal(f.context.OB_MINI_CALL.socket('s2'),f.sockets[1]);
    assert.equal(f.sockets[1].frames.at(-1).session_id,'s2');assert.equal(f.starts.length,1);
  });
}
test('terminal event releases devices, stops only the owned call and prevents a blocked permission grant from reopening it',async()=>{
  const f=call();f.context.connectMiniSuiteSocket();f.auth();const operation=f.context.obMiniSuiteSessionAction('s1','accept');
  f.frame('session_expired',{session_id:'s1'});assert.equal(await operation,false);assert.equal(f.writes.length,0);
  assert.ok(!f.state.openSession);
  f.permission.resolve(f.stream);await flush();assert.equal(f.track.ended,true);assert.equal(f.starts.length,0);
  assert.equal(f.context.OB_MINI_CALL.socket('s1'),null);
});
test('declined authorization disposes local devices without sending signaling and denied permission offers an intentional retry',async()=>{
  const failed=call();const operation=failed.context.obMiniSuiteSessionAction('s1','accept');
  failed.permission.resolve(failed.stream);await flush();failed.accept.reject(Error('request expired'));await assert.rejects(operation,/expired/);
  await flush();assert.equal(failed.track.ended,true);assert.equal(failed.sockets.length,0);
  const denied=call();const blocked=denied.context.obMiniSuiteSessionAction('s1','accept');denied.permission.reject(Object.assign(Error('denied'),{name:'NotAllowedError'}));await assert.rejects(blocked,/Allow microphone/);
  assert.equal(denied.writes.length,0);assert.equal(denied.starts.length,0);assert.match(denied.alerts.at(-1),/Allow microphone/);
});
test('work and relocated hangup use one scoped end write; chat acceptance never acquires devices',async()=>{
  const f=call();f.permission.resolve(f.stream);await f.answer();await flush();
  const handler=html.match(/data-ob-end-rtc-session="1" onclick="([^"]+)"/)[1].replaceAll('&amp;','&');
  vm.runInNewContext(handler,f.context);await f.context.obMiniSuiteSessionAction('s1','end');
  assert.deepEqual(f.writes.filter(x=>x.path.endsWith('/end')),[{path:'/sessions/s1/end',method:'POST',token:'reader'}]);
  assert.deepEqual(f.ends,['s1','cleanup']);assert.equal(f.track.ended,true);
  const ordinary=[];const scope={obIsMiniSuiteRoute:()=>false,_obExpertRealtime:{rtcSessionId:'expert-session'},expertEndSession:id=>ordinary.push(id)};
  scope.window=scope;vm.runInNewContext(handler,scope);assert.deepEqual(ordinary,['expert-session']);
  const chat=call('chat');await chat.answer();assert.equal(chat.starts.length,0);assert.equal(chat.captures.length,0);
});
test('authenticated reader recovery isolates participants, media and socket state across join, resume and terminal', async () => {
  const f=call(), c=f.context, active=new Map(), rtc=c.OB_RTC;
  c.OB_CALL_EXPERIENCE={connection:(id,phase,source)=>{assert.equal(id,'s1');if(phase==='clear')active.delete(source);else active.set(source,phase);},
    getConnectionState:()=>[...active.values()].includes('recovering')?'recovering':[...active.values()][0]||''};
  f.state.data={expert:{id:'reader'},owner:{id:'owner'},suite:{owner_expert_id:'owner',marketplace_expert_id:'reader',membership_id:'member',expires_at:Date.now()/1000+300}};
  f.state.scopeGeneration=f.state.tokenGeneration;
  Object.assign(f.state.sessions[0],{expert_id:'owner',client_id:'client',marketplace_expert_id:'reader'});
  f.permission.resolve(f.stream);const answer=c.obMiniSuiteSessionAction('s1','accept');
  f.accept.resolve({session:{...f.state.sessions[0],status:'active',started_at:12}});await answer;
  const notice=(type,extra)=>f.frame(type,{session_id:'s1',...extra});
  notice('participant_reconnecting',{user_id:'client'});f.auth(false);
  notice('participant_reconnecting',{user_id:'client'});assert.equal(active.size,0);
  f.joined();await flush();
  notice('participant_reconnecting',{sessionId:'wrong',user_id:'client'});
  notice('participant_reconnecting',{session_id:'other',user_id:'client'});assert.equal(active.size,0);
  rtc.getRecoveryState=()=>({sid:'s1',role:'expert',active:true,channel:'voice'});
  let health={sid:'s1',role:'expert',channel:'voice',transport_connected:true,voice_connected:true,inbound_progressing:true,inbound_progress_started_at:1};
  rtc.getMediaHealth=()=>health;
  notice('participant_reconnecting',{user_id:'client'});notice('participant_reconnecting',{user_id:'owner'});
  notice('session_connection_waiting',{});notice('session_connection_recovering',{});
  assert.deepEqual([...active.keys()].sort(),['reader-client','reader-expert','reader-media']);
  assert.equal(c.readerMediaStatus(f.state.openSession),'Reconnecting call…');
  notice('participant_rejoined',{user_id:'wrong'});notice('session_resume_ack',{background_recovery_pending:true});
  notice('session_resume_ack',{session:{id:'other',status:'active'}});assert.equal(active.size,3);
  notice('session_resume_ack',{session:{id:'s1',status:'active'}});assert.equal(active.has('reader-expert'),false);
  const retired=f.sockets[0];retired.onclose();assert(active.has('reader-socket'));
  c.connectMiniSuiteSocket();f.auth(false);
  retired.onmessage({data:JSON.stringify({type:'participant_rejoined',session_id:'s1',user_id:'client'})});
  notice('participant_rejoined',{user_id:'client'});assert(active.has('reader-client'));
  f.joined();assert(!active.has('reader-socket'));notice('participant_rejoined',{user_id:'client'});
  assert.deepEqual([...active.keys()],['reader-media']);
  assert.equal(c.readerMediaStatus(f.state.openSession),'Reconnecting call…');
  health={...health,inbound_progress_started_at:Date.now()+1};assert.equal(c.readerMediaStatus(f.state.openSession),'Call connected');
  const prompts=[];Object.assign(c,{sessionEndedOrReceipt:()=>false,restoreResumeState(){},activeSid:()=>'s1',activeChannel:()=>'voice',role:()=>'expert',
    resumeState:{active:true,sid:'s1',hardAttempts:0},resumeMemoryOwned:()=>true,isMediaChannel:()=>true,activeManagedMediaState:()=>null,
    currentPrincipalKey:()=>'reader',token:()=>'scoped-fixture',now:()=>Date.now(),saveResumeState(){},showReconnectPrompt:m=>prompts.push(m),
    status(){assert.fail('Reader recovery touched ordinary status');},joinAndResume(){}});
  vm.runInNewContext(block('  function hardResume(reason){','  async function hydrateResumeSession('),c);
  c.hardResume('media_watchdog');assert(active.has('reader-media'));assert.equal(prompts.length,1);
  f.state.data.suite.marketplace_expert_id='retired';notice('participant_reconnecting',{user_id:'client'});assert(!active.has('reader-client'));
  f.state.data.suite.marketplace_expert_id='reader';notice('session_ended',{});assert.equal(active.size,0);
  notice('participant_reconnecting',{user_id:'client'});assert.equal(active.size,0);assert.equal(f.starts.length,1);
  assert.deepEqual(f.writes.map(write=>write.path),['/sessions/s1/accept']);
});
test('reader signaling never uses an ordinary global socket or the legacy reauthentication path',()=>{
  const ordinary={readyState:1,send(){throw Error('foreign socket used');}},owned={readyState:1},sent=[];
  const scope={_role:'expert',sid:'s1',obIsMiniSuiteRoute:()=>true,_expertWs:ordinary,_obClientWs:ordinary,_rtcWs:ordinary,
    OB_MINI_CALL:{socket:()=>null,whenSocketReady:(sid,cb)=>{assert.equal(sid,'s1');cb(owned);}}};scope.window=scope;
  vm.runInNewContext(block('  function _readerSignalOwner','  function _flushRtcWsCallbacks')+block('  function _ensureRtcWs','  function _send(d)'),scope);
  assert.equal(scope._ws(),null);scope._joinRtcRoom(ordinary);scope._ensureRtcWs(ws=>sent.push(ws));assert.deepEqual(sent,[owned]);
});
test('ordinary and reader request sound use the same three-tone cadence, stop by session identity and respect mute',async()=>{
  const notes=[],timers=new Map();let n=0;
  class Audio{state='running';currentTime=0;destination={};createOscillator(){return {frequency:{},connect(){},disconnect(){},start(){notes.push(this.frequency.value);},stop(){}};}
    createGain(){return {gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){},disconnect(){}};}close(){return Promise.resolve();}}
  const root={AudioContext:Audio,setTimeout(fn,ms){timers.set(++n,{fn,ms});return n;},clearTimeout(id){timers.delete(id);}};
  const create=vm.runInNewContext(part(sound,'  function createRequestSound','  var sound=createRequestSound')+'\ncreateRequestSound',{root});
  for(const request of [create(),create()]){
    request.incoming('s1',15);assert.equal(timers.size,0);await request.enableSound();assert.deepEqual(notes.splice(0),[660,880,660]);
    request.incoming('s1',15);assert.equal(timers.size,1);let [id,tick]=[...timers.entries()][0];assert.equal(tick.ms,4000);timers.delete(id);tick.fn();assert.deepEqual(notes.splice(0),[660,880,660]);
    request.closeRequest('other');assert.equal(timers.size,1);request.closeRequest('s1');assert.equal(timers.size,0);
    request.toggleSound();request.incoming('s2',5);assert.equal(timers.size,0);request.reset();
  }
});
test('applied low camera profile can recover at its target FPS and still reports genuine loss, delay and frame loss',async()=>{
  let fail=false;const profiles=[],levels=[];
  const camera={enabled:true,readyState:'live',applyConstraints(c){profiles.push(c.frameRate.ideal);return fail?Promise.reject(Error('unsupported')):Promise.resolve();}};
  const f={ch:'video',_qualityProfile:'standard',_qualityProfileTrack:null,_qualityProfileChange:null,_qualityMonitorGeneration:1,
    _directOptions:{},_qualityBaseline:{},_qualityWeakSamples:0,_qualityGoodSamples:0,_camOff:false,_screenStream:null,document:{hidden:false},
    localStream:{getVideoTracks:()=>[camera]},_isStartupVideoWarmup:()=>false,_renderQualityNote:l=>levels.push(l),_sendQuality(){}};
  vm.runInNewContext(block('  var VIDEO_STANDARD_CONSTRAINTS','  function _readerSignalOwner')+block('  function _applyVideoProfile','  function _sendQuality')+block('  function _handleQualitySample','  function _startQualityMonitor'),f);
  const packet=(fps,rtt=.05,extra=[])=>[{type:'candidate-pair',state:'succeeded',selected:true,currentRoundTripTime:rtt,availableOutgoingBitrate:2e6},
    {type:'outbound-rtp',kind:'video',framesPerSecond:fps,id:'video'},...extra];
  function sample(...args){const q=f._computeQuality(packet(...args));f._handleQualitySample(q);return q.level;}
  fail=true;assert.equal(sample(12),'weak');assert.equal(sample(12),'weak');await flush();assert.equal(f._qualityProfile,'standard');
  fail=false;sample(12);await flush();assert.equal(f._qualityProfile,'low');assert.equal(sample(7),'poor');assert.equal(sample(12,1.3),'poor');
  assert.equal(sample(12,.05,[{type:'inbound-rtp',id:'rx',packetsReceived:90,packetsLost:10}]),'good');
  assert.equal(sample(12,.05,[{type:'inbound-rtp',id:'rx',packetsReceived:150,packetsLost:50}]),'poor');
  for(let i=0;i<4;i++)assert.equal(sample(12),'good');await flush();assert.equal(f._qualityProfile,'standard');assert.equal(levels.at(-1),'good');
  camera.enabled=false;assert.equal(sample(0),'unknown');assert.equal(sample(0,1.4),'poor');
  camera.enabled=true;
  let timestamp=1000,bytes=0;
  function stats({fps=12,kbps=96,capacity=2000,reverse=false,reason='none'}={}){
    timestamp+=1000;bytes+=kbps*125;
    const records=packet(fps);
    records[0].availableOutgoingBitrate=capacity*1000;
    Object.assign(records[1],{timestamp,bytesSent:bytes,qualityLimitationReason:reason});
    const q=f._computeQuality(reverse?records.reverse():records);
    f._handleQualitySample(q);return q;
  }
  for(const [fps,kbps] of [[11.9,500],[12,96]]){
    for(const reverse of [false,true]){
      stats({fps:9});stats({fps:9});await flush();assert.equal(f._qualityProfile,'low');
      let result;
      for(let i=0;i<4;i++)result=stats({fps,kbps,reverse});
      await flush();
      assert.equal(result.availableKbps,2000);assert.equal(result.videoSendKbps,kbps);
      assert.equal(result.level,'good');assert.equal(f._qualityProfile,'standard');
    }
  }
  assert.equal(stats({fps:24,capacity:90}).level,'poor');
  assert.equal(stats({fps:24,capacity:200,reverse:true}).level,'weak');
  assert.equal(stats({fps:24,reason:'bandwidth'}).level,'weak');await flush();assert.equal(f._qualityProfile,'low');
  for(let i=0;i<4;i++)f._handleQualitySample(f._computeQuality([]));
  assert.equal(f._qualityProfile,'low');assert.equal(f._qualityGoodSamples,0);
  for(let i=0;i<4;i++)stats({fps:12,kbps:0});
  assert.equal(f._qualityGoodSamples,0);assert.equal(f._qualityProfile,'low');
  camera.getSettings=()=>({frameRate:24});assert.equal(stats({fps:11.9}).level,'weak');
  camera.getSettings=()=>({frameRate:12});assert.equal(stats({fps:7.5}).level,'poor');

});
test('authenticated reader microphone intent survives peer to SFU recovery and stays isolated across accounts and sessions',()=>{
  const f=call(), c=f.context, storage=new Map([['ob_call_mute_v1:expert',JSON.stringify({version:1,sid:'voice-1',principal:'ordinary-expert',muted:true})]]);
  c.sessionStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)};
  c.OB_CLIENT_CONTEXT={isCurrent:()=>true,capture:()=>({role:'expert',principal:'ordinary-expert'})};
  c.location={pathname:'/mini-suite/nova'};c.E=()=>f.state.token;c.sid='video-1';
  function mount(id,reader,channel){
    f.state.scopeGeneration=f.state.tokenGeneration;
    f.state.data={owner:{id:'business'},expert:{id:reader},suite:{owner_expert_id:'business',marketplace_expert_id:reader,membership_id:'membership-'+reader,expires_at:Date.now()/1000+60}};
    f.state.openSession={id,expert_id:'business',marketplace_expert_id:reader,status:'active',channel};f.state.mediaSessionId=id;c.sid=id;
  }
  const bundle=readFileSync(new URL('../assets/sfu-client.js',import.meta.url),'utf8');
  // The installed SFU adapter constructs its owned private session identity with nt(role,scope,sid,channel).
  const actor=bundle.match(/this\.callOwnerIdentity=this\.roomType==="session"\?(\w+)\(\w+,"sfu-call-owner",\w+,this\.channel\):null/);
  assert.ok(actor);
  const tokenFactory=bundle.slice(bundle.indexOf('function '+actor[1]+'('),bundle.indexOf('function be(',bundle.indexOf('function '+actor[1]+'(')));
  vm.runInNewContext(block('  function _rtcRoleUsesCentralIdentity','  function _captureRtcContext')+tokenFactory,c);
  vm.runInNewContext(readFileSync(new URL('../assets/call-mute-intent.js',import.meta.url),'utf8'),c);
  const policy=c.OB_CALL_MUTE_INTENT;
  mount('video-1','Nova','video');
  const video=c._captureRtcIdentity('expert','rtc-start',{sid:'video-1'});
  assert.equal(policy.begin('video-1','expert',video),false);
  assert.equal(policy.write('video-1','expert',video,true),true);
  mount('voice-1','Nova','voice');
  assert.equal(policy.write('video-1','expert',video,false),false);
  const peer=c._captureRtcIdentity('expert','rtc-start',{sid:'voice-1'});
  const sfu=c[actor[1]]('expert','sfu-call-owner','voice-1','voice');
  assert.equal(policy.begin('voice-1','expert',peer),false);
  assert.equal(policy.begin('voice-1','expert',sfu),false);
  assert.equal(policy.write('voice-1','expert',peer,true),true);
  assert.equal(policy.begin('voice-1','expert',sfu),true);
  assert.equal(policy.write('voice-1','expert',sfu,false),true);
  assert.equal(policy.read('voice-1','expert',peer),false);
  assert.equal(policy.read('different-session','expert',sfu),true);
  const ordinary=c.OB_CLIENT_CONTEXT.capture();
  assert.equal(policy.write('voice-1','expert',ordinary,false),false);
  assert.equal(JSON.parse(storage.get('ob_call_mute_v1:expert')).muted,true);
  const stored=JSON.parse(storage.get('ob_call_mute_v1:reader'));
  assert.equal(stored.principal,JSON.stringify(['reader','business','Nova','membership-Nova']));
  f.state.token='other-credential';f.state.tokenGeneration++;
  assert.equal(policy.read('voice-1','expert',sfu),true);
  assert.equal(policy.read('voice-1','expert',peer),true);
  mount('voice-2','Second','voice');
  assert.equal(policy.write('voice-2','expert',sfu,false),false);
  const second=c._captureRtcIdentity('expert','rtc-start',{sid:'voice-2'});
  assert.equal(policy.begin('voice-2','expert',second),false);
  f.state.openSession.marketplace_expert_id='Nova';assert.equal(policy.read('voice-2','expert',second),true);
  mount('legacy-call','unlinked','voice');
  f.state.data.expert.suite_enabled=true;
  f.state.data.suite.membership_id=null;
  Object.assign(c,{_role:'expert',_lifecycleEpoch:4,ch:'voice'});
  const legacyPeer=c._captureRtcIdentity('expert','rtc-start',{sid:'legacy-call'});
  const legacySfu=c[actor[1]]('expert','sfu-call-owner','legacy-call','voice');
  const realtime={epoch:4,role:'expert',sid:'legacy-call',channel:'voice',authIdentity:legacyPeer};
  assert.equal(c._startContextCurrent(realtime),true);
  assert.equal(policy.begin('legacy-call','expert',legacyPeer),false);
  assert.equal(policy.begin('legacy-call','expert',legacySfu),false);
  assert.equal(policy.write('legacy-call','expert',legacyPeer,true),true);
  assert.equal(policy.read('legacy-call','expert',legacySfu),true);
  const suite=f.state.data.suite,expert=f.state.data.expert;
  function rejectCurrent(){
    assert.equal(c._startContextCurrent(realtime),false);
    assert.equal(policy.write('legacy-call','expert',legacySfu,false),false);
  }
  expert.reader_account_linked=true;rejectCurrent();delete expert.reader_account_linked;
  expert.suite_enabled=false;rejectCurrent();expert.suite_enabled=true;
  delete suite.membership_id;rejectCurrent();suite.membership_id=null;
  suite.expires_at=1;rejectCurrent();suite.expires_at=Date.now()/1000+60;
  f.state.openSession.expert_id='different-owner';rejectCurrent();f.state.openSession.expert_id='business';
  f.state.tokenGeneration++;rejectCurrent();
  policy.clearReader();assert.equal(storage.has('ob_call_mute_v1:reader'),false);assert.equal(storage.has('ob_call_mute_v1:expert'),true);
});

test('authoritative rejoin snapshot restores billing clock and stops owned media immediately at terminal state',async()=>{
  const f=call('voice');f.permission.resolve(f.stream);await f.answer();await flush();
  const old=f.sockets[0];old.onclose();f.context.connectMiniSuiteSocket();f.auth(false);
  const active={type:'joined',session_id:'s1',terminal:false,subscribed:true,session:{id:'s1',status:'active',started_at:100},history:[]};
  f.frame('joined',{...active,session:{...active.session,id:'wrong'}});assert.equal(f.state.openSession.started_at,undefined);
  f.frame('joined',active);assert.equal(f.state.openSession.started_at,100);
  const ended={type:'joined',session_id:'s1',terminal:true,subscribed:false,session:{id:'s1',status:'ended',ended_at:110},history:[]};
  old.onmessage({data:JSON.stringify(ended)});assert.equal(f.track.ended,false);
  f.frame('joined',ended);assert.equal(f.track.ended,true);assert.equal(f.state.mediaSessionId,'');assert.equal(f.state.openSession,null);
  f.frame('joined',ended);assert.deepEqual(f.ends,['cleanup']);
});
test('rejoin merges the persisted history with concurrent peer messages and retains one optimistic row',async()=>{
  const f=call('chat');await f.answer();
  const optimistic={id:'reader-pending',client_message_id:'reader-pending',delivery_status:'pending'};
  f.state.messages.push(optimistic);
  f.frame('message',{session_id:'s1',id:'client-new',room_sequence:8});
  const snapshot={session_id:'s1',terminal:false,subscribed:true,session:{id:'s1',status:'active'},history:[{id:'client-a',room_sequence:7}]};
  f.frame('joined',snapshot);
  assert.deepEqual(Array.from(f.state.messages,row=>row.id),['client-a','client-new','reader-pending']);assert.equal(f.state.messages[2],optimistic);
  snapshot.history.push({id:'reader-pending',room_sequence:9});f.frame('joined',snapshot);
  assert.deepEqual(Array.from(f.state.messages,row=>row.id),['client-a','client-new','reader-pending']);assert.equal(f.state.messages[2].delivery_status,undefined);
});
test('room membership requires acknowledgement, retries rate limit or lost acknowledgement once and clears across sockets',()=>{
  const f=call();f.state.openSession={id:'s1',status:'active',channel:'voice'};f.context.connectMiniSuiteSocket();f.auth(false);
  const ws=f.sockets[0],joins=()=>ws.frames.filter(frame=>frame.type==='join').length;
  const reject={session_id:'s1',action_type:'join',code:'realtime_backpressure',retryable:true};
  f.frame('error',{...reject,session_id:'other'});f.tick(750);assert.equal(joins(),1);
  f.frame('error',reject);assert.equal(f.context.OB_MINI_CALL.socket('s1'),null);
  for(let i=0;i<5;i++)f.context.miniSuiteJoinOpenSession();assert.equal(joins(),1);
  f.tick(750);assert.equal(joins(),2);f.tick(4000);f.tick(750);assert.equal(joins(),2);assert.equal(f.alerts.length,1);
  f.joined();assert.equal(f.context.OB_MINI_CALL.socket('s1'),ws);
  ws.onclose();f.context.connectMiniSuiteSocket();f.auth(false);f.tick(4000);f.tick(750);
  assert.equal(f.sockets[1].frames.filter(frame=>frame.type==='join').length,2);
  f.joined();f.tick(4000);assert.equal(f.context.OB_MINI_CALL.socket('s1'),f.sockets[1]);
});
