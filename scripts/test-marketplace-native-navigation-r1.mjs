import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {elementRange,htmlTokens} from '../lib/build-expert-shell.mjs';
const require=createRequire(import.meta.url),{chromium}=require(process.env.OWNLYBIZ_PLAYWRIGHT_PATH||'playwright');
const source=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8'),range=elementRange(source,'view-3');
let workspaceStyles=0;
const styles=htmlTokens(source).map(token=>{
 if(token.type==='raw'&&/^<style\b/i.test(token.value))return token.value;
 if(token.type==='tag'&&/^<link\b/i.test(token.value)&&token.value.includes('/assets/marketplace-workspace.css')){workspaceStyles++;return '<style>'+fs.readFileSync(new URL('../assets/marketplace-workspace.css',import.meta.url),'utf8')+'</style>';}
 return '';
}).filter(Boolean).join('\n');assert.equal(workspaceStyles,1,'preserve actual module stylesheet position among native styles');
const presenceStart=source.indexOf('function _applyOnlineUI(on) {'),presenceEnd=source.indexOf('function setExpertOnlineStatus(',presenceStart);assert(presenceStart>0&&presenceEnd>presenceStart);const presence=source.slice(presenceStart,presenceEnd);
function between(start,end){const a=source.indexOf(start),b=source.indexOf(end,a);assert(a>=0&&b>a);return source.slice(a,b);}
const nativeNav=between('window.obDashboardWorkspaceQuery=function(){','// ===== EXPERT LIVE SESSION =====');
const bottomNav=between('function syncBottomTabs(panel) {','// Sync bottom tabs when sidebar nav is used');
const timer=between('  function startExpertTimer(startedAt){','  window.startExpertSessionTimer = startExpertTimer;');
assert.match(source,/startExpertTimer\(sess\.started_at\)/);assert.match(source,/var started = d\.started_at \|\| \(d\.session && d\.session\.started_at\)/);assert.match(source,/startExpertTimer\(started\)/);
const workspace=fs.readFileSync(new URL('../assets/marketplace-workspace.js',import.meta.url),'utf8');
const output=process.env.OWNLYBIZ_SYNTHETIC_RENDER_DIR;
assert(output&&path.isAbsolute(output)&&fs.statSync(output).isDirectory(),'reviewed empty local artifact directory required');assert.equal(fs.readdirSync(output).length,0,'never overwrite prior visual evidence');
const browser=await chromium.launch({headless:true,...(process.env.OWNLYBIZ_CHROME_PATH?{executablePath:process.env.OWNLYBIZ_CHROME_PATH}:{})});
async function capturePainted(page,label,pane){
 const heading=pane==='website'?'#mpw-pane-website h2':pane==='practice'?'#db-panel-overview .ob-workspace-page-heading h1':'#ob-marketplace-dashboard-root h1';
 const expected=pane==='website'?'One domain. Your choice.':pane==='practice'?'Dashboard':'Your marketplace';
 const control=pane==='website'?'#mpw-website-enabled':'#ob-main-workspace-switch button[aria-pressed="true"]';
 await page.evaluate(async()=>{
  window.scrollTo(0,0);document.querySelector('#view-3 .db-main').scrollTop=0;
  await document.fonts.ready;
  const finite=document.getAnimations().filter(animation=>animation.playState!=='finished'&&Number.isFinite(animation.effect?.getComputedTiming().endTime));
  await Promise.all(finite.map(animation=>animation.finished.catch(()=>{})));
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
 });
 const evidence=await page.evaluate(({heading,control,expected})=>{
  const title=document.querySelector(heading),button=document.querySelector(control),active=document.querySelector('#view-3 .db-tab-panel.active');
  function painted(element){if(!element)return false;for(let current=element;current;current=current.parentElement){const style=getComputedStyle(current);if(style.display==='none'||style.visibility!=='visible'||Number(style.opacity)!==1||style.filter!=='none'||style.transform!=='none')return false;}const box=element.getBoundingClientRect();return box.width>0&&box.height>0&&box.bottom>0&&box.right>0&&box.top<innerHeight&&box.left<innerWidth;}
  const range=document.createRange();range.selectNodeContents(title);const textPaint=Array.from(range.getClientRects()).some(rect=>rect.width>0&&rect.height>0&&rect.top<innerHeight&&rect.bottom>0);
  const box=button.getBoundingClientRect(),hit=document.elementFromPoint(Math.max(0,Math.min(innerWidth-1,box.left+box.width/2)),Math.max(0,Math.min(innerHeight-1,box.top+box.height/2)));
  const content=active?.querySelector('.db-content');const contentReady=painted(content)&&Array.from(content?.querySelectorAll('h1,h2,.kpi-card')||[]).filter(element=>{const box=element.getBoundingClientRect();return box.width>0&&box.height>0&&box.top<innerHeight&&box.bottom>0;}).every(painted);
  const main=document.querySelector('#view-3 .db-main'),bar=document.querySelector('.mpw-switch');
  return {text:title.textContent.trim(),expected,contentReady,topPosition:main.scrollTop===0,workspaceStyled:getComputedStyle(bar).display==='flex'&&parseFloat(getComputedStyle(bar).paddingLeft)>=14,headingPainted:painted(title)&&textPaint,controlPainted:painted(button),hit:hit===button||button.contains(hit),viewportFits:document.documentElement.scrollWidth<=innerWidth+1,paneFits:!!active&&active.scrollWidth<=active.clientWidth+1};
 },{heading,control,expected});
 assert.equal(evidence.text,expected);for(const key of ['headingPainted','controlPainted','hit','viewportFits','paneFits','contentReady','topPosition','workspaceStyled'])assert.equal(evidence[key],true,label+' '+pane+' '+key);
 const bytes=await page.screenshot({path:path.join(output,label+'-'+pane+'.png'),fullPage:false});return createHash('sha256').update(bytes).digest('hex');
}
try{
 for(const [label,width,height] of [['mobile',390,844]]){
  const context=await browser.newContext({viewport:{width,height}});const page=await context.newPage();
  await context.route('**/*',route=>route.request().isNavigationRequest()&&route.request().url().startsWith('http://localhost/')?route.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+styles+'</head><body class="ob-ui-light ownly-ready">'+source.slice(range.start,range.end)+'</body></html>'}):route.abort());
  await page.goto('http://localhost/dash/synthetic/overview');
  await page.evaluate(()=>{
   window.qa={authorized:true,writes:[],financeClosed:0,events:[]};document.getElementById('view-3').classList.add('active');
   const panel=document.createElement('section');panel.id='db-panel-marketplace';panel.className='db-tab-panel';panel.innerHTML='<div class="db-content"><div id="ob-marketplace-dashboard-root"><section id="ob-marketplace-setup"><h2>Marketplace setup</h2></section><div class="ob-mp-dash-head"><h2>Reader profiles</h2></div><div id="ob-mp-new-wrap"></div><div class="ob-mp-mini-list"></div></div></div>';document.querySelector('#view-3 .db-main').append(panel);
   sessionStorage.setItem('ob_u',JSON.stringify({id:'synthetic-owner',role:'expert'}));
   window.closeDbSidebar=()=>{};window.loadExpertBookings=()=>qa.events.push({bookingScope:obDashboardWorkspaceQuery()});
   window.setText=(id,text)=>{const element=document.getElementById(id);if(element)element.textContent=text;};window.int=(value,fallback)=>Number.isFinite(Number(value))?Math.trunc(Number(value)):fallback;window.num=window.int;window.fmtTime=value=>Math.floor(value/60)+':'+String(value%60).padStart(2,'0');window.money=value=>'$'+value.toFixed(2);window.billableMinutes=(elapsed,free)=>Math.max(0,elapsed/60-free);window.automaticAiRecoveryState=()=>null;window.obExpertEstimateAmountText=estimate=>money(estimate.payout);
   window._sid='synthetic-session';window._obActiveSessId='synthetic-session';window._obExpertRealtime={focusedRoomId:'synthetic-session',roomsById:{'synthetic-session':{terminal:false}}};window.qaSession={id:'synthetic-session',started_at:Math.floor(Date.now()/1000)-125};window.qaStart=qaSession.started_at;
   const media=document.createElement('video');media.id='synthetic-active-media';document.getElementById('db-panel-live-session').append(media);window.qaMedia=media;
   window.OB_MARKETPLACE_FINANCE={closeAll(){qa.financeClosed++;}};
   window.OB_MARKETPLACE_PREPARATION={mountOwnerAt(host){host.textContent='Synthetic granted service controls';return {dispose(){}};}};
   window.addEventListener('ownlybiz:workspace-changed',e=>qa.events.push(e.detail));
   window.fixture={settings:{expert_id:'synthetic-owner',enabled:true,website_enabled:false,website_published:false,website_revision:1},experts:[{id:'reader-fixture',display_name:'Synthetic Reader',status:'active'}]};
   window.config={isCurrent:()=>qa.authorized,api:async(path,options)=>{if(options?.method){qa.writes.push({path,body:options.body});return {settings:{...fixture.settings,website_enabled:options.body.website_enabled,website_published:options.body.website_enabled,website_revision:2}};}return {memberships:[]};},refresh(data){OB_MARKETPLACE_WORKSPACE.mount(data,config);},saved(result){fixture.settings=result.settings;OB_MARKETPLACE_WORKSPACE.mount(fixture,config);}};
  });
  await page.addScriptTag({content:nativeNav+'\n'+bottomNav+'\n'+timer+'\nwindow.startExpertSessionTimer=startExpertTimer;'});
  await page.evaluate(()=>{startExpertSessionTimer(qaSession.started_at);window.qaClock=_expertSessInterval;});
  await page.addScriptTag({content:presence});await page.evaluate(()=>_applyOnlineUI(false));
  assert.equal(await page.locator('#golive-label').textContent(),'You are offline');
  await page.addScriptTag({content:workspace});await page.evaluate(()=>OB_MARKETPLACE_WORKSPACE.mount(fixture,config));
  assert.equal(await page.evaluate(()=>OB_MARKETPLACE_WORKSPACE.context().workspace),'marketplace');assert.equal(await page.locator('#ob-main-workspace-switch').count(),1);
  assert.equal(await page.evaluate(()=>qa.writes.length),0,'grant/view selection never publishes');
  assert.equal(await page.evaluate(()=>document.querySelector('.db-tab-panel.active').id),'db-panel-marketplace');
  await page.evaluate(()=>dbBottomNav(document.getElementById('dbt-bookings'),'bookings'));assert.equal(await page.evaluate(()=>OB_MARKETPLACE_WORKSPACE.context().workspace),'marketplace');assert.equal(await page.evaluate(()=>qa.events.filter(event=>event.bookingScope).at(-1).bookingScope),'workspace=business');
  await page.evaluate(()=>dbBottomNav(document.getElementById('dbt-sessions'),'sessions'));assert.equal(await page.evaluate(()=>obDashboardWorkspaceQuery()),'workspace=business');
  await page.evaluate(()=>dbBottomNav(document.getElementById('dbt-overview'),'overview'));assert.equal(await page.evaluate(()=>document.querySelector('.db-tab-panel.active').id),'db-panel-marketplace','native Home resolves Marketplace overview');assert.equal(await page.evaluate(()=>OB_MARKETPLACE_WORKSPACE.context().view),'overview');
  assert.equal(await page.locator('#dbt-overview').getAttribute('aria-label'),'Marketplace overview');assert.equal(await page.locator('[aria-controls="db-nav-group-practice"] > span').first().textContent(),'Activity');
  await capturePainted(page,label,'marketplace');
  await page.evaluate(()=>OB_MARKETPLACE_WORKSPACE.show('website'));await page.locator('#mpw-website-enabled').check();
  page.once('dialog',dialog=>dialog.dismiss());await page.evaluate(()=>dbBottomNav(document.getElementById('dbt-live'),'live-session'));assert.equal(await page.evaluate(()=>OB_MARKETPLACE_WORKSPACE.context().workspace),'marketplace');assert.equal(await page.evaluate(()=>document.querySelector('.db-tab-panel.active').id),'db-panel-marketplace');
  // A separate native before-navigation veto must also preserve workspace and dirty form.
  await page.evaluate(()=>{window.qaVeto=event=>event.preventDefault();addEventListener('ownlybiz:before-dashboard-panel-change',qaVeto);});page.once('dialog',dialog=>dialog.accept());await page.evaluate(()=>dbBottomNav(document.getElementById('dbt-live'),'live-session'));assert.equal(await page.evaluate(()=>OB_MARKETPLACE_WORKSPACE.context().workspace),'marketplace');assert.equal(await page.locator('#mpw-website-enabled').isChecked(),true);await page.evaluate(()=>removeEventListener('ownlybiz:before-dashboard-panel-change',qaVeto));
  page.once('dialog',dialog=>dialog.accept());await page.evaluate(()=>dbBottomNav(document.getElementById('dbt-live'),'live-session'));assert.equal(await page.evaluate(()=>OB_MARKETPLACE_WORKSPACE.context().workspace),'practice');assert.equal(await page.evaluate(()=>document.querySelector('.db-tab-panel.active').id),'db-panel-live-session');assert.equal(await page.locator('#db-page-title').textContent(),'Live Session');
  const preserved=await page.evaluate(()=>({session:_sid===qaSession.id&&_obActiveSessId===qaSession.id,start:qaSession.started_at===qaStart,clock:_expertSessInterval===qaClock,media:document.getElementById('synthetic-active-media')===qaMedia,presence:document.getElementById('golive-label').textContent,writes:qa.writes.length,timer:document.getElementById('expert-sess-timer').textContent}));assert.equal(preserved.session,true);assert.equal(preserved.start,true);assert.equal(preserved.clock,true);assert.equal(preserved.media,true);assert.equal(preserved.presence,'You are offline');assert.equal(preserved.writes,0);const clockParts=preserved.timer.split(':').map(Number);assert.ok(clockParts[0]*60+clockParts[1]>=125,'canonical started_at initializes elapsed and navigation does not reset it');
  await page.evaluate(()=>dbBottomNav(document.getElementById('dbt-bookings'),'bookings'));assert.equal(await page.evaluate(()=>qa.events.filter(event=>event.bookingScope).at(-1).bookingScope),'workspace=practice');
  await page.evaluate(()=>{OB_MARKETPLACE_WORKSPACE.select('marketplace',true);qa.authorized=false;OB_MARKETPLACE_WORKSPACE.clear();});
  assert.equal(await page.locator('#dbt-overview').getAttribute('aria-label'),'My Practice overview');assert.equal(await page.locator('#dbt-overview > span').textContent(),'Home');assert.equal(await page.locator('#dbt-live > span').textContent(),'Go Live');assert.equal(await page.locator('[aria-controls="db-nav-group-practice"] > span').first().textContent(),'Practice');assert.equal(await page.locator('#ob-main-workspace-switch').count(),0);
  await page.evaluate(()=>clearInterval(_expertSessInterval));
  await context.close();
 }
 console.log(JSON.stringify({status:'PASS',viewports:1,captures:1,scope:'native dashboard navigation and canonical timer source with synthetic state; no hosted or media acceptance'}));
}finally{await browser.close();}
