'use strict';
// Local actual-controller regression. Every browser request is intercepted; no services are called.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.OWNLYBIZ_PLAYWRIGHT_PATH||'playwright');
const source=fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8');
const controller=source.match(/<script id=["']ownlybiz-expert-phase1-ux-20260913["'][^>]*>([\s\S]*?)<\/script>/)[1];
const drawer=source.match(/  <aside class="ob-guidance-drawer"[\s\S]*?  <\/aside>/)[0];
const html='<!doctype html><html><body><div id="view-3" class="active"><nav class="db-nav"><button class="db-nav-item active" data-ob-panel="live-session">Live sessions</button><button class="db-nav-item" data-ob-panel="pricing">Pricing</button></nav><main><section id="db-panel-live-session" class="db-tab-panel active"><span id="tick">0</span></section><section id="db-panel-pricing" class="db-tab-panel"></section></main>'+drawer+'</div></body></html>';
let browser;test.before(async()=>{browser=await chromium.launch({headless:true,...(process.env.OWNLYBIZ_CHROME_PATH?{executablePath:process.env.OWNLYBIZ_CHROME_PATH}:{})});});test.after(async()=>{if(browser)await browser.close();});
const settle=()=>new Promise(resolve=>setTimeout(resolve,35));
async function fixture(t,{clock=false,mode='network',retryAfter}={}){
  const context=await browser.newContext();t.after(()=>context.close());const f={requests:[],errors:[],mode,retryAfter,held:[],otherRequests:[]};
  await context.route('**/*',async route=>{
    const u=new URL(route.request().url());if(u.origin==='http://localhost'&&u.pathname==='/fixture')return route.fulfill({status:200,contentType:'text/html',body:html});
    if(u.origin!=='http://localhost'||u.pathname!=='/api/ai/expert-assistant/bootstrap'){f.otherRequests.push(u.pathname);return route.abort('failed');}
    f.requests.push({surface:u.searchParams.get('surface_id'),authorization:route.request().headers().authorization});
    let mode=f.mode;if(mode==='hold')mode=await new Promise(resolve=>f.held.push(resolve));
    if(mode==='network')return route.abort('failed');
    const status=mode==='success'||mode==='malformed'?200:Number(mode);
    const data=mode==='malformed'?{}:status===200?{surface:u.searchParams.get('surface_id'),profile:{revision:1,name:route.request().headers().authorization.includes('two')?'Second owner':'First owner'},onboarding:{status:'completed'},mode:{kind:'guide'}}:{error:'Temporary failure'};
    return route.fulfill({status,contentType:'application/json',headers:f.retryAfter===undefined?{}:{'retry-after':f.retryAfter},body:JSON.stringify(data)});
  });
  const page=f.page=await context.newPage();page.on('pageerror',e=>f.errors.push(e.message));await page.goto('http://localhost/fixture');
  if(clock){const at=new Date('2026-10-13T00:00:00Z');await page.clock.install({time:at});await page.clock.pauseAt(new Date(at.getTime()+1000));}
  await page.evaluate(()=>{
    const adapters=[];let identity={principal:'expert-one',role:'expert',token:'local-test-one',identityGeneration:1,credentialGeneration:1,signal:new AbortController().signal};
    window.__OB_TEST_HOOKS__={};window.OWNLYBIZ_API_URL='http://localhost';window.obSupportSessionActive=()=>false;window.obIsMiniSuiteRoute=()=>false;window.ownlybizLaunchStatusSnapshot=()=>({loaded:true,published:true});
    window.OB_CLIENT_CONTEXT={capture:scope=>({...identity,scope}),token:()=>identity.token,isCurrent:o=>o.token===identity.token&&o.identityGeneration===identity.identityGeneration&&o.credentialGeneration===identity.credentialGeneration,register:(_id,a)=>adapters.push(a)};
    window.__rotate=({credentialOnly=false,silent=false,logout=false}={})=>{identity={...identity,principal:credentialOnly?identity.principal:'expert-two',token:logout?'':'local-test-two',identityGeneration:credentialOnly?identity.identityGeneration:2,credentialGeneration:2,signal:new AbortController().signal};if(!silent)for(const a of adapters){if(a.teardown)a.teardown();const fn=credentialOnly?a.credentialRotated:a.changed;if(fn)fn({...identity});}};
    window.__rtcCalls=0;window.OB_RTC={end(){window.__rtcCalls++;},disconnect(){window.__rtcCalls++;}};window._sid='retained-session';window._obActiveSessId='retained-session';
  });
  await page.addScriptTag({content:controller});if(clock)await page.clock.runFor(1);await settle();
  f.advance=async ms=>{await page.clock.runFor(ms);await settle();};
  f.force=()=>page.evaluate(()=>{void window.__OB_TEST_HOOKS__.expertPhase1Ux.loadAssistantBootstrap(true,false);});
  f.state=()=>page.evaluate(()=>window.__OB_TEST_HOOKS__.expertPhase1Ux.assistantState());
  f.surface=async panel=>{await page.evaluate(panel=>{for(const n of document.querySelectorAll('.db-nav-item'))n.classList.toggle('active',n.getAttribute('data-ob-panel')===panel);for(const n of document.querySelectorAll('.db-tab-panel'))n.classList.toggle('active',n.id==='db-panel-'+panel);},panel);await settle();};
  f.visibility=async value=>{await page.evaluate(value=>{Object.defineProperty(document,'visibilityState',{configurable:true,value});document.dispatchEvent(new Event('visibilitychange'));},value);await settle();};
  return f;
}
test('failed bootstrap plus40 ordinary dashboard DOM changes cannot trigger a request loop',async t=>{
  const f=await fixture(t);for(let i=0;i<40;i++){await f.page.evaluate(i=>{document.getElementById('tick').textContent=String(i);},i);await new Promise(r=>setTimeout(r,5));}await settle();
  assert.equal(f.requests.length,1,'one failure must establish backoff before observer-triggered retries');assert.deepEqual(f.errors,[]);assert.deepEqual(f.otherRequests,[]);
  assert.deepEqual(await f.page.evaluate(()=>({rtc:window.__rtcCalls,sid:window._sid,active:window._obActiveSessId,token:window.OB_CLIENT_CONTEXT.token()})),{rtc:0,sid:'retained-session',active:'retained-session',token:'local-test-one'});
});
test('force refresh calls share the same in-flight owner request',async t=>{
  const f=await fixture(t,{mode:'hold'});const same=await f.page.evaluate(()=>{const fn=window.__OB_TEST_HOOKS__.expertPhase1Ux.loadAssistantBootstrap,first=fn(true,false);return Array.from({length:20},()=>fn(true,false)).every(x=>x===first);});
  assert.equal(same,true);await settle();assert.equal(f.requests.length,1);f.mode='success';for(const resolve of f.held.splice(0))resolve('success');await settle();
});
test('continued failures retry at30,60,120,240 then capped300 seconds',async t=>{
  const f=await fixture(t,{clock:true});assert.equal(f.requests.length,1);
  for(const [i,delay] of [30000,60000,120000,240000,300000,300000].entries()){
    await f.advance(delay-2);await f.force();await settle();assert.equal(f.requests.length,i+1,'force cannot bypass failure deadline');
    await f.advance(2);assert.equal(f.requests.length,i+2,'exactly one retry at deadline');
  }
  assert.deepEqual(f.errors,[]);
});
for(const mode of ['network','500','malformed'])test(mode+' response failure establishes30-second cooldown',async t=>{
  const f=await fixture(t,{clock:true,mode});await f.force();await settle();assert.equal(f.requests.length,1);
  await f.advance(29998);assert.equal(f.requests.length,1);await f.advance(2);assert.equal(f.requests.length,2);
});
for(const [label,retryAfter,wait] of [['seconds','45',45000],['HTTP date','Tue, 13 Oct 2026 00:00:46 GMT',45000],['negative','-1',30000],['malformed','tomorrow',30000]])test('429 '+label+' respects valid Retry-After or30-second fallback',async t=>{
  const f=await fixture(t,{clock:true,mode:'429',retryAfter});await f.advance(wait-2);await f.force();await settle();assert.equal(f.requests.length,1);await f.advance(2);assert.equal(f.requests.length,2);
});
test('successful retry resets failure counter and leaves no retry timer',async t=>{
  const f=await fixture(t,{clock:true});await f.advance(30000);assert.equal(f.requests.length,2);f.mode='success';await f.advance(60000);assert.equal(f.requests.length,3);assert.ok((await f.state()).bootstrap);
  await f.advance(300000);assert.equal(f.requests.length,3,'success does not keep polling');f.mode='500';await f.force();await settle();assert.equal(f.requests.length,4);
  await f.advance(29998);assert.equal(f.requests.length,4);await f.advance(2);assert.equal(f.requests.length,5,'new failure starts again at30 seconds');
});
test('A toB toA while pending keeps one request and accepts currentA result',async t=>{
  const f=await fixture(t,{mode:'hold'}),a=f.requests[0].surface;await f.surface('pricing');await f.surface('live-session');assert.equal(f.requests.length,1);f.mode='success';for(const resolve of f.held.splice(0))resolve('success');await settle();assert.equal(f.requests.length,1);assert.equal((await f.state()).bootstrap.surface,a);
});
test('A toB while pending skips staleA UI and fetches latestB once',async t=>{
  const f=await fixture(t,{mode:'hold'});await f.surface('pricing');assert.equal(f.requests.length,1);f.held.shift()('success');await settle();assert.equal(f.requests.length,2);assert.equal((await f.state()).bootstrap,null);assert.equal(f.held.length,1);f.mode='success';f.held.shift()('success');await settle();assert.equal((await f.state()).bootstrap.surface,'sales.services_rates');assert.equal(f.requests.length,2);
});
for(const result of ['success','500'])for(const credentialOnly of [false,true])test('stale '+result+' after '+(credentialOnly?'credential':'principal')+' rotation cannot replace new state or backoff',async t=>{
  const f=await fixture(t,{clock:true,mode:'hold'});const old=f.held.shift();await f.page.evaluate(credentialOnly=>window.__rotate({credentialOnly}),credentialOnly);await f.advance(1);assert.equal(f.requests.length,2);assert.equal(f.held.length,1);f.mode='success';f.held.shift()('success');await settle();assert.equal((await f.state()).bootstrap.profile.name,'Second owner');old(result);await settle();assert.equal((await f.state()).bootstrap.profile.name,'Second owner');
  f.mode='500';await f.force();await settle();assert.equal(f.requests.length,3,'stale error must not install cooldown for new owner');await f.advance(30000);assert.equal(f.requests.length,4,'new owner failure starts at30 seconds');
});
test('credential change without a callback rejects old completion and clears old cooldown',async t=>{
  const f=await fixture(t,{clock:true,mode:'hold'});const old=f.held.shift();await f.page.evaluate(()=>window.__rotate({credentialOnly:true,silent:true}));await f.force();await settle();assert.equal(f.requests.length,2);f.mode='success';f.held.shift()('success');await settle();old('500');await settle();assert.equal((await f.state()).bootstrap.profile.name,'Second owner');await f.advance(300000);assert.equal(f.requests.length,2);
});
test('visibility recovery respects unexpired backoff then retries once after a hidden deadline',async t=>{
  const f=await fixture(t,{clock:true});await f.visibility('hidden');await f.advance(10000);await f.visibility('visible');assert.equal(f.requests.length,1);await f.visibility('hidden');await f.advance(20000);assert.equal(f.requests.length,1,'hidden timer does not fetch');f.mode='hold';await f.visibility('visible');await f.visibility('visible');assert.equal(f.requests.length,2,'visible event restarts exactly once');f.mode='success';f.held.shift()('success');await settle();
});
test('logout cancels old retry and visible events cannot revive it',async t=>{
  const f=await fixture(t,{clock:true});await f.page.evaluate(()=>window.__rotate({logout:true}));await f.advance(300000);await f.visibility('visible');assert.equal(f.requests.length,1);assert.equal((await f.state()).bootstrap,null);
});
