import fs from 'node:fs';
import assert from 'node:assert/strict';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{chromium}=require(process.env.OWNLYBIZ_PLAYWRIGHT_PATH);
const root=path.resolve(path.dirname(new URL(import.meta.url).pathname),'../../../../..');
const output=process.env.OWNLYBIZ_TEST_ARTIFACT_DIR;
const user={id:'synthetic-startup-expert',role:'expert',name:'Fixture Expert',email:'fixture@example.invalid',is_verified:1};
const profile={...user,slug:'fixture-expert',title:'Fixture professional',timezone:'UTC',approval_status:'approved',website_published:0,is_online:0,payments_enabled:false,rate_chat:1,rate_voice:2,rate_video:3};
const token='eyJhbGciOiJub25lIn0.'+Buffer.from(JSON.stringify({id:user.id,role:'expert',exp:4102444800})).toString('base64url')+'.synthetic';
const website={revision:'revision-1',document:{identity:{display_name:user.name,professional_title:profile.title,short_intro:'',primary_specialty:''},design:{template_id:'ownly-practice-focus-v1',mode:'light',layout:'split',palette_id:'warm',tokens:{accent:'#C4622D',action:'#C8FF3D',status:'#637653'}}},domain:{slug:profile.slug},publication:{published:false,readiness:{ready:true,checks:[{id:'approval',ready:true},{id:'email',ready:true},{id:'public_identity',ready:true}]}},capabilities:{editing:{status:'available'},publication:{status:'available'},custom_pages:{status:'available',plan:'scale',limit:8}},concurrency:{writes_enabled:true}};
let currentMode='rows';
const today=new Date();today.setUTCHours(12,0,0,0);
const booking={id:'fixture-booking',status:'confirmed',client_name:'Fixture Appointment',channel:'video',scheduled_at:Math.floor(today.getTime()/1000),duration_min:30,scheduled_timezone:'UTC'};
function response(p){
 if(p==='/api/auth/me')return {user,profile,availability:[]};
 if(p==='/api/experts/me/dashboard')return {profile,stats:{total_earnings:0,total_sessions:0,avg_rating:0},recent_sessions:[],monthly_revenue:[]};
 if(p==='/api/website/me')return {website};
 if(p==='/api/experts/rates')return {rates:{chat_pm:1,voice_pm:2,video_pm:3,chat_enabled:true,voice_enabled:true,video_enabled:true}};
 if(p==='/api/domains/me')return {slug:profile.slug};
 if(p==='/api/experts/me/clients')return {clients:[]};
 if(p==='/api/bookings/me')return {bookings:currentMode==='empty'?[]:[booking]};
 if(p==='/api/sessions')return {sessions:[],total:0};
 if(p==='/api/experts/me/email-center/settings')return {provider:{ready:false}};
 return null;
}
const variants=[['r4-negative','ops/dashboard-repair-20261018/candidate-r4/frontend'],['r5','ops/dashboard-repair-20261018/candidate-r5/frontend']];
const result={status:'PASS',syntheticOnly:true,variants:[]};
const browser=await chromium.launch({headless:true,executablePath:process.env.OWNLYBIZ_CHROME_PATH,args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost']});
try{
 for(const [name,relative] of variants){
  const base=path.join(root,relative),context=await browser.newContext({viewport:{width:1512,height:982},serviceWorkers:'block',timezoneId:'UTC'});
  const item={name,errors:[],requests:[],blockedWrites:[],snapshots:[]};let hold=false,held=[];
  try{
   await context.routeWebSocket('**/*',socket=>socket.close());
   await context.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url()),p=url.pathname,method=request.method();
    if(method==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET, OPTIONS'}});
    if(method!=='GET'){item.blockedWrites.push({p,method});return route.fulfill({status:405,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:'{"error":"Synthetic read-only test"}'});}
    if(p.startsWith('/api/')){
     const value=response(p);item.requests.push(p);
     const reply=()=>route.fulfill({status:p==='/api/bookings/me'&&currentMode==='error'?503:value===null?404:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(value===null?{error:'Unknown synthetic endpoint'}:value)}).catch(()=>{});
     if(hold&&(p==='/api/auth/me'||p==='/api/bookings/me')){held.push({p,reply});return;}
     return reply();
    }
    if(url.hostname==='ownlybiz.com'){
     if(request.isNavigationRequest())return route.fulfill({contentType:'text/html',body:fs.readFileSync(path.join(base,'index.html'))});
     const filename=path.resolve(base,'.'+decodeURIComponent(p));
     if(filename.startsWith(base+path.sep)&&fs.existsSync(filename)&&fs.statSync(filename).isFile())return route.fulfill({path:filename});
     return route.fulfill({status:404,body:''});
    }
    return route.abort();
   });
   const page=await context.newPage();page.setDefaultTimeout(12000);page.on('pageerror',e=>item.errors.push({message:e.message,stack:e.stack}));
   await page.addInitScript(({user,token})=>{if(!sessionStorage.getItem('fixture_seeded')){sessionStorage.setItem('fixture_seeded','1');sessionStorage.setItem('ob_t',token);sessionStorage.setItem('ob_u',JSON.stringify(user));}},{user,token});
   for(const phase of ['cold','reload']){
    currentMode='rows';const start=item.requests.length;
    if(phase==='cold')await page.goto('https://ownlybiz.com/dash/fixture-expert',{waitUntil:'load',timeout:25000});else await page.reload({waitUntil:'load',timeout:25000});
    await page.waitForTimeout(4000);
    const snapshot=await page.evaluate(phase=>({phase,name:document.querySelector('#view-3 .db-expert-name').textContent,title:document.querySelector('#view-3 .db-expert-role').textContent,avatar:document.getElementById('db-avatar-initials').textContent,appointments:document.getElementById('db-today-sessions').textContent,launchName:document.querySelector('#ob-launch-name')?.value,ready:obDashboardFirstPaintReady()}),phase);
    snapshot.bookingsRequests=item.requests.slice(start).filter(p=>p==='/api/bookings/me').length;item.snapshots.push(snapshot);
    assert.equal(snapshot.launchName,user.name,'real user/profile shape hydrates existing launch flow');assert.equal(snapshot.ready,true);
    if(name==='r4-negative'){
     assert.equal(snapshot.name,'');assert.equal(snapshot.title,'');assert.equal(snapshot.avatar,'');assert.match(snapshot.appointments,/Loading/);assert.equal(snapshot.bookingsRequests,0,'negative baseline misses initial appointments request');
    }else{
     assert.equal(snapshot.name,user.name);assert.equal(snapshot.title,profile.title);assert.equal(snapshot.avatar,'FE');assert.match(snapshot.appointments,/Fixture Appointment/);assert.doesNotMatch(snapshot.appointments,/Loading/);assert.equal(snapshot.bookingsRequests,1,'one initial overview request, no duplicate background load');
    }
   }
   if(name==='r5'){
    for(const mode of ['empty','error']){
     currentMode=mode;const start=item.requests.length;await page.reload({waitUntil:'load',timeout:25000});
     await page.waitForFunction(mode=>document.getElementById('db-today-sessions').textContent.includes(mode==='empty'?'No appointments are scheduled':'could not be refreshed'),mode);
     assert.equal(item.requests.slice(start).filter(p=>p==='/api/bookings/me').length,1);assert.equal(await page.locator('#view-3 .db-expert-name').textContent(),user.name);
    }
    // Hold old-account profile and booking responses until after a real lifecycle logout.
    currentMode='rows';hold=true;await page.reload({waitUntil:'load',timeout:25000});await page.waitForTimeout(1200);
    assert(held.some(h=>h.p==='/api/auth/me'));assert(held.some(h=>h.p==='/api/bookings/me'));
    await page.evaluate(()=>window.obClearAuthSession());hold=false;
    await Promise.all(held.map(h=>h.reply()));held=[];await page.waitForTimeout(500);
    const stale=await page.evaluate(()=>({name:document.querySelector('#view-3 .db-expert-name').textContent,title:document.querySelector('#view-3 .db-expert-role').textContent,avatar:document.getElementById('db-avatar-initials').textContent,appointments:document.getElementById('db-today-sessions').textContent}));
    assert.equal(stale.name,'');assert.equal(stale.title,'');assert.equal(stale.avatar,'');assert.doesNotMatch(stale.appointments,/Fixture Appointment/);item.staleAfterLogout=stale;
   }
   assert.deepEqual(item.blockedWrites,[]);
   assert(item.errors.every(e=>e.message==="Cannot read properties of null (reading 'append')"&&e.stack.includes('media-fleet-admin.js')),'no new full-document startup exception; known unchanged fleet mount error is recorded');
  }finally{await context.close();result.variants.push(item);}
 }
}finally{await browser.close();}
fs.writeFileSync(path.join(output,'dashboard-hydration-fullpage.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});
console.log('DASHBOARD_HYDRATION_FULLPAGE_PASS');
