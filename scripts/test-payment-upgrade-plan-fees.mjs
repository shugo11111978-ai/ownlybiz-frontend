import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
function section(start,end){const a=html.indexOf(start);assert(a>=0,start);const b=html.indexOf(end,a+start.length);assert(b>a,end);return html.slice(a,b);}
const plans=[['starter','Starter',0,0,12],['pro','Pro',39,390,8],['scale','Scale',99,990,5]].map(([id,name,monthly_price,annual_price,platform_fee_pct])=>({id,name,monthly_price,annual_price,platform_fee_pct,expert_keep_pct:100-platform_fee_pct,description:'Lower session fees: keep '+(100-platform_fee_pct)+'%.'}));
function directDisclosure(basis_points=160,fixed_cents=0){return {country:'US',country_label:'United States',status:'available',currency:'usd',fee_policy:null,charging_enabled:true,scope:'connected_account_direct',headline:'Accepted direct terms',details:[],international_direct_disclosure:{schema:'ownly-international-direct-disclosure-v1',model:'processor_actual_plus_ownlybiz',country:'US',status:'available',charging_enabled:true,charge_currency:'usd',route:{charge_type:'direct',processor_fee_payer:'connected_account'},ownlybiz_fee:{version:'ownly-us-direct-fees-v1-r12',catalog_revision:12,basis_points,fixed_cents,currency:'usd',processing_included:false,rounding:'nearest_cent_half_up'},processor_costs:{amount:'actual',payer:'expert',collected_by:'stripe'}}};}
const legacy={plans,current_plan:plans[0],subscription:{status:'active',interval:'monthly'},expert_access:{has_admin_plan_grant:true,plan_id:'pro'},stripe_connect:{charge_type:'destination',account_id:'acct_legacy'}};
const direct={...legacy,stripe_connect:{charge_type:'direct',account_id:'acct_approved'},country_policy:{code:'US'},fee_disclosure:directDisclosure(),payment_fee_policy:{basis_points:450,fixed_cents:30,processing_included:true}};
const hint={},button={},card={innerHTML:''};let calls=[];
const planState={selected:'starter',interval:'monthly',current:plans[0],plans,billing:direct};
const context={window:{OB_PAYMENT_COUNTRY_POLICY:require('../assets/payment-country-policy.js')},planState,planDefaults:plans,plansById:list=>Object.fromEntries(list.map(p=>[p.id,p])),esc:value=>String(value||''),billingAttentionHtml:()=>'',billingConnectReady:()=>true,readBillingSnapshot:()=>planState.billing,console,
 document:{querySelectorAll:selector=>selector==='.ob-plan-action-hint'?[hint]:selector==='.ob-plan-confirm-btn,#ob-plan-confirm-btn'?[button]:[],getElementById:id=>id==='db-panel-overview'?{querySelector:()=>({})}:id==='ob-dashboard-plan-card'?card:null},
 confirmModal:async input=>{calls.push({kind:'review',input});return true;},openSubscriptionCheckout:async(...args)=>calls.push({kind:'checkout',args}),obJson:async(...args)=>calls.push({kind:'api',args}),toastOk:()=>{},refreshBillingUi:()=>{}};
