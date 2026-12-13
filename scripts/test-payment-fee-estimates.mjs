import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const directTerms=createRequire(import.meta.url)('../assets/international-direct-payment-terms.js');
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const start=html.indexOf('function obExpertPromoPercent(sess){');
const end=html.indexOf('function obExpertMoney(value){',start);
assert(start>=0&&end>start);
const window={OB_INTERNATIONAL_DIRECT_PAYMENT_TERMS:directTerms,OB_CLIENT_CONTEXT:{token:()=> 'expert-token'},_obExpertRealtime:{focusedRoomId:'session-one'}};
const context=vm.createContext({window});vm.runInContext(html.slice(start,end),context);
const policy={version:'ownly-payments-2026-09-v2',currency:'usd',quoted_scope:'standard_us_domestic_card',processing_included:true,rounding:'nearest_cent_half_up',basis_points:450,fixed_cents:30};
const session={id:'session-one',payment_fee_policy:policy};
function estimate(overrides={}){return context.obExpertSessionEstimate({elapsedSecs:600,rate:10,freeMins:0,cut:0.88,promoPercent:0,session,...overrides});}
assert.equal(estimate().payout,95.2);
assert.equal(estimate({session:{...session,session_promo_percent_off:50}}).payout,47.45);
assert.equal(estimate({elapsedSecs:0}).payout,0);
assert.equal(estimate({rate:0.01,elapsedSecs:60}).payout,0);
assert.equal(estimate().effectivePayoutRate.toFixed(2),'9.55','v2 rate estimate cannot retain a legacy percentage');
assert.equal(estimate({session:{id:'legacy'}}).payout,88);
assert.equal(estimate({session:{...session,credit_mode:'prepaid'}}).payout,null,'redemption must not invent an expert share from a current plan percentage');
assert.equal(estimate({session:{...session,payment_mode:'credit'}}).payout,null);
assert.equal(estimate({session:{...session,payment_fee_policy:{...policy,currency:'eur'}}}).payout,88);
window._obExpertPaymentPolicySnapshot={sessionId:session.id,token:'expert-token',session};
assert.equal(estimate({session:undefined}).payout,95.2);
window._obExpertRealtime.focusedRoomId='session-two';
assert.equal(estimate({session:undefined}).payout,88,'focus change cannot borrow another room fee policy');
window._obExpertRealtime.focusedRoomId='session-one';window._obExpertPaymentPolicySnapshot.token='other-expert';
assert.equal(estimate({session:undefined}).payout,88,'account change cannot borrow prior fee policy');
for(const [basis_points,fixed_cents,expected] of [[625,45,93.3],[325,0,96.75],[0,75,99.25],[0,0,100]]){
 const custom={...policy,version:'ownly-payments-catalog-v1-r3',catalog_revision:3,basis_points,fixed_cents};
 assert.equal(estimate({session:{...session,payment_fee_policy:custom}}).payout,expected);
 assert.equal(estimate({session:{...session,payment_fee_policy:{...custom,catalog_revision:4}}}).payout,88);
}
const directFee={version:'ownly-international-direct-fees-v1-r3',catalog_revision:3,basis_points:123,fixed_cents:17,currency:'usd',processing_included:false,rounding:'nearest_cent_half_up'};
const directSnapshot={schema:'ownly-international-direct-payment-v1',mode:'test',expert_id:'expert_one',connected_account_id:'acct_One',account_namespace:'v2',business_country:'CA',charge_currency:'usd',charge_type:'direct',processor_fee_payer:'connected_account',ownlybiz_fee:directFee};
const directSession={id:'session-one',payment_fee_policy:directSnapshot};
const direct=estimate({session:directSession});assert.equal(direct.payout,null);assert.equal(direct.effectivePayoutRate,null);assert.equal(direct.beforeStripeCosts,98.60);assert.equal(direct.ownlybizFee,1.40);assert.match(context.obExpertEstimateAmountText(direct),/USD before Stripe costs/);assert.equal(context.obExpertEstimateRateText(direct),'Stripe costs pending');
for(const policy of [{...directSnapshot,ownlybiz_fee:null},'{"schema":"ownly-international-direct-payment-v1",broken',{...directSnapshot,charge_currency:'cad'}]){const item=estimate({session:{...directSession,payment_fee_policy:policy}});assert.equal(item.payout,null);assert.equal(item.beforeStripeCosts,null);assert.equal(context.obExpertEstimateAmountText(item),'Payment estimate unavailable');}
assert.equal(estimate({session:{...directSession,credit_mode:'prepaid'}}).beforeStripeCosts,null,'No new direct application fee is applied during prepaid redemption.');
assert.equal(estimate({session:directSession,elapsedSecs:0}).ownlybizFee,0);

