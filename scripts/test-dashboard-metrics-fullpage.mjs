import fs from 'node:fs';
import assert from 'node:assert/strict';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{chromium}=require(process.env.OWNLYBIZ_PLAYWRIGHT_PATH);
const root=path.resolve(path.dirname(new URL(import.meta.url).pathname),'../../../../..'),output=process.env.OWNLYBIZ_TEST_ARTIFACT_DIR;
function fixture(id,slug,name,stats){
 const user={id,slug,role:'expert',name,email:id+'@example.invalid',is_verified:1};
 const profile={...user,title:'Fixture professional',timezone:'UTC',approval_status:'approved',website_published:0,is_online:0,payments_enabled:false,rate_chat:1,rate_voice:2,rate_video:3};
 const token='eyJhbGciOiJub25lIn0.'+Buffer.from(JSON.stringify({id,role:'expert',exp:4102444800})).toString('base64url')+'.synthetic';
 const website={revision:'revision-1',document:{identity:{display_name:name,professional_title:profile.title,short_intro:'',primary_specialty:''},design:{template_id:'ownly-practice-focus-v1',mode:'light',layout:'split',palette_id:'warm',tokens:{accent:'#C4622D',action:'#C8FF3D',status:'#637653'}}},domain:{slug},publication:{published:false,readiness:{ready:true,checks:[{id:'approval',ready:true},{id:'email',ready:true},{id:'public_identity',ready:true}]}},capabilities:{editing:{status:'available'},publication:{status:'available'},custom_pages:{status:'available',plan:'scale',limit:8}},concurrency:{writes_enabled:true}};
 return {user,profile,token,website,stats};
}
const first=fixture('metrics-first','fixture-expert','Fixture Expert',{total_earnings:123.45,total_sessions:209,chat_sessions:139,voice_sessions:20,video_sessions:50,avg_rating:4.8,review_count:33});
const second=fixture('metrics-second','fixture-second','Second Expert',{total_earnings:21.50,total_sessions:6,chat_sessions:1,voice_sessions:2,video_sessions:3,avg_rating:3.2,review_count:4});
const today=new Date();today.setUTCHours(12,0,0,0);
const booking={id:'metrics-booking',status:'confirmed',client_name:'Fixture Appointment',channel:'video',scheduled_at:Math.floor(today.getTime()/1000),duration_min:30,scheduled_timezone:'UTC'};
function response(p,owner){
 if(p==='/api/auth/me')return {user:owner.user,profile:owner.profile,availability:[]};
 if(p==='/api/experts/me/dashboard')return {profile:owner.profile,stats:owner.stats,recent_sessions:[],monthly_revenue:[]};
 if(p==='/api/website/me')return {website:owner.website};
 if(p==='/api/experts/rates')return {rates:{chat_pm:1,voice_pm:2,video_pm:3,chat_enabled:true,voice_enabled:true,video_enabled:true}};
 if(p==='/api/domains/me')return {slug:owner.profile.slug};
 if(p==='/api/experts/me/clients')return {clients:[]};
 if(p==='/api/bookings/me')return {bookings:[booking]};
 if(p==='/api/sessions')return {sessions:[],total:0};
 if(p==='/api/experts/me/email-center/settings')return {provider:{ready:false}};
 return null;
}
const result={status:'RUNNING',syntheticOnly:true,variants:[]};
const browser=await chromium.launch({headless:true,executablePath:process.env.OWNLYBIZ_CHROME_PATH,args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost']});
try{
 for(const name of ['r6-negative','r9']){
  const base=path.join(root,'ops/dashboard-repair-20261018',name==='r9'?'build-r9':'build-r6','frontend/.vercel/output/static');
  const context=await browser.newContext({viewport:{width:1512,height:982},serviceWorkers:'block',timezoneId:'UTC'});
  const item={name,errors:[],requests:[],blockedWrites:[],missingAssets:[],snapshots:[]};let hold=false,held=[];
  try{
   await context.routeWebSocket('**/*',socket=>socket.close());
   await context.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url()),p=url.pathname,method=request.method();
    if(method==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET, OPTIONS'}});
    if(method!=='GET'){item.blockedWrites.push({p,method});return route.fulfill({status:405,body:'{}',headers:{'access-control-allow-origin':'*'}});}
    if(p.startsWith('/api/')){
     const owner=request.headers().authorization==='Bearer '+second.token?second:first,value=response(p,owner);item.requests.push({p,owner:owner.user.id});
     const reply=()=>route.fulfill({status:value===null?404:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(value===null?{error:'Unknown synthetic endpoint'}:value)}).catch(()=>{});
     if(hold&&owner===first&&p==='/api/experts/me/dashboard'){held.push(reply);return;}
     return reply();
    }
    if(url.hostname==='ownlybiz.com'){
     if(request.isNavigationRequest())return route.fulfill({contentType:'text/html',body:fs.readFileSync(path.join(base,'index.html'))});
     const filename=path.resolve(base,'.'+decodeURIComponent(p));assert(filename.startsWith(base+path.sep));
     if(fs.existsSync(filename)&&fs.statSync(filename).isFile())return route.fulfill({path:filename});
     item.missingAssets.push(p);return route.fulfill({status:404,body:''});
    }
    return route.abort();
   });
   const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>item.errors.push({message:e.message,stack:e.stack}));
   await page.addInitScript(({user,token})=>{if(!sessionStorage.getItem('fixture_seeded')){sessionStorage.setItem('fixture_seeded','1');sessionStorage.setItem('ob_t',token);sessionStorage.setItem('ob_u',JSON.stringify(user));}},{user:first.user,token:first.token});
   const snapshot=()=>page.evaluate(()=>{const cards=[...document.querySelectorAll('#db-panel-overview .kpi-card')];return {values:cards.map(c=>c.querySelector('.kpi-value').textContent),sessionLabel:cards[2].querySelector('.kpi-label').textContent,channels:cards[2].querySelector('.kpi-change').textContent,reviews:cards[3].querySelector('.kpi-change').textContent,name:document.querySelector('#view-3 .db-expert-name').textContent,title:document.querySelector('#view-3 .db-expert-role').textContent,avatar:document.getElementById('db-avatar-initials').textContent,appointments:document.getElementById('db-today-sessions').textContent,launchName:document.getElementById('ob-launch-name')?.value,ready:window.obDashboardFirstPaintReady(),role:JSON.parse(sessionStorage.getItem('ob_u')||'{}').role};});
   for(const phase of ['cold','reload']){
    const start=item.requests.length;
    if(phase==='cold')await page.goto('https://ownlybiz.com/dash/fixture-expert',{waitUntil:'load',timeout:30000});else await page.reload({waitUntil:'load',timeout:30000});
    await page.waitForFunction(()=>document.querySelectorAll('#db-panel-overview .kpi-value')[2]?.textContent==='209'&&document.getElementById('db-today-sessions').textContent.includes('Fixture Appointment')&&document.getElementById('ob-launch-name')?.value==='Fixture Expert'&&window.obDashboardFirstPaintReady());
    await page.waitForTimeout(1000);const state=await snapshot();state.phase=phase;state.dashboardRequests=item.requests.slice(start).filter(r=>r.p==='/api/experts/me/dashboard').length;state.bookingsRequests=item.requests.slice(start).filter(r=>r.p==='/api/bookings/me').length;item.snapshots.push(state);
    assert.deepEqual(state.values,['$123.45','Check Stripe','209','4.8 ★']);assert.equal(state.name,first.user.name);assert.equal(state.title,first.profile.title);assert.equal(state.avatar,'FE');assert.equal(state.launchName,first.user.name);assert.equal(state.ready,true);assert.equal(state.role,'expert');assert.equal(state.bookingsRequests,1);
    if(name==='r6-negative'){assert.equal(state.channels,'0 chat · 0 voice · 0 video');assert.equal(state.reviews,'0 reviews');assert.equal(state.sessionLabel,'Sessions This Week');}
    else{assert.equal(state.channels,'139 chat · 20 voice · 50 video');assert.equal(state.reviews,'33 reviews');assert.equal(state.sessionLabel,'Completed sessions (all time)');const baseline=result.variants[0].snapshots.find(s=>s.phase===phase);assert.equal(state.dashboardRequests,baseline.dashboardRequests,'complete subtitles add no dashboard request');}
   }
   if(name==='r9'){
    // Delay old-account dashboard responses across a real auth lifecycle replacement.
    hold=true;await page.reload({waitUntil:'load',timeout:30000});
    for(let n=0;n<100&&!held.length;n++)await page.waitForTimeout(50);assert(held.length>0);
    await page.evaluate(({user,token})=>{window.obClearAuthSession();const attempt=window.obBeginAuthAttempt('synthetic-metrics-switch');const committed=window.obCommitAuthAttempt(attempt,token,user);if(!committed)throw Error('Synthetic identity switch failed');history.replaceState({},'','/dash/'+user.slug);window.loadDashboard(user.slug);},{user:second.user,token:second.token});
    await page.waitForFunction(()=>document.getElementById('db-kpi-session-channels').textContent==='1 chat · 2 voice · 3 video'&&document.getElementById('db-kpi-reviews').textContent==='4 reviews');
    const before=await snapshot();hold=false;await Promise.all(held.map(reply=>reply()));held=[];await page.waitForTimeout(500);const after=await snapshot();
    assert.deepEqual(after.values,['$21.50','Check Stripe','6','3.2 ★']);assert.equal(after.channels,before.channels);assert.equal(after.reviews,before.reviews);assert.equal(after.channels,'1 chat · 2 voice · 3 video');assert.equal(after.reviews,'4 reviews');item.identityReplacement={before,after};
   }
   assert.deepEqual(item.blockedWrites,[]);assert.deepEqual(item.missingAssets,[]);assert(item.errors.every(e=>e.message==="Cannot read properties of null (reading 'append')"&&e.stack.includes('media-fleet-admin.js')),'no new runtime exception');
   item.status='PASS';await page.screenshot({path:path.join(output,'dashboard-metrics-'+name+'.png')});
  }finally{await context.close();result.variants.push(item);fs.writeFileSync(path.join(output,'metrics-'+name+'.json'),JSON.stringify(item,null,2)+'\n',{flag:'wx'});}
 }
}finally{await browser.close();}
result.status='PASS';fs.writeFileSync(path.join(output,'dashboard-metrics-fullpage.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log('DASHBOARD_METRICS_FULLPAGE_PASS');
