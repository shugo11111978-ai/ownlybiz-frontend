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
 for(const [label,width,height] of [['desktop',1440,1000],['mobile',390,844]]){
  const context=await browser.newContext({viewport:{width,height}});const page=await context.newPage();
  await context.route('**/*',route=>route.request().isNavigationRequest()&&route.request().url().startsWith('http://localhost/')?route.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+styles+'</head><body class="ob-ui-light ownly-ready">'+source.slice(range.start,range.end)+'</body></html>'}):route.abort());
  await page.goto('http://localhost/dash/synthetic/overview');
  await page.evaluate(()=>{
   window.qa={authorized:true,writes:[],financeClosed:0,events:[]};document.getElementById('view-3').classList.add('active');
   const panel=document.createElement('section');panel.id='db-panel-marketplace';panel.className='db-tab-panel';panel.innerHTML='<div class="db-content"><div id="ob-marketplace-dashboard-root"><section id="ob-marketplace-setup"><h2>Marketplace setup</h2></section><div class="ob-mp-dash-head"><h2>Reader profiles</h2></div><div id="ob-mp-new-wrap"></div><div class="ob-mp-mini-list"></div></div></div>';document.querySelector('#view-3 .db-main').append(panel);
   window.dbNav=(element,panel)=>{const before=new CustomEvent('ownlybiz:before-dashboard-panel-change',{cancelable:true,detail:{to:panel}});if(!dispatchEvent(before))return false;document.querySelectorAll('#view-3 .db-tab-panel').forEach(n=>n.classList.toggle('active',n.id==='db-panel-'+panel));history.pushState({},'', '/dash/synthetic/'+panel+location.search);document.getElementById('db-page-title').textContent=({overview:'Dashboard Overview',marketplace:'Marketplace',bookings:'Bookings'})[panel]||panel;dispatchEvent(new CustomEvent('ownlybiz:dashboard-panel-changed',{detail:{to:panel}}));return true;};
   window.OB_MARKETPLACE_FINANCE={closeAll(){qa.financeClosed++;}};
   window.OB_MARKETPLACE_PREPARATION={mountOwnerAt(host){host.textContent='Synthetic granted service controls';return {dispose(){}};}};
   window.addEventListener('ownlybiz:workspace-changed',e=>qa.events.push(e.detail));
   window.fixture={settings:{expert_id:'synthetic-owner',enabled:true,website_enabled:false,website_published:false,website_revision:1},experts:[{id:'reader-fixture',display_name:'Synthetic Reader',status:'active'}]};
   window.config={isCurrent:()=>qa.authorized,api:async(path,options)=>{if(options?.method){qa.writes.push({path,body:options.body});return {settings:{...fixture.settings,website_enabled:options.body.website_enabled,website_published:options.body.website_enabled,website_revision:2}};}return {memberships:[]};},refresh(data){OB_MARKETPLACE_WORKSPACE.mount(data,config);},saved(result){fixture.settings=result.settings;OB_MARKETPLACE_WORKSPACE.mount(fixture,config);}};
  });
  await page.addScriptTag({content:presence});await page.evaluate(()=>_applyOnlineUI(false));
  assert.equal(await page.locator('#golive-label').textContent(),'You are offline');
  await page.addScriptTag({content:workspace});await page.evaluate(()=>OB_MARKETPLACE_WORKSPACE.mount(fixture,config));
  assert.equal(await page.evaluate(()=>OB_MARKETPLACE_WORKSPACE.context().workspace),'marketplace');assert.equal(await page.locator('#ob-main-workspace-switch').count(),1);
  assert.equal(await page.evaluate(()=>qa.writes.length),0,'grant/view selection never publishes');
  const captureHashes=[await capturePainted(page,label,'marketplace')];
  await page.getByRole('button',{name:'My Practice',exact:true}).click();assert.equal(await page.evaluate(()=>OB_MARKETPLACE_WORKSPACE.context().workspace),'practice');
  captureHashes.push(await capturePainted(page,label,'practice')); 
  await page.getByRole('button',{name:'Marketplace',exact:true}).click();await page.evaluate(()=>OB_MARKETPLACE_WORKSPACE.show('website'));
  captureHashes.push(await capturePainted(page,label,'website'));assert.equal(new Set(captureHashes).size,3,'three workspaces paint different content');
  await page.evaluate(()=>{dbNav(null,'bookings');});assert.equal(await page.evaluate(()=>OB_MARKETPLACE_WORKSPACE.context().workspace),'marketplace');assert.match(await page.locator('#db-page-title').textContent(),/^Marketplace/);
  await page.evaluate(()=>OB_MARKETPLACE_WORKSPACE.select('practice',true));await page.goBack();assert.equal(await page.evaluate(()=>OB_MARKETPLACE_WORKSPACE.context().workspace),'marketplace','back restores explicit mode');
  await page.evaluate(()=>{OB_MARKETPLACE_WORKSPACE.select('marketplace',true);OB_MARKETPLACE_WORKSPACE.show('website');});
  await page.locator('#mpw-website-enabled').check();
  assert.equal(await page.evaluate(()=>{const toggle=document.getElementById('mpw-website-enabled');const changed=structuredClone(fixture);changed.experts[0].is_online=false;return OB_MARKETPLACE_WORKSPACE.retainEdits(changed)&&toggle===document.getElementById('mpw-website-enabled')&&toggle.checked;}),true,'background authority refresh keeps unsaved owner form nodes');
  page.once('dialog',dialog=>dialog.dismiss());await page.goBack();assert.equal(await page.evaluate(()=>OB_MARKETPLACE_WORKSPACE.context().workspace),'marketplace','denied Back keeps workspace and edits');assert.equal(await page.locator('#mpw-website-enabled').isChecked(),true);
  page.once('dialog',dialog=>dialog.dismiss());await page.getByRole('button',{name:'My Practice',exact:true}).click();assert.equal(await page.evaluate(()=>OB_MARKETPLACE_WORKSPACE.context().workspace),'marketplace','unsaved work can cancel switch');
  await page.getByRole('button',{name:'Publish Marketplace',exact:true}).click();await page.waitForFunction(()=>qa.writes.length===1);assert.deepEqual(await page.evaluate(()=>qa.writes[0].body),{website_enabled:true,expected_website_revision:1});
  await page.locator('#mpw-website-practice').check();let acceptedDialogs=0;const accept=async dialog=>{acceptedDialogs++;await dialog.accept();};page.on('dialog',accept);
  await page.getByRole('button',{name:'My Practice',exact:true}).click();page.off('dialog',accept);assert.equal(acceptedDialogs,1,'accepted workspace change asks once');assert.equal(await page.evaluate(()=>OB_MARKETPLACE_WORKSPACE.context().workspace),'practice');assert.equal(await page.evaluate(()=>qa.writes.length),1,'discarding edit never publishes');
  assert.equal(await page.locator('#golive-label').textContent(),'You are offline','mode and publication changes never change personal presence');
  await page.evaluate(()=>{qa.authorized=false;OB_MARKETPLACE_WORKSPACE.clear();});assert.equal(await page.locator('#ob-main-workspace-switch').count(),0);assert.equal(await page.locator('#mpw-mode-nav').count(),0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'no horizontal viewport overlap');
  await context.close();
 }
 console.log(JSON.stringify({status:'PASS',viewports:2,captures:6,scope:'source module with synthetic identities and lifecycle adapter; no hosted or media acceptance'}));
}finally{await browser.close();}
