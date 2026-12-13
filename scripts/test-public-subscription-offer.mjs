import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),root=path.resolve(new URL('..',import.meta.url).pathname);
const presentation=require('../assets/subscription-offer.js');
for(const business_countries of [undefined,null,[],['US','US'],['US','bad'],['US',null],'US'])assert.deepEqual(presentation.businessCountries({payout_scope:{business_countries}}),[],'malformed whole country scope fails closed');
assert.deepEqual(presentation.businessCountries({payout_scope:{business_countries:['US','CA']}}),['US','CA']);
const offer={available:true,signup_available:true,offer_version:'subscription_v2',catalog_revision:4,currency:'usd',payout_scope:{business_countries:['US'],currency:'usd',card_countries:['US']},payment_fee_policy:{version:'ownly-payments-catalog-v1-r4',catalog_revision:4,currency:'usd',quoted_scope:'standard_us_domestic_card',processing_included:true,basis_points:450,fixed_cents:30},plans:[['starter',39,390],['pro',99,990],['scale',159,1590]].map(([id,monthly_price,annual_price])=>({id,name:id[0].toUpperCase()+id.slice(1),description:'Software tools',monthly_price,annual_price,currency:'usd',offer_version:'subscription_v2',catalog_revision:4,features:['Website','Bookings'],quantities:{one_to_one_call_minutes:'unlimited',creation_ai_credits:id==='pro'?100:0},trial_quantities:{one_to_one_call_minutes:'unlimited',group_participant_minutes:id==='scale'?510:0,creation_ai_credits:0}})),comparison_rows:[{id:'one_to_one_call_minutes',label:'1:1 voice and video minutes per month',supports_unlimited:true,values:{starter:'unlimited',pro:'unlimited',scale:'unlimited'}},{label:'Creation credits',values:{starter:0,pro:100,scale:300}}]};
assert(presentation.valid(offer));
assert(!presentation.valid({...offer,available:false}));
assert.match(presentation.render(offer,'signup','monthly','scale'),/510 participant-minutes per month/);
assert.match(presentation.render(offer,'pricing'),/Included creation credits · initial trial/);
assert.match(presentation.render(offer,'pricing'),/Group credits per month · initial trial \(including host\)/);
assert.match(presentation.render(offer,'pricing'),/<td>510<\/td>/,'public pricing shows server-provided trial group allowance');
const groupOffer=structuredClone(offer);groupOffer.plans[2].quantities.group_participant_minutes=20000;groupOffer.plans[2].trial_quantities.group_participant_minutes=6000;
for(const kind of ['home','pricing'])assert.match(presentation.render(groupOffer,kind),/20,000 group credits per paid month; 6,000 per month during trial/);
groupOffer.plans[2].trial_quantities.group_participant_minutes=4321;
assert.match(presentation.render(groupOffer,'pricing'),/4,321 per month during trial/,'trial copy is dynamic, not a hardcoded promise');
delete groupOffer.plans[2].trial_quantities;
assert.doesNotMatch(presentation.render(groupOffer,'pricing'),/6,000 per month during trial|Group credits per month · initial trial/,'missing trial data must not fabricate an allowance');
assert.match(presentation.render(offer,'pricing'),/0 included/);
assert.match(presentation.render(offer,'signup','monthly','pro'),/no included AI credits during the trial/);
assert.doesNotMatch(presentation.render(offer,'pricing'),/one total credit bucket/);
assert.match(presentation.render(offer,'pricing','monthly'),/\$39<sub>\/month/);
assert.match(presentation.render(offer,'pricing','annual'),/\$1,590<sub>\/year/);
assert.match(presentation.render(offer,'pricing'),/4\.5% \+ \$0\.30/);
assert.match(presentation.render(offer,'pricing'),/first-charge date/);
assert.match(presentation.render(offer,'pricing'),/1:1 voice and video: no monthly minute limit/);
assert.match(presentation.render(offer,'pricing'),/>No monthly limit</);
assert.match(presentation.render(offer,'signup','monthly','starter'),/1:1 voice and video:<\/strong> no monthly minute limit/);
assert.match(presentation.render(offer,'pricing'),/Individual sessions still follow duration, access, payment and service safeguards/);
assert.doesNotMatch(presentation.render(offer,'pricing'),/free forever|12%|8%|dedicated account|unlimited video|fixed session package/i);
const changed=structuredClone(offer);changed.plans[0].monthly_price=39.99;changed.payment_fee_policy.basis_points=0;changed.payment_fee_policy.fixed_cents=0;
assert.match(presentation.render(changed,'pricing'),/\$39\.99/);assert.doesNotMatch(presentation.render(changed,'pricing'),/pay for 10 months/);assert.match(presentation.paymentNote(changed),/0% per successful payment/);assert.doesNotMatch(presentation.paymentNote(changed),/% \+ \$0/);
assert(!presentation.valid({...offer,plans:offer.plans.slice(1)}));
assert.doesNotMatch(presentation.render(null,'pricing'),/href="\/signup/);
assert.match(presentation.render(null,'pricing'),/Current plans are loading/);
for(const closed of [{available:false,signup_available:false,offer_version:'legacy',reason:'admission_closed'},{available:false,signup_available:false,offer_version:'subscription_v2',reason:'catalog_unavailable'},{...offer,signup_available:false}]){
  assert.equal(presentation.unavailable(closed),true);
  for(const kind of ['home','pricing','signup','review']){
    const markup=presentation.render(closed,kind);
    assert.match(markup,/Plans are being updated/);assert.match(markup,/New signups are temporarily unavailable/);assert.match(markup,/href="\/login"/);
    assert.doesNotMatch(markup,/Current plans are loading|\$|US-issued|two-month|href="\/signup/);
  }
}
const unsafe=structuredClone(offer);unsafe.plans[0].features=['<img src=x onerror=alert(1)>'];assert.match(presentation.render(unsafe,'pricing'),/&lt;img/);
const unlimitedUsage=presentation.usage({managed:true,period:{kind:'trial',ends_at:1800000000},one_to_one:{unit:'call_minutes',limit_mode:'unlimited',used_minutes:1,reserved_minutes:10},group:{unit:'participant_minutes',limit_mode:'limited',included_minutes:510,used_minutes:0,reserved_minutes:0,remaining_minutes:510}});
assert.match(unlimitedUsage,/Your session usage/);
assert.match(unlimitedUsage,/1:1 voice and video<\/h4><p>No monthly minute limit/);
assert.equal([...unlimitedUsage.matchAll(/<dt>Included<\/dt>/g)].length,1,'only the finite group allowance renders quota rows');
assert.doesNotMatch(unlimitedUsage,/1:1 audio\/video call minutes/);
const finiteOffer=structuredClone(offer);finiteOffer.plans.forEach(plan=>{plan.quantities.one_to_one_call_minutes=120;plan.trial_quantities.one_to_one_call_minutes=120;});finiteOffer.comparison_rows[0].values={starter:120,pro:120,scale:120};
assert.match(presentation.render(finiteOffer,'signup','monthly','starter'),/120 minutes per month/,'finite rollout payload remains readable');
assert.match(presentation.render(finiteOffer,'pricing'),/use the monthly allowance shown for each plan/,'finite rollout copy remains truthful');
assert.doesNotMatch(presentation.render(finiteOffer,'pricing'),/no monthly minute limit/,'finite rollout copy cannot promise unlimited use');
assert.doesNotMatch(presentation.terms(finiteOffer).map(row=>row[1]).join(' '),/no monthly minute limit/,'finite terms cannot promise unlimited use');
const unknownLimitOffer=structuredClone(offer);unknownLimitOffer.plans.forEach(plan=>{delete plan.quantities.one_to_one_call_minutes;delete plan.trial_quantities.one_to_one_call_minutes;});
assert(presentation.valid(unknownLimitOffer),'an otherwise valid rollout payload can omit a new allowance field');
assert.match(presentation.render(unknownLimitOffer,'pricing'),/allowance details could not be confirmed/,'missing allowance data fails closed');
assert.doesNotMatch(presentation.terms(unknownLimitOffer).map(row=>row[1]).join(' '),/no monthly minute limit/,'missing allowance data cannot promise unlimited use');
assert.match(presentation.usage({managed:true,period:{kind:'trial',ends_at:1800000000},one_to_one:{included_minutes:120,used_minutes:1,reserved_minutes:10,remaining_minutes:109},group:{included_minutes:510,used_minutes:0,reserved_minutes:0,remaining_minutes:510}}),/1:1 audio\/video call minutes/,'legacy finite usage remains readable');
const malformedUsage=presentation.usage({managed:true,period:{kind:'trial',ends_at:1800000000},one_to_one:{limit_mode:'unlimited',used_minutes:1,reserved_minutes:10},group:{included_minutes:510,used_minutes:0,reserved_minutes:0,remaining_minutes:510}});
assert.doesNotMatch(malformedUsage,/No monthly minute limit|Voice and video share one monthly allowance/,'an incomplete discriminator cannot claim unlimited or finite 1:1 usage');
assert.match(presentation.terms(offer).map(row=>row[1]).join(' '),/1:1 voice and video have no monthly minute limit/);
const scripts=fs.readFileSync(path.join(root,'index.html'),'utf8');let count=0;for(const m of scripts.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)){if(/src=|application\/ld\+json|application\/json/.test(m[1]))continue;new vm.Script(m[2]);count++;}
assert.doesNotMatch(scripts,/patchSignupLaunch\(/);assert.doesNotMatch(scripts,/_obStagingApiGuard/);
assert.match(scripts,/id="ob-signup-initial-plan"/);assert.match(scripts,/id="ob-admin-commercial-catalog" hidden/);
// Load the native rate controller with its owner-scoped commerce-policy helpers,
// matching the dependency boundary used by test-expert-rate-minimum.mjs.
const rateStart=scripts.indexOf('function obRateCommerceOwner(){'),rateEnd=scripts.indexOf('function syncRateSlider',rateStart);
assert(rateStart>=0&&rateEnd>rateStart,'native rate controller dependency boundaries');
const rateSource=scripts.slice(rateStart,rateEnd);
const rateOutput={textContent:'',closest(){return null;}},rateInput={value:10,setCustomValidity(message){this.validationMessage=message;},setAttribute(){}};
const rateContext={window:{obSignupPlanState:{billing:{offer_version:'subscription_v2',payment_fee_policy:offer.payment_fee_policy}},obValidPaymentPolicy:()=>true},document:{getElementById:id=>id.startsWith('rate-')?rateInput:rateOutput}};
const ratePolicySource=scripts.match(/<script id="ownlybiz-rate-and-session-status-policy-20260827">([\s\S]*?)<\/script>/);
assert(ratePolicySource);vm.runInNewContext(ratePolicySource[1],rateContext);
vm.runInNewContext(rateSource+';updateRatePreview("video");',rateContext);
assert.equal(rateOutput.textContent,'');assert.equal(rateOutput.hidden,true);
rateInput.value=0;vm.runInNewContext('updateRatePreview("video")',rateContext);assert.match(rateOutput.textContent,/Choose \$0\.50\/min or more/);assert.match(rateInput.validationMessage,/at least \$0\.50/);
rateInput.value=0.50;
rateContext.window.obSignupPlanState.billing={};vm.runInNewContext('updateRatePreview("video")',rateContext);assert.equal(rateOutput.textContent,'');assert.equal(rateOutput.hidden,true);assert.doesNotMatch(rateOutput.textContent,/12%/);
console.log(JSON.stringify({status:'PASS',inlineScriptsParsed:count,checks:['dynamic cents and annual pricing','zero fee components','single combined fee','trial/card disclosure','no stale-price fallback','escaped claims','native source mounts and launch handler']}));

// Eligibility arrives after the initial catalog; refresh the original CTA.
const planHelpersStart=scripts.indexOf('  function noSubscriptionPlan(plan){'),planHelpersEnd=scripts.indexOf('  function planById(id){',planHelpersStart);
assert(planHelpersStart>=0&&planHelpersEnd>planHelpersStart,'native billing-model helper boundaries');
const ctaSource=scripts.slice(planHelpersStart,planHelpersEnd)+scripts.slice(scripts.indexOf('  function signupCountryEligibleForOffer('),scripts.indexOf('  function renderSignupApproval(){'))+scripts.slice(scripts.indexOf('  function updateSignupCta(){'),scripts.indexOf('  window.obUpdateSignupCta = updateSignupCta;'));
const cta={textContent:'',disabled:false,dataset:{}},account={textContent:'Create account',disabled:false,dataset:{}},hint={textContent:''},checkline={textContent:''},approval={hidden:false};
let approvalRenders=0;
let eligibility=null;
const ctaContext={window:{},publicOfferRenderer:()=>presentation,approvalBlocksCheckout:()=>false,renderSignupApproval:()=>{approvalRenders++;approval.hidden=false;},selectedPlan:()=>({id:'starter'}),signupPayoutEligibility:()=>eligibility,usesSubscriptionOffer:()=>true,planState:{publicOffer:offer},document:{getElementById:id=>({'signup-step1-btn':account,'ob-signup-approval':approval,'ob-launch-plan-btn':cta,'ob-launch-plan-hint':hint,'launch-plan-checkline':checkline}[id])}};
ctaContext.token=()=>'';
// The isolated CTA also depends on the native accepted-enrollment predicate.
const acceptedLaunchStart=scripts.indexOf('  function acceptedLaunchEnrollment(billing){'),acceptedLaunchEnd=scripts.indexOf('  function expertEntryDecision(',acceptedLaunchStart);
assert(acceptedLaunchStart>=0&&acceptedLaunchEnd>acceptedLaunchStart,'native accepted Launch dependency boundaries');
vm.runInNewContext(scripts.slice(acceptedLaunchStart,acceptedLaunchEnd),ctaContext);
vm.runInNewContext(scripts.slice(scripts.indexOf('  var signupBillingCheck=null,'),scripts.indexOf('  // Resume only reads account state.')),ctaContext);
vm.runInNewContext(ctaSource+';updateSignupCta();',ctaContext);assert.equal(cta.disabled,true);
eligibility={country:'US',status:'supported',supported:true};vm.runInNewContext('updateSignupCta();',ctaContext);assert.equal(cta.disabled,false);assert.equal(cta.textContent,'Continue to secure checkout');
eligibility={country:'GB',status:'supported',supported:true};vm.runInNewContext('updateSignupCta();',ctaContext);assert.equal(cta.disabled,true);
eligibility={country:'US',status:'supported',supported:true};ctaContext.planState.publicOffer={...offer,signup_available:false};vm.runInNewContext('updateSignupCta();',ctaContext);assert.equal(cta.disabled,true);
assert.equal(cta.textContent,'Signup temporarily unavailable');
assert.equal(account.disabled,true);assert.equal(account.textContent,'Signup temporarily unavailable');assert.equal(approval.hidden,true);
const closedRenders=approvalRenders;ctaContext.planState.publicOffer=offer;vm.runInNewContext('updateSignupCta();',ctaContext);
assert.equal(account.disabled,false);assert.equal(account.textContent,'Create account');assert.equal(cta.disabled,false);assert.equal(approval.hidden,false);assert(approvalRenders>closedRenders);
ctaContext.planState.publicOfferFailed=true;vm.runInNewContext('updateSignupCta();',ctaContext);assert.equal(account.disabled,true);assert.equal(cta.disabled,true);
assert.match(presentation.render(offer,'pricing','monthly',null,true),/Try again/);assert.doesNotMatch(presentation.render(offer,'pricing','monthly',null,true),/\$|href="\/signup/);
ctaContext.planState.publicOfferFailed=false;vm.runInNewContext('updateSignupCta();',ctaContext);assert.equal(account.disabled,false);assert.equal(cta.disabled,false);
const nativeSignup=scripts.slice(scripts.indexOf('  window.realExpertSignup = async function() {'),scripts.indexOf('// ── Claim subdomain'));
assert(nativeSignup.indexOf('if(window.obUpdateSignupCta)window.obUpdateSignupCta();')>nativeSignup.indexOf('window._obSignupPayoutEligibility = d.payout_country_eligibility;'));
console.log('PASS: native signup success refreshes the eligibility-dependent Checkout CTA');

const chatOffer=structuredClone(offer);chatOffer.plans.forEach((plan,i)=>{plan.features=['Human chat'];plan.quantities.chat_concurrency=[1,8,20][i];});chatOffer.comparison_rows.push({id:'chat_concurrency',label:'Commercial human chat ceiling',values:{starter:1,pro:8,scale:20}});
const chatMarkup=presentation.render(chatOffer,'pricing');assert.match(chatMarkup,/Up to 8 simultaneous client chats/);assert.match(chatMarkup,/it starts at one/);assert.match(chatMarkup,/Voice and video remain one at a time/);assert.doesNotMatch(chatMarkup,/Commercial human chat ceiling/);
console.log('PASS: dynamic public chat allowances and initial preference are explained');

const pageOffer=structuredClone(offer);
pageOffer.plans.forEach((plan,i)=>{
  plan.features=['Expert website','Connect owned domain','Additional website pages',...(i?['Promotions','Email campaigns and journeys','Website and email creation AI']:[])];
  plan.quantities.extra_pages=i?'unlimited':20;
  plan.quantities.creation_ai_credits=[0,100,300][i];
});
pageOffer.comparison_rows.push({id:'extra_pages',label:'Additional pages',supports_unlimited:true,values:{starter:20,pro:'unlimited',scale:'unlimited'}});
for(const kind of ['home','pricing']){
  const markup=presentation.render(pageOffer,kind);
  assert.match(markup,/Up to 20 additional website pages/);
  assert.equal([...markup.matchAll(/Unlimited additional website pages/g)].length,2);
}
for(const kind of ['signup','review']){
  assert.match(presentation.render(pageOffer,kind,'monthly','starter'),/Up to 20 additional website pages/);
  for(const id of ['pro','scale'])assert.match(presentation.render(pageOffer,kind,'monthly',id),/Unlimited additional website pages/);
}
const pagesPricing=presentation.render(pageOffer,'pricing');
assert.match(pagesPricing,/Every current plan can connect a domain you own/);
assert.match(pagesPricing,/six built-in pages/);
assert.match(pagesPricing,/Unlimited pages do not include unlimited AI generation, media usage or file uploads/);
assert.equal([...pagesPricing.matchAll(/<td>Unlimited<\/td>/g)].length,2);
assert.doesNotMatch(pagesPricing,/NaN|Infinity|unlimited additional website pages/);
assert.deepEqual(presentation.planFeatures(pageOffer.plans[1]).slice(0,3),['Promotions','Email campaigns and journeys','Website and email AI · 100 credits per month after trial']);
const finitePages=structuredClone(pageOffer);finitePages.plans.forEach(plan=>{plan.quantities.extra_pages=7;});finitePages.comparison_rows.find(row=>row.id==='extra_pages').values={starter:7,pro:7,scale:7};
assert.match(presentation.render(finitePages,'pricing'),/Up to 7 additional website pages/);
assert.doesNotMatch(presentation.render(finitePages,'pricing'),/Unlimited additional website pages|<td>Unlimited<\/td>/);
finitePages.plans[0].features=finitePages.plans[0].features.filter(feature=>feature!=='Connect owned domain');
assert.doesNotMatch(presentation.render(finitePages,'pricing'),/Every current plan can connect a domain you own/,'older payload does not claim Starter domain access before backend rollout');
assert.match(presentation.render(finitePages,'pricing'),/Plans with the domain feature can connect a domain you own/);
console.log('PASS: 20/unlimited additional pages, live domain eligibility, separate usage limits and Pro repeat-business feature ordering');

for(let months=0;months<=12;months++){
  const dynamic=structuredClone(pageOffer);dynamic.software_trial={calendar_months:months,payment_method_required:true,repeat_trial:false};
  for(const kind of ['home','pricing','signup','review']){
    const rendered=presentation.render(dynamic,kind,'monthly','pro');
    if(months===0){assert.match(rendered,/No software trial is included/);assert.doesNotMatch(rendered,/after your trial|during trial|after trial|initial trial \(including host\)/);if(kind==='review')assert.match(rendered,/<dd>\$99<\/dd>/);}
    else{assert.match(rendered,new RegExp(months+' calendar month'));if(kind==='review')assert.match(rendered,/<dd>\$0<\/dd>/);}
  }
  assert(!presentation.terms(dynamic).some(row=>/two-calendar-month/.test(row[1])));
}
assert.equal(presentation.trialMonths({software_trial:{calendar_months:13}}),null);
const disabledCalls=structuredClone(pageOffer.plans[0]);disabledCalls.feature_entitlements={voice:false,video:false};
assert(!presentation.planFeatures(disabledCalls).some(text=>/voice and video: no monthly/.test(text)));
const mixedCalls=structuredClone(pageOffer);mixedCalls.plans[0].quantities.one_to_one_call_minutes=75;
assert(!presentation.terms(mixedCalls).some(row=>/could not be confirmed/.test(row[1])));
console.log('PASS dynamic trial0–12: marketing, signup, review total, no stale trial claims, mixed limits and disabled service copy');
