import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium,webkit}=require(process.env.OWNLYBIZ_PLAYWRIGHT_PATH||'playwright');
const root=path.resolve(path.dirname(new URL(import.meta.url).pathname),'..');
// SOURCE_PATH lets this same behavioral test demonstrate failure on the prior production source.
const source=fs.readFileSync(process.env.SOURCE_PATH||path.join(root,'index.html'),'utf8');
const expert={id:'luna-fixture',user_id:'luna-fixture',slug:'luna',name:'Luna Route Fixture',title:'Independent expert',website_published:true,is_active:true,status:'approved',approval_status:'approved',is_online:true,rate_chat:3,rate_voice:4,rate_video:5,chat_enabled:true,voice_enabled:true,video_enabled:true,website_content:{name:'Luna Route Fixture',site_mode:'light',pages:{about:true,services:true,reviews:true,contact:true},ai_pages:[{slug:'guidance',title:'Guidance',published:true,sections:[{type:'story',title:'Personal guidance',body:'An authored website page must still open normally.'}]}]}};
const engine=process.env.BROWSER_ENGINE==='webkit'?'webkit':'chromium';
const browser=await (engine==='webkit'?webkit:chromium).launch({headless:true,...(engine==='chromium'&&process.env.OWNLYBIZ_CHROME_PATH?{executablePath:process.env.OWNLYBIZ_CHROME_PATH}:{})});
const checks=[];
async function fixture({host='lunapsychics.com',paid=false,profileDelay=20,roomDelay=400,width=1365,initial='group',canonical=false,authenticate=false}){
  const context=await browser.newContext({viewport:{width,height:900}});
  const errors=[],requests=[],replies=[];
  let confirmed=false;
  const user={id:'client-fixture',role:'client',name:'Fixture Client',email:'fixture@example.test'};
  const token='fixture.'+Buffer.from(JSON.stringify({id:user.id,role:user.role,exp:4102444800})).toString('base64url')+'.fixture';
  let releaseFirst;const firstReply=new Promise(resolve=>{releaseFirst=resolve;});
  const firstKind=profileDelay<roomDelay?'profile':'room';
  async function delayReply(kind,ms){
    if(initial==='group'&&kind!==firstKind)await firstReply;
    await new Promise(resolve=>setTimeout(resolve,ms));
    replies.push(kind);if(kind===firstKind)releaseFirst();
  }
  const room={id:paid?'paid-room':'free-room',title:paid?'Paid group fixture':'Free group fixture',description:'A full application custom-domain group route.',status:'scheduled',format:'interactive',ticket_price:paid?0.5:0,currency:'usd',registration_mode:'open',visibility:'site',scheduled_start_at:1900000000,timezone:'UTC',duration_minutes:60,capacity_limit:25,available_seats:25,confirmed_count:0,expert};
  if(canonical){
    room.expert={...expert,primary_domain:{custom_domain:'lunapsychics.com',custom_domain_verified:true}};
    room.group_url='https://lunapsychics.com/group/'+room.id;
  }
  const query='?group_ticket=success&registration_id=fixture-registration&checkout_session_id=fixture-checkout&invite=keep-me';
  const groupPath='/group/'+room.id+query;
  await context.route('**/*',async route=>{
    const url=new URL(route.request().url());requests.push(url.pathname);
    if(route.request().isNavigationRequest())return route.fulfill({contentType:'text/html',body:source});
    if(url.pathname.startsWith('/assets/')){
      const file=path.resolve(root,'.'+url.pathname);
      if(file.startsWith(root+'/assets/')&&fs.existsSync(file))return route.fulfill({path:file});
      return route.fulfill({status:404,body:''});
    }
    let body={success:true};
    if(url.pathname==='/api/security/config')body={success:true,security:{turnstile_actions:[]}};
    else if(url.pathname.startsWith('/api/group-sessions/public/rooms/')){await delayReply('room',roomDelay);body={success:true,room:{...room,viewer_registration:confirmed?{id:'fixture-registration',status:'confirmed',payment_status:'paid'}:null}};}
    else if(url.pathname==='/api/auth/login')body={success:true,token,user};
    else if(url.pathname==='/api/auth/me')body={success:true,user};
    else if(url.pathname==='/api/group-sessions/registrations/fixture-registration/confirm-checkout'){confirmed=true;body={success:true,registration:{id:'fixture-registration',status:'confirmed',payment_status:'paid'}};}
    else if(url.pathname==='/api/domains/lookup')body={slug:'luna'};
    else if(url.pathname==='/api/experts/luna'||url.pathname==='/api/experts/luna/public'){
      await delayReply('profile',profileDelay);body={success:true,expert,reviews:[],packages:[],availability:[]};
    }
    else if(url.pathname.includes('/public-status/'))body={success:true,public_available:true,code:'available'};
    else if(url.pathname==='/api/group-sessions/public/experts/luna/rooms')body={success:true,rooms:[room]};
    else if(url.pathname==='/api/experts/luna/status')body={success:true,is_online:true};
    return route.fulfill({contentType:'application/json',body:JSON.stringify(body)});
  });
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  try{
    await page.goto('https://'+host+(initial==='group'?groupPath:'/'),{waitUntil:'domcontentloaded'});
    if(initial==='website'){
      await page.waitForFunction(()=>window._currentExpert?.slug==='luna');
      await page.evaluate(()=>window.showExpertPage('about'));
      await page.waitForURL('**/about');
      assert.equal(await page.locator('#ep-about').evaluate(el=>el.classList.contains('active')),true);
      await page.evaluate(()=>window.showExpertPage('book'));
      await page.waitForURL('**/book');
      assert.equal(await page.locator('#ep-book').evaluate(el=>el.classList.contains('active')),true);
      await page.evaluate(()=>window.showExpertPage('ai-guidance'));
      await page.waitForURL('**/guidance');
      assert.equal(await page.locator('#ep-ai-guidance').evaluate(el=>el.classList.contains('active')),true);
      // Simulate an in-flight profile refresh as normal site navigation enters a group.
      await page.evaluate(groupPath=>{window.loadExpertWebsite('luna');history.pushState({},'',groupPath);dispatchEvent(new PopStateEvent('popstate'));},groupPath);
    }else{
      // Exercise the real background profile completion path even when the new cold boot correctly skips it.
      await page.evaluate(()=>{window.loadExpertWebsite('luna');});
    }
    await page.waitForFunction(title=>document.querySelector('#ob-group-public-page h1')?.textContent===title,room.title,{timeout:10000});
    // Run through every legacy public-site retry (the last is at7.6s).
    await page.waitForTimeout(8200);
    assert.equal(new URL(page.url()).hostname,canonical?'lunapsychics.com':host,'Canonical host must match the room owner');
    assert.equal(new URL(page.url()).pathname+new URL(page.url()).search,groupPath,'Group route and checkout/invite query must survive background website renders');
    assert.equal(await page.locator('#ob-group-public-page').isVisible(),true);
    assert.equal(await page.getByRole('button',{name:'Sign In',exact:true}).isVisible(),true);
    assert.equal(await page.locator('#ob-group-public-page').innerText().then(t=>t.includes('Loading group session')),false);
    const classes=await page.locator('html').getAttribute('class');
    assert(!/ob-route-loading|ob-public-loading/.test(classes),'No website loading overlay may hide the group');
    assert(replies.includes('profile')&&replies.includes('room'),'Both real background profile and group requests must complete');
    if(initial==='group')assert.equal(replies.indexOf('profile')<replies.indexOf('room'),profileDelay<roomDelay,'Exercise the requested response ordering');
    assert(requests.includes('/api/health'),'Group cold boot must keep shared API readiness initialization');
    await page.getByRole('button',{name:'Sign In',exact:true}).click();
    assert.equal(await page.locator('#client-login-modal').isVisible(),true,'Group Sign In opens the native client login modal');
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('ob_next')),groupPath,'Sign In retains the full group return path');
    if(authenticate){
      await page.locator('#clm-login-email').fill(user.email);
      await page.locator('#clm-login-pass').fill('fixture-only-password');
      await page.locator('#clm-login-fields').getByRole('button',{name:'Log In →',exact:true}).click();
      await page.waitForFunction(()=>document.querySelector('#ob-group-public-page')?.textContent.includes('Your seat is confirmed.'),null,{timeout:10000});
      assert(confirmed,'Native login resumes checkout confirmation');
      assert.equal(new URL(page.url()).pathname,'/group/'+room.id);
      assert.equal(new URL(page.url()).search,'?invite=keep-me','Only completed checkout query parameters are cleared');
    }
    assert.deepEqual(errors,[],'Complete application must not throw');
    checks.push({host,paid,width,initial,canonical,authenticate,profileDelay,roomDelay,pathPreserved:true,responseOrder:replies.slice(0,3)});
  }catch(error){
    error.message+='; observed URL: '+page.url()+'; group text: '+String(await page.evaluate(()=>document.querySelector('#ob-group-public-page')?.textContent||'')).slice(0,160);throw error;
  }finally{await context.close();}
}
try{
  const cases=[
    {paid:false,profileDelay:20,roomDelay:700},
    {paid:true,profileDelay:700,roomDelay:20,width:390,authenticate:true},
    {host:'www.lunapsychics.com',paid:true,profileDelay:20,roomDelay:700},
    {host:'ownlybiz.com',paid:false,profileDelay:700,roomDelay:20},
    {host:'ownlybiz.com',paid:true,profileDelay:20,roomDelay:700,canonical:true},
    {host:'www.lunapsychics.com',paid:false,profileDelay:20,roomDelay:700,canonical:true},
    {initial:'website',paid:false,profileDelay:500,roomDelay:20,width:390},
  ];
  const selected=process.env.SINGLE_CASE==='1'?cases.slice(0,1):engine==='webkit'?[cases[0],cases[1],cases[4]]:cases;
  for(let i=0;i<selected.length;i+=3)await Promise.all(selected.slice(i,i+3).map(fixture));
  const result={status:'PASS',engine,source:process.env.SOURCE_PATH||'index.html',checks,externalRequests:0,scope:'Complete native application, intercepted API/provider responses, no live mutations'};
  if(process.env.RESULT_PATH)fs.writeFileSync(process.env.RESULT_PATH,JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify(result,null,2));
}finally{await browser.close();}
