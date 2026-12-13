import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.OWNLYBIZ_PLAYWRIGHT_PATH||'playwright');
const source=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
function slice(start,end){const a=source.indexOf(start),b=source.indexOf(end,a+start.length);assert(a>=0&&b>a,`Native source boundary: ${start}`);return source.slice(a,b);}
const scriptAt=marker=>{const a=source.indexOf(marker);assert(a>=0,marker);return source.slice(a,source.indexOf('</script>',a));};
const signup=slice('<div class="view-panel" id="view-2">','<!-- ===== VIEW 3:');
const styles=[...source.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map(m=>m[1]).join('\n')+'\n'+fs.readFileSync(new URL('../assets/subscription-offer.css',import.meta.url),'utf8');
const generic=source.match(/<button\b[^>]*onclick="switchView\(2\)"[^>]*>Choose Your Plan[^<]*<\/button>/)?.[0];
assert(generic,'Exercise a real generic marketing CTA');
const native=[source.match(/<script id="ownlybiz-password-policy">([\s\S]*?)<\/script>/)[1],
  slice('function switchView(n){','// Absolute public destinations'),
  slice('var currentStep=1;','function startRocket()'),
  slice('  function signupOfferQuery(){','\n\n\t  function plansById(plans){'),
  slice('  function renderPublicOffer(){','  window.obSetPublicOfferInterval='),
  slice('  window.obSetPublicOfferInterval=','  async function loadPlans(){'),
  slice('  function setSignupPlan(plan, interval){','  function currentExpertSlug(){'),
  slice('  window._obSignupPayoutCountries = [];',"  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', window.obLoadSignupPayoutCountries);"),
  slice('  window.realExpertSignup = async function() {','  // ── Claim subdomain'),
].join('\n');
const router=scriptAt('/* URL routing infrastructure 2026-04-26 */');
const asset=name=>fs.readFileSync(new URL(`../assets/${name}`,import.meta.url),'utf8');
const fee={currency:'usd',quoted_scope:'standard_us_domestic_card',processing_included:true,basis_points:450,fixed_cents:30};
const offer={available:true,signup_available:true,signup_requires_approval:false,offer_version:'subscription_v2',catalog_revision:7,country_policy_revision:0,stripe_mode:'test',software_trial:{calendar_months:2},payment_fee_policy:fee,payout_scope:{business_countries:['US']},country_disclosures:{US:{country:'US',country_label:'United States',status:'available',currency:'usd',fee_policy:fee,charging_enabled:true,scope:'standard_us_domestic_card',headline:'4.5% + $0.30 per successful client payment',details:['Connecting Stripe itself does not trigger this fee.']}},plans:['starter','pro','scale'].map((id,i)=>({id,name:['Starter','Pro','Scale'][i],enabled:true,offer_version:'subscription_v2',catalog_revision:7,currency:'usd',monthly_price:[39,99,159][i],annual_price:[390,990,1590][i],description:['A focused start','Grow repeat business','Run larger workshops'][i],features:['Human chat','Human voice','Human video','Own website','Connect owned domain','Additional website pages',...(i?['Promotions','Email campaigns and journeys','Website and email creation AI']:[]),...(i===2?['Group sessions']:[])],feature_entitlements:{voice:true,video:true,creation_ai:i>0,group_sessions:i===2},quantities:{chat_concurrency:[1,5,20][i],one_to_one_call_minutes:'unlimited',extra_pages:i?'unlimited':20,creation_ai_credits:[0,100,300][i],group_capacity:i===2?25:0,group_participant_minutes:i===2?5000:0},trial_quantities:{one_to_one_call_minutes:'unlimited',creation_ai_credits:0,group_participant_minutes:i===2?500:0}})),feature_comparison_rows:[{id:'promotions',label:'Promotions',values:{starter:false,pro:true,scale:true}}],comparison_rows:[{id:'chat_concurrency',label:'Simultaneous client chats',values:{starter:1,pro:5,scale:20}},{id:'extra_pages',label:'Additional website pages',values:{starter:20,pro:'unlimited',scale:'unlimited'}},{id:'one_to_one_call_minutes',label:'1:1 voice and video minutes',values:{starter:'unlimited',pro:'unlimited',scale:'unlimited'}}],shared_core_tools:[{label:'Personal Assistant',description:'Read-only practice guidance.'}]};
const requests=[],errors=[],blocked=[],checks=[];
const server=http.createServer((req,res)=>{res.writeHead(200,{'content-type':'text/html','cache-control':'no-store'});res.end('<!doctype html><html><head></head><body></body></html>');});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({executablePath: process.env.OWNLYBIZ_CHROME_PATH || undefined,headless:true});

async function fixture(viewport,route,{catalog=offer,failed=false,storedPlan='scale',storedInterval='annual',expert=false}={}){
  const context=await browser.newContext({viewport});
  const page=await context.newPage();
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url());
    if(url.origin!==origin){if(!['font','stylesheet','image'].includes(request.resourceType()))blocked.push(url.href);return route.abort();}
    if(!url.pathname.startsWith('/api/'))return route.continue();
    const body=request.postDataJSON();requests.push({path:url.pathname,method:request.method(),body});
    const eligibility={country:'US',country_label:'United States',status:'supported',supported:true};
    const approval={status:'signup_incomplete',required:false,checkout_allowed:true,review_before_checkout:true,review_completed:true};
    const responses={
      '/api/billing/public-offer':catalog,
      '/api/billing/payout-countries':{mode:'test',environment:'staging',country_policy_revision:0,catalog_revision:7,countries:[{code:'US',label:'United States',supported:true}]},
      '/api/auth/me':{user:{id:'local-owner',role:'expert'},profile:{subscription_plan:'pro',subscription_interval:'annual'},approval},
      '/api/billing/me':{offer_version:'subscription_v2',current_plan:{id:'pro'},plans:offer.plans,payment_fee_policy:fee,country_policy:{code:'US'},country_policy_revision:0,fee_disclosure:offer.country_disclosures.US,subscription:{status:'signup_draft',interval:'annual'},software_trial:{calendar_months:2,already_started:false},approval,payout_country_eligibility:eligibility},
      '/api/auth/signup':{error:'Local fixture stopped before account creation'},
    };
    if(!(url.pathname in responses))throw Error(`Unexpected local request: ${url.pathname}`);
    await route.fulfill({status:url.pathname==='/api/auth/signup'?400:200,contentType:'application/json',body:JSON.stringify(responses[url.pathname])});
  });
  await page.goto(origin+route);
  await page.setContent(`<style>${styles}</style><div id="view-1" class="view-panel active"><div class="mkt-page active" id="mkt-page-home"><div id="qa-generic">${generic}</div><a href="/pricing" id="qa-pricing">Pricing</a></div><div class="mkt-page" id="mkt-page-pricing"></div><div class="mkt-page" id="mkt-page-login"></div></div>${signup}`);
  await page.addScriptTag({content:asset('payment-country-policy.js')});
  await page.addScriptTag({content:asset('subscription-offer.js')});
  await page.addScriptTag({content:asset('expert-timezone.js')});
  await page.evaluate(({catalog,failed,origin,storedPlan,storedInterval,expert})=>{
    document.body.className='ownly-ready ob-ui-light';
    window.OWNLYBIZ_IS_STAGING=true;window.OWNLYBIZ_API_URL=origin;window.__OB_PUBLIC_OFFER__=catalog;
    window.planDefaults=[];window.planState={selected:'starter',interval:'monthly',plans:catalog?.plans||[],publicOffer:catalog,publicOfferFailed:failed,signupPlanChosen:false,billing:{}};window.obSignupPlanState=planState;
    window.publicOffer=catalog;window.publicOfferRequest=null;window.publicOfferInterval='monthly';
    sessionStorage.setItem('ob_signup_plan',storedPlan);sessionStorage.setItem('ob_signup_interval',storedInterval);
    window.qa={credential:expert?'local-fixture-token':'',user:expert?{id:'local-owner',role:'expert'}:{},historyWrites:0,attempt:0};
    for(const key of ['pushState','replaceState']){const old=history[key].bind(history);history[key]=(...args)=>{qa.historyWrites++;if(qa.historyWrites>40)throw Error('Navigation loop');return old(...args);};}
    window.token=()=>qa.credential;window.readUserSnapshot=()=>qa.user;window.currentBillingRole=()=>qa.user.role||'';
    window.normalizePlanId=id=>String(id||'starter').toLowerCase();window.plansById=plans=>Object.fromEntries((plans||[]).map(p=>[p.id,p]));window.selectedPlan=()=>planState.plans.find(p=>p.id===planState.selected);window.selectedSignupPlanForLaunch=selectedPlan;
    window.publicOfferRenderer=()=>OB_SUBSCRIPTION_OFFER;window.usesSubscriptionOffer=()=>true;
    window.signupPayoutEligibility=()=>planState.billing?.payout_country_eligibility||window._obSignupPayoutEligibility||null;
    window.esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    window.showMktPage=page=>{document.querySelectorAll('.mkt-page').forEach(node=>node.classList.toggle('active',node.id==='mkt-page-'+page));};
    window.obErr=(node,message)=>{node.textContent=message;node.style.display='block';};
    window.obBeginAuthAttempt=()=>({id:++qa.attempt});window.obAuthAttemptCurrent=attempt=>attempt.id===qa.attempt;
    window.obCommitAuthAttempt=()=>{throw Error('Fixture must not create an account');};
    window.obJson=async(url,options={})=>{const response=await fetch(origin+url,{method:options.method||'GET',headers:{'content-type':'application/json'},body:options.body?JSON.stringify(options.body):undefined});return response.json();};
  },{catalog,failed,origin,storedPlan,storedInterval,expert});
  await page.addScriptTag({content:native});
  await page.evaluate(()=>renderPublicOffer());
  await page.addScriptTag({content:router});
  await page.waitForFunction(()=>window._obUrlRouting20260426Lean===true);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  return {page,context};
}

