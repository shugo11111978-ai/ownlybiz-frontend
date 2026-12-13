import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {htmlTokens} from '../lib/build-expert-shell.mjs';
const require=createRequire(import.meta.url),{chromium}=require(process.env.OWNLYBIZ_PLAYWRIGHT_PATH||'playwright');
const front=new URL('../',import.meta.url),source=fs.readFileSync(new URL('index.html',front),'utf8');
const output=process.env.OWNLYBIZ_SYNTHETIC_RENDER_DIR;
const fontBytes=fs.readFileSync(new URL('assets/fonts/dm-sans-variable.ttf',front));
assert(output&&path.isAbsolute(output)&&fs.readdirSync(output).length===0);
const read=n=>fs.readFileSync(new URL(n,front),'utf8');
function fn(name){const a=source.indexOf('  function '+name+'(');assert(a>=0,name);const b=source.indexOf('\n  function ',a+5);assert(b>a,name);return source.slice(a,b);}
const styleStart=source.lastIndexOf('  function addStyle(){',source.indexOf("'.ob-mp-status-pill"));
const nativeStyle=source.slice(styleStart,source.indexOf('\n  function ',styleStart+5));
const styles=htmlTokens(source).map(t=>{
 if(t.type==='raw'&&/^<style\b/i.test(t.value))return t.value;
 if(t.type==='tag'&&/^<link\b/i.test(t.value)){const m=t.value.match(/href="(\/assets\/[^"?]+\.css)(?:\?[^"]*)?"/);if(m)return '<style>'+read(m[1].slice(1))+'</style>';}
 return '';
}).join('\n');
const keys=['reviews','promotions','free_minutes','calendar_integrations','prepaid_credits','reader_earnings','commission_policies','manual_payouts','automatic_payouts','financial_exports','reader_accounts','chat','voice','video','bookings','written_readings','packages','groups','ai','reader_rates','reader_availability'];
const limits={reader_seats:2,human_concurrency:2,media_concurrency:2,chat_concurrency:1};
const prep={version:'marketplace-preparation.v5',expert_id:'synthetic-owner',revision:1,state:{catalog_version:5,enabled:true,admin_features:Object.fromEntries(keys.map(k=>[k,true])),owner_features:Object.fromEntries(keys.map(k=>[k,true])),admin_limits:limits,owner_limits:limits},readiness:{ready:true,readerWorkspace:{enabled:true,code:'ready'}},catalog:Object.fromEntries(keys.map(k=>[k,{label:k.replaceAll('_',' '),group:'Services and team'}])),features:Object.fromEntries(keys.map(k=>[k,{allowed:true,selected:true,ready:k!=='calendar_integrations'&&k!=='automatic_payouts',effective:k!=='calendar_integrations'&&k!=='automatic_payouts'}])),effective_limits:limits};
const finance={role:'owner',capabilities:{manual_payouts:{effective:true},commission_policies:{effective:true}},members:[{id:'synthetic-member',name:'Synthetic Reader',status:'active'}],policies:[],acceptances:[],payouts:[],preferences:[],feeStatus:'TEST fixture. No payment or provider is contacted.',statements:[{membershipId:'synthetic-member',mode:'test',earnedCents:2500,reversedCents:0,paidCents:0,heldCents:0,reservedCents:0,availableCents:2500,recoveryCents:0}]};
const browser=await chromium.launch({headless:true,executablePath:process.env.OWNLYBIZ_CHROME_PATH});
let phase="INIT",captures=0,probed=0;const failures=[];
async function capture(page,name,root){
 phase=name;
 await page.evaluate(async()=>{await document.fonts.load('14px "Ownlybiz DM Sans"');await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
 assert.equal(await page.evaluate(()=>document.fonts.check('14px "Ownlybiz DM Sans"')),true,'Local native DM Sans loaded');
 const result=await page.locator(root).evaluate(root=>{
  const rgba=s=>{const n=s.match(/[\d.]+/g)?.map(Number);return n&&n.length>=3?[n[0],n[1],n[2],n[3]??1]:[0,0,0,0];};
  const mix=(a,b)=>[a[0]*a[3]+b[0]*(1-a[3]),a[1]*a[3]+b[1]*(1-a[3]),a[2]*a[3]+b[2]*(1-a[3]),1];
  const lum=c=>c.slice(0,3).map(x=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;}).reduce((n,x,i)=>n+x*[.2126,.7152,.0722][i],0);
  const ratio=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
  function background(el){const ancestors=[];for(let e=el;e;e=e.parentElement)ancestors.unshift(e);return ancestors.reduce((c,e)=>mix(rgba(getComputedStyle(e).backgroundColor),c),[255,255,255,1]);}
  let count=0;const failures=[];
  for(const el of [root,...root.querySelectorAll('*')]){
   if(['OPTION','SCRIPT','STYLE'].includes(el.tagName))continue;
   const rect=el.getBoundingClientRect(),style=getComputedStyle(el);
   if(!rect.width||!rect.height||style.visibility!=='visible'||el.closest('[hidden]'))continue;
   const text=[...el.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())||(['INPUT','TEXTAREA','SELECT'].includes(el.tagName)&&el.type!=='checkbox'&&el.type!=='radio');
   if(!text)continue;count++;
   if(['INPUT','TEXTAREA','SELECT'].includes(el.tagName)&&el.type!=='checkbox'&&el.type!=='radio'&&!el.disabled){const probe=document.createElement('span');probe.style.backgroundColor='var(--ow-surface)';el.parentElement.append(probe);const expected=getComputedStyle(probe).backgroundColor;probe.remove();if(style.backgroundColor!==expected)failures.push({tag:el.tagName,cls:el.className,surfaceMismatch:true});}
   let bg=background(el),fg=rgba(style.color),opacity=1;for(let e=el;e;e=e.parentElement)opacity*=Number(getComputedStyle(e).opacity);fg[3]*=opacity;
   const contrast=ratio(mix(fg,bg),bg);
   if(contrast<4.5)failures.push({tag:el.tagName,cls:el.className,ratio:Math.round(contrast*100)/100});
   if(el.placeholder){const placeholder=rgba(getComputedStyle(el,'::placeholder').color);const r=ratio(mix(placeholder,bg),bg);if(r<4.5)failures.push({tag:el.tagName,cls:el.className,placeholder:true,ratio:Math.round(r*100)/100});}
  }
  const box=root.getBoundingClientRect();let painted=box.width>0&&box.height>0;for(let e=root;e;e=e.parentElement){const style=getComputedStyle(e);painted=painted&&style.display!=='none'&&style.visibility==='visible'&&Number(style.opacity)===1;}
  return {count,failures,painted,overflow:root.scrollWidth>root.clientWidth+1};
 });
 probed+=result.count;if(result.failures.length||result.overflow||!result.painted)failures.push({name,...result});
 await page.screenshot({path:path.join(output,name+'.png'),fullPage:false});captures++;
}
try{
 for(const [size,width,height]of [['desktop',1440,1000],['mobile',390,844]])for(const theme of ['light','dark']){
  const context=await browser.newContext({viewport:{width,height}});await context.route('**/*',route=>route.request().isNavigationRequest()&&route.request().url().startsWith('http://localhost/')?route.fulfill({contentType:'text/html',body:'<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">'+styles+'</head><body class="ob-ui-'+theme+' ownly-ready"></body></html>'}):route.request().url()==='http://localhost/assets/fonts/dm-sans-variable.ttf'?route.fulfill({contentType:'font/ttf',body:fontBytes}):route.abort());
  await context.routeWebSocket('**/*',socket=>socket.close());const page=await context.newPage();await page.goto('http://localhost/dash/synthetic/marketplace');
  await page.addScriptTag({content:nativeStyle+';addStyle();'});
  await page.evaluate(()=>{window.esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));window.attr=esc;document.body.insertAdjacentHTML('beforeend','<div id="view-3" class="view active" data-ob-workspace="marketplace" style="display:block;position:relative;min-height:100vh"><section id="db-panel-marketplace" class="active" style="padding:20px"><div id="ob-marketplace-dashboard-root"></div></section></div>');});
  await page.addScriptTag({content:['boolAttrs','selectedAttrs','availabilityValues','miniForm'].map(fn).join('\n')});
  await page.evaluate(()=>{document.getElementById('ob-marketplace-dashboard-root').innerHTML='<h1>Readers</h1><article class="ob-mp-mini"><h2>Synthetic Reader</h2><p>Reader profile · Offline</p>'+miniForm({id:'synthetic-reader',display_name:'Synthetic Reader',title:'Reader',status:'active',is_online:0})+'</article>';});
  await capture(page,size+'-'+theme+'-readers','#view-3');
  await page.evaluate(()=>{document.getElementById('ob-marketplace-dashboard-root').replaceChildren();window.__OB_TEST_HOOKS__={};});
  await page.addScriptTag({content:read('assets/marketplace-preparation.js')});
  await page.evaluate(data=>{__OB_TEST_HOOKS__.marketplacePreparation.mount({container:document.getElementById('ob-marketplace-dashboard-root'),expertId:'synthetic-owner',role:'owner',isCurrent:()=>true,request:async()=>data});},prep);await page.waitForSelector('.ob-mp-prep-choice');
  await capture(page,size+'-'+theme+'-services','#view-3');
  await page.evaluate(()=>document.querySelectorAll('.ob-mp-prep button,.ob-mp-prep input').forEach(e=>e.disabled=true));await capture(page,size+'-'+theme+'-services-disabled','#view-3');
  await page.evaluate(()=>{document.getElementById('ob-marketplace-dashboard-root').innerHTML='<div class="ob-mp-dash-head"></div><div id="ob-mp-new-wrap"></div><div class="ob-mp-mini-list"></div>';window.dbNav=()=>true;});
  await page.addScriptTag({content:read('assets/marketplace-workspace.js')});
  await page.evaluate(()=>{OB_MARKETPLACE_WORKSPACE.mount({settings:{expert_id:'synthetic-owner',enabled:true,website_enabled:true,website_published:true,website_revision:1},experts:[]},{isCurrent:()=>true,api:async()=>({memberships:[]})});OB_MARKETPLACE_WORKSPACE.show('website');});
  await capture(page,size+'-'+theme+'-website','#view-3');
  await page.addScriptTag({content:read('assets/marketplace-finance.js')});await page.evaluate(data=>OB_MARKETPLACE_FINANCE.open({expertId:'synthetic-owner',api:async()=>data}),finance);await page.waitForFunction(()=>document.querySelector('dialog.ob-finance')?.textContent.includes('Statement updated.'));
  await capture(page,size+'-'+theme+'-finance','.ob-finance');await page.evaluate(()=>OB_MARKETPLACE_FINANCE.closeAll());
  await page.goto('http://localhost/workspaces');await page.evaluate(()=>{sessionStorage.setItem('ob_reader_account_token','synthetic-only-token');window.OWNLYBIZ_API_URL='https://fixture.invalid';window.fetch=async url=>({ok:true,json:async()=>String(url).endsWith('/auth/me')?{user:{id:'synthetic-personal',role:'client',name:'Synthetic Reader'}}:{memberships:[{id:'synthetic-member',status:'active',business_name:'Synthetic Business',reader_name:'Synthetic Reader'}]}});});
  await page.addScriptTag({content:read('assets/reader-workspaces.js')});await page.waitForSelector('.rw-card');await capture(page,size+'-'+theme+'-workspaces','#ob-reader-workspaces');
  await page.goto('http://localhost/mini-suite/synthetic/synthetic-reader');await page.addScriptTag({content:nativeStyle+';addStyle();'});
  await page.evaluate(()=>{window.esc=v=>String(v??'');window.attr=esc;window.money=v=>'$'+Number(v).toFixed(2);window.restoreMiniRtcSurface=()=>{};window.miniSuiteState={tab:'profile',data:{owner:{name:'Synthetic Business'},expert:{id:'synthetic-reader',display_name:'Synthetic Reader',title:'Reader',bio:'Synthetic profile',reader_account_linked:true}},sessions:[],bookings:[],clients:[],messages:[]};});
  await page.addScriptTag({content:source.slice(source.indexOf('  function miniSuiteRoot(){'),source.indexOf('  function loadMiniSuite(tab){'))});await page.evaluate(()=>renderMiniSuite());await capture(page,size+'-'+theme+'-reader-suite','#ob-mini-suite-app');
  await page.addScriptTag({content:read('assets/reader-operations.js')});await page.evaluate(()=>{miniSuiteState.tab='operations';window.miniSuiteContext=()=>({});window.miniSuiteContextCurrent=()=>true;window.miniApi=async()=>({revision:1,document:{rates_cents:{chat:250,voice:250,video:250},online:false,schedule:{mode:'independent',timezone:'UTC',weekly:[[],[{start_time:'09:00',end_time:'17:00'}],[],[],[],[],[]],exceptions:[]}},policy:{minimum_rate_cents:50,maximum_rate_cents:1000,chat_concurrency:1},features:Object.fromEntries(['reader_rates','reader_availability','chat','voice','video'].map(k=>[k,{effective:true}]))});renderMiniSuite();});await page.waitForSelector('.reader-operations form');await capture(page,size+'-'+theme+'-operations','#ob-mini-suite-app');
  await page.evaluate(()=>{document.querySelector('.reader-operations form').setAttribute('aria-busy','true');document.querySelectorAll('.reader-operations input,.reader-operations select,.reader-operations button').forEach(e=>e.disabled=true);});await capture(page,size+'-'+theme+'-operations-disabled','#ob-mini-suite-app');
  await page.goto('http://localhost/public-chips');await page.addScriptTag({content:nativeStyle+';addStyle();'});await page.evaluate(()=>{document.body.innerHTML='<div id="view-4" class="ob-mp-site-mode" style="display:block;padding:32px;background:white"><span class="ob-mp-status-pill">Available</span><span class="ob-mp-status-pill busy">In session</span><span class="ob-mp-status-pill offline">Offline</span><span class="ob-mp-score">4.9 rating</span><span class="ob-mp-icons"><span class="ob-mp-chan">Chat</span><span class="ob-mp-chan off">Voice</span></span></div>';});await capture(page,size+'-'+theme+'-public-chips','#view-4');
  await context.close();
 }
 for(const [size,width,height]of [['desktop',1440,1000],['mobile',390,844]])for(const board of ['Owner-Readers','Owner-Settings','Owner-Website','Owner-Money-Statement','Reader-Workspaces','Reader-Profile']){
  const context=await browser.newContext({viewport:{width,height}}),page=await context.newPage();const markup=fs.readFileSync(new URL('../../../../docs/marketplace-redesign-pack-20261114/mockups/'+board+'.html',front),'utf8');
  await context.route('**/*',r=>r.request().isNavigationRequest()&&r.request().url()==='http://localhost/mockup'?r.fulfill({contentType:'text/html',body:markup}):r.request().url()==='http://localhost/assets/fonts/dm-sans-variable.ttf'?r.fulfill({contentType:'font/ttf',body:fontBytes}):r.abort());await context.routeWebSocket('**/*',s=>s.close());await page.goto('http://localhost/mockup');await page.addStyleTag({content:'@font-face{font-family:"DM Sans";font-style:normal;font-weight:100 1000;src:url("/assets/fonts/dm-sans-variable.ttf") format("truetype")}'});await page.evaluate(async()=>{await document.fonts.load('14px "DM Sans"');await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});await page.screenshot({path:path.join(output,'mockup-'+size+'-'+board+'.png'),fullPage:false});captures++;await context.close();
 }
 fs.writeFileSync(path.join(output,'contrast.json'),JSON.stringify({probed,failures},null,2)+'\n');assert.equal(failures.length,0,'Rendered contrast/overflow failures; see synthetic contrast.json');
 // Execute native preference functions; no full bootstrap or account data.
 const context=await browser.newContext(),page=await context.newPage();await context.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<html><body><div id="view-3"><div class="db-topbar"><div></div></div></div><div id="view-6"><div class="admin-topbar"><div></div></div></div></body></html>'}));await page.goto('http://localhost/theme');await page.evaluate(()=>{window.isPublicExpertContext=()=>false;});
 await page.addScriptTag({content:['applyUiTheme','installUiThemeToggle','applyAdminTheme','ensureAdminThemeToggle'].map(fn).join('\n')});await page.evaluate(()=>installUiThemeToggle());assert(await page.locator('body').evaluate(e=>e.classList.contains('ob-ui-light')));await page.evaluate(()=>{applyUiTheme('dark');installUiThemeToggle();});assert.equal(await page.evaluate(()=>localStorage.getItem('ob_ui_theme')),'dark');await page.evaluate(()=>{ensureAdminThemeToggle();});assert(await page.locator('body').evaluate(e=>e.classList.contains('ob-ui-dark')));await context.close();
 console.log(JSON.stringify({status:'PASS',viewports:2,themes:2,captures,probed,scope:'synthetic native Marketplace foundations; no hosted account or media acceptance'}));
}catch(error){fs.writeFileSync(path.join(output,'failure.json'),JSON.stringify({status:'HOLD',phase,captures,probed,failures},null,2)+'\n');throw error;}finally{await browser.close();}
