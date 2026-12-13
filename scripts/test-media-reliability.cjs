'use strict';
// Actual source in isolated VM browser doubles. No network, credentials or hosted calls.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),test=require('node:test');
const root=path.resolve(__dirname,'../..');
const html=fs.readFileSync(path.join(root,'frontend/index.html'),'utf8');
const baselineHtml=fs.readFileSync(path.resolve(root,'../../voice-stability-20261026/candidate-r12/frontend/index.html'),'utf8');
const native=fs.readFileSync(path.join(root,'client/ownlybiz-sfu-client.js'),'utf8');
const baselineNative=fs.readFileSync(path.resolve(root,'../../voice-stability-20261026/candidate-r12/client/ownlybiz-sfu-client.js'),'utf8');
const flush=()=>new Promise(setImmediate);
function section(source,a,b){const start=source.indexOf(a),end=source.indexOf(b,start);assert(start>=0&&end>start);return source.slice(start,end);}
function scheduler(){let id=0;const jobs=new Map();return {jobs,setTimeout(fn,ms){jobs.set(++id,{fn,ms});return id;},clearTimeout(id){jobs.delete(id);},setInterval(){return 0;},clearInterval(){},async run(ms){const job=[...jobs].find(([,j])=>j.ms===ms);assert(job,'timer '+ms);jobs.delete(job[0]);await job[1].fn();await flush();},drop(ms){for(const [id,j] of jobs)if(j.ms===ms)jobs.delete(id);}};}
function mediaTrack(kind){return {kind,id:kind,readyState:'live',enabled:true,stop(){this.readyState='ended';},getSettings(){return{};}};}
function mediaStream(tracks){return {getTracks:()=>tracks,getAudioTracks:()=>tracks.filter(t=>t.kind==='audio'),getVideoTracks:()=>tracks.filter(t=>t.kind==='video')};}
async function peer(source=html,channel='voice'){
 const clock=scheduler(),pcs=[],messages=[],failures=[],nodes=new Map();
 function el(){return {style:{},dataset:{},setAttribute(){},removeAttribute(){},play:()=>Promise.resolve(),pause(){},load(){}};}
 const document={getElementById:id=>nodes.get(id)||null,createElement:el,addEventListener(){},removeEventListener(){},body:{appendChild(e){nodes.set(e.id,e);e.parentNode={removeChild(){nodes.delete(e.id);}};}}};
 const local=mediaStream((channel==='video'?['audio','video']:['audio']).map(mediaTrack));
 class PC{constructor(){this.connectionState='connected';this.iceConnectionState='connected';this.signalingState='stable';this.receivers=[];this.rows=[{id:'audio',ssrc:1,type:'inbound-rtp',mediaType:'audio',packetsReceived:1}];pcs.push(this);}addTrack(t){return{track:t};}getSenders(){return [];}getReceivers(){return this.receivers;}async getStats(){return this.read?this.read():new Map(this.rows.map((r,i)=>[i,{...r}]));}async setRemoteDescription(d){this.remoteDescription=d;this.signalingState='have-remote-offer';}async createAnswer(){return{type:'answer',sdp:'answer'};}async setLocalDescription(d){this.localDescription=d;this.signalingState='stable';}async addIceCandidate(){}close(){this.connectionState='closed';this.signalingState='closed';}}
 const ws={readyState:1,send:x=>messages.push(JSON.parse(x))},storage={getItem:()=> 'synthetic'};
 const box={...clock,document,RTCPeerConnection:PC,WebSocket:{OPEN:1},CustomEvent:class{constructor(type,x){this.type=type;this.detail=x.detail;}},navigator:{mediaDevices:{getUserMedia:async()=>local}},sessionStorage:storage,localStorage:storage,console:{log(){},error(){}},fetch(){throw Error('network forbidden');}};
 box.window={OB_CALL_MUTE_INTENT:{begin:()=>false,write(){}},_expertWs:ws,_obClientWs:ws,location:{pathname:'/'},dispatchEvent(){},__OB_TEST_HOOKS__:true};
 vm.createContext(box);vm.runInContext(section(source,'window.OB_RTC = (function(){','</script>'),box);
 const api=box.window.OB_RTC;
 await api.start('call',channel,'expert',{direct:true,generation:2,iceServers:[{urls:'stun:example.test'}],onFailure:r=>failures.push(r)});
 const pc=pcs[0];if(channel==='video')pc.rows.push({id:'video',ssrc:2,type:'inbound-rtp',kind:'video',bytesReceived:10});
 async function incoming(){await api.handleOffer('offer',undefined,undefined,'1234567890abcdef');const remote=mediaStream((channel==='video'?['audio','video']:['audio']).map(mediaTrack));pc.receivers=remote.getTracks().map(track=>({track}));for(const track of remote.getTracks())pc.ontrack({track,streams:[remote]});await flush();}
 return{...clock,box,api,pc,messages,failures,incoming};
}
test('baseline falsely falls back at 12s for connected late media; candidate preserves progressing packets without billing shortcut',async()=>{
 const old=await peer(baselineHtml);await old.incoming();await old.run(12000);assert.equal(old.failures.length,1);old.api.cleanup();
 const h=await peer();await h.incoming();h.drop(3500); // Hold the independent billing window pending.
 await h.run(12000);assert.equal(h.failures.length,0);h.pc.rows[0].packetsReceived=3;
 await h.run(3000);assert.equal(h.failures.length,0);assert.equal(h.messages.some(x=>x.type==='rtc_connected'),false);
 assert.equal([...h.jobs.values()].some(j=>j.ms===3500),false,'hard fallback cancelled only after real progress');h.api.cleanup();
});
test('missing media falls back at 12s; connected stalled or hung stats falls back by 15.5s',async()=>{
 const missing=await peer();await missing.run(12000);assert.equal(missing.failures.length,1);missing.api.cleanup();
 for(const hang of [false,true]){const h=await peer();await h.incoming();h.drop(3500);if(hang)h.pc.read=()=>new Promise(()=>{});await h.run(12000);await h.run(3000);await h.run(3500);assert.equal(h.failures.length,1);h.api.cleanup();}
});
test('independent billing/heartbeat baselines accept Safari packets/mediaType, reject missing or replaced counters',async()=>{
 const h=await peer();await h.incoming();h.drop(3500);
 await h.api.getInboundMediaProgress(false);await h.api.getInboundMediaProgress(true);
 h.pc.rows[0].packetsReceived=2;assert.equal((await h.api.getInboundMediaProgress(false)).progressing,true);assert.equal((await h.api.getInboundMediaProgress(true)).progressing,true);
 h.pc.rows[0].ssrc=2;h.pc.rows[0].packetsReceived=100;assert.equal((await h.api.getInboundMediaProgress(false)).progressing,false);
 delete h.pc.rows[0].packetsReceived;assert.equal((await h.api.getInboundMediaProgress(false)).required_missing,true);h.api.cleanup();
});
test('video needs both expected kinds and counter resets re-seed; unconnected setup retains 12s bound',async()=>{
 const h=await peer(html,'video');await h.incoming();h.drop(3500);await h.api.getInboundMediaProgress();
 h.pc.rows[0].packetsReceived=2;assert.equal((await h.api.getInboundMediaProgress()).progressing,false);
 h.pc.rows[0].packetsReceived=3;h.pc.rows[1].bytesReceived=20;assert.equal((await h.api.getInboundMediaProgress()).progressing,true);
 h.pc.rows[0].packetsReceived=1;h.pc.rows[1].bytesReceived=1;assert.equal((await h.api.getInboundMediaProgress()).progressing,false);
 h.pc.rows[0].packetsReceived=2;h.pc.rows[1].bytesReceived=2;assert.equal((await h.api.getInboundMediaProgress()).progressing,true);h.api.cleanup();
 const unconnected=await peer();unconnected.pc.connectionState='connecting';unconnected.pc.iceConnectionState='checking';await unconnected.run(12000);assert.equal(unconnected.failures.length,1);unconnected.api.cleanup();
});
test('second startup stats read cannot outrun the independent hard deadline',async()=>{
 const h=await peer();await h.incoming();h.drop(3500);await h.run(12000);h.pc.read=()=>new Promise(()=>{});
 const job=[...h.jobs].find(([,job])=>job.ms===3000);assert(job);h.jobs.delete(job[0]);void job[1].fn();await flush();
 await h.run(3500);assert.equal(h.failures.length,1);h.api.cleanup();
});
test('intentional mute requires current peer progress, never bills; ICE restart invalidates proof and pending stats',async()=>{
 const h=await peer();await h.incoming();h.drop(3500);
 const mute=value=>h.api.handleMediaState({session_id:'call',transport:'peer',transport_generation:2,media_state:{microphone_enabled:!value,camera_enabled:false}});
 mute(true);assert.equal((await h.api.getInboundMediaProgress()).intentional_pause,false);
 mute(false);await h.api.getInboundMediaProgress();h.pc.rows[0].packetsReceived=2;assert.equal((await h.api.getInboundMediaProgress()).progressing,true);
 mute(true);assert.equal((await h.api.getInboundMediaProgress()).intentional_pause,true);assert.equal(h.messages.some(x=>x.type==='rtc_connected'),false);
 mute(false);let resolve;h.pc.read=()=>new Promise(done=>{resolve=done;});const pending=h.api.getInboundMediaProgress();
 h.pc.connectionState='disconnected';h.pc.iceConnectionState='disconnected';h.pc.onconnectionstatechange();
 h.pc.connectionState='connected';h.pc.iceConnectionState='connected';resolve(new Map([['a',{id:'audio',ssrc:1,type:'inbound-rtp',mediaType:'audio',packetsReceived:99}]]));
 assert.equal((await pending).progressing,false);mute(true);assert.equal((await h.api.getInboundMediaProgress()).intentional_pause,false);h.api.cleanup();
});
test('pending startup stats cannot affect a cleaned-up call',async()=>{
 const h=await peer();await h.incoming();h.drop(3500);let done;h.pc.read=()=>new Promise(resolve=>{done=resolve;});await h.run(12000);h.api.cleanup();done(new Map());await flush();assert.equal(h.failures.length,0);assert.equal(h.api.isActive(),false);
});
function recovery(source=html,nativeSource=native){
 let now=1000,identity=1;const nodes=new Map(),listeners=new Map(),clock=scheduler();
 function el(){return{hidden:false,dataset:{},style:{},setAttribute(){},appendChild(){},textContent:''};}
 const doc={readyState:'loading',hidden:false,addEventListener(){},querySelectorAll:()=>[],getElementById:id=>nodes.get(id)||null,createElement:el,body:{appendChild(e){nodes.set(e.id,e);}}};
 const health={transport_connected:true,voice_connected:true,inbound_progressing:false,inbound_progress_started_at:0,required_live:false};
 const rtc={isActive:()=>true,getSid:()=> 'call',getChannel:()=> 'voice',getRole:()=> 'client',getMediaHealth:()=>health};
 const box={...clock,Date:class extends Date{static now(){return now;}},document:doc,navigator:{},recentlyTerminalSession:()=>false,endedPayload:()=>false,setText(){},role:()=> 'client'};
 box.window=box;box.OB_RTC=rtc;box._obActiveSessId='call';box.OB_CLIENT_CONTEXT={capture:()=>({identity}),isCurrent:x=>x.identity===identity};box.addEventListener=(name,fn)=>listeners.set(name,fn);
 vm.createContext(box);vm.runInContext(fs.readFileSync(path.join(root,'frontend/assets/call-experience.js'),'utf8'),box);
 vm.runInContext(section(source,'  var membershipConnectionWarnings=Object.create(null);','  var expertPrivateOperations'),box);
 vm.runInContext(section(source,'  window.obReportPrivateMediaProgress = function','  window._obHandleSessionConnectionFailure'),box);
 box._obShowSessionConnectionIssue=()=>box.OB_CALL_EXPERIENCE.connection('call','recovering','media');
 let observation;
 box.OB_MEDIA_OBSERVATION={create:options=>{observation=options;return{stop(){}};}};
 const owner={roomType:'session',roomId:'call',role:'client',channel:'voice',recvTransport:{getStats(){}},signal:{},signalGeneration:1,closed:false,callOwnerCurrent:()=>true,maybeMarkCallConnected(){},emitCallControls(){}};
 box.activeCallSession=owner;
 const actual=vm.runInContext('({'+section(nativeSource,'    startAudioObservation() {','    hasCurrentResumedAudioConsumer()')+'})',box);
 actual.startAudioObservation.call(owner);
 return{box,health,owner,warn(actor='peer',reason='participant_media_reconnect_grace',type='participant_reconnecting'){box.showSessionConnectionStatus({session_id:'call',type,reason,user_id:actor},'client');},confirm(actor='peer'){return box.clearMembershipConnectionStatus('call','client',actor);},updated(){observation.updated();},state:()=>box.OB_CALL_EXPERIENCE.getConnectionState('call'),setTime:t=>{now=t;},changeIdentity(){identity++;}};
}
test('actual SFU observation reconciles confirmed warnings; frozen baseline leaves server warning stuck',()=>{
 const old=recovery(baselineHtml,baselineNative);old.warn();old.confirm();old.health.required_live=true;old.health.inbound_progressing=true;old.updated();assert.equal(old.state(),'recovering');
 const h=recovery();h.warn();h.health.inbound_progressing=true;h.health.inbound_progress_started_at=1500;h.updated();assert.equal(h.state(),'recovering','media alone cannot confirm membership');
 h.confirm('wrong');h.updated();assert.equal(h.state(),'recovering');h.health.inbound_progress_started_at=999;h.confirm();
 h.health.inbound_progress_started_at=999;h.updated();assert.equal(h.state(),'recovering','progress interval starting before ACK cannot clear');
 h.health.inbound_progress_started_at=1001;h.updated();assert.equal(h.state(),'');
});
test('stalled cumulative stats, unclassified warning, stale owner and old identity never clear recovery',()=>{
 for(const condition of ['stalled','unknown','owner','identity']){const h=recovery();h.warn('peer',condition==='unknown'?'unclassified':'participant_media_reconnect_grace');if(condition!=='unknown')h.confirm();h.health.inbound_progress_started_at=1001;h.health.inbound_progressing=condition!=='stalled';if(condition==='owner')h.owner.recvTransport={};if(condition==='identity')h.changeIdentity();h.updated();assert.equal(h.state(),'recovering',condition);}
 const h=recovery();h.warn();h.changeIdentity();assert.equal(h.confirm(),false,'old warning cannot be reauthorized with new identity');
});
test('overlapping media warnings cannot erase unresolved membership or a second actor',()=>{
 const h=recovery();h.warn('peer');h.warn('','rtc_initial_connection_timeout','session_connection_waiting');
 Object.assign(h.health,{inbound_progressing:true,inbound_progress_started_at:1001});h.updated();assert.equal(h.state(),'recovering');
 h.warn('local');h.confirm('peer');h.updated();assert.equal(h.state(),'recovering','second actor still absent');
 h.confirm('local');h.health.inbound_progress_started_at=1001;h.updated();assert.equal(h.state(),'');
});
test('quiet/local-muted media with post-confirmation packet progress clears both warning sources',()=>{
 const h=recovery();h.warn();h.confirm();Object.assign(h.health,{inbound_progressing:true,inbound_progress_started_at:1001,required_live:false,voice_connected:true});h.updated();assert.equal(h.state(),'');
});
test('observation reports both sample boundaries so pre-confirmation traffic cannot count as post-confirmation progress',async()=>{
 const clock=scheduler();let now=10,packets=1;const box={...clock,Date:class extends Date{static now(){return now;}},document:{hidden:false,addEventListener(){},removeEventListener(){}}};box.window=box;
 vm.runInNewContext(fs.readFileSync(path.join(root,'frontend/assets/media-observation.js'),'utf8'),box);
 const observer=box.OB_MEDIA_OBSERVATION.create({identity:{},current:()=>true,read:async()=>new Map([['a',{id:'a',ssrc:1,type:'inbound-rtp',mediaType:'audio',packetsReceived:packets}]])});
 await clock.run(500);now=20;packets=2;await clock.run(500);assert.equal(observer.snapshot().progressStartedAt,10);assert.equal(observer.snapshot().sampleStartedAt,20);assert.equal(observer.snapshot().progressing,true);
 now=30;await clock.run(500);assert.equal(observer.snapshot().progressing,false);observer.stop();
});