async function settle(page){await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));}
async function choose(page,id){await page.locator(`#ob-signup-plan-selection [onclick*="obChooseSignupPlan('${id}'"]`).click();}
async function screenshot(page,name){if(process.env.OWNLYBIZ_QA_OUT){fs.mkdirSync(process.env.OWNLYBIZ_QA_OUT,{recursive:true});await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));await settle(page);await page.screenshot({path:path.join(process.env.OWNLYBIZ_QA_OUT,name+'.png'),fullPage:false,animations:'disabled'});await page.screenshot({path:path.join(process.env.OWNLYBIZ_QA_OUT,name+'-full.png'),fullPage:true,animations:'disabled'});}}
const fieldValues={"signup-fname":"QA.Test","signup-lname":"O'Example","signup-email":"qa.signup+plan@example.invalid","signup-pass":"local.Punc+Pass!","signup-payout-country":"US"};
async function assertRetained(page){for(const [id,value]of Object.entries(fieldValues))assert.equal(await page.locator('#'+id).inputValue(),value,id);for(const id of ['tos-check','signup-email-optin'])assert(await page.locator('#'+id).isChecked(),id);assert.equal(await page.evaluate(password=>[...Object.values(sessionStorage),...Object.values(localStorage)].some(value=>value.includes(password)),fieldValues['signup-pass']),false,'password remains in the mounted DOM only');}

