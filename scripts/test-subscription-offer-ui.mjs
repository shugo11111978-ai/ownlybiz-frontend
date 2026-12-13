import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const countryPolicy=createRequire(import.meta.url)('../assets/payment-country-policy.js');
const subscriptionPresentation=createRequire(import.meta.url)('../assets/subscription-offer.js');
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
function section(start,end){const a=html.indexOf(start);assert(a>=0);const b=html.indexOf(end,a+start.length);assert(b>a);return html.slice(a,b);}
const pricing=section('  function planPriceText(p, interval){','  function billingAttentionHtml(sub){');
const saving=section('  async function handlePlanSave(){','  window.obSubmitPlanChange = function(){');
const fee={currency:'usd',quoted_scope:'standard_us_domestic_card',processing_included:true,rounding:'nearest_cent_half_up',version:'ownly-payments-2026-09-v2',basis_points:450,fixed_cents:30};
const plans=[['starter','Starter',39,390],['pro','Pro',99,990],['scale','Scale',159,1590]].map(([id,name,monthly_price,annual_price])=>({id,name,monthly_price,annual_price,offer_version:'subscription_v2',description:'Software subscription'}));
let calls=[];
const state={selected:'starter',interval:'monthly',current:plans[0],plans,billing:{offer_version:'subscription_v2',plans,current_plan:plans[0],subscription:{status:'not_started'},software_trial:{already_started:false},payment_fee_policy:fee}};
function disclosure(policy){return {country:'US',country_label:'United States',status:'available',currency:'usd',fee_policy:policy,charging_enabled:true,scope:'standard_us_domestic_card',headline:(policy.basis_points/100)+'% + $'+(policy.fixed_cents/100).toFixed(2)+' per successful client payment',details:['This is one combined fee.']};}
state.billing.country_policy={code:'US'};state.billing.fee_disclosure=disclosure(fee);
state.billing.software_trial.calendar_months=2;
const window={OB_SUBSCRIPTION_OFFER:{trialDescription:subscriptionPresentation.trialDescription,planFeatures:()=>[],usage:()=>'<section class="ob-media-usage"><h3>Your session usage</h3></section>'}};const validation=section('function obValidPaymentPolicy(policy){','function obExpertMoney(value){');vm.runInNewContext(validation,{window});
window.OB_PAYMENT_COUNTRY_POLICY=countryPolicy;
const context={window,planState:state,planDefaults:[{id:'starter',monthly_price:0,annual_price:0}],plansById:plans=>Object.fromEntries(plans.map(p=>[p.id,p])),esc:v=>String(v||''),billingAttentionHtml:()=>'',console,
 confirmModal:async input=>{calls.push({type:'review',input});return true;},openSubscriptionCheckout:async(...args)=>calls.push({type:'checkout',args}),obJson:async(...args)=>calls.push({type:'api',args}),toastOk:()=>{},toastErr:message=>calls.push({type:'error',message}),refreshBillingUi:()=>{},document:{querySelectorAll:()=>[]}};
