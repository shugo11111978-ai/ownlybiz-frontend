'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const test=require('node:test');
const {loadRuntime,settleAsync}=require('../../media-client-v3/scripts/verify-sfu-startup-lifecycle.cjs');
const htmlPath=process.env.FRONTEND_RECOVERY_HTML||path.join(__dirname,'../index.html');
const nativePath=process.env.SFU_RECOVERY_SOURCE||path.join(__dirname,'../../media-client-v4/ownlybiz-sfu-client.js');
const html=fs.readFileSync(htmlPath,'utf8');
const resumeSource=html.match(/<script id="ownlybiz-production-realtime-resume-v1">([\s\S]*?)<\/script>/)?.[1];
assert(resumeSource,'actual resume controller must be present');

// Executes the actual app controller and actual native SFU health/cleanup/close.
// Only browser primitives, media transports and the network are offline doubles.
async function harness({channel='video',role='client',legacy=false}={}){
  let now=100000,age=20000,legacyActive=legacy,legacyStarts=0,legacyCloses=0;
  const apiRequests=[],appMessages=[],intervals=[],documentEvents=new Map();
  const previousRtc={start(){legacyStarts++;legacyActive=true;},cleanup(){legacyCloses++;legacyActive=false;},
    isActive:()=>legacyActive,getSid:()=>legacyActive?'owned-session':'',getChannel:()=>channel,getRole:()=>role,
    getMediaHealth:()=>({active:legacyActive,age_ms:age,required_live:false,transport:'peer',sid:'owned-session',channel,role})};
  const r=loadRuntime({previousRtc,sourcePath:nativePath,fetchImpl:async(url)=>{
    apiRequests.push(String(url));return {ok:true,json:async()=>String(url).includes('/delivery')
      ?{success:true,delivery:{managed:true,transport:'sfu'}}
      :{rtc:{one_to_one:{sfu_enabled:true,mode:'sfu',sfu_url:'https://media.example.test',fallback_enabled:false}}}};}});
  for(const timer of r.scheduler.active())r.scheduler.clearTimeout(timer.id);
  r.sandbox.Date=class extends Date{static now(){return now;}};
  r.window.performance.now=()=>age;
  r.sandbox.setInterval=(fn,ms)=>{intervals.push({fn,ms});return intervals.length;};
  r.sandbox.atob=value=>Buffer.from(value,'base64').toString();
  const storage=r.window.localStorage;
  storage.setItem('ob_u',JSON.stringify({id:'owned-account',role}));
  storage.setItem('ob_realtime_resume_state_v2',JSON.stringify({sid:'owned-session',channel,role,principal_key:role+'|owned-account',active:true,saved_at:now}));
  const doc=r.sandbox.document;
  doc.addEventListener=(event,fn)=>documentEvents.set(event,fn);
  const create=doc.createElement;
  doc.createElement=tag=>{const el=create(tag),button={onclick:null},span={textContent:''};el.querySelector=s=>s==='button'?button:span;return el;};
  const appWs={readyState:1,send:value=>appMessages.push(JSON.parse(value))};
  r.window._obClientWs=appWs;r.window._expertWs=appWs;
  if(role==='expert')r.window._obExpertRealtime={principalKey:'expert|owned-account',rtcSessionId:'owned-session',setRtcSession(sid){this.rtcSessionId=sid;},whenOpen:fn=>fn(appWs)};
  const tracks=(channel==='video'?['audio','video']:['audio']).map(kind=>({kind,readyState:'live',enabled:true,stops:0,stop(){this.stops++;this.readyState='ended';}}));
  const stream=new r.sandbox.MediaStream(tracks);
  let captures=0;r.sandbox.navigator.mediaDevices.getUserMedia=async()=>{captures++;return new r.sandbox.MediaStream([]);};
  const session=new r.SfuSession('https://media.example.test','owned-session',role,{roomType:'session',channel});
  session.timingOrigin=0;session.startReady=true;session.startSettled=true;session.started=true;session.connectedOnce=true;session.localStream=stream;
  session.sendTransport={connectionState:'connected',closed:false,close(){this.closed=true;}};
  session.recvTransport={connectionState:'connected',closed:false,close(){this.closed=true;}};
  if(!legacy)r.setActiveCallForTest(session);
  const opening=session.signal.connect(),ws=r.WebSocket.instances.at(-1);ws.open();await opening;
  vm.runInContext(resumeSource,r.sandbox,{filename:htmlPath+'#realtime-resume'});
  const watchdog=intervals.find(x=>x.ms===5000);assert(watchdog);
  const tick=()=>{now+=5000;age+=5000;watchdog.fn();};
  const tap=()=>{const card=doc.getElementById('ob-mobile-reconnect-card');assert(card,'Reconnect must be visible');card.querySelector('button').onclick();};
  const leaveCount=()=>ws.sent.filter(x=>x.action==='leave').length;
  const assertRetained=()=>{assert.equal(session.closed,false);assert.equal(leaveCount(),0);assert(tracks.every(t=>t.readyState==='live'&&t.stops===0));assert.equal(r.scheduler.active(350).length,0);assert(!appMessages.some(x=>x.type==='rtc_connected'||x.type==='rtc_end'));};
  return {...r,session,ws,tracks,storage,apiRequests,appMessages,doc,documentEvents,tick,tap,leaveCount,assertRetained,
    setTime(value){now=value;},get legacyStarts(){return legacyStarts;},get legacyCloses(){return legacyCloses;},get captures(){return captures;},
    async failRecovery(){const p=session.recoverCall();const failure=p.catch(e=>e);r.scheduler.runDelay(60000);await failure;assert.equal(session.recoveryState,'failed');},
    async delayedStart(){r.scheduler.runDelay(350);await settleAsync(120);}};
}