vm.createContext(context);
vm.runInContext(section('  function planPriceText(p, interval){','  function billingAttentionHtml(sub){')+section('  function updatePlanActionHint(){','  window.obSelectPlan = function(plan){')+section('  function planManagementHtml(d, context){','\t  function removeProfilePlanCard(){')+section('\t  function renderDashboardPlanCard(d){','\t  function syncDashboardPaymentBannerFromBilling(d){')+section('  async function handlePlanSave(){','  window.obSubmitPlanChange = function(){'),context);
let assertions=0;
function test(name,fn){fn();assertions++;}
const stale=/you keep|lower session fees|(?:88|92|95)%|(?:12|8|5)% platform fee/i;
test('accepted direct terms replace legacy keep claims across cards and status',()=>{
 const result=context.planManagementHtml(direct,'payments');assert.doesNotMatch(result,stale);assert.match(result,/1\.6%/);assert.match(result,/Stripe deducts its actual/);assert.match(result,/processing is not included/);assert.doesNotMatch(result,/4\.5%|\$0\.30/);
 assert.equal((result.match(/data-plan=/g)||[]).length,3);for(const value of ['Free','$39/mo','$99/mo','obManageBillingPortal()','obSubmitPlanChange()','obSetBillingInterval'])assert(result.includes(value),value);
});
test('accepted custom direct fee remains dynamic',()=>{const result=context.planManagementHtml({...direct,fee_disclosure:directDisclosure(235,7)});assert.match(result,/2\.35% \+ \$0\.07 USD/);assert.doesNotMatch(result,/1\.6%|4\.5%/);});
test('unavailable accepted disclosure never falls back to a legacy or compatibility fee',()=>{const result=context.planManagementHtml({...direct,fee_disclosure:null});assert.match(result,/terms for your business country could not be confirmed/);assert.doesNotMatch(result,stale);assert.doesNotMatch(result,/1\.6%|4\.5%/);});
test('missing business country never assumes US fees',()=>{const result=context.planManagementHtml({...direct,country_policy:null});assert.match(result,/saved business country could not be confirmed/);assert.doesNotMatch(result,/1\.6%|4\.5%/);});
test('unupgraded legacy plans keep original terms',()=>{const result=context.planManagementHtml(legacy);assert.match(result,/you keep 88%/);assert.match(result,/You keep 92% · 8% platform fee/);});
test('pending upgrade metadata alone cannot switch legacy fee display',()=>{const result=context.planManagementHtml({...legacy,payment_upgrade:{state:'ready'}});assert.match(result,/you keep 88%/);assert.doesNotMatch(result,/Ownlybiz service fee: 1\.6%/);});
test('overview keeps software and complimentary status without old keep percentage',()=>{context.renderDashboardPlanCard(direct);assert.doesNotMatch(card.innerHTML,stale);assert.match(card.innerHTML,/Complimentary pro access is active/);assert.match(card.innerHTML,/Manage \/ Upgrade Plan/);});
test('legacy overview remains unchanged',()=>{context.renderDashboardPlanCard(legacy);assert.match(card.innerHTML,/88%/);});
test('direct action hint separates terms and preserves button control',()=>{planState.billing=direct;planState.selected='starter';context.updatePlanActionHint();assert.doesNotMatch(hint.textContent,stale);assert.match(hint.textContent,/accepted client-payment terms remain separate/);assert.equal(button.textContent,'Confirm Starter');});
test('legacy action hint retains agreed keep rate',()=>{planState.billing=legacy;context.updatePlanActionHint();assert.match(hint.textContent,/You keep 88%/);});
planState.billing=direct;planState.current=plans[0];planState.selected='pro';calls=[];await context.handlePlanSave();
test('unsubscribed direct plan change uses original checkout with accepted terms',()=>{const review=calls.find(c=>c.kind==='review').input;assert.match(review.body,/software subscription/);assert.doesNotMatch(review.body+review.detail,stale);assert.match(review.detail,/1\.6%/);assert.deepEqual(calls.find(c=>c.kind==='checkout').args,['pro','monthly','plan']);assert(!calls.some(c=>c.kind==='api'));});
planState.billing={...direct,current_plan:plans[1],subscription:{status:'active',interval:'monthly',stripe_subscription_id:'sub_existing'}};planState.current=plans[1];planState.selected='scale';calls=[];await context.handlePlanSave();
test('subscribed direct plan change keeps billing change endpoint',()=>{assert.equal(calls.find(c=>c.kind==='api').args[0],'/api/billing/change');assert.equal(calls.find(c=>c.kind==='api').args[1].body.plan,'scale');assert.doesNotMatch(calls.find(c=>c.kind==='review').input.detail,stale);assert(!calls.some(c=>c.kind==='checkout'));});
planState.selected='starter';calls=[];await context.handlePlanSave();
test('direct paid to Starter keeps subscription cancellation endpoint',()=>{assert.equal(calls.find(c=>c.kind==='api').args[0],'/api/billing/cancel');assert.match(calls.find(c=>c.kind==='review').input.body,/paid period ends/);assert.match(calls.find(c=>c.kind==='review').input.detail,/1\.6%/);});
console.log(JSON.stringify({status:'PASS',scenarios:assertions,scope:'Native billing/overview/card/hint/confirmation direct fee display; original software controls',hostedCalls:0}));
