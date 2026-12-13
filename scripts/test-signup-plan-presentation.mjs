import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url);
const presentation=require('../assets/subscription-offer.js');
const labels={website:'Expert website',bookings:'Bookings',chat:'Client chats',voice:'Voice sessions',video:'Video sessions',prepaid_credit:'Prepaid client credit',fixed_session_packages:'Fixed-session packages',custom_domain:'Connect owned domain',extra_pages:'Additional website pages',promotions:'Promotions',email_marketing:'Email campaigns and journeys',creation_ai:'Website and email creation AI',group_sessions:'Group sessions'};
const offer={
  available:true,signup_available:true,signup_requires_approval:true,offer_version:'subscription_v2',catalog_revision:3,
  software_trial:{calendar_months:2},usage_allowances:{max_session_minutes:120},
  payout_scope:{business_countries:['US']},
  payment_fee_policy:{currency:'usd',quoted_scope:'standard_us_domestic_card',processing_included:true,basis_points:450,fixed_cents:30},
  shared_core_tools:[{label:'Personal Assistant',description:'Read-only guidance for your practice.'}],
  feature_comparison_rows:[{id:'group_sessions',label:'Group sessions',values:{starter:false,pro:false,scale:true}}],
  comparison_rows:[{id:'extra_pages',label:'Additional pages',values:{starter:20,pro:'unlimited',scale:'unlimited'}}],
  plans:['starter','pro','scale'].map((id,index)=>{
    const feature_entitlements=Object.fromEntries(Object.keys(labels).map(key=>[key,key==='group_sessions'?index===2:['fixed_session_packages','promotions','email_marketing','creation_ai'].includes(key)?index>0:true]));
    return {id,name:id[0].toUpperCase()+id.slice(1),offer_version:'subscription_v2',currency:'usd',monthly_price:[39,99,159][index],annual_price:[390,990,1590][index],feature_entitlements,
      features:Object.keys(labels).filter(key=>feature_entitlements[key]).map(key=>labels[key]),
      quantities:{extra_pages:index?'unlimited':20,creation_ai_credits:[0,100,300][index],chat_concurrency:[1,5,20][index],group_capacity:index===2?50:0,free_intro_minutes:[0,5,10][index],one_to_one_call_minutes:'unlimited',group_participant_minutes:index===2?20000:0},
      trial_quantities:{one_to_one_call_minutes:'unlimited',creation_ai_credits:0,group_participant_minutes:index===2?6000:0}};
  })
};
assert(presentation.valid(offer));
const choose=presentation.render(offer,'choose','annual','pro');
assert.match(choose,/class="ob-public-offer ob-plan-selection"/);
assert.equal((choose.match(/data-ob-choose-plan=/g)||[]).length,3);
for(const id of ['starter','pro','scale'])assert(choose.includes(`onclick="window.obChooseSignupPlan('${id}','annual')"`));
for(const interval of ['monthly','annual'])assert(choose.includes(`data-ob-choice-interval="${interval}"`));
assert.equal((choose.match(/onclick="obSetSignupPlan/g)||[]).length,2,'only interval toggles change the draft selection');
assert.doesNotMatch(choose,/obSetPublicOfferInterval|href="\/signup\?|most popular|best seller/i);
for(const text of ['Launch your practice','Build repeat business','Grow your capacity','For a growing practice','Sell a series of sessions','10 guests plus you for 60 minutes uses 660 group credits','Compare what is included','Shared account tools','Questions about plans and payments','Paid-plan client-payment fees by business country','International business payment terms','Account approval applies','Billed once yearly for 12 paid months'])assert(choose.includes(text),text);
// Two trial months leave ten monthly charges: annual and monthly cost the same in this fixture.
assert.equal(offer.plans[1].annual_price,(12-offer.software_trial.calendar_months)*offer.plans[1].monthly_price);
assert.doesNotMatch(choose,/ob-plan-annual-saving|Save \$198 per year/,'Do not promise savings when first-year subscription charges are equal');
assert.match(choose,/20,000 group credits per paid month; 6,000 per month during trial/);
assert.match(choose,/100 credits per month after trial/);
assert.match(choose,/Your Ownlybiz site address is included/);
assert.match(choose,/generation can consume more than one credit/);
assert.match(choose,/Domain registration and renewal are separate costs/);

const signup=presentation.render(offer,'signup','annual','pro');
assert.match(signup,/Your selected plan/);
assert.match(signup,/>Pro<\/strong>/);
assert.match(signup,/Annual billing/);
assert.match(signup,/\$990<span>\/year/);
assert.match(signup,/after your 2-month trial/);
assert.match(signup,/onclick="obShowSignupPlanComparison\(\)"/);
assert.doesNotMatch(signup,/data-ob-signup-plan=|data-ob-signup-interval=|obSetSignupPlan/);
for(const part of ['summary','trialNote','approval','included','allowances','payments'])assert(signup.includes(`data-ob-signup-part="${part}"`),'stable part '+part);
assert.match(signup,/ob-signup-country-eligibility-note/);
const review=presentation.render(offer,'review','monthly','scale');
assert.match(review,/<details class="ob-signup-change-controls"><summary>Change plan or billing cycle<\/summary>/);
assert.equal((review.match(/data-ob-signup-plan=/g)||[]).length,3);
assert.equal((review.match(/data-ob-signup-interval=/g)||[]).length,2);
assert.match(review,/Monthly billing/);
assert.match(review,/data-ob-signup-part="total"/);
assert.doesNotMatch(review,/obShowSignupPlanComparison/);

const revised=structuredClone(offer);
revised.plans[2].quantities.group_capacity=7;
revised.plans[2].quantities.creation_ai_credits=123;
revised.plans[2].quantities.chat_concurrency=9;
revised.plans[2].annual_price=1800;
const revisedMarkup=presentation.render(revised,'choose','annual','scale');
assert.match(revisedMarkup,/Bring up to 7 guests/);
assert.match(revisedMarkup,/7 guests plus you for 60 minutes uses 480 group credits/);
assert.match(revisedMarkup,/123 AI credits per paid month/);
assert.match(revisedMarkup,/Handle up to 9 client chats/);
assert.match(revisedMarkup,/\$1,800<sub>\/year/);
assert.doesNotMatch(revisedMarkup,/Bring up to 50 guests|300 AI credits|Handle up to 20 client chats/);
for(const plan of revised.plans){
  for(const key of ['group_sessions','fixed_session_packages','email_marketing','promotions','creation_ai'])plan.feature_entitlements[key]=false;
  plan.features=plan.features.filter(label=>!['group_sessions','fixed_session_packages','email_marketing','promotions','creation_ai'].some(key=>labels[key]===label));
}
const revisedBenefits=presentation.render(revised,'choose','monthly').match(/<article[\s\S]*?<\/article>/g).join('');
assert.doesNotMatch(revisedBenefits,/Bring up to|Sell a series|Stay in touch|Create promotional offers|AI credits per paid month|For a growing practice|Build repeat business|group credits\./);

for(const state of [null,{...offer,signup_available:false},{...offer,available:false}]){
  assert.doesNotMatch(presentation.render(state,'choose'),/data-ob-choose-plan|obChooseSignupPlan|\$39|\$99|\$159/);
}
assert.doesNotMatch(presentation.render(offer,'choose','monthly','starter',true),/data-ob-choose-plan|obChooseSignupPlan/);
const unsafe=structuredClone(offer);unsafe.plans[1].name='<img src=x onerror=bad()>';
assert.doesNotMatch(presentation.render(unsafe,'choose'),/<img/);
console.log(JSON.stringify({status:'PASS',checks:['explicit plan-selection actions','full pricing details before signup','selected summary without reselection','review controls stay collapsed and mounted','catalog-derived benefit claims and examples','unavailable offers fail closed','escaped catalog copy']}));
