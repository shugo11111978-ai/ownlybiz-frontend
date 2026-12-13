import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.OWNLYBIZ_PLAYWRIGHT_PATH||'playwright');
const source=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const code=source.match(/<script id="ownlybiz-group-session-feature-20260528">([\s\S]*?)<\/script>/)[1];
const directory=process.env.GROUP_UI_ARTIFACTS||path.resolve('qa-artifacts/group-recording-ui');fs.mkdirSync(directory,{recursive:true});
const browser=await chromium.launch({headless:true,...(process.env.OWNLYBIZ_CHROME_PATH?{executablePath:process.env.OWNLYBIZ_CHROME_PATH}:{})});
const checks=[],errors=[];const recordCheck=checks.push.bind(checks);checks.push=value=>{console.log('PASS: '+value);return recordCheck(value);};let externalRequests=0;
const context=await browser.newContext({viewport:{width:1200,height:1000}});
await context.route('**/*',route=>{if(!route.request().url().startsWith('https://fixture.invalid/'))externalRequests++;return route.fulfill({status:200,contentType:'text/html',body:`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>
:root{--text:#f6f1e9;--text-mid:#bcb4aa;--line:#494038;--font-head:Arial;--font-body:Arial}
body{margin:0;background:#171310;color:#f6f1e9;font:16px Arial}button,input{font:inherit}
#view-3{isolation:isolate;overflow:hidden;height:100vh}.dashboard-layout{display:flex;height:100%}
.db-main{flex:1;overflow-y:auto;display:flex;flex-direction:column;height:100%;min-height:0}
.db-topbar{position:sticky;top:0;z-index:10;flex-shrink:0;height:72px;background:#241a15}
.db-content{padding:32px}
@media(max-width:900px){.db-topbar{height:64px}.db-content{padding:16px}}
</style><div id="view-3"><div class="dashboard-layout"><nav class="db-nav"></nav><main class="db-main"><div class="db-topbar">Group Sessions</div><div id="db-panel-overview"></div></main></div></div><div id="client-groups-list"></div>`});});
const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
async function fixture(role='client'){
  await page.goto('https://fixture.invalid'+(role==='expert'?'/dash/expert/group-sessions':'/group/room-rec'));
  await page.evaluate(({code,role})=>{
    localStorage.clear();sessionStorage.clear();if(role!=='guest'){localStorage.setItem('ob_t',role+'-token');localStorage.setItem('ob_u',JSON.stringify({id:role+'-1',role,name:'QA Person'}));}
    const qa=window.__qa={role,requests:[],timers:[],hooks:{},allowConfirm:true};
    window.__OB_TEST_HOOKS__={};window.setInterval=fn=>{qa.timers.push(fn);return qa.timers.length;};window.toast=message=>{qa.toast=message;};window.confirm=()=>qa.allowConfirm;window.dbNav=()=>true;window.OWNLYBIZ_API_URL='https://fixture.invalid';
    window.OB_CLIENT_CONTEXT={capture:()=>({token:localStorage.getItem('ob_t')}),isCurrent:c=>c.token===localStorage.getItem('ob_t'),register:(name,hooks)=>qa.hooks[name]=hooks};
    qa.policy={version:2,notice:'This session records shared audio, video and screen content. The expert can grant eligible clients private replay access.',retention_days:2};
    qa.info={enabled:true,status:'not_started',recording_id:null,notice_version:2,consent_required:true,viewer_consented:false,shared_with_viewer:false,can_play:false};
    qa.recording={id:'rec-1',room_id:'room-rec',title:'Recorded workshop',status:'ready',created_at:1790542800,expires_at:1793134800,shared_registration_ids:['reg-1']};
    qa.room={id:'room-rec',title:'Recorded workshop',status:'live',format:'workshop',recording_enabled:true,recording:qa.info,capacity_limit:5,ticket_price:0,registration_mode:'open',available_seats:4,viewer_registration:role==='client'?{id:'reg-1',status:'confirmed'}:null,registrations:[{id:'reg-1',client_name:'Client One',status:'confirmed'}]};
    qa.status={entitlement:{enabled:1,capacity_limit:5},capabilities:{recording:true,recording_policy:qa.policy,formats:['workshop','interactive']},rooms:[qa.room]};
    window.fetch=async(url,opts={})=>{
      const pathname=new URL(url).pathname,method=opts.method||'GET',body=opts.body?JSON.parse(opts.body):null;qa.requests.push({path:pathname,method,body});let status=200,data={};
      if(pathname==='/api/group-sessions/me/status')data=qa.status;
      else if(pathname==='/api/group-sessions/me/drafts')data={drafts:[]};
      else if(pathname==='/api/group-sessions/rooms/room-rec'||pathname==='/api/group-sessions/public/rooms/room-rec')data={room:{...qa.room,recording:{...qa.info}}};
      else if(pathname==='/api/group-recordings/capabilities')data={capabilities:{enabled:true,policy:qa.policy}};
      else if(pathname==='/api/group-recordings/rooms/room-rec/consent'){
        if(qa.deferConsent)await new Promise(resolve=>qa.resolveConsent=resolve);
        if(qa.rejectConsent){status=409;data={error:'Recording notice changed'};}else{qa.info.viewer_consented=true;data={recording:{...qa.info}};}
      }else if(pathname==='/api/group-recordings/rooms/room-rec/start'){qa.info={...qa.info,status:'capturing',recording_id:'rec-1'};qa.room.recording=qa.info;data={recording:{...qa.info}};}
      else if(pathname==='/api/group-recordings/rooms/room-rec/stop'){qa.info.status='processing';data={recording:{...qa.info}};}
      else if(pathname==='/api/group-recordings/me')data={recordings:[qa.recording],storage_used_bytes:104857600,limits:{expert_storage_bytes:10737418240,max_duration_seconds:7200}};
      else if(pathname==='/api/group-recordings/rec-1'&&method==='GET')data={recording:qa.recording,registrations:[{id:'reg-1',client_name:'Client One',status:'confirmed'},{id:'reg-2',client_name:'Client Two',status:'confirmed'}]};
      else if(pathname==='/api/group-recordings/rec-1/share'){qa.recording.shared_registration_ids=body.registration_ids;data={queued:body.notify?body.registration_ids.length:0,recording:qa.recording};}
      else if(pathname==='/api/group-recordings/rec-1/playback'){
        if(qa.deferPlayback)await new Promise(resolve=>qa.resolvePlayback=resolve);
        if(qa.rejectPlayback){status=403;data={error:'Replay access is unavailable'};}else data={url:'https://fixture.invalid/private/replay.mp4?signature=owned-test-'+(qa.playbackSequence=(qa.playbackSequence||0)+1),expires_at:Math.floor(Date.now()/1000)+120};
      }else if(pathname==='/api/group-recordings/rec-1/download'){
        if(qa.deferDownload)await new Promise(resolve=>qa.resolveDownload=resolve);
        if(qa.rejectDownload){status=403;data={error:'Recording download access is unavailable'};}else data={url:'https://fixture.invalid/private/download.mp4?signature=owned-test',expires_at:Math.floor(Date.now()/1000)+60,filename:'ownlybiz-group-session-rec-1.mp4'};
      }else if(pathname==='/api/group-recordings/rec-1'&&method==='DELETE'){qa.recording.status='deleting';data={recording:qa.recording};}
      else if(pathname==='/api/group-sessions/me/registrations')data={registrations:[{id:'reg-1',status:'confirmed',room:qa.room}]};
      return {ok:status===200,status,json:async()=>JSON.parse(JSON.stringify({success:status===200,...data}))};
    };
    (0,eval)(code);
  },{code,role});
  if(role==='expert'){await page.evaluate(()=>obGroupLoadStatus(true));await page.getByRole('button',{name:'Open session',exact:true}).waitFor();}
  else await page.getByRole('heading',{name:'Recorded workshop',exact:true}).waitFor();
}
async function replayMediaModel(){
  await page.evaluate(()=>{
    // Control browser media events without waiting two minutes or relying on a
    // remote video fixture. The application still creates a real video element
    // and binds its own event handlers and authenticated fetch requests.
    const baseNow=Date.now;__qa.elapsed=0;Date.now=()=>baseNow()+__qa.elapsed;
    const model=video=>video.__mediaModel||(video.__mediaModel={src:'',time:0,paused:true,ready:2,duration:1800,loads:0});
    Object.defineProperties(HTMLMediaElement.prototype,{
      src:{configurable:true,get(){return model(this).src;},set(value){model(this).src=value;}},
      currentTime:{configurable:true,get(){return model(this).time;},set(value){model(this).time=value;}},
      paused:{configurable:true,get(){return model(this).paused;}},
      readyState:{configurable:true,get(){return model(this).ready;}},
      duration:{configurable:true,get(){return model(this).duration;}},
      seeking:{configurable:true,get(){return false;}},
      error:{configurable:true,get(){return null;}}
    });
    HTMLMediaElement.prototype.pause=function(){model(this).paused=true;};
    HTMLMediaElement.prototype.play=function(){model(this).paused=false;return Promise.resolve();};
    HTMLMediaElement.prototype.load=function(){model(this).loads++;if(__qa.noMediaLoad)return;queueMicrotask(()=>{this.dispatchEvent(new Event('loadedmetadata'));this.dispatchEvent(new Event('canplay'));});};
    const remove=Element.prototype.removeAttribute;HTMLMediaElement.prototype.removeAttribute=function(name){if(name==='src')model(this).src='';return remove.call(this,name);};
  });
}
try{
  await fixture('guest');
  await page.getByText('This session records shared audio, video and screen content. The expert can grant eligible clients private replay access.',{exact:true}).waitFor();
  assert.equal(await page.locator('#ob-group-recording-consent').count(),0);assert.equal(await page.getByRole('button',{name:'Sign In',exact:true}).count(),1);
  checks.push('Guests see the authoritative recording disclosure before registration without gaining consent or playback access.');

  await fixture();await page.locator('#ob-group-recording-consent:not([disabled])').waitFor();
  assert.equal(await page.evaluate(()=>obGroupEnsureRecordingConsent('room-rec','client')),false);
  assert.equal(await page.evaluate(()=>__qa.requests.filter(r=>r.path.endsWith('/consent')).length),0);
  await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await page.screenshot({path:path.join(directory,'client-recording-notice-mobile.png'),fullPage:true});await page.setViewportSize({width:1200,height:1000});
  await page.locator('#ob-group-recording-consent').check();assert.equal(await page.evaluate(()=>obGroupEnsureRecordingConsent('room-rec','client')),true);
  assert.deepEqual(await page.evaluate(()=>__qa.requests.find(r=>r.path.endsWith('/consent')).body),{notice_version:2,consent:true});
  await page.getByText('You accepted this recording notice.',{exact:true}).waitFor();
  checks.push('Unchecked consent refuses entry without a write; explicit consent is persisted and server reread must confirm it.');
  await page.evaluate(async()=>{__qa.room.status='ended';__qa.info.status='processing';__qa.info.recording_id='rec-1';await __qa.timers.find(fn=>fn.name==='publicAutoRefreshTick')();});
  await page.getByText('This group session has ended.',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'Join live session',exact:true}).count(),0);
  checks.push('The public status poll transitions an ended recorded session without leaving stale Join controls.');

  await fixture();await page.locator('#ob-group-recording-consent:not([disabled])').waitFor();await page.locator('#ob-group-recording-consent').check();
  await page.evaluate(()=>{__qa.rejectConsent=true;});assert.equal(await page.evaluate(()=>obGroupEnsureRecordingConsent('room-rec','client')),false);
  await page.evaluate(()=>{__qa.rejectConsent=false;__qa.deferConsent=true;__qa.consentPromise=obGroupEnsureRecordingConsent('room-rec','client');});
  await page.waitForFunction(()=>typeof __qa.resolveConsent==='function');
  await page.evaluate(()=>{localStorage.setItem('ob_t','different-client-token');__qa.resolveConsent();});
  assert.equal(await page.evaluate(()=>__qa.consentPromise),false);
  checks.push('Rejected notice acceptance and identity changes during consent cannot authorize media entry.');

  await fixture();await page.evaluate(()=>{__qa.info.notice_version=1;__qa.info.notice='Existing capture notice from the session';__qa.info.recording_id='rec-1';__qa.info.status='capturing';__qa.room.recording=__qa.info;return obGroupRefreshPublicRoom('room-rec');});
  await page.getByText('Existing capture notice from the session',{exact:true}).waitFor();
  assert.equal(await page.locator('#ob-group-recording-consent').isDisabled(),false);
  await page.locator('#ob-group-recording-consent').check();assert.equal(await page.evaluate(()=>obGroupEnsureRecordingConsent('room-rec','client')),true);
  assert.deepEqual(await page.evaluate(()=>__qa.requests.find(r=>r.path.endsWith('/consent')).body),{notice_version:1,consent:true});
  checks.push('An existing capture uses its server-returned notice/version even when capabilities describe the new 48-hour policy.');

  await fixture('expert');await page.getByRole('button',{name:'Open session',exact:true}).click();
  await page.locator('#ob-group-host-recording').screenshot({path:path.join(directory,'host-recording-copy.png')});
  await page.locator('#ob-group-host-recording-consent').check();
  await page.evaluate(()=>{__qa.video=document.getElementById('ob-group-local-video');});
  await page.getByRole('button',{name:'Start recording',exact:true}).click();await page.getByText('Recording live',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>__qa.video===document.getElementById('ob-group-local-video')),true);
  await page.evaluate(()=>{const panel=document.getElementById('db-panel-group-sessions');panel.style.transform='translateZ(0)';document.querySelector('.db-main').scrollTop=250;});
  await page.getByRole('button',{name:'Expand video',exact:true}).click();
  assert.equal(await page.locator('#ob-group-video-area').evaluate(area=>area.parentElement===document.body),true);
  assert.equal(await page.locator('[data-group-theater-recording]').isVisible(),true);
  await page.screenshot({path:path.join(directory,'host-theater-desktop.png')});
  await page.locator('[data-group-theater-recording]').click();await page.getByText('Preparing your replay',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Close expanded video',exact:true}).click();
  assert.equal(await page.locator('#ob-group-video-area').evaluate(area=>area.parentElement.classList.contains('ob-group-stage')),true);
  assert.equal(await page.evaluate(()=>__qa.video===document.getElementById('ob-group-local-video')),true);
  await fixture('expert');await page.getByRole('button',{name:'Open session',exact:true}).click();await page.locator('#ob-group-host-recording-consent').check();
  await page.setViewportSize({width:390,height:844});
  await page.evaluate(()=>{__qa.video=document.getElementById('ob-group-local-video');const panel=document.getElementById('db-panel-group-sessions');panel.style.transform='translateZ(0)';document.querySelector('.db-main').scrollTop=250;});
  await page.getByRole('button',{name:'Start recording',exact:true}).click();await page.getByText('Recording live',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Expand video',exact:true}).click();
  assert.equal(await page.locator('[data-group-theater-recording]').isVisible(),true);
  await page.screenshot({path:path.join(directory,'host-theater-mobile-390.png')});
  await page.locator('[data-group-theater-recording]').click();await page.getByText('Preparing your replay',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Close expanded video',exact:true}).click();
  assert.equal(await page.evaluate(()=>__qa.video===document.getElementById('ob-group-local-video')),true);
  await page.evaluate(()=>{document.getElementById('ob-group-video-area').requestFullscreen=()=>Promise.reject(new Error('Fullscreen unavailable'));});
  await page.getByRole('button',{name:'Fullscreen',exact:true}).click();
  await page.getByRole('button',{name:'Close expanded video',exact:true}).click();
  await page.setViewportSize({width:1200,height:1000});
  checks.push('Host recording consent and native Stop recording and Close controls work with pointer clicks in the top-level theater at desktop and 390px above the sticky dashboard header; fullscreen rejection falls back to the same closable theater, preserving the video element.');

  await page.getByRole('button',{name:'Back to sessions',exact:true}).click();await page.getByRole('button',{name:'Recordings',exact:true}).click();
  assert.match(await page.locator('#ob-group-view-body').innerText(),/0.10 of 10 GB/);
  await page.getByRole('button',{name:'Share / manage access',exact:true}).click();
  assert.equal(await page.locator('[data-replay-registration][value="reg-1"]').isChecked(),true);assert.equal(await page.locator('[data-replay-registration][value="reg-2"]').isChecked(),false);
  await page.locator('[data-replay-registration][value="reg-2"]').check();await page.locator('[data-replay-notify]').check();
  await page.getByRole('button',{name:'Save replay access',exact:true}).click();await page.getByText(/2 email notifications queued/).waitFor();
  assert.deepEqual(await page.evaluate(()=>__qa.requests.filter(r=>r.path.endsWith('/share')).at(-1).body),{registration_ids:['reg-1','reg-2'],notify:true});
  await page.locator('[data-replay-notify]').uncheck();await page.locator('[data-replay-registration][value="reg-1"]').uncheck();await page.locator('[data-replay-registration][value="reg-2"]').uncheck();
  await page.getByRole('button',{name:'Save replay access',exact:true}).click();
  assert.deepEqual(await page.evaluate(()=>__qa.requests.filter(r=>r.path.endsWith('/share')).at(-1).body),{registration_ids:[],notify:false});
  checks.push('Private access management preserves existing grants, saves only selected registration IDs, labels notifications queued and supports explicit revoke-all.');
  await page.screenshot({path:path.join(directory,'private-recording-library.png'),fullPage:true});

  assert.match(await page.locator('#ob-group-view-body').innerText(),/48 hours/);
  await page.evaluate(()=>{__qa.downloadClicks=[];HTMLAnchorElement.prototype.click=function(){__qa.downloadClicks.push({url:this.href,filename:this.download});};});
  await page.getByRole('button',{name:'Download recording',exact:true}).click();
  await page.waitForFunction(()=>__qa.downloadClicks.length===1);
  assert.equal(await page.evaluate(()=>__qa.downloadClicks[0].filename),'ownlybiz-group-session-rec-1.mp4');
  assert.equal(await page.evaluate(()=>__qa.requests.filter(r=>r.path.endsWith('/download')).length),1);
  checks.push('Expert library discloses 48 hours and displayed expiry, offers authenticated direct MP4 download and preserves replay controls.');
  await page.getByRole('button',{name:'Watch recording',exact:true}).click();await page.locator('video[data-group-replay]').waitFor();
  assert.match(await page.locator('video[data-group-replay]').getAttribute('src'),/^https:\/\/fixture.invalid\/private\//);
  await page.evaluate(()=>__qa.hooks['group-owner-dashboard-authority'].teardown());assert.equal(await page.locator('video[data-group-replay]').count(),0);
  checks.push('Playback is requested from an authenticated endpoint only after an explicit action and is removed on auth teardown.');

  await fixture('expert');await page.getByRole('button',{name:'Recordings',exact:true}).click();await page.getByRole('button',{name:'Delete recording',exact:true}).click();await page.getByText(/Deleting recording ·/).waitFor();
  assert.equal(await page.getByRole('button',{name:'Watch recording',exact:true}).count(),0);
  checks.push('Confirmed deletion uses the native delete endpoint and removes playback actions while cleanup is pending.');

  await fixture();await page.evaluate(()=>{__qa.info={...__qa.info,status:'ready',recording_id:'rec-1',viewer_consented:true,can_play:true,shared_with_viewer:true};__qa.room.recording=__qa.info;__qa.room.status='ended';return obGroupRefreshPublicRoom('room-rec');});
  await page.getByRole('button',{name:'Watch private replay',exact:true}).waitFor();await page.evaluate(()=>{__qa.rejectPlayback=true;});await page.getByRole('button',{name:'Watch private replay',exact:true}).click();
  await page.waitForFunction(()=>__qa.toast==='Replay access is unavailable');assert.equal(await page.locator('video[data-group-replay]').count(),0);
  await page.evaluate(()=>{__qa.rejectPlayback=false;__qa.deferPlayback=true;__qa.playPromise=obGroupPlayRecording('rec-1',false);});await page.waitForFunction(()=>typeof __qa.resolvePlayback==='function');
  await page.evaluate(()=>{localStorage.setItem('ob_t','another-client-token');__qa.resolvePlayback();return __qa.playPromise;});assert.equal(await page.locator('video[data-group-replay]').count(),0);
  checks.push('Client replay handles denied access and discards a signed URL arriving after an identity change.');

  await fixture();await page.evaluate(()=>{__qa.info={...__qa.info,status:'ready',recording_id:'rec-1',viewer_consented:true,can_play:true,can_download:true,shared_with_viewer:true};__qa.room.recording=__qa.info;__qa.room.status='ended';__qa.downloadClicks=[];HTMLAnchorElement.prototype.click=function(){__qa.downloadClicks.push(this.href);};return obGroupRefreshPublicRoom('room-rec');});
  await page.getByRole('button',{name:'Download recording',exact:true}).click();await page.waitForFunction(()=>__qa.downloadClicks.length===1);
  await page.evaluate(()=>{__qa.rejectDownload=true;});await page.getByRole('button',{name:'Download recording',exact:true}).click();
  await page.getByText('Recording download access is unavailable',{exact:true}).waitFor();assert.equal(await page.evaluate(()=>__qa.downloadClicks.length),1);
  await page.evaluate(()=>{__qa.rejectDownload=false;__qa.deferDownload=true;__qa.downloadPromise=obGroupDownloadRecording('rec-1',false);});await page.waitForFunction(()=>typeof __qa.resolveDownload==='function');
  await page.evaluate(()=>{localStorage.setItem('ob_t','another-client-token');__qa.resolveDownload();return __qa.downloadPromise;});assert.equal(await page.evaluate(()=>__qa.downloadClicks.length),1);
  checks.push('Shared client download is explicit, reports denial and discards a signed URL arriving after account change.');

  await fixture('expert');await replayMediaModel();await page.getByRole('button',{name:'Recordings',exact:true}).click();await page.getByRole('button',{name:'Watch recording',exact:true}).click();
  await page.evaluate(()=>{const v=document.querySelector('video[data-group-replay]');__qa.initialReplay=v.src;v.currentTime=247;__qa.elapsed=125000;});
  assert.equal(await page.evaluate(()=>__qa.requests.filter(r=>r.path.endsWith('/playback')).length),1);
  await page.evaluate(()=>{const v=document.querySelector('video[data-group-replay]');v.dispatchEvent(new Event('seeking'));v.dispatchEvent(new Event('waiting'));});
  await page.waitForFunction(()=>document.querySelector('video[data-group-replay]').src!==__qa.initialReplay);
  assert.deepEqual(await page.evaluate(()=>{const v=document.querySelector('video[data-group-replay]');return{time:v.currentTime,paused:v.paused,requests:__qa.requests.filter(r=>r.path.endsWith('/playback')).length};}),{time:247,paused:true,requests:2});
  await page.evaluate(()=>{const v=document.querySelector('video[data-group-replay]');v.currentTime=315;v.play();v.dispatchEvent(new Event('error'));});
  await page.waitForFunction(()=>__qa.requests.filter(r=>r.path.endsWith('/playback')).length===3);
  assert.deepEqual(await page.evaluate(()=>{const v=document.querySelector('video[data-group-replay]');return{time:v.currentTime,paused:v.paused};}),{time:315,paused:false});
  await page.evaluate(()=>document.querySelector('video[data-group-replay]').dispatchEvent(new Event('error')));
  assert.equal(await page.evaluate(()=>__qa.requests.filter(r=>r.path.endsWith('/playback')).length),3);
  checks.push('Expired seeking refreshes access on demand once, preserves paused position, resumes playing after network recovery and bounds repeated errors.');

  await fixture('expert');await replayMediaModel();await page.getByRole('button',{name:'Recordings',exact:true}).click();await page.getByRole('button',{name:'Watch recording',exact:true}).click();
  await page.evaluate(()=>{__qa.rejectPlayback=true;const v=document.querySelector('video[data-group-replay]');v.currentTime=401;v.play();v.dispatchEvent(new Event('error'));});
  await page.getByText('Replay access is no longer available. It may have expired or been removed.',{exact:true}).waitFor();
  assert.deepEqual(await page.evaluate(()=>{const v=document.querySelector('video[data-group-replay]');return{src:v.src,paused:v.paused};}),{src:'',paused:true});
  const deniedCount=await page.evaluate(()=>__qa.requests.filter(r=>r.path.endsWith('/playback')).length);await page.evaluate(()=>document.querySelector('video[data-group-replay]').dispatchEvent(new Event('error')));
  assert.equal(await page.evaluate(()=>__qa.requests.filter(r=>r.path.endsWith('/playback')).length),deniedCount);
  checks.push('Refund/revocation denial during renewal removes the private source and stops automatic retries.');

  await fixture('expert');await replayMediaModel();await page.getByRole('button',{name:'Recordings',exact:true}).click();await page.getByRole('button',{name:'Watch recording',exact:true}).click();
  await page.evaluate(()=>{__qa.deferPlayback=true;__qa.oldVideo=document.querySelector('video[data-group-replay]');__qa.oldVideo.currentTime=650;__qa.oldVideo.dispatchEvent(new Event('error'));});
  await page.waitForFunction(()=>typeof __qa.resolvePlayback==='function');
  await page.evaluate(()=>{__qa.hooks['group-owner-dashboard-authority'].teardown();localStorage.setItem('ob_t','another-expert');__qa.resolvePlayback();});
  await page.waitForFunction(()=>__qa.oldVideo.src==='');assert.equal(await page.locator('video[data-group-replay]').count(),0);
  checks.push('An in-flight renewal cannot restore a player after actor teardown or return its private source to another account.');

  await fixture('expert');await page.getByRole('button',{name:'Create session',exact:true}).click();await page.evaluate(()=>{var draft=__OB_TEST_HOOKS__.groupOwnerDashboardAuthority.state.draft;draft.local_start='2027-04-10T09:30';draft.timezone='UTC';obGroupDraftStep(1);});await page.getByLabel('Start date',{exact:true}).fill('2027-04-10');await page.getByLabel('Start time',{exact:true}).selectOption('09:30');await page.evaluate(()=>obGroupDraftStep(2));
  assert.equal(await page.getByLabel('Record this session',{exact:true}).isDisabled(),false);await page.getByLabel('Record this session',{exact:true}).check();
  await page.evaluate(()=>obGroupDraftStep(3));assert.match(await page.locator('#ob-group-dashboard-root').innerText(),/Recording enabled: consent is required/);
  checks.push('Recording is an explicit opt-in in the wizard and is clearly disclosed in Review.');
  assert.deepEqual(errors,[]);assert.equal(externalRequests,0);
  fs.writeFileSync(path.join(directory,'result.json'),JSON.stringify({status:'PASS',checks,errors,externalRequests},null,2)+'\n');console.log(JSON.stringify({status:'PASS',checks:checks.length,errors,externalRequests}));
}finally{await browser.close();}
