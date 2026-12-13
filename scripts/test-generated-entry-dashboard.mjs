import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{chromium}=require(process.env.OWNLYBIZ_PLAYWRIGHT_PATH);
const root=path.resolve(path.dirname(new URL(import.meta.url).pathname),'../../../../..');
const output=process.env.OWNLYBIZ_TEST_ARTIFACT_DIR;
const user={id:'generated-fixture-expert',role:'expert',slug:'fixture-expert',name:'Fixture Expert',email:'fixture@example.invalid',is_verified:1};
const token='eyJhbGciOiJub25lIn0.'+Buffer.from(JSON.stringify({id:user.id,role:user.role,exp:4102444800})).toString('base64url')+'.synthetic';
const profile={...user,user_id:user.id,title:'Fixture professional',timezone:'UTC',approval_status:'approved',website_published:1,is_active:1,is_online:0,payments_enabled:false,rate_chat:1,rate_voice:2,rate_video:3,chat_enabled:true,voice_enabled:true,video_enabled:true,website_content:{display_name:user.name,title:'Fixture professional',pages:{home:true,about:true,services:true,reviews:true,book:true,contact:true}}};
const website={revision:'revision-1',document:{identity:{display_name:user.name,professional_title:profile.title,short_intro:'',primary_specialty:''},design:{template_id:'ownly-practice-focus-v1',mode:'light',layout:'split',palette_id:'warm',tokens:{accent:'#C4622D',action:'#C8FF3D',status:'#637653'}}},domain:{slug:profile.slug},publication:{published:true,readiness:{ready:true,checks:[{id:'approval',ready:true},{id:'email',ready:true},{id:'public_identity',ready:true}]}},capabilities:{editing:{status:'available'},publication:{status:'available'},custom_pages:{status:'available',plan:'scale',limit:8}},concurrency:{writes_enabled:true}};
const session={id:'fixture-session',client_id:'fixture-client',client_name:'Verified Fixture Client',channel:'chat',status:'ended',started_at:1792310400,ended_at:1792311000,duration_sec:600,total_cost:12,expert_earnings:10};
function payload(p){
 if(p==='/api/auth/me')return {user,profile,availability:[]};
 if(p==='/api/experts/me/dashboard')return {profile,stats:{total_earnings:10,total_sessions:1,avg_rating:0},recent_sessions:[session],monthly_revenue:[]};
 if(p==='/api/experts/fixture-expert')return {expert:profile,reviews:[],packages:[],availability:[]};
 if(p==='/api/experts/public-status/fixture-expert')return {success:true,slug:profile.slug,public_available:true,is_active:true,website_published:true,approval_status:'approved'};
 if(p==='/api/website/me')return {website};
 if(p==='/api/experts/rates')return {rates:{chat_pm:1,voice_pm:2,video_pm:3,chat_enabled:true,voice_enabled:true,video_enabled:true}};
 if(p==='/api/domains/me')return {slug:profile.slug};
 if(p==='/api/experts/me/clients')return {clients:[]};
 if(p==='/api/bookings/me')return {bookings:[]};
 if(p==='/api/sessions')return {sessions:[session],total:1};
 if(p==='/api/experts/me/email-center/settings')return {provider:{ready:false}};
 if(p==='/api/config')return {success:true,analytics:{},seo:{},features:{}};
 if(p==='/api/tracking/config')return {success:true,enabled:false,consent_required:true,settings:{enabled:false},providers:{}};
 if(['/api/auth/google-config','/api/auth/apple-config'].includes(p))return {success:true,enabled:false};
 if(p==='/api/security/config')return {success:true,settings:{},security:{},email:{configured:false}};
 return null;
}
// Execute the exact packaged server renderer with local modules and synthetic fetch.
// No network-capable require or ambient process environment is exposed.
function renderer(native){
 const base=path.join(native,'functions/api/seo-shell.func'),cache=new Map(),timers=new Set();
 const syntheticFetch=async(url,options={})=>{assert(['GET','HEAD'].includes(options.method||'GET'));const p=new URL(String(url),'https://ownlybiz.com').pathname,value=payload(p);return new Response(JSON.stringify(value||{error:'No synthetic server fixture'}),{status:value?200:404,headers:{'content-type':'application/json'}});};
 function load(filename){
  if(!path.extname(filename))filename+='.js';filename=path.resolve(filename);assert(filename.startsWith(base+path.sep));
  if(cache.has(filename))return cache.get(filename).exports;
  const module={exports:{}};cache.set(filename,module);
  const localRequire=name=>{if(name==='fs')return fs;if(name==='path')return path;assert(name.startsWith('.'),'Unexpected renderer dependency '+name);return load(path.resolve(path.dirname(filename),name));};
  const context={module,exports:module.exports,require:localRequire,__dirname:path.dirname(filename),__filename:filename,process:{cwd:()=>base,env:{NODE_ENV:'test',OWNLYBIZ_API_URL:'https://synthetic-api.invalid'}},URL,URLSearchParams,AbortController,AbortSignal,Response,Headers,Buffer,fetch:syntheticFetch,console:{log(){},warn(){},error(){}},setTimeout:(fn,ms,...args)=>{const t=setTimeout(fn,ms,...args);timers.add(t);return t;},clearTimeout:t=>{clearTimeout(t);timers.delete(t);}};
  vm.runInNewContext(fs.readFileSync(filename,'utf8'),context,{filename});return module.exports;
 }
 const handler=load(path.join(base,'api/seo-shell.js'));
 return {async render(url){let body='',status=200;const headers={};const res={setHeader:(k,v)=>{headers[k]=String(v);},status:n=>{status=n;return res;},send:v=>{body=v;return res;},end:v=>{body=v||'';return res;},json:v=>{body=JSON.stringify(v);return res;}};await handler({url,method:'GET',headers:{host:'ownlybiz.com','x-forwarded-host':'ownlybiz.com'}},res);return{status,headers,body};},close(){for(const t of timers)clearTimeout(t);}};
}
const roots={baseline:path.join(root,'ops/dashboard-repair-20261018/release-r3/frontend/.vercel/output'),rebuilt:path.join(root,'ops/dashboard-repair-20261018/build-r6/frontend/.vercel/output')};
const evidence={status:'RUNNING',cases:[]};
const browser=await chromium.launch({headless:true,executablePath:process.env.OWNLYBIZ_CHROME_PATH,args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost']});
try{
 for(const [variant,entry] of [['rebuilt','expert']]){
  const native=roots[variant],server=renderer(native),context=await browser.newContext({viewport:{width:1512,height:982},serviceWorkers:'block',timezoneId:'UTC'});
  const item={variant,entry,navigations:[],authPosts:0,apiReads:[],blockedAnalytics:[],blockedWrites:[],missingAssets:[],scripts:[],errors:[]};
  try{
   await context.routeWebSocket('**/*',socket=>socket.close());
   await context.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url()),p=url.pathname,method=request.method();
    if(method==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET, POST, OPTIONS'}});
    if(p==='/api/auth/login'&&method==='POST'){
     const body=request.postDataJSON();assert.equal(body.email,user.email);assert.equal(body.password,'Synthetic-only-pass123!');item.authPosts++;
     await new Promise(resolve=>setTimeout(resolve,250));
     return route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({token,user})});
    }
    // Existing public-page analytics is expected, but remains blocked: no collector is contacted.
    if(p==='/api/analytics/pageview'&&method==='POST'){
     const body=request.postDataJSON(),publicPath=entry==='home'?'/':'/fixture-expert';
     assert.deepEqual(Object.keys(body).sort(),['expert_slug','host','path','privacy_mode','referrer','session_id','title','url','visitor_id']);
     assert.equal(body.host,'ownlybiz.com');assert.equal(body.path,publicPath);assert.equal(body.url,'https://ownlybiz.com'+publicPath);
     assert.equal(body.privacy_mode,'cookieless');assert.equal(body.visitor_id,'');assert.equal(body.session_id,'');assert.equal(body.referrer,'');
     assert.equal(body.expert_slug,entry==='home'?'':'fixture-expert');assert.equal(typeof body.title,'string');assert(body.title.length>0&&body.title.length<=256);
     item.blockedAnalytics.push({p,method,payload:body});assert(item.blockedAnalytics.length<=2,'at most boot and expert-profile public pageview');
     return route.fulfill({status:405,body:'{}',headers:{'access-control-allow-origin':'*'}});
    }
    if(method!=='GET'){item.blockedWrites.push({p,method});return route.fulfill({status:405,body:'{}',headers:{'access-control-allow-origin':'*'}});}
    if(p.startsWith('/api/')){const value=payload(p);item.apiReads.push({p,status:value?200:404});return route.fulfill({status:value?200:404,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(value||{error:'No synthetic browser fixture'})});}
    if(url.hostname==='ownlybiz.com'){
     if(request.isNavigationRequest()){item.navigations.push(p);return route.fulfill(await server.render(p+url.search));}
     const filename=path.resolve(native,'static','.'+decodeURIComponent(p));assert(filename.startsWith(path.join(native,'static')+path.sep));
     if(fs.existsSync(filename)&&fs.statSync(filename).isFile()){if(request.resourceType()==='script')item.scripts.push(p);return route.fulfill({path:filename});}
     item.missingAssets.push(p);return route.fulfill({status:404,body:''});
    }
    return route.abort();
   });
   const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',error=>item.errors.push({message:error.message,stack:error.stack}));
   await page.goto('https://ownlybiz.com'+(entry==='home'?'/':'/fixture-expert'),{waitUntil:'load',timeout:30000});
   if(entry==='home'){
    await page.locator('.nav-login').click();
    await page.locator('#mkt-login-email').fill(user.email);await page.locator('#mkt-login-pass').fill('Synthetic-only-pass123!');
    assert.equal(item.navigations.length,1,'homepage login stays in the generated document');
    await page.locator('#mkt-login-pass').press('Enter');
    if(variant==='baseline'){
     await page.waitForTimeout(600);assert.equal(item.authPosts,0,'old generated entry reproduces failed Enter submission');assert.equal(await page.locator('#mkt-login-form').count(),0);
     await page.locator('#mkt-login-btn').click();
    }else{await page.locator('#mkt-login-pass').press('Enter');assert.equal(await page.locator('#mkt-login-form').count(),1);}
   }else{
    await page.waitForFunction(()=>window._currentExpert&&window._currentExpert.slug==='fixture-expert'&&window._currentExpert.name==='Fixture Expert'&&document.querySelector('#view-4.active')&&!document.querySelector('#view-4.ob-expert-unavailable')&&!document.documentElement.classList.contains('ob-public-first-paint'));
    for(let n=0;n<150&&!item.apiReads.some(r=>r.p==='/api/experts/public-status/fixture-expert'&&r.status===200);n++)await page.waitForTimeout(100);
    assert(item.apiReads.some(r=>r.p==='/api/experts/public-status/fixture-expert'&&r.status===200),'published expert availability is verified');
    await page.locator('#client-nav-login-btn').click();
    await page.locator('#clm-login-email').fill(user.email);await page.locator('#clm-login-pass').fill('Synthetic-only-pass123!');
    await page.locator('#clm-login-fields .btn-primary').click();
    await page.locator('#expert-view-nav').click();
   }
   await page.waitForURL(/\/dash\/fixture-expert(?:\/overview)?$/);
   await page.waitForFunction(()=>document.querySelector('#view-3.active')&&document.querySelector('#ob-launch-center-v1 [data-ob-launch-action]'));
   assert.equal(item.authPosts,1,'actual login submits once');
   if(entry==='home')assert.equal(item.navigations.length,1,'homepage auth reaches dashboard without a document replacement');
   else assert.equal(item.navigations.length,2,'public expert authored link enters the full app through one native navigation');
   if(variant==='baseline'){
    assert.equal(await page.locator('#expert-logout-button').count(),0);assert.equal(await page.locator('[data-ob-launch-action=minimize]').count(),1,'old entry defaults expanded');
    assert.equal(await page.evaluate(()=>localStorage.getItem('ob_growth_minimized_v1_generated-fixture-expert')),null,'old default does not write a false explicit preference');
    assert(!item.scripts.includes('/assets/expert-records.js'));
   }else{
    assert.equal(await page.locator('#mkt-login-form').count(),1,'current full app retains native login form');
    await page.locator('#expert-logout-button').waitFor({state:'visible'});
    await page.waitForFunction(()=>document.querySelector('#view-3 .db-expert-name').textContent==='Fixture Expert');
    assert.equal(await page.locator('#view-3 .db-expert-role').textContent(),profile.title);assert.equal(await page.locator('#db-avatar-initials').textContent(),'FE');
    await page.locator('[data-ob-launch-action=expand]').waitFor({state:'visible'});assert.match(await page.locator('#ob-launch-center-v1').textContent(),/Optional business setup/);
    assert.equal(await page.evaluate(()=>localStorage.getItem('ob_growth_minimized_v1_generated-fixture-expert')),null);
    for(const panel of ['overview','live-session','bookings','sessions','settings'])assert.equal(await page.locator('#view-3 .db-nav-item[data-ob-panel="'+panel+'"]').isVisible(),true,panel+' navigation remains visible');
    assert(item.scripts.includes('/assets/expert-records.js'),'real new records asset loaded');
    assert(item.scripts.some(p=>p.startsWith('/assets/ownlybiz-public/')),'real generated parser scripts loaded');
    await page.locator('#view-3 [data-ob-panel=sessions]').click();
    await page.getByText('Verified Fixture Client',{exact:true}).first().waitFor({state:'visible'});
   }
   // Real refresh now enters the native utility route; both variants must retain genuine rows.
   if(variant==='baseline')await page.locator('#view-3 [data-ob-panel=sessions]').click();
   await page.reload({waitUntil:'load',timeout:30000});
   await page.locator('#sessions-full-list').getByText('Verified Fixture Client',{exact:true}).waitFor({state:'visible'});
   assert.doesNotMatch(await page.locator('#sessions-full-list').textContent(),/Strategy Review|Business Planning|Priya Tran/);
   await page.locator('#expert-logout-button').waitFor({state:'visible'});
   assert.deepEqual(item.blockedWrites,[]);assert.deepEqual(item.missingAssets,[]);
   assert(item.errors.every(e=>e.message==="Cannot read properties of null (reading 'append')"&&e.stack.includes('media-fleet-admin.js')),'no new runtime exception');
   await page.screenshot({path:path.join(output,'generated-entry-'+variant+'-'+entry+'.png')});item.status='PASS';evidence.cases.push(item);
  }finally{await context.close();server.close();fs.writeFileSync(path.join(output,'case-'+variant+'-'+entry+'.json'),JSON.stringify(item,null,2)+'\n',{flag:'wx'});}
 }
}finally{await browser.close();}
evidence.status='PASS';
fs.writeFileSync(path.join(output,'generated-entry-dashboard.json'),JSON.stringify(evidence,null,2)+'\n',{flag:'wx'});
console.log('GENERATED_ENTRY_DASHBOARD_PASS');
