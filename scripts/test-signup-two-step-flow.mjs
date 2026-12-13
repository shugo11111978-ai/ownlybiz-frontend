import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{chromium}=require(process.env.OWNLYBIZ_PLAYWRIGHT_PATH || 'playwright');
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const slice=(a,b)=>{const start=html.indexOf(a);assert(start>=0,a);const end=html.indexOf(b,start+a.length);assert(end>start,b);return html.slice(start,end);};
const markup=slice('<div class="view-panel" id="view-2">','<!-- ===== VIEW 3:');
const native=[html.match(/<script id="ownlybiz-password-policy">([\s\S]*?)<\/script>/)[1],slice('var currentStep=1;','function startRocket()'),slice('  function signupOfferQuery(){','\n\n\t  function plansById(plans){'),slice('  window.realExpertSignup = async function() {','  // ── Claim subdomain'),slice('  function setSignupPlan(plan, interval){','  function updateSignupCta(){'),slice('  function updateSignupCta(){','  function currentExpertSlug(){'),slice('  async function finishSignupLaunch(){','  function signupCheckoutPlanName('),slice('  function subscriptionEndDate(data){','  function newOfferManagementHtml'),slice('  window.obStopSoftwareRenewal = async function(){','  async function handlePlanSave()')].join('\n');
assert.doesNotMatch(html,/window\.goStep\s*=|_ob_origGoStep|wrapGoStep|_goStepHooked/,'one original native signup navigator owns transitions');
assert.equal((markup.match(/id="ob-signup-initial-plan"/g)||[]).length,1,'one selected-plan summary owns the account form');
let approval={status:'pending_review',required:true,checkout_allowed:false,review_before_checkout:true,review_completed:false};
const writes=[];let cancelConfirmed=true,holdMe=false,releaseMe,resumeFixture=false,savedCountry=null,countriesUnavailable=false;
const user={id:'owned-local-expert',name:'Local Expert',role:'expert',slug:'automatic-local-slug'};
const offer={available:true,signup_available:true,signup_requires_approval:true,offer_version:'subscription_v2',catalog_revision:4,currency:'usd',payout_scope:{business_countries:['US'],currency:'usd',card_countries:['US']},payment_fee_policy:{currency:'usd',quoted_scope:'standard_us_domestic_card',processing_included:true,basis_points:450,fixed_cents:30},plans:[['starter',39,390],['pro',99,990],['scale',159,1590]].map(([id,monthly_price,annual_price])=>({id,name:id,monthly_price,annual_price,offer_version:'subscription_v2',currency:'usd',features:[],trial_quantities:{one_to_one_call_minutes:120,group_participant_minutes:0,creation_ai_credits:0}}))};
offer.software_trial={calendar_months:2};offer.plans.forEach(plan=>{plan.catalog_revision=offer.catalog_revision;});
offer.stripe_mode='test';offer.country_policy_revision=0;
offer.country_disclosures={US:{country:'US',country_label:'United States',status:'available',currency:'usd',fee_policy:offer.payment_fee_policy,charging_enabled:true,scope:'standard_us_domestic_card',headline:'4.5% + $0.30 per successful client payment',details:['Connecting Stripe itself does not trigger this fee.']}};
const server=http.createServer(async(req,res)=>{let body='';for await(const chunk of req)body+=chunk;const payload=body?JSON.parse(body):{};if(req.method==='POST')writes.push({path:req.url,body:payload});let result={};
 if(req.url==='/api/auth/signup')result={token:'local-fixture-token',user,approval,payout_country_eligibility:{country:'US',status:'supported',supported:true}};
 if(req.url==='/api/auth/me'){if(holdMe)await new Promise(r=>releaseMe=r);result={user,approval};}
 if(req.url==='/api/billing/me')result={offer_version:'subscription_v2',current_plan:{id:'scale'},plans:offer.plans,payment_fee_policy:offer.payment_fee_policy,subscription:{status:'signup_draft',interval:'monthly'},software_trial:{calendar_months:2,already_started:false,started_at:null},approval,...(resumeFixture?{payout_country_eligibility:{country:savedCountry,status:savedCountry?(savedCountry==='US'?'supported':'unsupported'):'missing',supported:savedCountry==='US'}}:{})};
 if(req.url==='/api/billing/payout-countries')result=countriesUnavailable?{error:'Local country fixture unavailable'}:{mode:'test',environment:'staging',country_policy_revision:0,catalog_revision:4,countries:[{code:'US',label:'United States',supported:true},{code:'AU',label:'Australia',supported:false}]};
 if(req.url==='/api/billing/signup-country'){savedCountry=payload.payout_country;result={success:true,payout_country_eligibility:{country:savedCountry,status:savedCountry==='US'?'supported':'unsupported',supported:savedCountry==='US',country_label:savedCountry==='US'?'United States':'Australia'}};}
 if(req.url==='/api/billing/cancel')result={success:true,...(cancelConfirmed?{cancel_at_period_end:true}:{})};
 res.writeHead(200,{'content-type':req.url==='/'?'text/html':'application/json'});res.end(req.url==='/'?'<!doctype html><html><body></body></html>':JSON.stringify(result));});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath: process.env.OWNLYBIZ_CHROME_PATH || undefined,headless:true});
