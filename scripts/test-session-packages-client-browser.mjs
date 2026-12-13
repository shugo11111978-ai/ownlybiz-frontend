import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{chromium}=require(process.env.OWNLYBIZ_PLAYWRIGHT_PATH||'playwright');
const repo=path.resolve(new URL('..',import.meta.url).pathname),source=fs.readFileSync(path.join(repo,'index.html'),'utf8');
const asset=fs.readFileSync(path.join(repo,'assets/session-packages-client.js'),'utf8'),css=fs.readFileSync(path.join(repo,'assets/session-packages-client.css'),'utf8');
const evidence=process.env.OWNLYBIZ_QA_ARTIFACTS||path.resolve(repo,'../../qa-artifacts/fixed-session-packages-20260930/ui');fs.mkdirSync(evidence,{recursive:true});
const origin='http://127.0.0.1:8998';
function range(start,end){const a=source.indexOf(start),b=source.indexOf(end,a);assert(a>=0&&b>a,start);return source.slice(a,b);}
const auth=range('    window.obIsExpiredAuthToken =','    window.obPublicLoaderCanFetchProfile =');
const user={id:'synthetic-client',role:'client',email:'client@example.test',name:'Synthetic Client'};
const token='header.'+Buffer.from(JSON.stringify({...user,exp:4102444800})).toString('base64url')+'.signature';
const terms={title:'Four focused consultation sessions',description:'A practical series for the decisions ahead.',session_count:4,duration_minutes:45,channel:'video',price_cents:30001,currency:'usd',expires:false,cancellation_policy:'credit_returned_before_start',overtime:false};
const offer={...terms,id:'offer-synthetic-1',expert_id:'synthetic-expert',expert_slug:'synthetic-expert',status:'active'};
function fixture(options){return `<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;padding:20px;font-family:Arial,sans-serif;background:#f8f6f2;color:#211b17}main{max-width:1000px;margin:auto}button,input{font:inherit}*{box-sizing:border-box}${css}</style></head><body><main><div id="view-4" class="active"><section id="ep-services"><div class="services-full-inner"></div></section><section id="ep-account" class="active"><button id="client-packages-tab" hidden>Packages</button><div id="client-packages-list"></div></section></div></main><script>window.OWNLYBIZ_IS_STAGING=${options.staging!==false};window.OWNLYBIZ_SESSION_PACKAGES_ENABLED=${options.flag!==false};window.OWNLYBIZ_API_URL=${JSON.stringify(options.api||origin)};window._currentExpert={id:'synthetic-expert',slug:'synthetic-expert'};window.__OB_TEST_HOOKS__={};sessionStorage.setItem('ob_t',${JSON.stringify(token)});sessionStorage.setItem('ob_u',${JSON.stringify(JSON.stringify(user))});${auth}window.switchClientTab=function(){return window.OBSessionPackagesClient.load()};window.clientBookingJoinUrl=function(booking){return '/book/'+booking.id};</script><script src="/assets/session-packages-client.js"></script></body></html>`;}
const browser=await chromium.launch({headless:true,executablePath:process.env.OWNLYBIZ_BROWSER_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',args:['--disable-background-networking']});
const report={safety:'Isolated browser, all network intercepted, synthetic identities/in-memory purchases only.',cases:[],screenshots:[]};
async function setup(options={}){
  const context=await browser.newContext({viewport:options.viewport||{width:1440,height:1100},serviceWorkers:'block'});
  const units=Array.from({length:4},(_,i)=>({id:'purchase-synthetic-1:'+i,ordinal:i+1,status:'available',allocated_amount_cents:i===0?7501:7500,booking_id:null}));
  const purchase={id:'purchase-synthetic-1',expert_id:offer.expert_id,expert_slug:offer.expert_slug,offer_id:offer.id,status:'paid',terms:structuredClone(terms),counts:{},units,refunds_enabled:true};
  const db={purchase,bookings:[],refunds:[],refundsEnabled:true,requests:[],keys:new Map(),abortBooking:false,checkoutMode:'live',checkoutTarget:'https://checkout.stripe.com/c/pay/cs_test_synthetic',delay:0};
  function counts(){purchase.counts=Object.fromEntries(['available','reserved','consumed','refund_pending','refunded','frozen'].map(status=>[status,units.filter(unit=>unit.status===status).length]));return purchase;}
  const errors=[];
  await context.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url());
    if(url.origin!==origin)return route.fulfill({status:200,contentType:'text/html',body:'Synthetic provider page — no provider request made.'});
    if(url.pathname==='/assets/session-packages-client.js')return route.fulfill({contentType:'text/javascript',body:asset});
    if(!url.pathname.startsWith('/api/'))return route.fulfill({contentType:'text/html',body:fixture(options)});
    const body=request.postDataJSON();db.requests.push({path:url.pathname,search:url.search,method:request.method(),body,headers:request.headers()});
    const json=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
    if(db.delay)await new Promise(resolve=>setTimeout(resolve,db.delay));
    if(url.pathname.endsWith('/offers')&&request.method()==='GET')return json({offers:[offer],purchasing_enabled:options.salesPaused!==true});
    if(url.pathname.endsWith('/checkout'))return json({purchase_id:purchase.id,status:'pending',stripe_mode:db.checkoutMode,checkout_url:db.checkoutTarget});
    if(url.pathname==='/api/session-packages/purchases/me')return json({purchases:[counts()]});
    if(url.pathname==='/api/session-packages/purchases/'+purchase.id)return json({purchase:counts()});
    if(url.pathname==='/api/bookings/client')return json({bookings:db.bookings});
    if(url.pathname.includes('/slots/'))return json({slots:['10:00','11:00'],duration_minutes:45,channel:'video',timezone:'UTC'});
    if(url.pathname==='/api/session-packages/refunds/me')return json({refunds:db.refunds,refunds_enabled:db.refundsEnabled});
    if(url.pathname.endsWith('/refunds')){
      const existing=db.refunds.find(item=>item.request_id===body.request_id);if(existing)return json({refund:existing});
      const selected=units.filter(unit=>body.unit_ids.includes(unit.id));selected.forEach(unit=>unit.status='refund_pending');
      const refund={id:'refund-synthetic-1',purchase_id:purchase.id,request_id:body.request_id,unit_ids:body.unit_ids,reason:body.reason,status:'requested',amount_cents:selected.reduce((sum,unit)=>sum+unit.allocated_amount_cents,0)};db.refunds.push(refund);return json({refund});
    }
    if(url.pathname==='/api/bookings'||url.pathname.endsWith('/reschedule')){
      const key=request.headers()['idempotency-key'];assert(key);const prior=db.keys.get(key);if(prior)return json(prior);
      let booking;if(url.pathname.endsWith('/reschedule'))booking=db.bookings.find(item=>item.id===url.pathname.split('/')[3]);
      else{const unit=units.find(item=>item.status==='available');assert(unit);booking={id:'booking-synthetic-'+(db.bookings.length+1),credit_mode:'session_package',session_package_purchase_id:purchase.id,session_package_unit_id:unit.id,status:'confirmed',channel:'video',duration_min:45,session_started_at:null};unit.status='reserved';unit.booking_id=booking.id;db.bookings.push(booking);}
      Object.assign(booking,{scheduled_date:body.scheduled_date,scheduled_time:body.scheduled_time,scheduled_at:Math.floor(Date.parse(body.scheduled_date+'T'+body.scheduled_time+':00Z')/1000)});
      const response={success:true,booking_id:booking.id,booking:{...booking}};db.keys.set(key,response);
      if(db.abortBooking){db.abortBooking=false;return route.abort('failed');}return json(response);
    }
    if(url.pathname.endsWith('/status')){const booking=db.bookings.find(item=>item.id===url.pathname.split('/')[3]);booking.status='cancelled';const unit=units.find(item=>item.booking_id===booking.id);unit.status='available';unit.booking_id=null;return json({success:true});}
    return json({error:'Unexpected synthetic endpoint'},404);
  });
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>dialog.accept());
  await page.goto(origin+'/synthetic-expert/account');return {page,context,db,errors};
}
try{
  for(const options of [{staging:false},{flag:false},{api:'https://victorious-wisdom-production-a6b0.up.railway.app'},{api:'https://example.test'}]){
    const test=await setup(options);await test.page.evaluate(()=>window.OBSessionPackagesClient.load());assert.equal(test.db.requests.length,0);await test.context.close();
  }report.cases.push('Environment-mismatched API, flag-off, and unapproved API cannot make package requests.');
  const paused=await setup({salesPaused:true});await paused.page.evaluate(()=>window.OBSessionPackagesClient.load());await paused.page.waitForSelector('[data-ob-pc-book]');assert.equal(await paused.page.locator('[data-ob-pc-buy]').count(),0);assert(await paused.page.locator('[data-ob-pc-book]').isEnabled());report.cases.push('Paused sales hides public purchase cards but retains paid-package booking access.');await paused.context.close();
  const checkout=await setup();checkout.db.checkoutMode='test';await checkout.page.waitForSelector('.ob-pc-offer-summary');await checkout.page.locator('.ob-pc-offer-summary').click();await checkout.page.locator('[data-ob-pc-buy]').click();await checkout.page.waitForURL('https://checkout.stripe.com/**');assert.match(await checkout.page.locator('body').innerText(),/Synthetic provider/);report.cases.push('Verified test-mode checkout opens only allowlisted Stripe hostname; intercepted, no provider request.');await checkout.context.close();
  for(const width of [1440,390]){
    const t=await setup({viewport:{width,height:1100}}),{page,db}=t;
    await page.waitForSelector('.ob-pc-offer-summary');await page.locator('.ob-pc-offer-summary').click();await page.evaluate(()=>window.OBSessionPackagesClient.load());await page.waitForSelector('[data-ob-pc-book]');
    assert.match(await page.locator('#client-packages-list').innerText(),/Available\s+4/);
    await page.locator('[data-ob-pc-buy]').click();await page.waitForFunction(()=>document.getElementById('ob-pc-catalog-status').textContent.includes('verified test-mode'));assert.equal(new URL(page.url()).origin,origin);
    db.checkoutMode='test';db.checkoutTarget='https://evil.test/';await page.locator('[data-ob-pc-buy]').click();await page.waitForFunction(()=>document.getElementById('ob-pc-catalog-status').textContent.includes('verified test-mode'));
    await page.locator('[data-ob-pc-book]').click();await page.locator('#ob-pc-date').fill('2099-10-01');await page.locator('#ob-pc-date').dispatchEvent('change');await page.locator('[data-ob-pc-time="10:00"]').click();
    db.abortBooking=true;await page.locator('#ob-pc-confirm').click();await page.waitForFunction(()=>document.getElementById('ob-pc-dialog-status').textContent.includes('Retry the same'));
    assert(await page.locator('#ob-pc-date').isDisabled());assert(await page.locator('[data-ob-pc-time="11:00"]').isDisabled());
    await page.locator('#ob-pc-confirm').click();await page.waitForSelector('#ob-pc-dialog',{state:'detached'});assert.equal(db.bookings.length,1);
    const reserve=db.requests.filter(item=>item.path==='/api/bookings');assert.equal(reserve.length,2);assert.equal(reserve[0].headers['idempotency-key'],reserve[1].headers['idempotency-key']);assert.deepEqual(reserve[0].body,reserve[1].body);assert(!('promo_code' in reserve[0].body));assert(!('payment_method_id' in reserve[0].body));
    await page.locator('[data-ob-pc-reschedule]').click();await page.locator('#ob-pc-date').fill('2099-10-02');await page.locator('#ob-pc-date').dispatchEvent('change');await page.locator('[data-ob-pc-time="11:00"]').click();await page.locator('#ob-pc-confirm').click();await page.waitForSelector('#ob-pc-dialog',{state:'detached'});assert.equal(db.bookings[0].scheduled_date,'2099-10-02');assert.equal(db.bookings.length,1);
    await page.locator('[data-ob-pc-cancel]').click();await page.waitForFunction(()=>document.getElementById('ob-pc-account-status').textContent.includes('Cancellation processed'));assert.equal(db.purchase.counts.available,4);
    await page.locator('.ob-pc-refund summary').click();assert.match(await page.locator('.ob-pc-refund').innerText(),/full allocated value with no processing or refund fee deducted/);await page.locator('input[name="refund-unit"]').first().check();await page.locator('[name="refund-reason"]').fill('My plans have changed.');await page.locator('[data-ob-pc-refund]').click();await page.waitForFunction(()=>document.getElementById('ob-pc-account-status').textContent.includes('Refund request recorded'));assert.equal(db.refunds[0].amount_cents,7501);assert.equal(db.purchase.counts.refund_pending,1);
    db.refunds[0].status='succeeded';db.refunds[0].customer_status='succeeded';db.refunds[0].financial={fee_return_status:'manual_review',processing_fee_retained_cents:88899};await page.evaluate(()=>window.OBSessionPackagesClient.load());
    assert.match(await page.locator('[data-ob-pc-refund-history]').innerText(),/succeeded/);assert.doesNotMatch(await page.locator('#client-packages-list').innerText(),/888\.99|Ownlybiz fee return|fee_return_status/,'expert fee economics never leak into client history');
    db.refunds[0].customer_status='manual_review';db.refunds[0].customer_issue='bank_refund_requires_review';await page.evaluate(()=>window.OBSessionPackagesClient.load());
    assert.match(await page.locator('[data-ob-pc-refund-history]').innerText(),/manual review/);assert.doesNotMatch(await page.locator('[data-ob-pc-refund-history]').innerText(),/succeeded/);assert.match(await page.locator('[data-ob-pc-refund-bank-review]').innerText(),/Contact support/);assert.equal(db.refunds.length,1);
    db.refundsEnabled=false;await page.evaluate(()=>window.OBSessionPackagesClient.load());assert.equal(await page.locator('[data-ob-pc-refund]').count(),0,'refund pause hides new actions');assert.match(await page.locator('[data-ob-pc-refund-history]').innerText(),/manual review/,'existing refund history stays visible');
    const shot=path.join(evidence,'client-packages-'+width+'.png');await page.screenshot({path:shot,fullPage:true});report.screenshots.push(shot);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(t.errors,[]);
    db.purchase.status='pending';await page.evaluate(()=>window.OBSessionPackagesClient.load());assert(await page.locator('[data-ob-pc-book]').isDisabled());
    db.purchase.status='paid';db.purchase.terms.title='<img src=x onerror=alert(1)> Safe';await page.evaluate(()=>window.OBSessionPackagesClient.load());assert.equal(await page.locator('.ob-pc-purchase h3 img').count(),0);
    await page.evaluate(()=>window.OB_CLIENT_CONTEXT.clear('synthetic-logout'));assert.equal(await page.locator('.ob-pc-purchase').count(),0);
    report.cases.push(width+'px: public offers, test checkout/URL rejection, reserve unknown-result same-key retry, fixed terms, reschedule same credit, cancellation restore, partial refund request, pending funds locked, escaped text, logout scrub, no overflow/page errors.');await t.context.close();
  }
  fs.writeFileSync(path.join(evidence,'client-packages-browser-results.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}finally{await browser.close();}
