// Actual candidate document/assets, synthetic read responses, no network writes.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)(process.env.OWNLYBIZ_PLAYWRIGHT_PATH);
const base=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),output=process.env.OWNLYBIZ_TEST_ARTIFACT_DIR;
assert(output,'A fresh evidence directory is required');
const user={id:'shell-admin',name:'Shell Admin',email:'shell-admin@example.invalid',role:'admin',is_verified:1};
const expert={id:'shell-expert',name:'Shell Expert',slug:'shell-expert',email:'shell-expert@example.invalid',role:'expert',is_verified:1,is_active:1,approval_status:'approved',subscription_plan:'pro',subscription_status:'active',subscription_cancel_at_period_end:1,subscription_current_period_end:1900000000};
const jwt=u=>'eyJhbGciOiJub25lIn0.'+Buffer.from(JSON.stringify({id:u.id,role:u.role,exp:4102444800})).toString('base64url')+'.synthetic';
const settings={security_level:'light',security_turnstile_enabled:'0',platform_email_from_name:'Fixture sender',security_policy:{level:'light',turnstile_configured:false,turnstile_actions:[]}};
const access={state:{expert_id:expert.id,revision:1,access_plan:null,feature_overrides:{},quantity_overrides:{}},catalog:{plans:['starter','pro','scale'],features:{},quantities:{}},effective:{plan_id:'pro',plan_source:'subscription',account_blockers:[],features:{},quantities:{}},billing:{has_subscription:true,subscription_plan:'pro',subscription_status:'active'}};
const result={status:'RUNNING',syntheticOnly:true,cases:[],screenshots:[],writes:[],errors:[]};
let holdSettings=false,held=[],holdStatus=true,statusHeld=[],settingsReads=0,settingsPending=0;
function data(p,currentUser){
 if(p==='/api/auth/me')return {user:currentUser,profile:currentUser.role==='expert'?expert:null};
 if(p==='/api/security/config')return {security:{turnstile_actions:[]}};
 if(p==='/api/admin/settings')return {settings};
 if(p==='/api/admin/settings/stripe-step-up/status')return {success:true,passkey_enrolled:true,passkey_count:2,recovery_codes_remaining:3};
 if(p==='/api/admin/dashboard')return {stats:{total_experts:1,active_experts:1},subscription_cancellations:{scheduled_count:2},recent_signups:[],recent_sessions:[],tier_breakdown:{}};
 if(p==='/api/admin/experts')return {experts:[expert],total:1};
 if(p==='/api/admin/experts/'+expert.id+'/profile')return {user:expert,profile:expert,ai_chat:{enabled:0}};
 if(p==='/api/admin/experts/'+expert.id+'/dashboard')return {dashboard:{stats:{},recent_sessions:[]}};
 if(p==='/api/expert-access/admin/experts/'+expert.id)return access;
 if(p==='/api/admin/experts/'+expert.id+'/marketplace')return {marketplace:{},categories:[]};
 if(p==='/api/admin/experts/'+expert.id+'/group-sessions')return {group_sessions:{},requests:[]};
 if(p==='/api/experts/me/dashboard')return {profile:expert,stats:{},recent_sessions:[],monthly_revenue:[]};
 if(p==='/api/experts/rates')return {rates:{chat_pm:1,voice_pm:2,video_pm:3}};
 if(p==='/api/sessions')return {sessions:[]};
 if(p==='/api/domains/me')return {slug:expert.slug};
 if(p==='/api/bookings/me')return {bookings:[]};
 if(p==='/api/experts/me/clients')return {clients:[]};
 return null;
}
const browser=await chromium.launch({headless:true,executablePath:process.env.OWNLYBIZ_CHROME_PATH,args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost']});
async function contextFor(currentUser,theme='light'){
 const context=await browser.newContext({viewport:{width:1512,height:1000},serviceWorkers:'block'});
 await context.routeWebSocket('**/*',socket=>socket.close());
 await context.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url()),p=url.pathname,method=req.method();
  const fulfill=(value,status=200)=>route.fulfill({status,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(value)}).catch(()=>{});
  if(method==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET, OPTIONS'}});
  if(method!=='GET'){result.writes.push({p,method});return fulfill({error:'Synthetic fixture prohibits writes'},405);}
  if(p.startsWith('/api/')){
   const value=data(p,currentUser);
   if(p==='/api/admin/settings'){
    settingsReads++;settingsPending++;
    const reply=value=>fulfill(value).finally(()=>{settingsPending--;});
    if(holdSettings){held.push(value=>reply({settings:{...settings,...value}}));return;}
    return reply(value);
   }
   if(p==='/api/admin/settings/stripe-step-up/status'&&holdStatus){statusHeld.push(override=>fulfill(override||value));return;}
   return fulfill(value===null?{error:'Unconfigured synthetic endpoint'}:value,value===null?404:200);
  }
  if(url.hostname==='ownlybiz.com'){
   if(req.isNavigationRequest())return route.fulfill({contentType:'text/html',body:fs.readFileSync(path.join(base,'index.html'))});
   const filename=path.resolve(base,'.'+decodeURIComponent(p));assert(filename.startsWith(base+path.sep));
   if(fs.existsSync(filename)&&fs.statSync(filename).isFile())return route.fulfill({path:filename});
   return route.fulfill({status:404,body:''});
  }
  return route.abort();
 });
 await context.addInitScript(({user,token,theme})=>{sessionStorage.setItem('ob_t',token);sessionStorage.setItem('ob_u',JSON.stringify(user));localStorage.setItem('ob_ui_theme',theme);},{user:currentUser,token:jwt(currentUser),theme});
 return context;
}
async function waitHeld(page){for(let n=0;n<60&&!held.length;n++)await page.waitForTimeout(50);assert(held.length,'Expected a held Security refresh');}
async function selectAdminTheme(page,theme){
 // The native control persists ob_ui_theme; boot owners reapply that preference.
 // Direct body class writes create a state the application never requested.
 const toggle=page.locator('#view-6 [data-ob-ui-theme-toggle]');
 await toggle.waitFor({state:'visible'});assert.equal(await toggle.count(),1);
 const current=await page.evaluate(()=>localStorage.getItem('ob_ui_theme'));
 assert(['light','dark'].includes(current),'Native theme preference is initialized');
 assert.equal(await page.locator('body.ob-ui-'+current).count(),1,'Displayed theme matches saved preference before selection');
 if(current!==theme)await toggle.click();
 assert.equal(await page.evaluate(()=>localStorage.getItem('ob_ui_theme')),theme,'Native theme selection persists');
 assert.equal(await page.locator('body.ob-ui-'+theme).count(),1);
 assert.equal(await page.locator('body.ob-ui-light.ob-ui-dark').count(),0);
 assert.equal(await toggle.getAttribute('aria-label'),'Switch to '+(theme==='dark'?'light':'dark')+' mode');
}
async function contrast(page,selector){
 return page.locator(selector).first().evaluate(el=>{
  const rgba=value=>(value.match(/[\d.]+/g)||[]).map(Number);
  const over=(fg,bg)=>{const a=fg[3]??1;return [0,1,2].map(i=>fg[i]*a+bg[i]*(1-a));};
  const layers=[];for(let node=el;node;node=node.parentElement)layers.push(rgba(getComputedStyle(node).backgroundColor));
  let bg=[255,255,255];for(const layer of layers.reverse())bg=over(layer,bg);
  const fg=over(rgba(getComputedStyle(el).color),bg);
  const lum=rgb=>rgb.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
  return (Math.max(lum(fg),lum(bg))+.05)/(Math.min(lum(fg),lum(bg))+.05);
 });
}
try{
 const context=await contextFor(user);
 try{
  const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>result.errors.push({message:e.message,stack:e.stack}));
  await page.goto('https://ownlybiz.com/admin/security',{waitUntil:'domcontentloaded',timeout:30000});
  await page.locator('#admin-panel-security.active #sec-level').waitFor({state:'attached'});
  assert.equal(new URL(page.url()).pathname,'/admin/security');
  const register=page.locator('#ob-admin-register-passkey-btn');assert(await register.isDisabled());assert.match(await register.textContent(),/Checking/);
  for(let n=0;n<60&&!statusHeld.length;n++)await page.waitForTimeout(50);assert(statusHeld.length,'Initial passkey status held');
  const oldStatus=statusHeld.splice(0);
  await page.locator('#admin-security-content button').filter({hasText:/^Refresh$/}).click();
  for(let n=0;n<60&&!statusHeld.length;n++)await page.waitForTimeout(50);assert(statusHeld.length,'Refreshed passkey status held');
  holdStatus=false;await Promise.all(statusHeld.map(reply=>reply()));statusHeld=[];
  await page.waitForFunction(()=>document.getElementById('ob-admin-login-mfa-status').textContent.startsWith('Protected:'));
  await Promise.all(oldStatus.map(reply=>reply({success:true,passkey_enrolled:false,passkey_count:0,recovery_codes_remaining:0})));await page.waitForTimeout(150);
  assert.match(await page.locator('#ob-admin-login-mfa-status').textContent(),/^Protected:/,'Old MFA response cannot repaint refreshed enrollment');
  assert.equal(await register.textContent(),'Register another passkey');assert(!(await register.isDisabled()));
  assert.equal(await page.locator('#admin-security-content h1').count(),0);assert.equal(await page.locator('#admin-page-title').textContent(),'Security Center');
  const input=page.locator('#sec-email-from-name');await input.fill('Unsaved fixture draft');
  const node=await input.elementHandle();
  // This endpoint is shared: cold Security + its explicit Refresh read twice,
  // while ensureRtcSettingsCard also reads at 500/1800/3600ms on page boot.
  // Preserve the draft/node through those boots, then measure strict whole-page
  // steady-state deltas. Finish them before holding individual Refresh replies.
  await page.waitForFunction(()=>{const nav=performance.getEntriesByType('navigation')[0];return nav&&nav.domContentLoadedEventEnd>0&&performance.now()-nav.domContentLoadedEventEnd>=4000;});
  for(let n=0;n<60&&settingsPending;n++)await page.waitForTimeout(50);
  assert.equal(settingsPending,0,'All startup settings responses completed');
  assert.equal(settingsReads,5,'Two requested Security reads plus three RTC startup reads');
  assert.equal(await input.inputValue(),'Unsaved fixture draft');assert(await node.evaluate(el=>el.isConnected),'Startup consumers must not replace the Security form');
  const reads=settingsReads;
  await page.waitForTimeout(2800);
  assert.equal(await input.inputValue(),'Unsaved fixture draft');assert(await node.evaluate(el=>el.isConnected),'Timed boot and DOM mutations must not replace the form');assert.equal(settingsReads,reads,'No settings fetch loop after settled load');
  result.cases.push('Cold direct Security route has one stable form and loading MFA presentation');
  // Native Refresh twice: newer response wins, older response cannot reset it.
  holdSettings=true;
  const refresh=page.locator('#admin-security-content button').filter({hasText:/^Refresh$/});
  await refresh.click();await waitHeld(page);const first=held.shift();
  await refresh.click();await waitHeld(page);const second=held.shift();
  await second({platform_email_from_name:'Newest response'});await page.waitForFunction(()=>document.getElementById('sec-email-from-name').value==='Newest response');
  await first({platform_email_from_name:'Stale response'});await page.waitForTimeout(150);assert.equal(await input.inputValue(),'Newest response');
  // Edits made after requesting refresh must survive its late response.
  await refresh.click();await waitHeld(page);const editing=held.shift();await input.fill('Edited after refresh');
  await editing({platform_email_from_name:'Late overwrite'});await page.waitForTimeout(150);assert.equal(await input.inputValue(),'Edited after refresh');
  // Navigate away with pending refresh, then back through actual history.
  await refresh.click();await waitHeld(page);const leaving=held.shift();
  await page.locator('.admin-nav-item[onclick*="dashboard"]').first().click();await page.waitForURL('**/admin/dashboard');
  await leaving({platform_email_from_name:'Hidden overwrite'});holdSettings=false;
  await page.goBack();await page.locator('#admin-panel-security.active #sec-level').waitFor({state:'attached'});assert.equal(new URL(page.url()).pathname,'/admin/security');assert.equal(await input.inputValue(),'Edited after refresh');
  result.cases.push('Native Refresh latest response wins; edits and navigation reject late settings responses');
  await page.reload({waitUntil:'domcontentloaded'});await page.locator('#admin-panel-security.active #sec-level').waitFor({state:'attached'});assert.equal(await input.inputValue(),'Fixture sender');
  await page.locator('.admin-nav-item[onclick*="dashboard"]').first().click();await page.waitForURL('**/admin/dashboard');
  await page.locator('a.ob-admin-cancellation-link').waitFor();assert.match(await page.locator('a.ob-admin-cancellation-link').textContent(),/2/);
  await page.locator('#ob-admin-security-nav').click();await page.waitForURL('**/admin/security');await page.locator('#admin-panel-security.active').waitFor();
  result.cases.push('Reload, click navigation and browser back use the existing Security route owner');
  for(const theme of ['light','dark'])for(const width of [1512,390]){
   await page.setViewportSize({width,height:1000});await selectAdminTheme(page,theme);
   await page.waitForFunction(()=>document.getElementById('ob-admin-login-mfa-status').textContent.startsWith('Protected:'));
   for(const selector of ['#ob-admin-login-mfa-status','.ob-prod-sec-badge','#sec-email-from-name'])assert(await contrast(page,selector)>=4.5,theme+' '+selector+' contrast');
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Security has no viewport overflow');
   const filename='security-'+theme+'-'+width+'.png';await page.screenshot({path:path.join(output,filename),fullPage:true});result.screenshots.push(filename);
  }
  await page.setViewportSize({width:1512,height:1000});
  await page.goto('https://ownlybiz.com/admin/experts?expertId='+expert.id,{waitUntil:'domcontentloaded'});
  await page.locator('[data-access="plan"]').waitFor();
  assert.match(await page.locator('#admin-panel-experts').textContent(),/Ends /);
  for(const theme of ['light','dark'])for(const width of [1512,390]){
   await page.setViewportSize({width,height:1000});await selectAdminTheme(page,theme);
   assert(await contrast(page,'[data-access="plan"]')>=4.5,theme+' access control contrast');assert(await contrast(page,'.ob-admin-expert-name')>=4.5,theme+' detail title contrast');
   const filename='expert-detail-'+theme+'-'+width+'.png';await page.screenshot({path:path.join(output,filename),fullPage:true});result.screenshots.push(filename);
  }
  result.cases.push('Security and actual expert detail are readable at desktop/mobile in both themes');
 }finally{await context.close();}
 // Each viewport owns an authenticated page; independent tail checks collect fixed
 // failure codes so a single late assertion cannot hide the other viewport.
 const tailFailures=[];result.logoutChecks=[];
 async function tailCheck(code,fn){try{await fn();result.logoutChecks.push({code,status:'PASS'});return true;}catch{tailFailures.push(code);result.logoutChecks.push({code,status:'FAIL'});return false;}}
 for(const width of [1512,390]){
  const expertContext=await contextFor(expert);
  try{
   const page=await expertContext.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>result.errors.push({message:e.message,stack:e.stack}));
   await page.setViewportSize({width,height:1000});
   const ready=await tailCheck('logout-'+width+'-dashboard-ready',async()=>{
    await page.goto('https://ownlybiz.com/dash/shell-expert',{waitUntil:'domcontentloaded',timeout:30000});
    await page.waitForFunction(({id,name})=>{const view=document.querySelector('#view-3.active'),profile=window._currentExpert||{},label=view&&view.querySelector('.db-expert-name');return !!view&&label&&label.textContent===name&&String(profile.user_id||profile.id||'')===id&&document.body.classList.contains('ownly-ready')&&!document.documentElement.classList.contains('ob-dashboard-loading')&&!document.documentElement.classList.contains('ob-route-loading');},{id:expert.id,name:expert.name});
   });
   if(!ready){result.logoutChecks.push({code:'logout-'+width+'-dependent-checks',status:'BLOCKED_BY_DASHBOARD_READINESS'});continue;}
   let sidebarReady=true;
   if(width<600)sidebarReady=await tailCheck('logout-'+width+'-sidebar-ready',async()=>{
    await page.locator('#db-hamburger').click();
    await page.waitForFunction(()=>{const sidebar=document.querySelector('#view-3 .db-sidebar'),overlay=document.getElementById('db-sidebar-overlay'),burger=document.getElementById('db-hamburger');return sidebar&&sidebar.classList.contains('mobile-open')&&overlay.classList.contains('active')&&burger.classList.contains('open')&&sidebar.getAnimations().every(animation=>animation.playState!=='running');});
   });
   const button=page.getByRole('button',{name:'Log out',exact:true});
   const unique=await tailCheck('logout-'+width+'-named-button',async()=>assert.equal(await button.count(),1));
   if(unique)await tailCheck('logout-'+width+'-icon',async()=>assert.equal(await button.locator('svg[aria-hidden="true"]').count(),1));
   else result.logoutChecks.push({code:'logout-'+width+'-icon',status:'BLOCKED_BY_BUTTON_IDENTITY'});
   await tailCheck('logout-'+width+'-footer-order',async()=>assert(await page.evaluate(()=>{const logout=document.getElementById('expert-logout-button'),settings=document.querySelector('.db-nav-utility [onclick*="settings"]');return !!(settings&&settings.compareDocumentPosition(logout)&Node.DOCUMENT_POSITION_FOLLOWING)&&logout.closest('.db-nav-footer')!==null;})));
   if(unique&&sidebarReady){
    await tailCheck('logout-'+width+'-focus',async()=>{await button.scrollIntoViewIfNeeded();await button.focus();assert(await button.evaluate(el=>document.activeElement===el));});
    await tailCheck('logout-'+width+'-bounds',async()=>{const bounds=await button.boundingBox();assert(bounds&&bounds.width>40&&bounds.height>=44&&bounds.x>=0&&bounds.x+bounds.width<=width+1);});
   }else result.logoutChecks.push({code:'logout-'+width+'-focus-and-bounds',status:'BLOCKED_BY_BUTTON_OR_SIDEBAR_READINESS'});
   await tailCheck('logout-'+width+'-screenshot',async()=>{const filename='logout-'+width+'.png';await page.screenshot({path:path.join(output,filename)});result.screenshots.push(filename);});
  }finally{await expertContext.close();}
 }
 await tailCheck('shell-no-writes',async()=>assert.deepEqual(result.writes,[],'No security, financial or other API write attempted'));
 await tailCheck('shell-runtime-errors',async()=>assert(result.errors.every(e=>e.message==="Cannot read properties of null (reading 'append')"&&e.stack.includes('media-fleet-admin.js')),'No new page runtime error'));
 if(tailFailures.length)result.status='FAIL';
 assert.deepEqual(tailFailures,[],'Independent Logout and final shell checks must all pass');
 result.cases.push('One named logout button follows utilities, keyboard reachable at desktop/mobile');
 result.status='PASS';
}finally{await browser.close();result.settingsReads=settingsReads;fs.writeFileSync(path.join(output,'shell-followup-fullpage.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});}
console.log('DASHBOARD_FOLLOWUP_SHELL_FULLPAGE_PASS');
