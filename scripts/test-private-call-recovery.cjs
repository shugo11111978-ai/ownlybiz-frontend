'use strict';
// Source-level lifecycle regressions. Synthetic in-memory boundaries; no browser/network/cloud.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
let assertions=0;
function check(actual,expected,message){assert.deepEqual(actual,expected,message);assertions++;}
function between(source,start,end){const a=source.indexOf(start),b=source.indexOf(end,a);assert(a>=0&&b>a);return source.slice(a,b);}
const flush=()=>new Promise(setImmediate);
function canonicalExpertOpener(){
 const session={id:'session-a',channel:'video',status:'active',started_at:123};
 const calls=[];
 const runtime={rtcSessionId:'session-a',focusedRoomId:'session-a',roomsById:{'session-a':{session}},focusRoom(sid){this.focusedRoomId=sid;},setRtcSession(sid){this.rtcSessionId=sid;}};
 const sandbox={window:{},expertRealtime:runtime,location:{pathname:'/dash/expert/live-session',search:'?session=session-a'},history:{replaceState(){}},document:{querySelector:()=>({})},toastMsg(){throw Error('unexpected ownership rejection');},prepareExpertMessagePanel(){},renderFocusedExpertRoom(){},dbNav(){calls.push('render');},canonicalConnectExpertWs(){},syncExpertSession:async()=>{calls.push('canonical');return session;},startExpertSessionPollerSafe(){},bindExpertChatControls(){}};
 vm.createContext(sandbox);
 const modern=html.slice(html.indexOf('window._obPreferModernLiveSessionHandlers = true;'));
 vm.runInContext(between(modern,'window.openExpertLivePanel = function','  function startExpertSessionPollerSafe'),sandbox);
 check(sandbox.window.openExpertLivePanel('session-a'),true,'normal modern expert opener keeps synchronous boolean contract');
 return Promise.resolve(sandbox.window.openExpertLivePanel('session-a',{authoritativeOnly:true})).then(result=>{
   check(result,session,'modern expert resume opener resolves canonical session');
   check(runtime.rtcSessionId,'session-a','same media owner retained');
 });
}
async function canonicalClientUi(){
 const events=[],nodes=new Map();
 const session={id:'session-a',channel:'video',status:'active',client_id:'client-a',expert_id:'expert-a',started_at:123,rate_per_min:1,free_minutes:0};
 const sandbox={window:{OB_RATE_POLICY:{first:()=>1},obReduceClientSessionTerminal:()=>false},document:{documentElement:{classList:{remove(){}}},getElementById:id=>nodes.get(id)},clientRecentlyEndedLocal:()=>false,normalizeClientReceiptSession:s=>s,clearClientEndingState(){},channelRate:()=>1,channelFree:()=>0,refreshClientSessionCredential(){},clientReceiptSessionId:s=>s.id,setClientFreeUi(){},myId:()=> 'client-a',setText(){},money:()=>'$1',updateClientTimerDisplays(){},switchView:id=>events.push('view:'+id),phoneGo:id=>events.push('screen:'+id),ensureClientWsJoined(sid,cb){events.push('join');cb?.();},startClientRtcMedia:()=>events.push('media'),startClientTimer:()=>events.push('canonical-timer'),pauseClientTimers:()=>events.push('waiting'),bindClientChatControls(){}};
 vm.createContext(sandbox);vm.runInContext(between(html,'  function applyClientSessionUi(sess){','  var clientSessionSyncPending'),sandbox);
 sandbox.applyClientSessionUi(session);
 check(events.slice(0,4),['view:5','screen:VID','join','media'],'canonical client screen is rendered before media start');
 check(sandbox.window._obClientSessionSnapshot.started_at,123,'restored timer uses canonical billing start');
 check(sandbox.window._obActiveSessId,'session-a','client session UI ownership restored');
 events.length=0;sandbox.window.obReduceClientSessionTerminal=()=>true;sandbox.applyClientSessionUi({...session,status:'ended'});
 check(events,[],'terminal canonical session cannot start hidden media');
 // Run the actual modern client opener, including its authoritative-only failure branch.
 const wait=[];sandbox.tok=()=> 'synthetic';sandbox.isExpertSessionContext=()=>false;sandbox.location={search:''};
 sandbox.ensureClientWsJoined=()=>{};sandbox.startClientPoller=()=>{};sandbox.clientTokenCurrent=()=>true;
 sandbox.syncClientSession=()=>new Promise(resolve=>wait.push(resolve));
 vm.runInContext(between(html,'  window.openClientChat = function(sid, options){','  window.joinActiveBookingSession'),sandbox);
 sandbox.window.obReduceClientSessionTerminal=()=>false;
 const failed=sandbox.window.openClientChat('session-a',{authoritativeOnly:true});wait.shift()(null);await failed;
 check(events,[],'failed canonical restore never applies provisional call UI or starts media');
 const late=sandbox.window.openClientChat('session-a',{authoritativeOnly:true});sandbox.clientTokenCurrent=()=>false;wait.shift()(session);
 check(await late,null,'credential change fences late canonical opener completion');
}
function resumeHarness({role='client',channel='video',owned=false,terminal=false,deferred=false}={}){
 const key='ob_realtime_resume_state_v2',account=role+'-a';
 const credential='header.'+Buffer.from(JSON.stringify({id:account,role})).toString('base64url')+'.signature';
 const data=new Map([['ob_t',credential],['ob_u',JSON.stringify({id:account,role})],[key,JSON.stringify({sid:'session-a',channel,role,principal_key:role+'|'+account,active:true,saved_at:Date.now()})]]);
 const storage={getItem:key=>data.get(key)||null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)};
 let next=0,active=owned,controller=owned?{managed:true,active:true,room_type:'session',sid:'session-a',channel,role,transport:'peer',recovery:'managed'}:null;
 const timers=new Map(),intervals=[],events=new Map(),nodes=new Map(),actions=[];
 function element(id){const el={id,textContent:'',style:{},children:[],querySelector:()=>null,appendChild(child){child.parentNode=el;nodes.set(child.id,child);},removeChild(child){nodes.delete(child.id);}};return el;}
 const body=element('body');
 const document={hidden:false,body,getElementById:id=>nodes.get(id)||null,querySelector:()=>null,createElement(){const el=element('');const button={onclick:null},span={textContent:''};el.querySelector=q=>q==='button'?button:span;return el;},addEventListener:(name,fn)=>events.set(name,fn)};
 const rtc={start(sid,ch,r){actions.push('media');active=true;controller={managed:true,active:true,room_type:'session',sid,channel:ch,role:r,transport:'sfu',recovery:'managed'};return true;},isActive:()=>active,getSid:()=>active?'session-a':'',getChannel:()=>active?channel:'',getRole:()=>role,getRecoveryState:()=>controller,getMediaHealth:()=>({active,required_live:false,age_ms:90000,transport:'peer'}),cleanup(){actions.push('cleanup');active=false;},handleReady(){actions.push('ready');},resumePlayback(){actions.push('play-owned-media');return true;},retryRecovery(sid){actions.push('owned-manual-retry:'+sid);return Promise.resolve(true);}};
 let resolveCanonical;
 const sandbox={window:{OB_RTC:rtc,location:{pathname:'/app'},_obSessionHasEnded:terminal,addEventListener:(name,fn)=>events.set(name,fn),_obEnsureClientWsJoined(){},_obEnsureExpertWsJoined(){}},document,navigator:{},sessionStorage:storage,localStorage:storage,atob:value=>Buffer.from(value,'base64').toString(),setTimeout(fn,ms){const id=++next;timers.set(id,{fn,ms});return id;},clearTimeout:id=>timers.delete(id),setInterval(fn){intervals.push(fn);return intervals.length;},clearInterval(){},console:{log(){},warn(){},error(){}}};
 if(role==='expert')sandbox.window._obExpertRealtime={rtcSessionId:owned?'session-a':'',principalKey:role+'|'+account,setRtcSession(sid){this.rtcSessionId=sid;},checkIdentity(){},whenOpen(){}};
 const canonical=async(sid,options)=>{
   actions.push('canonical');assert(options.authoritativeOnly);
   if(deferred)await new Promise(resolve=>{resolveCanonical=resolve;});
   if(sandbox.window._obSessionHasEnded||storage.getItem('ob_t')!==credential)return null;
   actions.push('ui');sandbox.window._obActiveSessId=sid;sandbox.window._sessId=sid;
   sandbox.window._obClientSessionSnapshot={id:sid,channel,started_at:123};
   if(!active)rtc.start(sid,channel,role);
   return{id:sid,channel,status:'active',started_at:123};
 };
 sandbox.window.openClientChat=canonical;sandbox.window.openExpertLivePanel=canonical;
 vm.createContext(sandbox);
 const source=between(html,'<script id="ownlybiz-production-realtime-resume-v1">','</script>').replace(/^<script[^>]+>/,'');
 vm.runInContext(source,sandbox);
 return{sandbox,rtc,actions,data,events,timers,intervals,nodes,setController(value){controller=value;},resolve(){resolveCanonical?.();},async run(ms){const found=[...timers].find(([,t])=>t.ms===ms);assert(found);timers.delete(found[0]);await found[1].fn();await flush();}};
}
async function resumeContracts(){
 for(const role of ['client','expert'])for(const channel of ['voice','video']){
   const h=resumeHarness({role,channel});await flush();
   check(h.actions.slice(0,3),['canonical','ui','media'],role+' '+channel+' document restore hydrates before media');
   check(h.actions.filter(x=>x==='media').length,1,'document restore starts one media owner');
   check(h.actions.includes('play-owned-media'),true,'visible canonical UI retries owned playback without capture replacement');
   h.events.get('pageshow')();await h.run(250);
   check(h.actions.filter(x=>x==='media').length,1,'pageshow reuses healthy media owner');
   h.intervals[0]();await flush();
   check(h.actions.includes('cleanup'),false,'generic watchdog ignores presentation readiness for managed transport');
 }
 for(const transport of ['waiting','peer','sfu']){
   const h=resumeHarness({owned:true});h.setController({managed:true,active:true,room_type:'session',sid:'session-a',channel:'video',role:'client',transport,recovery:'managed'});await flush();h.intervals[0]();await flush();
   check(h.actions.includes('media')||h.actions.includes('cleanup'),false,transport+' owner survives hydration/watchdog without capture restart');
 }
 const ended=resumeHarness({terminal:true});await flush();check(ended.actions,[],'ended session never restores');
 const race=resumeHarness({deferred:true});await flush();race.sandbox.window._obSessionHasEnded=true;race.resolve();await flush();
 check(race.actions.includes('media'),false,'end during hydration never restarts media');
 const identity=resumeHarness({deferred:true});await flush();identity.data.set('ob_t','different-principal');identity.resolve();await flush();
 check(identity.actions.includes('media'),false,'identity change during hydration never restarts media');
 const manual=resumeHarness({owned:true});await flush();manual.setController({managed:true,active:true,room_type:'session',sid:'session-a',channel:'video',role:'client',transport:'sfu',recovery:'failed'});
 manual.intervals[0]();const card=manual.nodes.get('ob-mobile-reconnect-card');assert(card);card.querySelector('button').onclick();await flush();
 check(manual.actions.includes('owned-manual-retry:session-a'),true,'Reconnect delegates failed managed call to its recovery owner');
 check(manual.actions.includes('cleanup'),false,'manual owned retry avoids generic teardown');
}
function recoveredStatus(){
 const labels={},clears=[];
 const sandbox={window:{_obActiveSessId:'session-a',OB_RTC:{isActive:()=>true,getSid:()=> 'session-a',getRole:()=> 'client'},_obClearSessionConnectionIssue:(...args)=>clears.push(args)},recentlyTerminalSession:()=>false,setText:(id,text)=>labels[id]=text,document:{getElementById:()=>null}};
 vm.createContext(sandbox);vm.runInContext(between(html,'  window.obReportPrivateMediaProgress = function','  window._obHandleSessionConnectionFailure'),sandbox);
 check(sandbox.window.obReportPrivateMediaProgress('other','video','client'),false,'stale session cannot clear current recovery UI');
 check(sandbox.window.obReportPrivateMediaProgress('session-a','video','expert'),false,'wrong role cannot clear recovery UI');
 check(sandbox.window.obReportPrivateMediaProgress('session-a','video','client'),true,'authenticated current media progress clears stale warning');
 check(labels['live-billing-status'],'Connection restored','recovery status does not restart billing readiness');
 check(clears.length,1,'only current owner clears interrupted UI');
 sandbox.window._obSessionHasEnded=true;
 check(sandbox.window.obReportPrivateMediaProgress('session-a','video','client'),false,'late progress cannot reopen ended session status');
}
(async()=>{await canonicalExpertOpener();await canonicalClientUi();await resumeContracts();recoveredStatus();console.log(JSON.stringify({passed:true,assertions,networkRequests:0,cloudMachines:0,hostedCalls:0}));})().catch(error=>{console.error(error);process.exitCode=1;});
