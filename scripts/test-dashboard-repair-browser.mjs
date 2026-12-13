import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {elementRange} from '../lib/build-expert-shell.mjs';
const require=createRequire(import.meta.url),{chromium}=require(process.env.OWNLYBIZ_PLAYWRIGHT_PATH || 'playwright');
const source=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const records=fs.readFileSync(new URL('../assets/expert-records.js',import.meta.url),'utf8');
const css=fs.readFileSync(new URL('../assets/expert-records.css',import.meta.url),'utf8');
function section(a,b){const start=source.indexOf(a),end=source.indexOf(b,start+a.length);assert(start>=0&&end>start,a);return source.slice(start,end);}
function element(id){const r=elementRange(source,id);return source.slice(r.start,r.end);}
// Parse every executable inline script with the HTML parser boundary, including preview generators.
let scripts=0;for(const m of source.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)){if(/\bsrc=|type=["'](?:application\/ld\+json|application\/json)/i.test(m[1])||!m[2].trim())continue;new vm.Script(m[2],{filename:'inline-'+(++scripts)});}
assert(source.lastIndexOf('/assets/expert-records.js')>source.lastIndexOf('/assets/session-packages-client.js'));
assert.equal((source.match(/src="\/assets\/expert-records.js"/g)||[]).length,1);
assert(!source.includes('id="admin-tab-bar"'));
const historyMarkup=element('db-panel-sessions');assert.doesNotMatch(historyMarkup,/Strategy Review|Business Planning|Priya Tran|Daniel Wong/);
const sidebar=element('view-6').split('<!-- MAIN -->')[0];
for(const destination of ['dashboard','experts','revenue','analytics','payouts','fee-config','platform-settings','platform-payments','promotions','moderation','privacy-gdpr'])assert(sidebar.includes("'"+destination+"'"),destination+' kept in sidebar');
assert(sidebar.includes('ob-admin-tracking-nav'));
const nativeNav=section('function dbNav(el, panel) {','// ===== EXPERT LIVE SESSION =====');
const legacyNav=section('  const _origDbNav=window.dbNav;','  const _origAdminNav=window.adminNav;');
const canonicalRoute=section('  function applyDashRoute(route,generation){','  function applyAdminRoute(route){');
const nativeAdmin=section('function adminNav(el, panel) {','// ===== ADMIN REVENUE CHART =====');
const canonicalAdmin=section('  window.adminNav = function(el, panel){\n    document.querySelectorAll',"  document.addEventListener('click', function(e){");
const switchLoader=section('  const _origSwitchView=window.switchView;','  /* ── Logout');
const login=section('    window.handleMarketingLogin = async function() {','  </script>').trim();
const wireLogin=section('  function _wireLoginForm() {','  /* ══════════════════════════════════════════════════════');
const fixture=`<!doctype html><html><head><style>:root{--text:#241a15;--text-mid:#66594e;--white:#fff;--gray-200:#ded6cf;--cream:#f7f1e8;--terra:#c4622d}*{box-sizing:border-box}body{font:16px Arial;margin:20px}.db-tab-panel{display:none}.db-tab-panel.active{display:block}${css}</style></head><body><div id="view-3" class="active"><nav><button class="db-nav-item" data-ob-panel="sessions" onclick="dbNav(this,'sessions')">History</button><button class="db-nav-item" data-ob-panel="messages" onclick="dbNav(this,'messages')">Messages</button><button class="db-nav-item" data-ob-panel="overview" onclick="dbNav(this,'overview')">Overview</button></nav><h1 id="db-page-title"></h1>${historyMarkup}<section id="db-panel-messages" class="db-tab-panel"></section><section id="db-panel-overview" class="db-tab-panel"></section></div><div id="mkt-page-login">${element('mkt-login-form')}</div><div class="admin-nav-item"></div><div id="admin-panel-analytics" class="admin-tab-panel"></div><div id="admin-panel-platform-settings" class="admin-tab-panel"></div><div id="admin-page-title"></div></body></html>`;
const browser=await chromium.launch({headless:true,...(process.env.OWNLYBIZ_CHROME_PATH?{executablePath:process.env.OWNLYBIZ_CHROME_PATH}:{})});
const context=await browser.newContext({viewport:{width:1100,height:900}}),outbound=[];
await context.route('**/*',route=>{if(route.request().isNavigationRequest()&&route.request().url().startsWith('http://localhost/'))return route.fulfill({contentType:'text/html',body:fixture});outbound.push(route.request().url());return route.abort();});
const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
async function boot(reload=false){
 if(reload)await page.reload();else await page.goto('http://localhost/dash/fixture/sessions');
 await page.evaluate(()=>{
  sessionStorage.setItem('ob_t','fixture-a');sessionStorage.setItem('ob_u',JSON.stringify({id:'expert-a',role:'expert'}));
  window.qa={calls:[],pending:[],hooks:{},mode:'rows',details:'messages',defer:false};window.OWNLYBIZ_API_URL='http://localhost';
  window.obResolveAuthToken=()=>sessionStorage.getItem('ob_t');window.OB_CLIENT_CONTEXT={register:(key,hooks)=>qa.hooks[key]=hooks};
  window.fetch=(url,options={})=>{qa.calls.push({url:String(url),method:options.method||'GET'});let data;
   if(String(url).includes('/auth/login'))return new Promise(resolve=>qa.loginResolve=resolve);
   if(String(url).includes('/api/sessions?'))data={sessions:qa.mode==='empty'?[]:[{id:'session-1',client_name:'Real Client',channel:'video',status:'ended',started_at:1781000000,created_at:1781000000,duration_secs:60},{id:'cancelled-1',client_name:'Cancelled Client',channel:'chat',status:'cancelled',created_at:1781000000}]};
   else if(String(url).includes('/api/admin/experts/'))data={dashboard:{recent_sessions:[{id:'admin-session',client_name:'Viewed expert client',channel:'video',status:'ended',started_at:1781000000}]}};
   else data={session:{id:'session-1'},messages:qa.details==='empty'?[]:[{sender_name:'<img src=x onerror="window.pwned=true">',content:'Hello <script>pwned=true<\/script>',sent_at:1781000001}]};
   if(qa.mode==='page' && String(url).includes('/api/sessions?'))data={sessions:String(url).includes('offset=30')?[]:Array.from({length:30},(_,i)=>({id:'page-'+i,client_name:'Page client '+i,status:'ended',channel:'chat',started_at:1781000000}))};
   if(qa.mode==='timeout')return new Promise((resolve,reject)=>options.signal.addEventListener('abort',()=>reject(new DOMException('Timed out','AbortError')),{once:true}));
   const response={ok:qa.mode!=='error',json:async()=>data};if(qa.defer)return new Promise(resolve=>qa.pending.push(()=>resolve(response)));return Promise.resolve(response);
  };
  window.closeDbSidebar=()=>{};window.syncBottomTabs=()=>{};window.READY=false;window.Auth={isExpert:true,isAdmin:false};
  window.routeApplicationGeneration=1;window.applyingRoute=false;window.clean=x=>String(x||'');window.canonicalDashboardPanel=x=>x;window.dashboardUrl=()=>'';
  window.supportSessionActive=()=>false;window.userRole=()=>JSON.parse(sessionStorage.getItem('ob_u')).role;window.liveSessionParam=()=>'';
  window.dashRouteStillCurrent=()=>true;window.findByOnclick=(selector,panel)=>document.querySelector('[data-ob-panel="'+panel+'"]');window.dashboardPanelReady=()=>true;window.loadDashboard=()=>{};
  window.switchView=()=>{};window._markRouteReady=()=>{};window.obExpertRecordedSessionPayment=()=>({amount:'$12.00 recorded share'});
  window.obBeginAuthAttempt=()=>({signal:new AbortController().signal});window.obAuthAttemptCurrent=()=>true;window.obFriendlyLoginError=()=> 'Sign in failed';window.$=id=>document.getElementById(id);
 });
 for(const content of [nativeNav,legacyNav,canonicalRoute,records,login,wireLogin])await page.addScriptTag({content});
 await page.evaluate(()=>{_wireLoginForm();applyDashRoute({slug:'fixture',panel:'sessions'},1);});
 await page.getByText('Real Client',{exact:true}).waitFor();
}
try{
 await boot();assert.equal(await page.evaluate(()=>qa.calls.filter(c=>c.url.includes('/api/sessions?')).length),1,'cold deep route loads before health READY');
 await boot(true);assert.equal(await page.getByText('Strategy Review',{exact:false}).count(),0,'hard reload cannot reveal samples');
 await page.getByRole('button',{name:'Completed',exact:true}).click();assert.equal(await page.getByText('Cancelled Client',{exact:true}).count(),0);
 await page.getByRole('button',{name:'Cancelled',exact:true}).click();assert.equal(await page.getByText('Real Client',{exact:true}).count(),0);
 await page.evaluate(()=>{qa.mode='empty';OBExpertRecords.navigate('sessions',true);});await page.getByText('No sessions yet.',{exact:false}).waitFor();
 await page.evaluate(()=>{qa.mode='error';OBExpertRecords.navigate('sessions',true);});await page.getByRole('alert').waitFor();assert.equal(await page.getByText('Real Client',{exact:true}).count(),0);
 await page.evaluate(()=>qa.mode='rows');await page.getByRole('button',{name:'Try again',exact:true}).click();await page.getByText('Real Client',{exact:true}).waitFor();
 await page.evaluate(()=>{qa.mode='page';OBExpertRecords.navigate('sessions',true);});await page.getByRole('button',{name:'Load more sessions',exact:true}).click();await page.waitForFunction(()=>qa.calls.some(c=>c.url.includes('offset=30')));await page.waitForFunction(()=>!Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='Load more sessions'));assert.equal(await page.locator('.ob-record-row').count(),30,'paging retains genuine rows once');
 await page.evaluate(()=>{qa.mode='timeout';OBExpertRecords.navigate('sessions',true);});await page.getByRole('alert').waitFor({timeout:15000});await page.evaluate(()=>qa.mode='rows');await page.getByRole('button',{name:'Try again',exact:true}).click();await page.getByText('Real Client',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Messages',exact:true}).click();await page.getByRole('button',{name:'View conversation',exact:true}).waitFor();assert.equal(await page.locator('#db-panel-messages').getByText('Cancelled Client',{exact:true}).count(),0,'unstarted cancellation is absent from conversations');assert.equal(await page.locator('#db-panel-sessions').getByText('Cancelled Client',{exact:true}).count(),1,'cancelled record remains available in Session History');
 await page.getByRole('button',{name:'View conversation',exact:true}).click();await page.getByText('Hello <script>pwned=true</script>',{exact:true}).waitFor();assert.equal(await page.evaluate(()=>!!window.pwned),false);assert.equal(await page.locator('.ob-record-transcript input,.ob-record-transcript textarea').count(),0);
 await page.getByRole('button',{name:'Back to conversations',exact:true}).click();await page.evaluate(()=>qa.details='empty');await page.getByRole('button',{name:'View conversation',exact:true}).click();await page.getByText('No text messages were sent in this session.',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Back to conversations',exact:true}).click();await page.evaluate(()=>qa.mode='error');await page.getByRole('button',{name:'View conversation',exact:true}).click();await page.getByText('Could not load this conversation.',{exact:false}).waitFor();
 await page.evaluate(()=>{qa.mode='rows';qa.details='messages';qa.defer=true;OBExpertRecords.navigate('messages',true);});await page.getByRole('button',{name:'Overview',exact:true}).click();await page.evaluate(()=>{qa.pending.splice(0).forEach(fn=>fn());});assert.equal(await page.locator('#db-panel-overview.active').count(),1);
 await page.evaluate(()=>{qa.defer=true;dbNav(document.querySelector('[data-ob-panel=sessions]'),'sessions');});await page.waitForTimeout(50);await page.evaluate(()=>{qa.hooks['expert-records'].teardown();sessionStorage.setItem('ob_t','fixture-b');sessionStorage.setItem('ob_u',JSON.stringify({id:'expert-b',role:'expert'}));qa.pending.splice(0).forEach(fn=>fn());});assert.equal(await page.getByText('Real Client',{exact:true}).count(),0,'old account response cannot publish');
 await page.locator('#mkt-login-email').fill('expert@example.test');await page.locator('#mkt-login-pass').fill('test-password');await page.locator('#mkt-login-pass').press('Enter');await page.waitForFunction(()=>!!qa.loginResolve);await page.locator('#mkt-login-pass').press('Enter');assert.equal(await page.evaluate(()=>qa.calls.filter(c=>c.url.includes('/auth/login')).length),1,'Enter is one pending sign in');
 await page.evaluate(()=>qa.loginResolve({ok:false,status:401,json:async()=>({error:'Invalid'})}));await page.waitForFunction(()=>!document.getElementById('mkt-login-btn').disabled);
 await page.evaluate(()=>{window.obCompleteAdminMfaLogin=()=>new Promise((resolve,reject)=>qa.mfaReject=reject);});await page.locator('#mkt-login-pass').press('Enter');await page.evaluate(()=>qa.loginResolve({ok:true,status:200,json:async()=>({mfa_required:true})}));await page.waitForFunction(()=>!!qa.mfaReject);await page.locator('#mkt-login-pass').press('Enter');assert.equal(await page.evaluate(()=>qa.calls.filter(c=>c.url.includes('/auth/login')).length),2,'MFA does not restart password login');await page.evaluate(()=>qa.mfaReject(new Error('Cancelled')));
 await page.evaluate(()=>{qa.adminCounts={analytics:0,settings:0,dashboard:0,experts:0};window.OwnlyAPI={loadAdminAnalytics:()=>qa.adminCounts.analytics++,loadAdminSettings:()=>qa.adminCounts.settings++};window.loadAdminDashboard=()=>qa.adminCounts.dashboard++;window.loadAdminExperts=()=>qa.adminCounts.experts++;window.renderAdminExperts=()=>{};window.buildAdminChart=()=>{};window.READY=true;window.Auth={isAdmin:true};history.replaceState({},'','/admin/analytics');});
 for(const content of [nativeAdmin,canonicalAdmin,switchLoader])await page.addScriptTag({content});await page.evaluate(()=>{switchView(6);adminNav(document.querySelector('.admin-nav-item'),'analytics');});await page.waitForTimeout(190);assert.deepEqual(await page.evaluate(()=>qa.adminCounts),{analytics:1,settings:0,dashboard:0,experts:0});
 await page.evaluate(()=>adminNav(document.querySelector('.admin-nav-item'),'platform-settings'));await page.waitForTimeout(80);assert.equal(await page.evaluate(()=>qa.adminCounts.settings),1);
 await page.setViewportSize({width:390,height:844});await page.evaluate(()=>{qa.defer=false;qa.mode='rows';dbNav(document.querySelector('[data-ob-panel=sessions]'),'sessions');});await page.getByText('Real Client',{exact:true}).waitFor();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await page.evaluate(()=>{sessionStorage.setItem('ob_t','fixture-admin');sessionStorage.setItem('ob_u',JSON.stringify({id:'owner',role:'admin'}));window._adminViewingExpertId='viewed-expert';qa.hooks['expert-records'].teardown();OBExpertRecords.navigate('sessions',true);});await page.getByText('Viewed expert client',{exact:true}).waitFor();assert.equal(await page.locator('.ob-record-actions button').count(),0,'admin view never requests private participant transcript');assert(await page.evaluate(()=>qa.calls.some(c=>c.url.includes('/api/admin/experts/viewed-expert/dashboard'))));
 await page.evaluate(()=>{qa.defer=true;OBExpertRecords.navigate('sessions',true);window._adminViewingExpertId='different-expert';qa.pending.splice(0).forEach(fn=>fn());});await page.waitForTimeout(25);assert.equal(await page.getByText('Viewed expert client',{exact:true}).count(),0,'previous viewed expert response is fenced');
 assert.deepEqual(errors,[]);assert.deepEqual(outbound,[]);
 console.log(JSON.stringify({status:'PASS',inlineScriptsParsed:scripts,checks:['cold deep route and hard reload before health','real filters, empty, error, retry','messages omit unstarted cancellations','read-only escaped transcript, empty and retry','late navigation and identity response fences','Enter one request and MFA pending protection','one admin request per selected panel','sidebar destinations preserved','mobile records width'],networkRequests:0}));
}finally{await browser.close();}
