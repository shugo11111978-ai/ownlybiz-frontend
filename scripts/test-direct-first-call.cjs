'use strict';
// Local contracts only: no browser, network, credentials, or media servers.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const html = fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const adapter = fs.readFileSync(path.join(__dirname,'../../client/ownlybiz-sfu-client.js'),'utf8');
let assertions=0;
function check(actual,expected,message){assert.deepEqual(actual,expected,message);assertions++;}
function slice(source,start,end){const a=source.indexOf(start),b=source.indexOf(end,a);assert(a>=0&&b>a);return source.slice(a,b);}
function track(kind,id=kind){return{kind,id,readyState:'live',enabled:true,stops:0,stop(){this.stops++;this.readyState='ended';},getSettings(){return{deviceId:id};},async applyConstraints(value){this.constraints=value;}};}
function stream(...tracks){return{getTracks:()=>tracks.slice(),getAudioTracks:()=>tracks.filter(t=>t.kind==='audio'),getVideoTracks:()=>tracks.filter(t=>t.kind==='video'),addTrack(t){tracks.push(t);},removeTrack(t){const i=tracks.indexOf(t);if(i>=0)tracks.splice(i,1);}};}
function timers(){let next=0;const pending=new Map();return{pending,setTimeout(fn,ms){const id=++next;pending.set(id,{fn,ms});return id;},clearTimeout(id){pending.delete(id);},setInterval(fn,ms){const id=++next;pending.set(id,{fn,ms});return id;},clearInterval(id){pending.delete(id);},async run(ms){const found=[...pending].find(([,t])=>t.ms===ms);assert(found,'expected timer '+ms);pending.delete(found[0]);await found[1].fn();}};}
async function peerContracts(){
 const timer=timers(),sent=[],pcs=[],captures=[],nodes=new Map();
 const local=stream(track('audio','mic-1'),track('video','cam-1'));
 function node(id){return{id,style:{},setAttribute(){},removeAttribute(){},pause(){},load(){},play:()=>Promise.resolve(),classList:{toggle(){}},remove(){nodes.delete(id);}};}
 const document={getElementById:id=>nodes.get(id)||null,createElement:()=>node('created'),addEventListener(){},removeEventListener(){},body:{appendChild(el){nodes.set(el.id,el);el.parentNode={removeChild(){nodes.delete(el.id);}};}}};
 class Peer {constructor(config){this.config=config;this.connectionState='connected';this.iceConnectionState='connected';this.signalingState='stable';this.senders=[];this.bytes=10;this.videoBytes=10;this.receivers=[];pcs.push(this);}addTrack(t){const sender={track:t,async replaceTrack(next){this.track=next;}};this.senders.push(sender);}getSenders(){return this.senders;}getReceivers(){return this.receivers;}close(){this.connectionState='closed';this.signalingState='closed';}async getStats(){return new Map([['in',{type:'inbound-rtp',kind:'audio',bytesReceived:this.bytes}],['video',{type:'inbound-rtp',mediaType:'video',bytesReceived:this.videoBytes}]]);}async addIceCandidate(){}async createOffer(){return{type:'offer',sdp:'offer'};}async setLocalDescription(d){this.localDescription=d;}async setRemoteDescription(d){this.remoteDescription=d;}async createAnswer(){return{type:'answer',sdp:'answer'};}}
 const ws={readyState:1,send(value){sent.push(JSON.parse(value));}};
 const storage={getItem:()=> 'synthetic-token'};
 const sandbox={...timer,document,console:{log(){},error(){}},navigator:{mediaDevices:{async getUserMedia(constraints){captures.push(constraints);return local;},async enumerateDevices(){return[{kind:'audioinput',deviceId:'mic-2',label:'Second mic'}];},async getDisplayMedia(){return stream(track('video','display'));}}},RTCPeerConnection:Peer,RTCSessionDescription:function(v){return v;},RTCIceCandidate:function(v){return v;},WebSocket:{OPEN:1},CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail;}},sessionStorage:storage,localStorage:storage,fetch(){throw new Error('direct must not fetch TURN config');}};
 sandbox.window={OB_CALL_MUTE_INTENT:{begin:()=>false,write(){}},_expertWs:ws,_obClientWs:ws,location:{pathname:'/'},dispatchEvent(){},__OB_TEST_HOOKS__:true};
 vm.createContext(sandbox);
 vm.runInContext(slice(html,'window.OB_RTC = (function(){','</script>'),sandbox);
 const api=sandbox.window.OB_RTC,failures=[];
 await api.start('private-a','video','expert',{direct:true,generation:2,iceServers:[{urls:'stun:example.test'}],onFailure:r=>failures.push(r)});
 check(captures[0].video.width.ideal,1280,'direct requests 720p');
 check(pcs[0].config.iceServers[0].urls,'stun:example.test','direct bypasses TURN config');
 check(sent.some(d=>d.type==='rtc_ready'&&d.transport==='peer'&&d.transport_generation===2),true,'direct signaling generation');
 check(api.getCallControlsState().canSelectDevices,true,'direct controls enabled');
 const remote=stream(track('audio','remote-audio'),track('video','remote-video'));
 pcs[0].receivers=remote.getTracks().map(track=>({track}));
 for(const remoteTrack of remote.getTracks())pcs[0].ontrack({track:remoteTrack,streams:[remote]});
 await new Promise(setImmediate);await timer.run(3500);await new Promise(setImmediate);
 check(sent.some(d=>d.type==='rtc_connected'),false,'negotiated tracks without inbound progress do not start billing');
 pcs[0].bytes=20;pcs[0].videoBytes=20;await timer.run(3500);await new Promise(setImmediate);
 check(sent.filter(d=>d.type==='rtc_connected').length,1,'stable inbound progression starts billing once');
 await api.getInboundMediaProgress();
 pcs[0].bytes=30;pcs[0].videoBytes=30;const heartbeat=await api.getInboundMediaProgress();
 check(heartbeat.progressing,true,'heartbeats require additional inbound progression');
 const state=(microphone_enabled,camera_enabled,generation=2)=>api.handleMediaState({type:'rtc_quality',session_id:'private-a',transport:'peer',transport_generation:generation,media_state:{microphone_enabled,camera_enabled}});
 state(true,false);await api.getInboundMediaProgress();pcs[0].bytes=40;
 check((await api.getInboundMediaProgress()).progressing,true,'remote camera off still permits real audio progression');
 state(false,false);check((await api.getInboundMediaProgress()).intentional_pause,true,'both intentional controls off is not a media stall');
 check(state(true,true,1),false,'stale control generation cannot override pause');
 check((await api.getInboundMediaProgress()).intentional_pause,true,'stale controls preserve current intent');
 state(true,true);pcs[0].receivers=pcs[0].receivers.filter(r=>r.track.kind==='audio');
 check((await api.getInboundMediaProgress()).required_missing,true,'missing video receiver is explicitly observable');
 pcs[0].receivers=remote.getTracks().map(track=>({track}));await api.getInboundMediaProgress();pcs[0].bytes=50;
 check((await api.getInboundMediaProgress()).progressing,false,'audio progress cannot conceal video-only stall');
 pcs[0].bytes=60;pcs[0].videoBytes=40;
 check((await api.getInboundMediaProgress()).progressing,true,'RTP progress works without Safari presentation readiness');
 const replacement=stream(track('audio','mic-2'));
 sandbox.navigator.mediaDevices.getUserMedia=async()=>replacement;
 api.toggleMute();await api.selectCallDevice('audio','mic-2');
 check(api.getCallControlsState().microphoneDeviceId,'mic-2','selected microphone retained');
 check(replacement.getAudioTracks()[0].enabled,false,'replacement retains mute');
 check(local.getAudioTracks()[0].id,'mic-2','replacement belongs to local capture');
 await api.startScreenShare();const screen=pcs[0].getSenders().find(s=>s.track.kind==='video').track;
 check(screen.id,'display','screen replaces sender');
 check(api.getCallControlsState().screenSharing,true,'screen state exposed');
 await api.stopScreenShare();check(screen.readyState,'ended','display capture stops');
 check(pcs[0].getSenders().find(s=>s.track.kind==='video').track.id,'cam-1','camera restored');
 await api.startScreenShare();
 const lastScreen=pcs[0].getSenders().find(s=>s.track.kind==='video').track;
 const retained=api.releaseLocalStreamForFallback();api.cleanup();
 check(retained.getAudioTracks()[0].readyState,'live','handoff preserves mic');
 check(retained.getVideoTracks()[0].readyState,'live','handoff preserves camera');
 check(lastScreen.readyState,'ended','handoff cleans display capture');
 check(api.isActive(),false,'old peer closed');
 // A permission result arriving after cleanup must not adopt a stale track.
 const second=stream(track('audio'),track('video'));sandbox.navigator.mediaDevices.getUserMedia=async()=>second;
 await api.start('private-b','video','expert',{direct:true,generation:2,iceServers:[{urls:'stun:example.test'}],onFailure:r=>failures.push(r)});
 let resolveCapture;sandbox.navigator.mediaDevices.getUserMedia=()=>new Promise(resolve=>{resolveCapture=resolve;});
 const pending=api.selectCallDevice('audio','late');api.cleanup();const late=stream(track('audio','late'));resolveCapture(late);
 await assert.rejects(pending,/call changed/);assertions++;
 check(late.getAudioTracks()[0].readyState,'ended','late capture closed after identity/session cleanup');
 const third=stream(track('audio'));sandbox.navigator.mediaDevices.getUserMedia=async()=>third;
 await api.start('private-c','voice','expert',{direct:true,generation:2,iceServers:[{urls:'stun:example.test'}],onFailure:r=>failures.push(r)});
 await timer.run(12000);
 check(failures.length,1,'bounded direct failure invokes fallback once');
 check(sent.some(d=>d.type==='rtc_failed'),false,'fallback never sends legacy rtc_failed');
 api.cleanup();
}
function controllerHarness(initial){
 const timer=timers(),requests=[],notices=[],sessions=[],signals=[];let settings=initial,active=false,identityCurrent=true,credential='synthetic-token';
 const local=stream(track('audio','selected-mic'),track('video','selected-cam'));
 const previous={starts:[],cleanups:0,async start(sid,channel,role,options){this.starts.push({sid,channel,role,options});active=true;return true;},isActive:()=>active,cleanup(){active=false;this.cleanups++;},getCallControlsState:()=>({ready:active,microphoneEnabled:false,cameraEnabled:false,screenSharing:true}),releaseLocalStreamForFallback:()=>local,getInboundMediaProgress:async()=>({stable:true,sampled:true,progressing:true}),getSid:()=> 'p',getRole:()=> 'expert'};
 class Sfu {constructor(url,id,role,options){this.roomId=id;this.role=role;this.channel=options.channel;this.options=options;this.closed=false;sessions.push(this);}adoptLocalStream(s){this.localStream=s;}async startCall(){this.startReady=true;return{};}async recoverCall(manual){this.manualRetries=(this.manualRetries||0)+1;this.manual=manual;return true;}close(){this.closed=true;}getCallControlsState(){return{};}}
 const sandbox={...timer,crypto:require('node:crypto').webcrypto,AbortController,apiBase:()=> 'https://api.example.test',fetch:async(url,options)=>{requests.push({url,options});return{ok:true};},window:{OB_RTC:previous,OB_CALL_MUTE_INTENT:{begin:()=>true}},navigator:{mediaDevices:{getUserMedia(){}}},RTCPeerConnection:class{},SfuSession:Sfu,activeCallSession:null,activeSession:null,preparedCalls:new Map(),captureSfuIdentity:()=>({}),sfuIdentityCurrent:()=>identityCurrent,token:()=> credential,normalizeRole:r=>r,streamHasLiveTracks:()=>true,registerPrewarmedStream(){},takePrewarmedStream:()=>null,clearPrewarmedRole(){},expertIdentityRole:r=>r==='expert',callKey:(id,ch,r)=>`${id}:${ch}:${r}`,reusableActiveCall:()=>null,stopStream:s=>s?.getTracks().forEach(t=>t.stop()),callStatus(){},toast:message=>notices.push(message),sendRtcSignal:d=>signals.push(d),oneToOneSfuSettings:async(id,op='prepare',body)=>{requests.push({id,op,body});return settings;}};
 vm.createContext(sandbox);vm.runInContext(slice(adapter,'  function installOneToOneRtcPatch() {','  const previousStartHost'),sandbox);sandbox.installOneToOneRtcPatch();
 return{...timer,api:sandbox.window.OB_RTC,previous,sessions,requests,notices,signals,local,setSettings:v=>settings=v,setIdentity:v=>identityCurrent=v,setCredential:v=>credential=v,sandbox};
}
const waiting={enabled:false,direct:true,iceServers:[{urls:'stun:example.test'}],delivery:{transport:'waiting',generation:1,direct_first:true}};
const peer={...waiting,delivery:{transport:'peer',generation:2,direct_first:true}};
const sfu={enabled:true,url:'https://media.example.test',fallback:false,delivery:{transport:'sfu',generation:3,direct_first:true}};
async function controllerContracts(){
 const h=controllerHarness(waiting);await h.api.start('p','video','expert');
 await h.api.start('p','video','expert');
 check(h.requests.filter(r=>r.op==='prepare').length,1,'same controller repeated starts do not reprepare');
 check(/^[A-Za-z0-9_-]{16,96}$/.test(h.requests[0].body.instance_id),true,'prepare binds a valid ephemeral instance id');
 check(h.api.getRecoveryState().transport,'waiting','generic watchdog can observe waiting ownership');
 check(h.previous.starts.length,0,'waiting does not create peer before both capable');
 h.setSettings(peer);await h.run(3000);check(h.previous.starts.length,1,'poll starts negotiated direct call');
 check(h.previous.starts[0].options.generation,2,'negotiated generation passed to native peer');
 check(h.api.handleTransportSignal({type:'rtc_offer',session_id:'p',transport:'peer',transport_generation:1}),true,'stale signal rejected');
 check(h.api.handleTransportSignal({type:'rtc_offer',session_id:'p',transport:'peer',transport_generation:2}),false,'current direct signal forwarded');
 await h.run(10000);check(h.requests.at(-1).body.stable,true,'heartbeat explicitly attests stable media');
 h.setSettings(sfu);await h.run(3000);check(h.sessions.length,1,'authoritative switch creates one SFU session');
 check(h.previous.cleanups,1,'peer closed during handoff');
 check(h.sessions[0].localStream===h.local,true,'SFU owns same selected device tracks');
 check([h.sessions[0].audioMuted,h.sessions[0].videoOff],[true,true],'mute/camera choices retained');
 check(h.notices.some(n=>n.includes('Screen sharing paused')),true,'screen pause has explicit user notice');
 check(h.api.handleTransportSignal({type:'rtc_offer',session_id:'p',transport:'peer',transport_generation:2}),true,'late peer signal blocked after SFU');
 h.sessions[0].recoveryState='failed';
 check(await h.api.retryRecovery('other'),false,'manual retry cannot target another session');
 check(await h.api.retryRecovery('p'),true,'manual retry delegates to the owned failed SFU recovery');
 check(h.sessions[0].manual,true,'explicit retry is distinguished from automatic recovery');
 h.api.cleanup();
 for(const roleName of ['client','expert']){
   const before=controllerHarness(peer),after=controllerHarness(sfu);
   await before.api.start('p','video',roleName);await after.api.start('p','video',roleName);
   check(before.requests[0].body.instance_id!==after.requests[0].body.instance_id,true,roleName+' reload uses a new controller instance');
   check(after.sessions.length,1,roleName+' honors authoritative sticky SFU on reload');before.api.cleanup();after.api.cleanup();
 }
 const stalled=controllerHarness(peer);await stalled.api.start('p','video','client');
 stalled.previous.getInboundMediaProgress=async()=>({stable:true,sampled:true,progressing:false,required_missing:true,control_grace:true});
 await stalled.run(10000);check(stalled.requests.some(r=>r.op==='fallback'),false,'control propagation grace does not fallback');
 stalled.previous.getInboundMediaProgress=async()=>({stable:true,sampled:true,progressing:false,required_missing:true});
 await stalled.run(10000);check(stalled.requests.some(r=>r.op==='fallback'),false,'one missing-kind sample does not fallback');
 stalled.setSettings(sfu);await stalled.run(10000);
 check(stalled.requests.filter(r=>r.op==='fallback').length,1,'two bounded missing-kind samples automatically fallback');stalled.api.cleanup();
 const paused=controllerHarness(peer);await paused.api.start('p','video','client');
 paused.previous.getInboundMediaProgress=async()=>({stable:true,intentional_pause:true});
 await paused.run(10000);await paused.run(10000);
 check(paused.requests.some(r=>r.op==='fallback'),false,'intentional remote mute never triggers stall fallback');paused.api.cleanup();
 const recovery=controllerHarness(peer);let recovered=0;recovery.sandbox.window.obReportPrivateMediaProgress=()=>recovered++;
 await recovery.api.start('p','voice','client');await recovery.run(10000);
 check(recovered,1,'fresh inbound progress with accepted authority clears stale status');
 recovery.previous.getInboundMediaProgress=async()=>({stable:true,sampled:true,progressing:false});await recovery.run(10000);
 check(recovered,1,'stalled media cannot claim recovery');recovery.api.cleanup();
 const retry=controllerHarness(peer);let rejectPrepare=true,prepareIds=[];
 retry.sandbox.oneToOneSfuSettings=async(id,op,body)=>{prepareIds.push(body.instance_id);if(rejectPrepare)throw new Error('temporary');return peer;};
 await retry.api.start('p','voice','client');rejectPrepare=false;await retry.api.start('p','voice','client');
 check(prepareIds[0],prepareIds[1],'same controller retry preserves instance identity');retry.api.cleanup();
 const stale=controllerHarness(waiting);await stale.api.start('p','voice','expert');stale.api.cleanup();stale.setSettings(peer);
 check([...stale.pending.values()].filter(t=>t.ms===3000).length,0,'cleanup cancels authority polling');
 const old=controllerHarness({...sfu,delivery:{transport:'sfu',generation:1,direct_first:true}});await old.api.start('p','voice','client');
 check(old.previous.starts.length,0,'server-pinned legacy/mixed call never starts peer');check(old.sessions.length,1,'server-pinned call goes directly SFU');old.api.cleanup();
 // Late authority response cannot resurrect an ended call.
 const late=controllerHarness(peer);let resolveRead;late.sandbox.oneToOneSfuSettings=()=>new Promise(resolve=>{resolveRead=resolve;});
 const start=late.api.start('p','voice','client');late.api.cleanup();resolveRead(peer);await start;
 check(late.previous.starts.length,0,'late prepare after cleanup cannot start');
 const refresh=controllerHarness(peer);await refresh.api.start('p','voice','client');refresh.setCredential('refreshed-same-principal');await refresh.run(3000);
 check(refresh.previous.cleanups,0,'same-principal credential rotation retains call');
 check([...refresh.pending.values()].some(t=>t.ms===3000),true,'credential rotation retains authority polling');refresh.api.cleanup();
 const lease=controllerHarness(peer);await lease.api.start('p','voice','client');await lease.run(30000);
 check(lease.previous.cleanups,1,'expired authority lease stops direct media');
 check(lease.api.isActive(),false,'expired lease cannot leave orphan controller');
 check(lease.requests.some(r=>r.url?.endsWith('/sessions/p/end')),true,'authority timeout also requests billing stop');
 const switched=controllerHarness(peer);await switched.api.start('p','voice','client');switched.setIdentity(false);await switched.run(3000);
 check(switched.requests.some(r=>r.url?.endsWith('/sessions/p/end')),false,'account switch never ends old call under new identity');
 const denied=controllerHarness(peer);await denied.api.start('p','voice','client');denied.sandbox.oneToOneSfuSettings=async()=>{throw Object.assign(new Error('Ended'),{status:409,code:'private_call_unavailable'});};await denied.run(3000);
 check(denied.api.isActive(),false,'terminal server response stops direct media');
 for(const code of ['media_delivery_complete','session_package_duration_complete']){
   const completed=controllerHarness(peer);await completed.api.start('p','voice','client');
   completed.sandbox.oneToOneSfuSettings=async()=>{throw Object.assign(new Error('Duration complete'),{status:409,code});};
   await completed.run(3000);
   check(completed.api.isActive(),false,code+' stops direct media');
   const end=completed.requests.find(r=>r.url?.endsWith('/sessions/p/end'));
   check(!!end,true,code+' requests session billing stop');
   check(JSON.parse(end.options.body).reason,code,code+' preserves authoritative end reason');
 }
 const forbidden=controllerHarness(peer);await forbidden.api.start('p','voice','client');
 forbidden.sandbox.oneToOneSfuSettings=async()=>{throw Object.assign(new Error('Denied'),{status:403,code:'session_access_denied'});};await forbidden.run(3000);
 check(forbidden.requests.some(r=>r.url?.endsWith('/sessions/p/end')),false,'authorization denial never requests session end');

 const deadline=controllerHarness({...peer,delivery:{...peer.delivery,ends_at:Math.floor(Date.now()/1000)+5}});await deadline.api.start('p','voice','client');
 const deadlineTimer=[...deadline.pending.values()].find(t=>t.ms>0&&t.ms<=5000&&t.ms!==3000);assert(deadlineTimer);await deadline.run(deadlineTimer.ms);
 check(deadline.api.isActive(),false,'reserved duration deadline stops media without websocket event');
 const permission=controllerHarness(peer);permission.previous.start=async()=>false;await permission.api.start('p','video','expert');
 check(permission.api.isActive(),false,'permission failure clears controller');
 check([...permission.pending.values()].filter(t=>t.ms===3000||t.ms===10000||t.ms===30000).length,0,'permission failure cancels controller timers');

}
async function requestContracts(){
 const timer=timers(),requests=[];let delivery=peer.delivery;
 const sandbox={...timer,token:()=> 'synthetic-token',AbortController,URL,apiBase:()=> 'https://api.example.test',getRuntimeConfig:async()=>({rtc:{one_to_one:{sfu_url:'https://media.example.test'}}}),fetch:async(url,options)=>{requests.push({url,options});return{ok:true,json:async()=>({success:true,delivery:{managed:true,...delivery,ice_servers:[{urls:['turn:must-not-leak','stun:allowed.example']}]}})};}};
 vm.createContext(sandbox);vm.runInContext(slice(adapter,'  async function oneToOneSfuSettings(','  function callStatus('),sandbox);
 delivery=waiting.delivery;
 const originalFetch=sandbox.fetch;
 sandbox.fetch=async(url,options)=>{requests.push({url,options});return{ok:true,json:async()=>({success:true,delivery:{managed:true,...delivery,ice_servers:[]}})};};
 const waitResult=await sandbox.oneToOneSfuSettings('p');
 check(waitResult.delivery.transport,'waiting','waiting accepts no ICE servers before bilateral capability');
 delivery=peer.delivery;sandbox.fetch=originalFetch;
 const result=await sandbox.oneToOneSfuSettings('p');
 check(requests.at(-1).url.endsWith('/delivery/prepare'),true,'new client explicitly prepares capability');
 check(JSON.parse(requests.at(-1).options.body).capability,'direct-v1','capability version sent');
 check(Array.from(result.iceServers[0].urls),['stun:allowed.example'],'TURN never enters direct peer configuration');
 await sandbox.oneToOneSfuSettings('p','read');check(requests.at(-1).url.endsWith('/delivery?capability=direct-v1'),true,'poll preserves capability opt-in');
 delivery=sfu.delivery;const fallback=await sandbox.oneToOneSfuSettings('p','fallback',{expected_generation:2,reason:'timeout'});
 check(fallback.enabled,true,'authoritative fallback uses SFU');
 check(JSON.parse(requests.at(-1).options.body).expected_generation,2,'fallback request is generation-bound');
}
async function adminContracts(){
 const writes=[],status={},sandbox={window:{},esc:v=>String(v),document:{getElementById:id=>id==='rtc_sfu_url'?{value:'https://media.example.test/'}:status},adminApi:async(route,options)=>writes.push({route,options})};
 vm.createContext(sandbox);
 vm.runInContext(slice(html,'  function renderRtcCard(settings){','  async function ensureRtcSettingsCard()'),sandbox);
 const card=sandbox.renderRtcCard({rtc_one_to_one_sfu_enabled:'1'});
 check(card.includes('compatible new private calls try a direct connection first'),true,'admin describes negotiated direct-first delivery');
 check(card.includes('id="rtc_one_to_one_sfu_enabled"'),false,'admin does not expose ineffective rollout toggle');
 vm.runInContext(slice(html,'  window.obSaveOneToOneSfuSettings = async function(){','  var oldLoad = window.loadAdminSettings;'),sandbox);
 await sandbox.window.obSaveOneToOneSfuSettings();
 check(Object.keys(writes[0].options.body).sort(),['group_sessions_sfu_url','rtc_sfu_url'],'save changes only shared URL, never ignored mode settings');
}
(async()=>{await peerContracts();await controllerContracts();await requestContracts();await adminContracts();console.log(JSON.stringify({passed:true,assertions,networkRequests:0,cloudMachines:0,hostedCalls:0}));})().catch(error=>{console.error(error);process.exitCode=1;});