vm.createContext(context);vm.runInContext(pricing+saving+section('\t  function billingConnectReady(connect){','\t  if(window.__OB_TEST_HOOKS__)')+section('  function planManagementHtml(d, context){','\t  function removeProfilePlanCard(){'),context);
assert.equal(context.planPriceText(plans[0],'monthly'),'$39/mo');assert.equal(context.planPriceText(plans[0],'annual'),'$390/yr');
assert.equal(context.planPriceText({id:'starter',monthly_price:0},'monthly'),'Free');
const rendered=context.newOfferManagementHtml(state.billing,'payments');
assert.doesNotMatch(rendered,/4.5% \+ \$0.30|one combined fee/);assert.match(rendered,/2 calendar months/);
const paymentDetails=context.connectPaymentDetailsHtml(state.billing);
assert.match(paymentDetails,/^<details class="ob-connect-payment-details"><summary>/);
assert.doesNotMatch(paymentDetails,/<details[^>]+open/,'payment disclosure starts collapsed');
assert.match(paymentDetails,/4.5% \+ \$0.30/);assert.match(paymentDetails,/one combined fee/);
assert.doesNotMatch(rendered,/12%|8%|5% platform fee|You keep|Starter has no monthly|no credit card required/);
assert.match(rendered,/pay for 10 months/);assert.match(rendered,/billed once yearly/);
assert.match(rendered,/benefits shown here follow your accepted plan terms/,'existing experts are not promised new-signup entitlements');
const planDescriptionRule=html.match(/\.ob-plan-desc\{([^}]*)\}/);assert.ok(planDescriptionRule,'plan description rule exists');
assert.doesNotMatch(planDescriptionRule[1],/flex(?:-grow)?\s*:\s*[1-9]/,'plan descriptions must not push shorter feature lists downward');
await context.handlePlanSave();assert.equal(calls.find(x=>x.type==='checkout').args[0],'starter');assert.ok(!calls.some(x=>x.type==='api'));
calls=[];state.billing.subscription={status:'active',stripe_subscription_id:'sub_fixture',interval:'monthly'};state.current=plans[2];state.selected='starter';
await context.handlePlanSave();assert.equal(calls.find(x=>x.type==='api').args[0],'/api/billing/change');assert.equal(calls.find(x=>x.type==='api').args[1].body.plan,'starter');
assert.match(calls.find(x=>x.type==='review').input.body,/Starter.*\$39\/mo/);
assert.doesNotMatch(JSON.stringify(calls.find(x=>x.type==='review').input),/combined fee|4.5%/);
assert.ok(!calls.some(x=>x.type==='checkout'));assert.ok(!calls.some(x=>x.type==='api'&&/cancel|starter$/.test(x.args[0])));
calls=[];state.billing.subscription.status='canceled';state.current=plans[0];state.selected='starter';
await context.handlePlanSave();assert.equal(calls.find(x=>x.type==='checkout').args[0],'starter','Canceled Starter must be able to rejoin through paid Checkout');
assert.match(context.newOfferPaymentNote({}),/saved business country could not be confirmed/,'Unresolved fee must not be advertised as activated');
const customPlans=plans.map(p=>({...p,monthly_price:39.99,annual_price:425.25,catalog_revision:4}));
const changed={...state.billing,plans:customPlans,payment_fee_policy:{...fee,version:'ownly-payments-catalog-v1-r4',catalog_revision:4,basis_points:0,fixed_cents:75}};
changed.fee_disclosure=disclosure(changed.payment_fee_policy);
assert.equal(context.planPriceText(customPlans[0],'monthly'),'$39.99/mo');
assert.doesNotMatch(context.newOfferManagementHtml(changed),/0% \+ \$0.75/);
assert.match(context.connectPaymentDetailsHtml(changed),/0% \+ \$0.75/);
assert.doesNotMatch(context.newOfferManagementHtml(changed),/pay for 10 months/);
state.billing=changed;state.plans=customPlans;state.selected='pro';state.current=customPlans[0];state.billing.subscription={status:'active',stripe_subscription_id:'sub_fixture',interval:'monthly'};calls=[];
await context.handlePlanSave();assert.equal(calls.find(x=>x.type==='api').args[1].body.catalog_revision,4);