for(const role of ['client','expert'])for(const channel of ['voice','video'])test(`${role} ${channel}: remote absence cannot tear down healthy native transports`,async()=>{
  const h=await harness({role,channel});const health=h.session.mediaHealth();
  assert.equal(health.signaling_connected,true);assert.equal(health.local_live,true);assert.equal(health.required_live,false);
  for(let i=0;i<12;i++)h.tick();h.assertRetained();assert.equal(h.apiRequests.length,0);
});
test('pending native recovery survives watchdog, wake/focus/online and a stale Reconnect button',async()=>{
  const h=await harness();h.session.recoveryState='failed';h.tick();
  const card=h.doc.getElementById('ob-mobile-reconnect-card');assert(card);
  const recovery=h.session.recoverCall(),settled=recovery.catch(e=>e);assert.equal(h.session.recoveryState,'recovering');
  card.querySelector('button').onclick();h.tick();
  for(const name of ['focus','online','pageshow']){h.window.dispatchEvent({type:name});h.scheduler.runDelay(250);}
  h.doc.hidden=true;h.documentEvents.get('visibilitychange')();h.setTime(130000);h.doc.hidden=false;h.documentEvents.get('visibilitychange')();h.scheduler.runDelay(200);
  h.assertRetained();assert.equal(h.session.recoveryPromise,recovery);assert.equal(h.scheduler.active(60000).length,1);
  h.session.cancelCallRecovery();await settled;
});
test('failed native recovery remains bounded until an explicit manual retry',async()=>{
  const h=await harness();await h.failRecovery();const constructions=h.sessionConstructionCount();
  for(let i=0;i<12;i++)h.tick();h.assertRetained();assert.equal(h.session.recoveryState,'failed');assert.equal(h.apiRequests.length,0);
  h.tap();assert.equal(h.session.closed,true);assert(h.tracks.every(t=>t.stops===1));assert.equal(h.scheduler.active(350).length,1);
  await h.delayedStart();assert.equal(h.sessionConstructionCount(),constructions+1);assert.equal(h.apiRequests.filter(x=>x.includes('/delivery')).length,1);
  assert(!h.appMessages.some(x=>x.type==='rtc_connected'||x.type==='rtc_end'));
});
for(const change of ['ended','logout','principal','credential','session'])test(`manual delayed retry is cancelled by ${change}`,async()=>{
  const h=await harness();await h.failRecovery();h.tick();h.tap();
  if(change==='ended')h.window._obSessionHasEnded=true;
  if(change==='logout'){h.storage.removeItem('ob_t');h.storage.removeItem('ob_u');}
  if(change==='principal')h.storage.setItem('ob_u',JSON.stringify({id:'other-account',role:'client'}));
  if(change==='credential')h.storage.setItem('ob_t','rotated-token');
  if(change==='session')h.window.obRememberSessionResume('new-session','client');
  await h.delayedStart();assert.equal(h.apiRequests.length,0);assert.equal(h.sessionConstructionCount(),1);
});
test('real end releases native media once and watchdog never resurrects it',async()=>{
  const h=await harness();h.window.OB_RTC.end();for(let i=0;i<4;i++)h.tick();
  assert.equal(h.session.closed,true);assert(h.tracks.every(t=>t.stops===1));assert.equal(h.leaveCount(),1);
  assert.equal(h.appMessages.filter(x=>x.type==='rtc_end').length,1);assert.equal(h.scheduler.active(350).length,0);assert.equal(h.apiRequests.length,0);
});
test('native logout reset stops owned tracks without session leave or automatic rejoin',async()=>{
  const h=await harness();h.storage.removeItem('ob_t');h.storage.removeItem('ob_u');h.window.OB_RTC.resetClientContext();
  for(let i=0;i<4;i++)h.tick();assert.equal(h.session.closed,true);assert(h.tracks.every(t=>t.stops===1));
  assert.equal(h.leaveCount(),0);assert.equal(h.scheduler.active(350).length,0);assert.equal(h.apiRequests.length,0);
});
test('legacy peer watchdog retains its existing cleanup and delayed restart',async()=>{
  const h=await harness({legacy:true});h.tick();assert.equal(h.legacyCloses,1);assert.equal(h.scheduler.active(350).length,1);
  // The native authority read remains real; mark this offline delivery as peer for this assertion.
  h.sandbox.fetch=async()=>({ok:true,json:async()=>({success:true,delivery:{managed:false,transport:'peer'}})});
  h.storage.setItem('OB_RTC_MODE','peer');await h.delayedStart();assert.equal(h.legacyStarts,1);
});