const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
try{
 // The actual site cascade includes .btn display rules that override the UA
 // hidden rule. Exercise the canonical country markup/CSS, not a style double.
 const countryPage=await browser.newPage(),foreignRequests=[];
 countryPage.on('pageerror',e=>errors.push(e.message));
 await countryPage.route('**/*',route=>{
  const request=route.request(),url=new URL(request.url());
  if(url.origin===origin)return route.continue();
  if(['font','stylesheet','image','media'].includes(request.resourceType()))return route.abort();
  foreignRequests.push(request.url());return route.abort();
 });
 await countryPage.goto(origin);
 await countryPage.evaluate(source=>{
  const parsed=new DOMParser().parseFromString(source,'text/html');
  for(const original of parsed.querySelectorAll('style')){const style=document.createElement('style');style.textContent=original.textContent;document.head.appendChild(style);}
  document.body.className='ownly-ready ob-ui-light';
  const group=parsed.getElementById('signup-payout-country').closest('.form-group');
  document.body.appendChild(document.importNode(group,true));
 },html);
 await countryPage.addScriptTag({content:fs.readFileSync(new URL('../assets/payment-country-policy.js',import.meta.url),'utf8')});
 await countryPage.addScriptTag({content:fs.readFileSync(new URL('../assets/subscription-offer.js',import.meta.url),'utf8')});
 await countryPage.evaluate(({offer,origin})=>{window.OWNLYBIZ_IS_STAGING=true;window.OWNLYBIZ_API_URL=origin;window.__OB_PUBLIC_OFFER__=offer;window.obSubscriptionOfferMode=()=>OB_SUBSCRIPTION_OFFER.mode(offer);},{offer,origin});
 await countryPage.addScriptTag({content:slice('  window._obSignupPayoutCountries = [];',"  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', window.obLoadSignupPayoutCountries);")});
 const retry=countryPage.locator('#signup-payout-country-retry');
 const baselineDisplay=await countryPage.evaluate(()=>{
  const rule='#signup-payout-country-retry[hidden]{display:none!important;}';
  const style=[...document.head.querySelectorAll('style')].find(item=>item.textContent.includes(rule));
  if(!style)throw Error('Missing scoped retry hidden rule');
  const original=style.textContent;style.textContent=original.replace(rule,'');
  const display=getComputedStyle(document.getElementById('signup-payout-country-retry')).display;
  style.textContent=original;return display;
 });
 assert.notEqual(baselineDisplay,'none','negative control reproduces the old .btn hidden override');
 assert.equal(await retry.isVisible(),false,'retry is initially hidden despite actual .btn cascade');
 await countryPage.evaluate(()=>obLoadSignupPayoutCountries());
 assert.equal(await retry.isVisible(),false,'successful country load hides retry');
 assert.equal(await retry.evaluate(el=>getComputedStyle(el).display),'none');
 await countryPage.locator('#signup-payout-country').selectOption('AU');
 countriesUnavailable=true;await countryPage.evaluate(()=>obLoadSignupPayoutCountries());
 assert.equal(await retry.isVisible(),true,'country failure exposes a usable retry button');
 assert.equal(await retry.evaluate(el=>el.hidden),false);
 assert.equal(await countryPage.locator('#signup-payout-country').inputValue(),'AU');
 countriesUnavailable=false;await retry.click();await countryPage.waitForFunction(()=>window._obSignupPayoutCountriesReady===true);
 assert.equal(await retry.isVisible(),false,'successful retry hides button again');
 assert.equal(await countryPage.locator('#signup-payout-country').inputValue(),'AU');
 assert.deepEqual(foreignRequests,[],'canonical styles must not trigger external API/script calls');await countryPage.close();
 await page.goto(origin);await page.setContent('<style>.signup-step{display:none}.signup-step.active{display:block}</style>'+markup);
 await page.addScriptTag({content:fs.readFileSync(new URL('../assets/expert-timezone.js',import.meta.url),'utf8')});
 await page.addScriptTag({content:fs.readFileSync(new URL('../assets/payment-country-policy.js',import.meta.url),'utf8')});
 await page.addScriptTag({content:fs.readFileSync(new URL('../assets/subscription-offer.js',import.meta.url),'utf8')});
 await page.evaluate(({offer,origin})=>{
  window.OWNLYBIZ_IS_STAGING=true;window.OWNLYBIZ_API_URL=origin;window.__OB_PUBLIC_OFFER__=offer;window.planState={selected:'pro',interval:'annual',signupPlanChosen:true,plans:offer.plans,publicOffer:offer,billing:{}};window.obSignupPlanState=planState;
  history.replaceState({},'','/signup?plan=scale&interval=monthly');
  window.qa={credential:'',user:null,attempt:0,checkouts:[],confirmations:[],messages:[],refreshes:0};
  window.token=()=>qa.credential;window.readUserSnapshot=()=>qa.user||{};window.currentBillingRole=()=>qa.user?.role||'';
  window.normalizePlanId=p=>['starter','pro','scale'].includes(p)?p:'starter';window.selectedPlan=()=>offer.plans.find(p=>p.id===planState.selected);window.selectedSignupPlanForLaunch=selectedPlan;
  window.obSubscriptionOfferMode=()=>OB_SUBSCRIPTION_OFFER.mode(offer);window.publicOfferRenderer=()=>OB_SUBSCRIPTION_OFFER;window.usesSubscriptionOffer=()=>true;window.signupPayoutEligibility=()=>window._obSignupPayoutEligibility||{country:'US',status:'supported',supported:true};
  window.esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  window.obErr=(el,msg)=>{el.textContent=msg;el.style.display='block';};
  window.obBeginAuthAttempt=()=>({id:++qa.attempt});window.obAuthAttemptCurrent=a=>a.id===qa.attempt;
  window.obCommitAuthAttempt=(a,t,u)=>{if(!obAuthAttemptCurrent(a))return null;qa.credential=t;qa.user=u;return{token:t};};
  window.obSignupOfferPayload=async()=>({offer_version:'subscription_v2',catalog_revision:4,subscription_plan:planState.selected,subscription_interval:planState.interval});
  window.obJson=async(path,options={})=>{const r=await fetch(origin+path,{method:options.method||'GET',headers:{'content-type':'application/json'},body:options.body?(typeof options.body==='string'?options.body:JSON.stringify(options.body)):undefined});return r.json();};
  window.openSubscriptionCheckout=async(plan,interval,source)=>qa.checkouts.push({plan,interval,source});
  window.confirmModal=async options=>{qa.confirmations.push(options);return true;};window.isNewSubscriptionOffer=()=>true;window.toastOk=m=>qa.messages.push({ok:true,message:m});window.toastErr=m=>qa.messages.push({ok:false,message:m});window.refreshBillingUi=()=>qa.refreshes++;
 },{offer,origin});
 await page.addScriptTag({content:slice('  window._obSignupPayoutCountries = [];',"  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', window.obLoadSignupPayoutCountries);")});
 await page.addScriptTag({content:native});await page.evaluate(async()=>{document.getElementById('view-2').classList.add('active');renderSignupPlans();await obLoadSignupPayoutCountries();});await page.locator('#signup-payout-country').selectOption('US');
 assert.equal(await page.locator('label[for="signup-email"]').count(),1);assert.equal(await page.locator('#signup-pass').getAttribute('autocomplete'),'new-password');
 assert.equal(await page.locator('#ob-signup-initial-plan [data-ob-signup-plan]').count(),0,'account form summarizes the chosen plan without repeated choices');
 assert.match(await page.locator('#ob-signup-initial-plan').innerText(),/scale/i);
 assert.match(await page.locator('#ob-signup-initial-plan').innerText(),/\$159.*\/month/s);
 await page.locator('#signup-fname').fill('Local');await page.locator('#signup-lname').fill('Expert');await page.locator('#signup-email').fill('local@example.invalid');await page.locator('#signup-pass').fill('local-test-password');await page.locator('#tos-check').check();
 assert.equal(await page.locator('#signup-timezone').count(),0,'booking timezone is deferred to Availability');
 await page.locator('#signup-pass').press('Enter');await page.waitForFunction(()=>document.getElementById('step-7').classList.contains('active'));
 assert.equal(Object.hasOwn(writes.find(w=>w.path==='/api/auth/signup').body,'timezone'),false);
 assert.equal(writes.filter(w=>w.path==='/api/auth/signup').length,1);assert.equal(await page.locator('#step-4').isVisible(),false);assert.match(await page.locator('#progress-label').innerText(),/Step 2 of 2/);assert.match(await page.locator('#step-7').innerText(),/trial has not started/);assert(await page.locator('#ob-launch-plan-btn').isDisabled());
 assert(!writes.some(w=>w.path==='/api/auth/me'),'no hidden domain/profile save');assert.equal(await page.evaluate(()=>qa.checkouts.length),0);
 const blocked=await page.evaluate(async()=>{try{await finishSignupLaunch();return '';}catch(e){return e.message;}});assert.match(blocked,/needs approval/);assert.equal(await page.evaluate(()=>qa.checkouts.length),0);
 approval={status:'signup_incomplete',required:false,checkout_allowed:true,review_before_checkout:true,review_completed:true};await page.locator('#ob-signup-approval').getByRole('button',{name:'Check approval'}).click();await page.waitForFunction(()=>!document.getElementById('ob-launch-plan-btn').disabled);
 await page.evaluate(()=>finishSignupLaunch());assert.deepEqual(await page.evaluate(()=>qa.checkouts),[{plan:'scale',interval:'monthly',source:'signup'}]);
 // A late approval response for an old principal must not modify the new principal.
 holdMe=true;const pending=page.evaluate(()=>obRefreshSignupApproval());while(!releaseMe)await new Promise(r=>setTimeout(r,5));await page.evaluate(()=>{qa.credential='different-account-token';qa.user={id:'different-user',role:'expert'};});releaseMe();await pending;holdMe=false;assert.equal(await page.evaluate(()=>currentSignupApproval()),null);
 // Original cancellation controller confirms the actual trial date and period-end result.
 await page.evaluate(()=>{planState.billing={offer_version:'subscription_v2',subscription:{stripe_subscription_id:'local-sub',status:'trialing'},software_trial:{ends_at:1795425681}};});await page.evaluate(()=>obStopSoftwareRenewal());
 const confirmed=await page.evaluate(()=>qa);assert.equal(confirmed.confirmations.at(-1).confirmText,'Cancel subscription');assert.match(confirmed.confirmations.at(-1).body,/November 23, 2026/);assert.match(confirmed.confirmations.at(-1).body,/prevents the first/);assert.match(confirmed.confirmations.at(-1).detail,/does not refund/);assert.equal(confirmed.refreshes,1);
 cancelConfirmed=false;await page.evaluate(()=>obStopSoftwareRenewal());assert.equal(await page.evaluate(()=>qa.messages.at(-1).ok),false);assert.match(await page.evaluate(()=>qa.messages.at(-1).message),/has not been confirmed/);assert.equal(errors.length,0);
 // The actual native resume form handles a missing country without guessing or opening Checkout.
 resumeFixture=true;
 for(const selectedCountry of ['US','AU']){
  savedCountry=null;
  await page.evaluate(()=>{obLeaveSignupRoute();history.replaceState({},'','/signup?resume=1');qa.credential='local-fixture-token';qa.user={id:'owned-local-expert',role:'expert'};planState.billing={};obResumeSignupRoute();});
  await page.locator('#ob-resume-business-country').waitFor();await page.waitForFunction(()=>!document.getElementById('ob-resume-business-country').disabled);
  assert.equal(await page.locator('#ob-resume-business-country').inputValue(),'');
  assert(await page.locator('#ob-save-signup-country').isDisabled());assert(await page.locator('#ob-launch-plan-btn').isDisabled());
  const writesBefore=writes.filter(w=>w.path==='/api/billing/signup-country').length;
  const checkoutsBefore=await page.evaluate(()=>qa.checkouts.length);
  await page.locator('#ob-resume-business-country').selectOption(selectedCountry);
  assert.equal(writes.filter(w=>w.path==='/api/billing/signup-country').length,writesBefore);
  await page.getByRole('button',{name:'Save country and review plan'}).click();
  await page.waitForFunction(()=>!document.getElementById('ob-resume-business-country'));
  assert.equal(writes.filter(w=>w.path==='/api/billing/signup-country').length,writesBefore+1);assert.equal(savedCountry,selectedCountry);
  assert.equal(await page.evaluate(()=>qa.checkouts.length),checkoutsBefore);
  if(selectedCountry==='US')assert.equal(await page.locator('#ob-launch-plan-btn').isDisabled(),false);
  else {assert(await page.locator('#ob-launch-plan-btn').isDisabled());assert.match(await page.locator('#ob-launch-plan-hint').innerText(),/not currently confirmed by the offer and country policy/);}
 }
 assert.equal(errors.length,0);
 console.log(JSON.stringify({status:'PASS',checks:['actual site CSS reproduces hidden retry regression without scoped rule','retry hidden after success, visible on error, hidden again after retry while preserving country','native Enter submits account once','two account/checkout steps; no domain/profile write','direct plan route shows one summary without repeated selectors','pending approval prevents Checkout/trial','explicit approval refresh resumes selected plan without requiring final service approval','stale principal response ignored','trial cancellation shows actual date and no refund','unconfirmed cancellation cannot claim success','approved missing-country resume shows a labeled picker with no default','selection alone never saves; explicit save returns to review without Checkout','unsupported country is saved truthfully and Checkout stays blocked'],pageErrors:errors,scope:'isolated local HTTP/browser fixture; no external API/provider/account changes'}));
}finally{await browser.close();await new Promise(r=>server.close(r));}