try{
  for(const [name,viewport]of [['desktop',{width:1365,height:950}],['mobile',{width:390,height:844}]]){
    const startWrites=requests.filter(r=>r.method==='POST').length;
    const {page,context}=await fixture(viewport,'/');
    await page.locator('#qa-generic button').click();
    await page.locator('#ob-signup-plan-selection').waitFor({state:'visible'});
    assert.equal(new URL(page.url()).pathname,'/signup');
    assert.equal(await page.locator('#view-2 .signup-card').isVisible(),false);
    assert.equal(await page.locator('#view-2 .progress-bar-wrap').isVisible(),false);
    assert.equal(await page.locator('#ob-signup-plan-selection .pricing-card').count(),3);
    assert.match(await page.locator('#ob-signup-plan-selection').innerText(),/Compare what is included|Compare.*plan/i);
    assert.equal(await page.locator('#ob-signup-plan-selection table tbody tr').count()>2,true,'full comparison precedes account creation');
    await screenshot(page,name+'-choose');
    await page.locator('#ob-signup-plan-selection .ob-plan-interval-group').getByRole('button',{name:/Annual/}).click();
    await choose(page,'pro');
    await page.locator('#signup-email').waitFor({state:'visible'});
    assert.equal(await page.evaluate(()=>planState.interval),'annual');
    assert.equal(await page.locator('#ob-signup-initial-plan [data-ob-signup-plan]').count(),0);
    assert.equal(await page.locator('#ob-signup-initial-plan [data-ob-signup-interval]').count(),0);
    assert.match(await page.locator('#ob-signup-initial-plan').innerText(),/Pro/);
    assert.match(await page.locator('#ob-signup-initial-plan').innerText(),/\$990.*\/year/s);
    await screenshot(page,name+'-account-clean');
    await page.evaluate(()=>obLoadSignupPayoutCountries());
    for(const [id,value]of Object.entries(fieldValues)){const locator=page.locator('#'+id);if(id==='signup-payout-country')await locator.selectOption(value);else await locator.fill(value);}
    await page.locator('#tos-check').check();await page.locator('#signup-email-optin').check();
    const original=await page.locator('#signup-pass').elementHandle();
    await page.locator('#ob-signup-initial-plan').getByRole('button',{name:/Change plan/i}).click();
    assert.equal(await page.locator('#view-2 .signup-card').isVisible(),false);
    await choose(page,'scale');await assertRetained(page);
    assert(await original.evaluate(node=>node===document.getElementById('signup-pass')),'the form was not remounted');
    const selectedURL=page.url();await page.goBack();await page.locator('#ob-signup-plan-selection').waitFor({state:'visible'});
    await page.goForward();await page.locator('#signup-email').waitFor({state:'visible'});assert.equal(page.url(),selectedURL);await assertRetained(page);
    const historyWrites=await page.evaluate(()=>qa.historyWrites);await settle(page);assert.equal(await page.evaluate(()=>qa.historyWrites),historyWrites,'no navigation loop after history traversal');
    assert.equal(requests.filter(r=>r.method==='POST').length,startWrites,'selection, interval, change plan and back/forward are read-only');
    await screenshot(page,name+'-account');
    await page.locator('#signup-pass').press('Enter');await page.locator('#signup-step1-error').getByText('Local fixture stopped before account creation').waitFor();
    const writes=requests.filter(r=>r.method==='POST').slice(startWrites);assert.equal(writes.length,1);assert.equal(writes[0].path,'/api/auth/signup');assert.equal(writes[0].body.subscription_plan,'scale');assert.equal(writes[0].body.subscription_interval,'annual');assert.equal(writes[0].body.password,fieldValues['signup-pass']);assert.equal(Object.hasOwn(writes[0].body,'timezone'),false,'booking timezone is chosen later in Availability');await assertRetained(page);
    checks.push(name+': comparison → annual selection → retained form → change → browser history → one explicit account submission');
    await context.close();

    for(const route of ['/signup','/signup?plan=invalid&interval=annual']){
      const fresh=await fixture(viewport,route);await fresh.page.locator('#ob-signup-plan-selection').waitFor({state:'visible'});assert.equal(await fresh.page.locator('#signup-email').isVisible(),false,'stale stored selection cannot bypass comparison');await fresh.context.close();
    }
    const direct=await fixture(viewport,'/signup?plan=pro&interval=annual',{storedPlan:'starter',storedInterval:'monthly'});
    await direct.page.locator('#signup-email').waitFor({state:'visible'});assert.equal(await direct.page.locator('#ob-signup-plan-selection').isVisible(),false);assert.deepEqual(await direct.page.evaluate(()=>[planState.selected,planState.interval]),['pro','annual']);await direct.context.close();
    const pricing=await fixture(viewport,'/pricing');await pricing.page.locator('#mkt-page-pricing .ob-plan-interval-group').getByRole('button',{name:/Annual/}).click();await pricing.page.locator('#mkt-page-pricing a[href="/signup?plan=pro&interval=annual"]').click();await pricing.page.locator('#signup-email').waitFor({state:'visible'});assert.equal(await pricing.page.locator('#ob-signup-plan-selection').isVisible(),false);assert.deepEqual(await pricing.page.evaluate(()=>[planState.selected,planState.interval]),['pro','annual']);await pricing.context.close();
    checks.push(name+': bare/invalid routes require choice; direct and pricing annual links skip comparison');
  }
  for(const state of [{catalog:{available:false,signup_available:false,offer_version:'subscription_v2',reason:'admission_closed'},failed:false},{catalog:null,failed:true}]){
    const before=requests.filter(r=>r.method==='POST').length,h=await fixture({width:1200,height:900},'/signup',state);
    await h.page.locator('#ob-signup-plan-selection .ob-offer-unavailable').waitFor({state:'visible'});
    assert.equal(await h.page.locator('#ob-signup-plan-selection [onclick*="obChooseSignupPlan"]').count(),0);assert.equal(await h.page.locator('#signup-email').isVisible(),false);assert.equal(requests.filter(r=>r.method==='POST').length,before);await h.context.close();
  }
  checks.push('closed or failed catalog cannot select a plan or expose account submission');
  const before=requests.filter(r=>r.method==='POST').length,resume=await fixture({width:1200,height:900},'/signup?plan=starter&interval=monthly',{expert:true});
  await resume.page.locator('#step-7.active').waitFor({state:'visible'});await resume.page.waitForFunction(()=>planState.selected==='pro'&&planState.interval==='annual');
  assert.equal(await resume.page.locator('#ob-signup-plan-selection').isVisible(),false);assert.equal(requests.filter(r=>r.method==='POST').length,before);await resume.context.close();checks.push('authenticated expert resumes server-owned plan and interval ahead of marketing query');
  // Run every original inline script and local asset in order. This catches
  // interactions between the production switchView wrappers that extraction
  // fixtures intentionally omit. All remote routes are fulfilled or blocked.
  const runtime=await browser.newContext({viewport:{width:1365,height:950}}),full=await runtime.newPage(),runtimeErrors=[],runtimeWrites=[],runtimeReads=[];
  full.on('pageerror',error=>runtimeErrors.push(error.message));
  const liveOffer={...offer,stripe_mode:'live'};
  await full.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url());
    if(request.method()!=='GET'&&request.method()!=='HEAD'){
      runtimeWrites.push({path:url.pathname,method:request.method()});return route.fulfill({status:503,contentType:'application/json',body:'{"error":"Local fixture: writes blocked"}'});
    }
    if(url.pathname.startsWith('/api/')){
      runtimeReads.push(url.pathname);
      const result=url.pathname==='/api/billing/public-offer'?liveOffer:url.pathname==='/api/billing/payout-countries'?{mode:'live',environment:'production',country_policy_revision:0,catalog_revision:7,countries:[{code:'US',label:'United States',supported:true}]}:{};
      return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(result)});
    }
    if(url.origin===origin&&request.isNavigationRequest())return route.fulfill({contentType:'text/html',body:source});
    if(url.origin===origin&&/^(?:\/assets\/|\/favicon\.svg)/.test(url.pathname)){
      const file=new URL('..'+url.pathname,import.meta.url);
      if(fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({contentType:url.pathname.endsWith('.js')?'application/javascript':url.pathname.endsWith('.css')?'text/css':undefined,body:fs.readFileSync(file)});
    }
    return route.abort();
  });
  await full.goto(origin+'/',{waitUntil:'load'});
  await full.waitForFunction(()=>window.obSignupPlanState?.publicOffer?.catalog_revision===7);
  await full.locator('#view-1 .mkt-nav .btn[onclick="switchView(2)"]').count().then(async count=>{
    if(count)await full.locator('#view-1 .mkt-nav .btn[onclick="switchView(2)"]').first().click();
    else await full.locator('#view-1 button[onclick="switchView(2)"]').filter({hasText:'Choose Your Plan'}).first().click();
  });
  await full.locator('#ob-signup-plan-selection').waitFor({state:'visible'});assert.equal(new URL(full.url()).pathname,'/signup');
  await full.locator('#ob-signup-plan-selection [data-ob-choice-interval="annual"]').click();await choose(full,'pro');
  await full.locator('#signup-email').waitFor({state:'visible'});assert.equal(await full.evaluate(()=>obSignupPlanState.interval),'annual');
  await full.locator('#signup-email').fill('qa.full+flow@example.invalid');await full.locator('#signup-pass').fill('full.Local+Only!');
  await full.locator('#ob-signup-initial-plan').getByRole('button',{name:/Change plan/i}).click();await choose(full,'scale');
  assert.equal(await full.locator('#signup-email').inputValue(),'qa.full+flow@example.invalid');assert.equal(await full.locator('#signup-pass').inputValue(),'full.Local+Only!');
  await full.goBack();await full.locator('#ob-signup-plan-selection').waitFor({state:'visible'});await full.goForward();await full.locator('#signup-email').waitFor({state:'visible'});
  await screenshot(full,'full-runtime-account');
  assert.deepEqual(runtimeWrites.filter(request=>request.path!=='/api/analytics/pageview'),[],'complete wrapper chain never creates an account or makes another business write before the explicit action; existing analytics requests are intercepted');
  assert.deepEqual(runtimeErrors,[],'complete source executes without uncaught page errors');
  checks.push('complete monolith and asset runtime: generic CTA + annual plan + Change plan + browser history; no automatic account/payment writes; analytics intercepted');await runtime.close();
  assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
  console.log(JSON.stringify({status:'PASS',checks,pageErrors:errors,externalRequests:blocked,accountMutations:0,scope:'Independent local browser contexts execute native route/controller and actual catalog renderer; synthetic account POST is intercepted with 400.'},null,2));
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