// A wallet can mix purchases with different fee terms. Every entry point must
// render usage, not a new payment fee, cut percentage or invented net amount.
for(const mode of ['prepaid','credit','topup'])for(const policy of [null,session.payment_fee_policy,directSnapshot]){
 const walletSession={id:'session-one',credit_mode:mode,payment_fee_policy:policy,expert_plan:'scale',platform_fee_pct:5};
 const before=JSON.stringify(walletSession),item=estimate({session:walletSession,cut:.95});
 assert.equal(item.prepaid,true);assert.equal(item.clientTotal,100);assert.equal(item.payout,null);
 assert.equal(item.ownlybizFee,null);assert.equal(item.beforeStripeCosts,null);assert.equal(item.effectivePayoutRate,null);
 assert.equal(context.obExpertEstimateAmountText(item),'Prepaid credit used');
 assert.equal(context.obExpertEstimateRateText(item),'Fees recorded at credit purchase');
 assert.equal(JSON.stringify(walletSession),before);
 window._obExpertRealtime.focusedRoomId=walletSession.id;
 window._obExpertPaymentPolicySnapshot={sessionId:walletSession.id,token:'expert-token',session:walletSession};
 assert.equal(estimate({session:undefined,cut:.95}).prepaid,true,'timer and applySessionCut calls resolve their identity-bound session');
 window._obExpertRealtime.focusedRoomId='other-session';
 assert.notEqual(estimate({session:undefined}).prepaid,true,'another room cannot inherit wallet presentation');
 window._obExpertRealtime.focusedRoomId=walletSession.id;window._obExpertPaymentPolicySnapshot.token='other-expert';
 assert.notEqual(estimate({session:undefined}).prepaid,true,'another expert cannot inherit wallet presentation');
}
assert.equal(estimate({session:{},paymentMode:'prepaid'}).payout,null,'mode-only timer view does not infer a net');
assert.equal(estimate({session:{credit_mode:'prepaid'},paymentMode:'minute'}).prepaid,true,'stored session mode wins over stale option');
assert.notEqual(estimate({session:{credit_mode:'minute'},paymentMode:'prepaid'}).prepaid,true,'stored card session cannot inherit stale wallet mode');
window._obExpertPaymentPolicySnapshot=null;
const nodes=new Map(['ob-expert-billing-truth-style','ob-expert-billing-truth','live-earn-rate','live-earn-label','live-sess-rate','live-sess-cut','expert-net-earnings'].map(id=>[id,{style:{},textContent:'',innerHTML:''}]));
context.document={getElementById:id=>nodes.get(id)||null};
const renderStart=html.indexOf('function obExpertMoney(value){'),renderEnd=html.indexOf('function obMinuteText(value, suffix){',renderStart);
assert(renderStart>=0&&renderEnd>renderStart);vm.runInContext(html.slice(renderStart,renderEnd),context);
for(const channel of ['chat','voice','video'])for(const mode of ['prepaid','credit','topup']){
 const walletSession={id:'wallet',channel,credit_mode:mode,rate_per_min:1,free_minutes:0,duration_secs:60,platform_fee_pct:5,expert_earned:.95};
 context.obRenderExpertBillingTruth({session:walletSession,cut:.95});
 const rendered=nodes.get('ob-expert-billing-truth').innerHTML;
 assert.match(rendered,/Session credit/);assert.match(rendered,/Collected at credit purchase/);assert.match(rendered,/Recorded at credit purchase/);
 assert.match(rendered,/original credit purchases/);assert.doesNotMatch(rendered,/Your cut|95%|98\.4%|Estimated expert share|\$0\.95|\$0\.98|Ownlybiz application fee/);
 assert.equal(nodes.get('live-earn-rate').textContent,'Fees recorded at credit purchase');assert.equal(nodes.get('live-earn-label').textContent,'Payment fees');
}
context.obRenderExpertBillingTruth({session:{...session,credit_mode:'minute',rate_per_min:10,duration_secs:600},cut:.88});
assert.match(nodes.get('ob-expert-billing-truth').innerHTML,/\$95\.20/);assert.match(nodes.get('ob-expert-billing-truth').innerHTML,/Your cut/);
assert.equal(nodes.get('live-earn-label').textContent,'You earn after platform fee','switching to US card mode restores its original label');
context.obRenderExpertBillingTruth({session:{...directSession,rate_per_min:10,duration_secs:600},cut:.95});
assert.match(nodes.get('ob-expert-billing-truth').innerHTML,/\$98\.60 USD before Stripe costs/);assert.match(nodes.get('ob-expert-billing-truth').innerHTML,/Ownlybiz application fee/);
assert.equal(nodes.get('live-earn-label').textContent,'Stripe costs');
const usDirectPolicy={...directSnapshot,business_country:'US',ownlybiz_fee:{...directFee,version:'ownly-us-direct-fees-v1-r3',basis_points:160,fixed_cents:0}};
const directActive={id:'direct-active',payment_fee_policy:usDirectPolicy,credit_mode:'minute',channel:'voice',rate_per_min:.50,free_minutes:0,duration_secs:45,status:'active',terminal:false,settlement_pending:false,total_charged:0,platform_fee:0,expert_earned:0,promo_discount:0};
for(const channel of ['chat','voice','video']){
 context.obRenderExpertBillingTruth({session:{...directActive,channel}});
 const text=nodes.get('ob-expert-billing-truth').innerHTML;
 assert.match(text,/Client total now<\/div><div[^>]*>\$0\.38/,'active persisted zero cannot replace running client total');
 assert.match(text,/\$0\.01 USD/);assert.match(text,/\$0\.37 USD before Stripe costs/);
}
for(const partial of [{status:'settling',terminal:false,settlement_pending:true},{status:'ended',terminal:true,settlement_pending:true},
 {status:'ended',terminal:'true',settlement_pending:false},{status:'ended',terminal:true,settlement_pending:'false'},
 {status:'ended',terminal:true,settlement_pending:false,total_charged:'0.42'}]){
 context.obRenderExpertBillingTruth({session:{...directActive,...partial}});
 assert.match(nodes.get('ob-expert-billing-truth').innerHTML,/Client total now<\/div><div[^>]*>\$0\.38/,'partial or malformed terminal payload cannot replace live estimate');
}
context.obRenderExpertBillingTruth({session:{...directActive,status:'ended',terminal:true,settlement_pending:false,total_charged:.60,platform_fee:.01,expert_earned:.59}});
assert.match(nodes.get('ob-expert-billing-truth').innerHTML,/Client total now<\/div><div[^>]*>\$0\.60/,'confirmed terminal client amount is recorded, not estimated');
assert.match(nodes.get('ob-expert-billing-truth').innerHTML,/\$0\.59 USD before Stripe costs/,'confirmed terminal direct amount is recorded, not an elapsed estimate');
context.obRenderExpertBillingTruth({session:{...directActive,payment_fee_policy:{...usDirectPolicy,ownlybiz_fee:null},status:'ended',terminal:true,settlement_pending:false,total_charged:.60,platform_fee:.01,expert_earned:.59}});
assert.match(nodes.get('ob-expert-billing-truth').innerHTML,/Payment estimate unavailable/,'malformed immutable direct terms remain unavailable after settlement');
assert.match(nodes.get('ob-expert-billing-truth').innerHTML,/Ownlybiz application fee<\/div><div[^>]*>Unavailable/);
assert.doesNotMatch(nodes.get('ob-expert-billing-truth').innerHTML,/\$0\.59 USD|\$0\.01 USD/,'numeric records cannot bypass invalid direct terms');
context.obRenderExpertBillingTruth({session:{...directActive,status:'cancelled',terminal:true,settlement_pending:false}});
assert.match(nodes.get('ob-expert-billing-truth').innerHTML,/Client total now<\/div><div[^>]*>\$0\.00/,'confirmed cancelled zero remains zero');
context.obRenderExpertBillingTruth({session:{...directActive,payment_fee_policy:policy,rate_per_min:10,duration_secs:60}});
assert.match(nodes.get('ob-expert-billing-truth').innerHTML,/\$9\.25/,'inclusive active expert share must not be replaced by stored zero');
context.obRenderExpertBillingTruth({session:{...directActive,payment_fee_policy:policy,status:'ended',terminal:true,settlement_pending:false,total_charged:8,expert_earned:7.34}});
assert.match(nodes.get('ob-expert-billing-truth').innerHTML,/\$7\.34/,'inclusive terminal expert share retains its recorded value');
const prepaidActive={id:'wallet-active',credit_mode:'prepaid',channel:'chat',rate_per_min:1,free_minutes:0,duration_secs:32,status:'active',terminal:false,settlement_pending:false,total_charged:0};
context.obRenderExpertBillingTruth({session:prepaidActive,cut:.95});
assert.match(nodes.get('ob-expert-billing-truth').innerHTML,/Session credit<\/div><div[^>]*>\$0\.53/,'active persisted zero must not erase accrued prepaid usage');
for(const partial of [{status:'settling',terminal:false,settlement_pending:true},{status:'ended',terminal:true,settlement_pending:true},
 {status:'ended',terminal:'true',settlement_pending:false},{status:'ended',terminal:true,settlement_pending:'false'},
 {status:'ended',terminal:true,settlement_pending:false,total_charged:'0.42'}]){
 context.obRenderExpertBillingTruth({session:{...prepaidActive,...partial},cut:.95});
 assert.match(nodes.get('ob-expert-billing-truth').innerHTML,/Session credit<\/div><div[^>]*>\$0\.53/,'incomplete or malformed settlement keeps the elapsed usage estimate');
}
context.obRenderExpertBillingTruth({session:{...prepaidActive,status:'ended',terminal:true,settlement_pending:false,duration_secs:60,total_charged:.53},cut:.95});
assert.match(nodes.get('ob-expert-billing-truth').innerHTML,/Session credit<\/div><div[^>]*>\$0\.53/,'final terminal recorded amount overrides elapsed estimate');
context.obRenderExpertBillingTruth({session:{...prepaidActive,status:'cancelled',terminal:true,settlement_pending:false,total_charged:0},cut:.95});
assert.match(nodes.get('ob-expert-billing-truth').innerHTML,/Session credit<\/div><div[^>]*>\$0\.00/,'confirmed terminal zero remains zero');
let packageCalls=0;window.obRenderPackageExpertSession=sess=>{packageCalls++;return sess.credit_mode==='session_package';};
const beforePackage=nodes.get('ob-expert-billing-truth').innerHTML;
context.obRenderExpertBillingTruth({session:{id:'package',credit_mode:'session_package'}});
assert.equal(packageCalls,1);assert.equal(nodes.get('ob-expert-billing-truth').innerHTML,beforePackage,'package-owned renderer still returns first');
const groupStart=html.indexOf('  function updateDraftEstimate(){'),groupEnd=html.indexOf('  function draftField(',groupStart),groupNode={};
const group=vm.createContext({window,state:{draft:{payment_type:'paid',ticket_price:100,capacity_limit:2,duration_minutes:30},status:{payment_policy:directSnapshot}},document:{getElementById:id=>id==='ob-group-ticket-estimate'?groupNode:null},money:value=>'$'+Number(value).toFixed(2),paymentOrderText:()=>''});
vm.runInContext(html.slice(groupStart,groupEnd),group);group.updateDraftEstimate();assert.match(groupNode.textContent,/\$1\.40 USD Ownlybiz application fee/);assert.match(groupNode.textContent,/\$98\.60 USD before Stripe processing\/FX costs/);assert(!groupNode.textContent.includes('estimated proceeds'));
group.state.status.payment_policy={...directSnapshot,ownlybiz_fee:null};group.updateDraftEstimate();assert.match(groupNode.textContent,/estimate unavailable/);assert(!/NaN|\$88/.test(groupNode.textContent));
// Canonical US group policy includes its currency; an absent currency correctly
// stays unconfirmed in the deployed source as well as this candidate.
group.state.status.payment_policy={percentage:4.5,fixed:0.3};group.updateDraftEstimate();assert.match(groupNode.textContent,/will be checked before publication/);
group.state.status.payment_policy={currency:'usd',percentage:4.5,fixed:0.3};group.updateDraftEstimate();assert.match(groupNode.textContent,/\$4\.80 combined payment fee/);assert.match(groupNode.textContent,/\$95\.20 estimated proceeds/);
console.log('Payment estimates: US/legacy unchanged; direct Ownlybiz fee and pre-Stripe USD amount only; malformed direct unavailable, no net fallback.');
