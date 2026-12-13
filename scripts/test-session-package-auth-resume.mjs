import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.OWNLYBIZ_PLAYWRIGHT_PATH||'playwright');
const repo=path.resolve(new URL('..',import.meta.url).pathname);
const source=fs.readFileSync(path.join(repo,'index.html'),'utf8');
const asset=fs.readFileSync(path.join(repo,'assets/session-packages-client.js'),'utf8');
function range(start,end){const a=source.indexOf(start),b=source.indexOf(end,a);assert(a>=0&&b>a,start);return source.slice(a,b);}
const bootstrap=range('    window.obIsExpiredAuthToken =','    window.obPublicLoaderCanFetchProfile =');
const modalCode=range('var _clmPendingAuth =', '// ══════════ CLIENT ACCOUNT PAGE');
const modalHtml=range('<div id="client-login-modal"','<style id="ownlybiz-book-later-contrast');
const api='https://victorious-wisdom-production-a6b0.up.railway.app';
const productionApi='https://victorious-wisdom-production-a6b0.up.railway.app';
const defaultOrigin='http://127.0.0.1:8998';
const key='ob_session_package_checkout';
const user={id:'synthetic-client',role:'client',name:'Synthetic Client',email:'client@example.test'};
const jwt=record=>'header.'+Buffer.from(JSON.stringify({...record,exp:4102444800})).toString('base64url')+'.signature';
const offer={id:'offer-synthetic-1',expert_id:'synthetic-expert',expert_slug:'synthetic-expert',status:'active',title:'Four consultation appointments',description:'Focused support.',session_count:4,duration_minutes:45,channel:'video',currency:'usd',price_cents:30001,expires:false,cancellation_policy:'credit_returned_before_start',overtime:false};
function fixture(options){return `<!doctype html><meta charset="UTF-8"><div id="view-4" class="active"><section id="ep-services"><div class="services-full-inner"></div></section><section id="ep-account" class="${options.account?'active':''}"><button id="client-packages-tab" hidden>Packages</button><div id="client-packages-list"></div></section></div>${modalHtml}<script>
window.OWNLYBIZ_IS_STAGING=${options.staging};window.OWNLYBIZ_SESSION_PACKAGES_ENABLED=true;window.OWNLYBIZ_API_URL=${JSON.stringify(options.api)};window._currentExpert=${JSON.stringify({id:offer.expert_id,slug:offer.expert_slug})};
${bootstrap}
var _BASE=${JSON.stringify(options.api)},_bflClientToken=null;
function obRequireClientViewer(){var role=OB_CLIENT_CONTEXT.capture('viewer').role;return !['expert','admin','support'].includes(role);}
function setClientToken(token,user,attempt){return obCommitAuthAttempt(attempt,token,user);}
window.authHydrations=0;window.authToasts=[];
function checkClientAuth(){window.authHydrations++;} function toast(message){window.authToasts.push(message);}
window.obClientSignupExpertContext=function(){return {expert_slug:'synthetic-expert'};};
${modalCode}
function switchClientTab(){return window.OBSessionPackagesClient.load();}
</script><script src="/assets/session-packages-client.js"></script>`;}
const browser=await chromium.launch({headless:true,executablePath:process.env.OWNLYBIZ_BROWSER_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',args:['--disable-background-networking']});
let checks=0;
async function setup(options={}){
  const origin=options.origin||defaultOrigin,pathname=options.pathname||'/synthetic-expert/services',staging=options.staging!==false,apiOrigin=staging?api:productionApi;
  const context=await browser.newContext({serviceWorkers:'block'});
  const db={offers:[structuredClone(offer)],requests:[],failCheckout:false,authUser:user,authDelay:0,checkoutDelay:0,authStatus:200,checkoutMode:staging?'test':'live',paid:false};
  const purchase=()=>({id:'purchase-synthetic-1',expert_id:offer.expert_id,expert_slug:offer.expert_slug,status:db.paid?'paid':'pending',terms:offer,counts:{available:db.paid?4:0,reserved:0,consumed:0,refund_pending:0,refunded:0,frozen:0}});
  const errors=[];
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    const headers={'access-control-allow-origin':origin,'access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,POST,OPTIONS'};
    const json=data=>route.fulfill({contentType:'application/json',headers,body:JSON.stringify(data)});
    if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
    if(url.origin===origin){if(url.pathname==='/assets/session-packages-client.js')return route.fulfill({contentType:'text/javascript',body:asset});return route.fulfill({contentType:'text/html',body:fixture({staging,api:apiOrigin,account:url.pathname.endsWith('/account')})});}
    if(url.origin==='https://checkout.stripe.com')return route.fulfill({contentType:'text/html',body:'Synthetic secure checkout. No provider request made.'});
    assert.equal(url.origin,apiOrigin,'no unintended API or external navigation');
    db.requests.push({path:url.pathname,body:req.postDataJSON(),method:req.method(),headers:req.headers()});
    if(url.pathname.endsWith('/offers'))return json({offers:db.offers,purchasing_enabled:true});
    if(url.pathname.includes('/offers/')&&req.method()==='GET'){
      if(db.offerStatus)return route.fulfill({status:db.offerStatus,contentType:'application/json',headers,body:JSON.stringify({error:'Synthetic unavailable offer'})});
      return json({offer:db.offers.find(item=>item.id===url.pathname.split('/').pop())||null,purchasing_enabled:true});
    }
    if(url.pathname==='/api/auth/login'||url.pathname==='/api/auth/signup'){
      if(db.authDelay)await new Promise(resolve=>setTimeout(resolve,db.authDelay));
      if(db.authStatus!==200)return route.fulfill({status:db.authStatus,contentType:'application/json',headers,body:JSON.stringify({error:'Synthetic authentication failure'})});
      return json({token:jwt(db.authUser),user:db.authUser});
    }
    if(url.pathname.endsWith('/checkout')){if(db.checkoutDelay)await new Promise(resolve=>setTimeout(resolve,db.checkoutDelay));if(db.failCheckout)return route.abort('failed');return json({purchase_id:'purchase-synthetic-1',stripe_mode:db.checkoutMode,checkout_url:'https://checkout.stripe.com/c/pay/cs_'+db.checkoutMode+'_synthetic'});}
    if(url.pathname==='/api/session-packages/purchases/me')return json({purchases:[purchase()]});
    if(url.pathname==='/api/session-packages/purchases/purchase-synthetic-1')return json({purchase:purchase()});
    if(url.pathname==='/api/session-packages/refunds/me')return json({refunds:[],refunds_enabled:false});
    if(url.pathname==='/api/bookings/client')return json({bookings:[]});
    throw new Error('Unexpected synthetic endpoint '+url.pathname);
  });
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin+pathname);await page.waitForSelector('[data-ob-pc-buy]',{state:'attached'});
  return {context,page,db,errors,origin,pathname};
}
const checkoutRequests=db=>db.requests.filter(request=>request.path.endsWith('/checkout'));
async function clickBuy(page){const details=page.locator('.ob-pc-offer-details').first();if(await details.getAttribute('open')===null)await details.locator('summary').click();await page.locator('[data-ob-pc-buy]').click();}
async function select(page){await clickBuy(page);await page.waitForSelector('#client-login-modal',{state:'visible'});assert.match(await page.locator('#clm-checkout-context').innerText(),/Four consultation appointments.*300\.01/);}
async function submitAuth(page,mode='login'){
  await page.locator('#clm-tab-'+mode).click();
  if(mode==='signup')await page.locator('#clm-signup-name').fill(user.name);
  await page.locator('#clm-'+mode+'-email').fill(user.email);await page.locator('#clm-'+mode+'-pass').fill('test1234');
  await page.locator('#clm-'+mode+'-fields .btn-primary').click();
}
try{
  for(const mode of ['signup','login']){
    const t=await setup();await select(t.page);assert.equal(checkoutRequests(t.db).length,0);
    await submitAuth(t.page,mode);await t.page.waitForURL('https://checkout.stripe.com/**');
    assert.equal(checkoutRequests(t.db).length,1);assert.equal(t.db.requests.find(r=>r.path==='/api/auth/'+mode).body.email,user.email);assert.deepEqual(t.errors,[]);await t.context.close();checks++;
  }
  for(const mode of ['signup','login']){
    const t=await setup();t.db.authDelay=250;t.db.checkoutDelay=800;await select(t.page);
    const catalogs=t.db.requests.filter(request=>request.path.endsWith('/offers')).length;
    await submitAuth(t.page,mode);
    assert.equal(await t.page.locator('#client-login-modal').getAttribute('aria-busy'),'true');
    assert(await t.page.locator('#clm-'+mode+'-fields .btn-primary').isDisabled());
    assert.match(await t.page.locator('#clm-status').innerText(),mode==='signup'?/Creating your account/:/Signing in/);
    await t.page.waitForFunction(()=>document.getElementById('clm-status').textContent.includes('Opening secure checkout'));
    assert(await t.page.locator('#client-login-modal').isVisible(),'auth stays in place during checkout handoff');
    assert.equal(await t.page.evaluate(()=>authHydrations),0,'profile hydration is off the checkout critical path');
    assert.deepEqual(await t.page.evaluate(()=>authToasts),[],'no generic welcome toast interrupts package handoff');
    assert(await t.page.getByRole('button',{name:'Close sign in'}).isEnabled());
    await t.page.evaluate(()=>document.dispatchEvent(new Event('ownlybiz:expert-page-changed')));
    await t.page.waitForURL('https://checkout.stripe.com/**');
    assert.equal(t.db.requests.filter(request=>request.path.endsWith('/offers')).length,catalogs,'no catalog reload on auth or handoff render events');
    assert.equal(t.db.requests.filter(request=>request.method==='GET'&&request.path.endsWith('/offers/'+offer.id)).length,1,'one exact selected-offer revalidation');
    assert.equal(t.db.requests.filter(request=>request.path==='/api/auth/'+mode).length,1);
    assert.equal(checkoutRequests(t.db).length,1,'context callback and modal share the same checkout');
    await t.context.close();checks++;
  }
  {
    const t=await setup();t.db.authStatus=409;await select(t.page);await submitAuth(t.page,'signup');
    await t.page.waitForFunction(()=>document.getElementById('clm-error').textContent.includes('Synthetic authentication failure'));
    assert.equal(await t.page.locator('#client-login-modal').getAttribute('aria-busy'),'false');
    assert(await t.page.locator('#clm-signup-email').isEnabled());assert.equal(checkoutRequests(t.db).length,0);
    t.db.authStatus=200;await t.page.locator('#clm-signup-fields .btn-primary').click();await t.page.waitForURL('https://checkout.stripe.com/**');
    assert.equal(checkoutRequests(t.db).length,1);await t.context.close();checks++;
  }
  for(const cancel of ['close','persisted-pageshow']){
    const t=await setup();t.db.checkoutDelay=450;await select(t.page);await submitAuth(t.page,'signup');
    await t.page.waitForFunction(()=>document.getElementById('clm-status').textContent.includes('Opening secure checkout'));
    if(cancel==='close')await t.page.getByRole('button',{name:'Close sign in'}).click();
    else await t.page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
    await t.page.waitForTimeout(550);
    assert.equal(t.page.url(),t.origin+t.pathname,'dismissal during checkout prevents late navigation');
    assert.equal(await t.page.evaluate(k=>sessionStorage.getItem(k),key),null);
    assert.equal(await t.page.locator('#client-login-modal').getAttribute('aria-busy'),'false');
    assert(!await t.page.locator('#client-login-modal').isVisible());
    assert(await t.page.locator('#clm-signup-fields .btn-primary').isEnabled(),'restored document has no stranded disabled controls');
    await t.context.close();checks++;
  }
  {
    const t=await setup();await t.page.evaluate(()=>showClientLoginModal());await submitAuth(t.page,'signup');
    await t.page.waitForFunction(()=>authHydrations===1);
    assert.equal(checkoutRequests(t.db).length,0);assert.deepEqual(await t.page.evaluate(()=>authToasts),['Account created!']);
    assert(!await t.page.locator('#client-login-modal').isVisible());await t.context.close();checks++;
  }
  {
    const t=await setup();await select(t.page);t.db.offerStatus=404;t.db.offers=[];await submitAuth(t.page,'signup');
    await t.page.waitForFunction(()=>authToasts.some(message=>message.includes('no longer available')));
    await t.page.waitForSelector('#client-login-modal',{state:'hidden'});
    assert.equal(checkoutRequests(t.db).length,0);assert.equal(t.page.url(),t.origin+t.pathname);
    assert.equal(await t.page.evaluate(k=>sessionStorage.getItem(k),key),null);
    assert.equal(await t.page.locator('#client-login-modal').getAttribute('aria-busy'),'false');
    await t.context.close();checks++;
  }
  {
    const t=await setup({origin:'https://consultant.example.test',pathname:'/services'});await select(t.page);await submitAuth(t.page);await t.page.waitForURL('https://checkout.stripe.com/**');assert.equal(checkoutRequests(t.db).length,1);await t.context.close();checks++;
  }
  for(const origin of ['https://ownlybiz.com','https://www.ownlybiz.com','https://synthetic-expert.ownlybiz.com','https://consultant.example.test','https://www.consultant.example.test']){
    for(const cancelled of [false,true]){
      const pathname=/^https:\/\/(www\.)?ownlybiz\.com$/.test(origin)?'/synthetic-expert/services':'/services';
      const t=await setup({origin,pathname,staging:false});await select(t.page);await submitAuth(t.page,'signup');await t.page.waitForURL('https://checkout.stripe.com/**');
      const request=checkoutRequests(t.db)[0];assert.equal(request.headers.origin,origin,'browser supplies the origin for server-side trusted-host selection');assert.deepEqual(Object.keys(request.body),['request_id'],'no arbitrary return URL is sent');
      const count=checkoutRequests(t.db).length;t.db.paid=!cancelled;
      // The backend resolver independently verifies this same-expert return origin.
      await t.page.goto(origin+pathname.replace(/\/services$/,'/account')+'?package_purchase_id=purchase-synthetic-1'+(cancelled?'&checkout=cancelled':''));
      await t.page.waitForFunction(expected=>document.getElementById('ob-pc-account-status')?.textContent.includes(expected),cancelled?'Checkout was cancelled':'Payment verified');
      assert.deepEqual(await t.page.evaluate(()=>JSON.parse(OB_CLIENT_CONTEXT.capture('test').principal)),[user.id,'client',''],'same-origin return preserves client identity and role');
      assert.equal(checkoutRequests(t.db).length,count,'return/cancel never creates a second checkout');assert.equal(await t.page.evaluate(k=>sessionStorage.getItem(k),key),null);
      assert.equal(await t.page.locator('[data-ob-pc-book]').isEnabled(),!cancelled,'only server-confirmed paid units permit booking');
      const read=t.db.requests.find(r=>r.path==='/api/session-packages/purchases/purchase-synthetic-1');assert.equal(read.headers.authorization,'Bearer '+jwt(user),'payment return remains authenticated');assert.deepEqual(t.errors,[]);
      await t.context.close();checks++;
    }
  }
  for(const staging of [true,false]){
    for(const rejectedMode of [staging?'live':'test','unknown',null]){
      const t=await setup({staging,origin:staging?defaultOrigin:'https://ownlybiz.com'});t.db.checkoutMode=rejectedMode;await select(t.page);await submitAuth(t.page);
      await t.page.waitForFunction(()=>document.getElementById('ob-pc-catalog-status')?.textContent.includes('could not be opened'));
      assert.equal(t.page.url(),t.origin+t.pathname,'wrong payment mode never redirects');assert.equal(checkoutRequests(t.db).length,1);await t.context.close();checks++;
    }
  }
  {
    const t=await setup();await select(t.page);const before=await t.page.evaluate(k=>JSON.parse(sessionStorage.getItem(k)),key);await t.page.reload();await t.page.waitForSelector('#client-login-modal',{state:'visible'});await submitAuth(t.page);await t.page.waitForURL('https://checkout.stripe.com/**');assert.equal(checkoutRequests(t.db)[0].body.request_id,before.requestId);await t.context.close();checks++;
  }
  for(const cancel of ['button','backdrop','escape']){
    const t=await setup();await select(t.page);
    if(cancel==='button')await t.page.getByRole('button',{name:'Close sign in'}).click();
    if(cancel==='backdrop')await t.page.locator('#client-login-modal').click({position:{x:5,y:5}});
    if(cancel==='escape')await t.page.keyboard.press('Escape');
    assert.equal(await t.page.evaluate(k=>sessionStorage.getItem(k),key),null);
    await t.page.evaluate(()=>showClientLoginModal());await submitAuth(t.page);await t.page.waitForFunction(()=>OB_CLIENT_CONTEXT.capture('test').role==='client');assert.equal(checkoutRequests(t.db).length,0);assert.equal(t.page.url(),t.origin+t.pathname);await t.context.close();checks++;
  }
  for(const change of ['expired','future','origin','expert','path']){
    const t=await setup();await select(t.page);await t.page.evaluate(({key,change})=>{const intent=JSON.parse(sessionStorage.getItem(key));if(change==='expired')intent.createdAt=Date.now()-21*60*1000;if(change==='future')intent.createdAt=Date.now()+100000;if(change==='origin')intent.origin='https://other.example.test';if(change==='expert')intent.expertId='another-expert';if(change==='path')intent.path='/another-expert';sessionStorage.setItem(key,JSON.stringify(intent));},{key,change});
    await t.page.reload();await t.page.waitForSelector('[data-ob-pc-buy]',{state:'attached'});assert.equal(await t.page.evaluate(k=>sessionStorage.getItem(k),key),null);await t.page.evaluate(()=>showClientLoginModal());await submitAuth(t.page);await t.page.waitForFunction(()=>OB_CLIENT_CONTEXT.capture('test').role==='client');assert.equal(checkoutRequests(t.db).length,0);await t.context.close();checks++;
  }
  for(const changed of ['price','unpublished']){
    const t=await setup();await select(t.page);if(changed==='price')t.db.offers[0].price_cents++;else t.db.offers=[];
    await submitAuth(t.page);await t.page.waitForFunction(()=>document.getElementById('ob-pc-catalog-status')?.textContent.includes('changed while you signed in'));assert.equal(checkoutRequests(t.db).length,0);await t.context.close();checks++;
  }
  {
    const t=await setup();await select(t.page);t.db.authUser={...user,id:'synthetic-expert-user',role:'expert'};await submitAuth(t.page);await t.page.waitForFunction(()=>OB_CLIENT_CONTEXT.capture('test').role==='expert');assert.equal(checkoutRequests(t.db).length,0);assert.equal(await t.page.evaluate(k=>sessionStorage.getItem(k),key),null);await t.context.close();checks++;
  }
  {
    const t=await setup();await select(t.page);t.db.authDelay=300;await submitAuth(t.page);await t.page.getByRole('button',{name:'Close sign in'}).click();await t.page.waitForTimeout(400);assert.equal(checkoutRequests(t.db).length,0);assert.equal(await t.page.evaluate(()=>OB_CLIENT_CONTEXT.token()),'');await t.context.close();checks++;
  }
  {
    const t=await setup();t.db.authDelay=150;await select(t.page);await t.page.locator('#clm-login-email').fill(user.email);await t.page.locator('#clm-login-pass').fill('test1234');
    await t.page.evaluate(()=>{clientLoginFromModal();clientLoginFromModal();});await t.page.waitForURL('https://checkout.stripe.com/**');assert.equal(checkoutRequests(t.db).length,1);await t.context.close();checks++;
  }
  {
    const t=await setup();t.db.failCheckout=true;await select(t.page);await submitAuth(t.page);await t.page.waitForFunction(()=>document.getElementById('ob-pc-catalog-status')?.textContent.includes('fetch'));assert.equal(checkoutRequests(t.db).length,1);const requestId=checkoutRequests(t.db)[0].body.request_id;
    await t.page.reload();await t.page.waitForFunction(()=>document.getElementById('ob-pc-catalog-status')?.textContent.includes('fetch'));assert.equal(checkoutRequests(t.db).length,2);assert.equal(checkoutRequests(t.db)[1].body.request_id,requestId);
    t.db.failCheckout=false;await clickBuy(t.page);await t.page.waitForURL('https://checkout.stripe.com/**');assert.equal(checkoutRequests(t.db)[2].body.request_id,requestId);await t.context.close();checks++;
  }
  {
    const t=await setup();t.db.failCheckout=true;await select(t.page);await submitAuth(t.page);await t.page.waitForFunction(()=>document.getElementById('ob-pc-catalog-status')?.textContent.includes('fetch'));const count=checkoutRequests(t.db).length;
    await t.page.goto(t.origin+t.pathname+'?checkout=cancelled&package_purchase_id=purchase-synthetic-1');await t.page.waitForSelector('[data-ob-pc-buy]',{state:'attached'});assert.equal(checkoutRequests(t.db).length,count);assert.equal(await t.page.evaluate(k=>sessionStorage.getItem(k),key),null);await t.context.close();checks++;
  }
  {
    const t=await setup();t.db.failCheckout=true;await select(t.page);await submitAuth(t.page);await t.page.waitForFunction(()=>document.getElementById('ob-pc-catalog-status')?.textContent.includes('fetch'));const count=checkoutRequests(t.db).length;
    const other={...user,id:'another-synthetic-client'};await t.page.evaluate(({token,user})=>OB_CLIENT_CONTEXT.install(token,user),{token:jwt(other),user:other});await t.page.waitForSelector('[data-ob-pc-buy]',{state:'attached'});assert.equal(await t.page.evaluate(k=>sessionStorage.getItem(k),key),null);assert.equal(checkoutRequests(t.db).length,count);await t.context.close();checks++;
  }
  console.log('PASS '+checks+' package auth cases: signup/login continuation, production direct/subdomain/custom-host authenticated return/cancel, strict test/live mismatch rejection, reload/idempotence, expiry/route/expert/account safety, changed terms, no automatic payment. Synthetic network only.');
}finally{await browser.close();}