// Both first markup and later selection refresh honor canonical cancellation.
const controls=[{disabled:false},{disabled:false}],hints=[{textContent:''}];
context.document.querySelectorAll=selector=>selector==='.ob-plan-action-hint'?hints:controls;
vm.runInContext(section('  function updatePlanActionHint(){','  window.obSelectPlan = function(plan){'),context);
for(const offerVersion of ['subscription_v2','legacy'])for(const subscription of [
 {status:'active',stripe_subscription_id:'sub_fixture',cancel_at_period_end:true,resume_allowed:true,current_period_end:1900000000},
 {status:'trialing',stripe_subscription_id:'sub_fixture',cancel_at_period_end:true,resume_allowed:true,current_period_end:1900000000},
 {status:'active',stripe_subscription_id:'sub_fixture',cancel_at_period_end:false,cancel_at:1900000000,resume_allowed:false}
]){
 state.billing={...state.billing,offer_version:offerVersion,plans:customPlans.map(plan=>({...plan,offer_version:offerVersion})),subscription};calls=[];
 const markup=context.planManagementHtml(state.billing,'settings');
 assert.match(markup,/ob-plan-confirm-btn" disabled/);assert.match(markup,/data-plan=/);assert.match(markup,/ob-plan-interval-btn" disabled/);
 assert.equal(markup.includes('data-ob-keep-subscription'),subscription.resume_allowed);
 context.updatePlanActionHint();assert(controls.every(control=>control.disabled));
 await context.handlePlanSave();assert(calls.some(call=>call.type==='error'));assert(!calls.some(call=>['api','checkout','review'].includes(call.type)));
}
// Keeping a subscription never itself changes plans. A stale or failed read keeps the gate closed.
vm.runInContext(section('  var keepSubscriptionBusy = false;','  async function handlePlanSave(){'),context);
for(const offerVersion of ['subscription_v2','legacy']){
state.billing={...state.billing,offer_version:offerVersion,plans:customPlans.map(plan=>({...plan,offer_version:offerVersion}))};
state.billing.subscription={status:'active',stripe_subscription_id:'sub_fixture',cancel_at_period_end:true,resume_allowed:true,interval:'monthly',current_period_end:1900000000};
context.obJson=async(...args)=>{calls.push({type:'api',args});return {success:true,cancel_at_period_end:false};};
let resolveRefresh;context.refreshBillingUi=()=>new Promise(resolve=>{resolveRefresh=resolve;});calls=[];
const keeping=window.obKeepSoftwareSubscription();for(let turn=0;turn<10&&!resolveRefresh;turn++)await Promise.resolve();assert(resolveRefresh,'keep waits on authoritative refresh');
assert.equal(calls.filter(call=>call.type==='api').length,1);assert.equal(calls.find(call=>call.type==='api').args[0],'/api/billing/resume');
await context.handlePlanSave();assert(!calls.some(call=>call.type==='api'&&call.args[0]==='/api/billing/change'));
resolveRefresh(null);await keeping;context.updatePlanActionHint();assert(controls.every(control=>control.disabled));
context.refreshBillingUi=async()=>{state.billing={...state.billing,subscription:{...state.billing.subscription,cancel_at_period_end:false,cancel_at:null,resume_allowed:false}};return state.billing;};
calls=[];await window.obKeepSoftwareSubscription();context.updatePlanActionHint();assert(controls.every(control=>!control.disabled));
assert.equal(calls.filter(call=>call.type==='api').length,1);assert.equal(calls.find(call=>call.type==='api').args[0],'/api/billing/resume');
assert(!calls.some(call=>call.type==='checkout'));
}
// Admin cancellation stays independent from account approval/status.
vm.runInContext(section('  function adminSubscriptionCancellation(profile){','  function statusForExpert(e){'),context);
assert.match(window.obAdminSubscriptionCancellation({subscription_status:'active',subscription_cancel_at_period_end:1,subscription_current_period_end:1900000000}).label,/^Ends /);
assert.equal(window.obAdminSubscriptionCancellation({subscription_status:'canceled'}).label,'Ended');
assert.equal(window.obAdminSubscriptionCancellation({subscription_status:'active',subscription_cancel_at_period_end:0}),null);
assert.match(window.obAdminSubscriptionCancellation({subscription_status:'active',subscription_cancel_at:1900000000}).label,/^Ends /);
assert.match(html,/Scheduled subscription cancellations/);assert.match(html,/d\.subscription_cancellations&&d\.subscription_cancellations\.scheduled_count/);
const management=section('\t  function renderBillingManagement(d){','  function confirmModal(opts){');
assert.match(management,/connectPaymentDetailsHtml\(d\)/);assert.match(management,/ob-expert-stripe-processor/);assert.match(management,/ob-settings-stripe-connect-card/);
console.log('Subscription offer UI: separate collapsed payment disclosures, cancellation gates, confirmed keep, admin cancellation display and paid Starter flows passed.');
