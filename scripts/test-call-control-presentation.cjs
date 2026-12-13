'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
let assertions=0;
const eq=(a,b,label)=>{assert.deepEqual(a,b,label);assertions++;};
function node(){
  const attrs={},style={},dataset={};let text='',html='',writes=0;
  return {attrs,style,dataset, get writes(){return writes;}, get textContent(){return text;},set textContent(v){text=v;writes++;},
    get innerHTML(){return html;},set innerHTML(v){html=v;writes++;},get title(){return attrs.title;},set title(v){attrs.title=v;writes++;},
    setAttribute(k,v){attrs[k]=String(v);writes++;},getAttribute(k){return attrs[k]??null;},querySelector(s){return s==='svg'&&html.includes('<svg')?{}:null;}};
}
function adapter(source){
  const start=source.indexOf('toggleAudio()'),end=source.indexOf('mediaHealth()',start);
  assert(start>=0&&end>start);
  const statusHelper=(source.slice(start,end).match(/else\s+([$\w]+)\([^;]*?['"]Microphone on\./)||[])[1]||'mediaStatus';
  return vm.runInNewContext('(class Adapter {'+source.slice(start,end)+'})',{
    window:{OB_CALL_MUTE_INTENT:{write(){}}},document:{getElementById:id=>controls[id]},mediaStatus:()=>{},[statusHelper]:()=>{},
  });
}
const controls={'rtc-mute-btn':node(),'rtc-cam-btn':node()};
function instance(K,role='expert',roomType='session'){
  const audio={enabled:true,readyState:'live'},video={enabled:true,readyState:'live'};
  const a=new K();Object.assign(a,{role,roomType,audioMuted:false,videoOff:false,controlEmits:0,localStream:{getAudioTracks:()=>[audio],getVideoTracks:()=>[video]},attachLocal(){},setGroupState(){},emitCallControls(){this.controlEmits++;}});
  return {a,audio,video};
}
function renderFunctions(html){
  const a=html.indexOf('function controlSvg(kind){'),b=html.indexOf('function inferControlKind',a);
  const c=html.indexOf('function renderControl(ctrl){'),d=html.indexOf('function decorateTyping',c);
  const ctx={inferControlKind:ctrl=>ctrl.kind};vm.createContext(ctx);
  vm.runInContext(html.slice(a,b)+'\n'+html.slice(c,d),ctx);return ctx;
}
function inline(html,kind){
  const pattern=kind==='camera'?/onclick="([^"]*var c=window\.OB_RTC\.toggleCamera\(\)[^"]*)"/:/onclick="([^"]*var m=window\.OB_RTC\.toggleMute\(\)[^"]*)"/;
  const match=html.match(pattern);assert(match);return new Function('window',match[1]);
}
function exercise(source,html,label){
  const K=adapter(source),{a,audio,video}=instance(K);
  eq(a.toggleCallMute(),true,label+' first mute');eq(audio.enabled,false,label+' real track disabled');
  eq(controls['rtc-mute-btn'].textContent,'Unmute',label+' visible expert label');
  eq(controls['rtc-mute-btn'].getAttribute('aria-pressed'),'true',label+' expert pressed');
  eq(controls['rtc-mute-btn'].getAttribute('aria-label'),'Unmute microphone',label+' expert action');
  eq(a.toggleCallMute(),false,label+' unmute');eq(audio.enabled,true,label+' real track enabled');
  eq(a.toggleCallCamera(),true,label+' camera off');eq(video.enabled,false,label+' video track disabled');
  eq(controls['rtc-cam-btn'].getAttribute('aria-label'),'Turn camera on',label+' camera action');
  eq(controls['rtc-cam-btn'].getAttribute('aria-pressed'),'true',label+' camera pressed');
  eq(a.toggleCallCamera(),false,label+' camera on');eq(video.enabled,true,label+' video enabled');
  eq(a.controlEmits,4,label+' each native control action publishes current state');
  const client=instance(K,'client'),mute=node(),camera=node();mute.kind='mute';camera.kind='camera';
  const renderer=renderFunctions(html);renderer.renderControl(mute);renderer.renderControl(camera);
  const counts={mute:0,camera:0},api={toggleMute(){counts.mute++;return client.a.toggleCallMute();},toggleCamera(){counts.camera++;return client.a.toggleCallCamera();}};
  const expertWrites=controls['rtc-mute-btn'].writes+controls['rtc-cam-btn'].writes;
  inline(html,'mute').call(mute,{OB_RTC:api});inline(html,'camera').call(camera,{OB_RTC:api});
  eq(counts,{mute:1,camera:1},label+' exactly one call per native handler');
  eq([client.audio.enabled,client.video.enabled],[false,false],label+' client tracks off');
  eq([mute.getAttribute('aria-pressed'),camera.getAttribute('aria-pressed')],['true','true'],label+' client pressed');
  eq([mute.title,camera.title],['Unmute microphone','Turn camera on'],label+' client action titles');
  eq(controls['rtc-mute-btn'].writes+controls['rtc-cam-btn'].writes,expertWrites,label+' client never mutates hidden expert controls');
  const oldWrites=mute.writes+camera.writes;
  for(let i=0;i<20;i++){renderer.renderControl(mute);renderer.renderControl(camera);}
  eq(mute.writes+camera.writes,oldWrites,label+' rerenders idempotent');
  eq([mute.getAttribute('aria-label'),camera.getAttribute('aria-label')],['Unmute microphone','Turn camera on'],label+' labels never reset');
  // Real renderer rebuilding missing SVG must retain the current pressed state.
  mute.innerHTML='';camera.innerHTML='';renderer.renderControl(mute);renderer.renderControl(camera);
  eq([mute.getAttribute('aria-label'),camera.getAttribute('aria-label')],['Unmute microphone','Turn camera on'],label+' SVG rebuild respects state');
  eq(mute.innerHTML.includes('ob-control-off-mark'),true,label+' stable slash mark present');
  inline(html,'mute').call(mute,{OB_RTC:api});inline(html,'camera').call(camera,{OB_RTC:api});
  eq([client.audio.enabled,client.video.enabled],[true,true],label+' second client click reenables once');
  eq([mute.title,camera.title],['Mute microphone','Turn camera off'],label+' actions reset correctly');
  const group=instance(K,'expert','group'),groupBefore=controls['rtc-mute-btn'].writes+controls['rtc-cam-btn'].writes;
  group.a.toggleAudio();group.a.toggleVideo();
  eq(controls['rtc-mute-btn'].writes+controls['rtc-cam-btn'].writes,groupBefore,label+' group controls untouched');
  const missing=instance(K);missing.a.localStream=null;
  eq(missing.a.toggleCallMute(),false,label+' no stream does not pretend to mute');
  eq(missing.a.toggleCallCamera(),false,label+' no stream does not pretend to disable camera');
}

const root=path.resolve(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const bundle=fs.readFileSync(path.join(root,'assets/sfu-client.js'),'utf8');
exercise(bundle,html,'installed bundle');
eq((html.match(/<button type="button" class="(?:v-ctrl default|vid-ctrl)" aria-label="(?:Mute microphone|Turn camera off)"/g)||[]).length,2,'native video keyboard operable controls; voice uses its shared presentation owner');
eq(html.includes('[aria-pressed="true"] .ob-control-off-mark { display:block; }'),true,'muted visual follows pressed state');
console.log(JSON.stringify({passed:true,assertions,actualInstalledBundle:true,nativeAudibilityVerified:false}));

async function verifySuccessiveCallControls(){
  const mic=node(),cam=node();
  function muted(){for(const el of [mic,cam]){el.setAttribute('aria-pressed','true');el.style.opacity=0.4;}mic.title='Unmute microphone';cam.title='Turn camera on';}
  let active=false,sid='first',ownerCurrent=true,starts=0,cleanups=0;
  const rtc={isActive:()=>active,getSid:()=>sid,getChannel:()=>'voice',cleanup(){active=false;cleanups++;},start(id){starts++;sid=id;active=true;return true;}};
  const doc={querySelectorAll:selector=>selector.includes('toggleMute')?[mic]:selector.includes('toggleCamera')?[cam]:[],getElementById:id=>id==='rtc-mute-btn'?mic:id==='rtc-cam-btn'?cam:null};
  const context={window:{OB_RTC:rtc,OB_CALL_MUTE_INTENT:{read:()=>false}},document:doc,Promise,console,settleClientScheduledPreflight(){},clientRtcMediaOwnerCurrent:()=>ownerCurrent,clientRtcMediaStart:{generation:0,key:'',promise:null},clearClientRtcMediaStart(){context.clientRtcMediaStart.promise=null;}};
  vm.createContext(context);
  const begin=html.indexOf('  function startClientRtcMedia(sessionId,channel){'),end=html.indexOf('  if(window.OB_CLIENT_CONTEXT)window.OB_CLIENT_CONTEXT.register',begin);
  assert(begin>=0&&end>begin);vm.runInContext(html.slice(begin,end),context);
  muted();await context.startClientRtcMedia('second','voice');
  eq([starts,mic.getAttribute('aria-pressed'),cam.getAttribute('aria-pressed'),mic.title,cam.title],[1,'false','false','Mute microphone','Turn camera off'],'new session clears previous controls');
  muted();await context.startClientRtcMedia('second','voice');
  eq([starts,mic.getAttribute('aria-pressed'),cam.getAttribute('aria-pressed')],[1,'true','true'],'same active session retains mute and camera state');
  ownerCurrent=false;await context.startClientRtcMedia('third','voice');
  eq([starts,cleanups,mic.getAttribute('aria-pressed')],[1,0,'true'],'stale identity cannot reset live controls');
  ownerCurrent=true;await context.startClientRtcMedia('third','voice');
  eq([starts,cleanups,mic.getAttribute('aria-pressed')],[2,1,'false'],'owned switch cleans up then initializes new controls');
  const eBegin=html.indexOf('  function resetExpertLivePanelForActiveSession(){'),eEnd=html.indexOf('  function showExpertEndedNotice',eBegin);
  assert(eBegin>=0&&eEnd>eBegin);vm.runInContext(html.slice(eBegin,eEnd),context);
  muted();mic.textContent='Unmute';cam.textContent='Camera On';context.resetExpertLivePanelForActiveSession();
  eq([mic.textContent,cam.textContent,mic.getAttribute('aria-pressed')],['Unmute','Camera On','true'],'frequent expert live render retains state');
  active=false;context.resetExpertLivePanelForActiveSession();
  eq([mic.textContent,cam.textContent,mic.getAttribute('aria-pressed'),cam.getAttribute('aria-pressed')],['Mute','Camera Off','false','false'],'ended expert adapter resets before next call');
  console.log(JSON.stringify({passed:true,successiveSessionAssertions:6,hostedCalls:0}));
}
verifySuccessiveCallControls().catch(error=>{console.error(error);process.exitCode=1;});
