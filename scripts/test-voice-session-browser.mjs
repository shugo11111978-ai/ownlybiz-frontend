// Offline fixture: actual candidate markup/styles/module, synthetic transport only. No hosted requests.
import assert from 'node:assert/strict';
import {readFileSync, mkdirSync, writeFileSync, existsSync} from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.OWNLYBIZ_PLAYWRIGHT_PATH||'playwright');
const base=path.resolve(new URL('..',import.meta.url).pathname);
const html=readFileSync(path.join(base,'index.html'),'utf8');
const module=readFileSync(path.join(base,'assets/voice-session-presentation.js'),'utf8');
const linkedStyles={};
for(const match of html.matchAll(/<link\b[^>]*href="(\/assets\/[^"?]+\.css)(?:\?[^\"]*)?"[^>]*>/g)) {
  const file=path.join(base,match[1]); if(existsSync(file))linkedStyles[match[1]]=readFileSync(file,'utf8');
}
const evidence=process.env.OWNLYBIZ_VOICE_EVIDENCE;
assert(evidence && path.isAbsolute(evidence),'Explicit absolute evidence directory required');
mkdirSync(evidence,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.OWNLYBIZ_BROWSER_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',args:['--disable-background-networking']});
let timedOut=false;
const deadline=setTimeout(()=>{timedOut=true;browser.close().catch(()=>{});},60000);
const results=[];
try {
  for(const role of ['expert','client']) for(const width of [390,1280]) for(const theme of ['light','dark']) {
    const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
    context.setDefaultTimeout(4000);context.setDefaultNavigationTimeout(5000);
    await context.route('**/*',route=>route.abort());
    const page=await context.newPage();const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.setContent('<!doctype html><html><head><meta charset="UTF-8"></head><body></body></html>');
    await page.evaluate(({html,linkedStyles,role,theme})=>{
      const parsed=new DOMParser().parseFromString(html,'text/html');
      for(const entry of parsed.querySelectorAll('style,link[rel="stylesheet"]')) {
        const value=entry.tagName==='STYLE'?entry.textContent:linkedStyles[(entry.getAttribute('href')||'').split('?')[0]];
        if(value){const style=document.createElement('style');style.textContent=value;document.head.appendChild(style);}
      }
      const style=document.createElement('style');style.textContent='body{margin:0;padding:16px;background:#f0edf7}.fixture-host{max-width:680px;margin:auto}.fixture-host #expert-rtc-area{display:block!important}';document.head.appendChild(style);
      document.body.className=theme==='light'?'ob-ui-light':'ob-ui-dark'+(role==='client'?' ob-public-site-dark':'');
      const host=document.createElement('main');host.className='fixture-host active';host.id=role==='client'?'view-5':'view-3';document.body.appendChild(host);
      const source=parsed.querySelector(role==='expert'?'#expert-rtc-area':'#screen-B3');
      if(role==='expert') {
        const panel=document.createElement('section');panel.id='db-panel-live-session';host.appendChild(panel);
        panel.appendChild(parsed.querySelector('[data-voice-secondary-end][onclick="expertEndSession()"]').cloneNode(true));
        panel.appendChild(source.cloneNode(true));
        const notes=parsed.getElementById('live-session-notes').cloneNode(true);notes.value='Preserved client notes fixture';panel.appendChild(notes);
      } else host.appendChild(source.cloneNode(true));
      const rtc=document.getElementById('expert-rtc-area');if(rtc)rtc.dataset.mediaMode='voice';
      const screen=document.getElementById('screen-B3');if(screen){screen.classList.add('active');screen.style.display='block';}
      window.fixture={sid:'synthetic-session',role,channel:'voice',ready:true,active:true,microphoneEnabled:true,busy:false,level:0,warning:'',playback:false,ended:false,mutes:0,ends:0,resumes:0};
      window.OB_CLIENT_CONTEXT={principal:()=> 'fixture-client',identityGeneration:()=>1,credentialGeneration:()=>1};
      window._obClientSessionSnapshot={id:fixture.sid,status:'active'};
      window._obExpertRealtime={rtcSessionId:fixture.sid,focusedRoomId:fixture.sid,roomsById:{[fixture.sid]:{status:'active',session:{client_name:'Jamie Rivera'}}}};
      window.OB_CALL_EXPERIENCE={getConnectionState:()=>fixture.warning};
      window.OB_RTC={getSid:()=>fixture.sid,getRole:()=>fixture.role,getCallControlsState:()=>({...fixture}),
        getMediaHealth:()=>({voice_connected:true,required_live:true,transport_connected:true,inbound_observed:true,playback_blocked:fixture.playback}),
        getRecoveryState:()=>({sid:fixture.sid,role:fixture.role,channel:'voice',recovery:'managed'}),
        getAudioActivity:()=>({sid:fixture.sid,role:fixture.role,channel:'voice',generation:1,supported:true,fresh:true,level:fixture.level,sampledAt:Date.now(),muted:null}),
        toggleMute(){fixture.mutes++;fixture.microphoneEnabled=!fixture.microphoneEnabled;const button=document.getElementById('rtc-mute-btn');if(button)button.textContent=fixture.microphoneEnabled?'Mute':'Unmute';window.dispatchEvent(new Event('ob:rtc-controls'));},resumePlayback(){fixture.resumes++;fixture.playback=false;window.dispatchEvent(new Event('ob:rtc-controls'));}};
      window.clientEndSession=window.expertEndSession=()=>{fixture.ends++;fixture.ended=true;window._obClientSessionSnapshot.status='ended';window._obExpertRealtime.roomsById[fixture.sid].terminal=true;window.dispatchEvent(new Event('ob:rtc-controls'));};
      window.obPublicExpertImageUrl=value=>value;
      window._currentExpert={name:'Dr. Maya Chen',website_content:{profile_image:'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><rect width="128" height="128" fill="#c9b8e8"/><circle cx="64" cy="48" r="23" fill="#6c5093"/><ellipse cx="64" cy="116" rx="45" ry="37" fill="#6c5093"/></svg>')}};
      window.fixtureMarkup=html;
    },{html,linkedStyles,role,theme});
    await page.addScriptTag({content:module});
    await page.evaluate(()=>{OB_VOICE_PRESENTATION.bindClient(_currentExpert);OB_VOICE_PRESENTATION.render();window.preservedNodes={portrait:document.querySelector('.ob-voice-portrait'),name:document.querySelector('[data-voice-name]'),mute:document.querySelector('[data-voice-mute]'),timer:document.getElementById('voice-timer-B'),cost:document.getElementById('ob-client-voice-live-cost'),media:document.getElementById('expert-rtc-remote-video')};});
    assert.equal(await page.locator('[data-voice-name]').innerText(),role==='expert'?'Jamie Rivera':'Dr. Maya Chen');
    assert.equal(await page.locator('[data-voice-connection]').innerText(),'Connected');
    assert.equal(await page.locator('[data-voice-playback]').isVisible(),false);
    const mute=page.locator('[data-voice-mute]');await mute.click();assert.equal(await mute.getAttribute('aria-pressed'),'true');assert.equal(await page.evaluate(()=>fixture.mutes),1);
    await page.evaluate(()=>{fixture.level=.6;OB_VOICE_PRESENTATION.render();});
    assert.notEqual(await page.locator('[data-voice-meter]').evaluate(el=>el.style.getPropertyValue('--voice-level')),'0');
    await page.evaluate(()=>{fixture.warning='recovering';OB_VOICE_PRESENTATION.render();});
    assert.equal(await page.locator('[data-voice-connection]').innerText(),'Reconnecting…');
    assert.equal(await page.locator('[data-voice-meter]').evaluate(el=>el.style.getPropertyValue('--voice-level')),'0');
    await page.evaluate(()=>{fixture.warning='';fixture.playback=true;OB_VOICE_PRESENTATION.render();});
    assert.equal(await page.locator('[data-voice-connection]').innerText(),'Tap to hear audio');await page.locator('[data-voice-playback]').click();assert.equal(await page.evaluate(()=>fixture.resumes),1);
    await page.evaluate(()=>{fixture.level=0;OB_VOICE_PRESENTATION.render();});
    await page.emulateMedia({reducedMotion:'reduce'});
    const quietHeight=await page.locator('[data-voice-meter] i').first().evaluate(el=>getComputedStyle(el).height);
    await page.evaluate(()=>{fixture.level=1;OB_VOICE_PRESENTATION.render();});
    assert.equal(await page.locator('[data-voice-meter] i').first().evaluate(el=>getComputedStyle(el).height),quietHeight);
    assert.equal(await page.evaluate(()=>Object.entries(preservedNodes).every(([key,node])=>!node||node.isConnected && ({portrait:'.ob-voice-portrait',name:'[data-voice-name]',mute:'[data-voice-mute]',timer:'#voice-timer-B',cost:'#ob-client-voice-live-cost',media:'#expert-rtc-remote-video'}[key] && document.querySelector({portrait:'.ob-voice-portrait',name:'[data-voice-name]',mute:'[data-voice-mute]',timer:'#voice-timer-B',cost:'#ob-client-voice-live-cost',media:'#expert-rtc-remote-video'}[key])===node))),true);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'no horizontal clipping');
    assert.equal(await page.evaluate(async()=>{
      const surface=document.querySelector('[data-voice-role]');let mutations=0;
      const observer=new MutationObserver(records=>mutations+=records.length);observer.observe(surface,{subtree:true,attributes:true,childList:true,characterData:true});
      for(let i=0;i<5;i++)OB_VOICE_PRESENTATION.render();
      await Promise.resolve();observer.disconnect();return mutations;
    }),0,'unchanged activity ticks do not rewrite DOM or reload portraits');
    if(role==='expert'){assert.equal(await page.locator('[data-voice-secondary-end]').isVisible(),false);assert.equal(await page.locator('#live-session-notes').inputValue(),'Preserved client notes fixture');}
    const rect=await mute.boundingBox();assert(rect.height>=44 && rect.width>=44);
    await mute.focus();assert.equal(await mute.evaluate(el=>el===document.activeElement),true);
    await page.screenshot({path:path.join(evidence,`${role}-${width}-${theme}.png`),fullPage:true});
    const end=page.locator('.ob-voice-end');assert.equal(await end.count(),1);await end.click();assert.equal(await page.evaluate(()=>fixture.ends),1);assert.equal(await page.locator('[data-voice-connection]').innerText(),'Call ended');
    if(role==='client') {
      // Exercise actual A3/A4 markup with the same real presentation owner.
      for(const id of ['a3-voice-ui','a4-voice-ui']) {
        await page.evaluate(id=>{const parsed=new DOMParser().parseFromString(fixtureMarkup,'text/html'),surface=parsed.getElementById(id),screen=surface.closest('.phone-screen');screen.classList.add('active');screen.dataset.sessionChannel='voice';screen.style.display='block';surface.style.display='flex';screen.querySelectorAll('[id$="-chat-ui"],[id$="-video-ui"]').forEach(node=>node.style.display='none');document.getElementById('view-5').replaceChildren(screen);fixture.ended=false;fixture.microphoneEnabled=true;_obClientSessionSnapshot.status='active';OB_VOICE_PRESENTATION.resetClient();OB_VOICE_PRESENTATION.bindClient(_currentExpert);OB_VOICE_PRESENTATION.render();},id);
        assert.equal(await page.locator('[data-voice-name]').innerText(),'Dr. Maya Chen');assert.equal(await page.locator('.ob-voice-end').count(),1);await page.locator('[data-voice-mute]').click();assert.equal(await page.locator('[data-voice-mute]').getAttribute('aria-pressed'),'true');
        assert.equal(await page.locator('[data-voice-secondary-end]').isVisible(),false);
      }
    }
    assert.deepEqual(errors,[]);results.push({role,width,theme,status:'PASS'});await context.close();
  }
  assert.equal(timedOut,false,'60-second browser fixture deadline');
  writeFileSync(path.join(evidence,'result.json'),JSON.stringify({status:'PASS',scope:'offline actual-markup presentation; no real device or transport claim',cases:results},null,2)+'\n');
  console.log(JSON.stringify({status:'PASS',cases:results.length}));
} finally {clearTimeout(deadline);await browser.close();}
