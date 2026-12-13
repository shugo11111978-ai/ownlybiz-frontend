import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const presentation=createRequire(import.meta.url)('../assets/subscription-offer.js');
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
function source(a,b){const start=html.indexOf(a),end=html.indexOf(b,start+a.length);assert(start>=0&&end>start,a);return html.slice(start,end);}
const native=source('  function noSubscriptionPlan(plan){','  function planById(id){')+source('  function renderSignupApproval(){','  var signupBillingCheck=null,')
  +source('  var signupBillingCheck=null,','  // Resume only reads account state.')
  +source('  function signupRouteActive(){','  function currentExpertSlug(){');
const fee={currency:'usd',quoted_scope:'standard_us_domestic_card',processing_included:true,basis_points:450,fixed_cents:30};
function plans(revision,price,feature){return ['starter','pro','scale'].map(id=>({id,name:id,offer_version:'subscription_v2',currency:'usd',catalog_revision:revision,monthly_price:price,annual_price:price*10,features:[feature,'Additional website pages'],feature_entitlements:{voice:false,video:false,group_sessions:false},quantities:{extra_pages:7},trial_quantities:{},entitlement_catalog_revision:1}));}
function harness(acceptedMonths,currentMonths){
 const user={id:'expert-one',role:'expert'},auth={token:'credential-one',user},requests=[];
 const publicOffer={available:true,signup_available:true,offer_version:'subscription_v2',catalog_revision:8,software_trial:{calendar_months:currentMonths},plans:plans(8,99,'PUBLIC FEATURE'),payment_fee_policy:fee,payout_scope:{business_countries:['US']}};
 const billing={offer_version:'subscription_v2',subscription:{status:'signup_draft'},software_trial:{calendar_months:acceptedMonths,already_started:false,started_at:null},plans:plans(7,77,'ACCEPTED FEATURE'),payment_fee_policy:fee,approval:{checkout_allowed:true,status:'signup_incomplete'},country_policy:{code:'US'},country_policy_revision:3,fee_disclosure:{country:'US',country_label:'United States',status:'available',currency:'usd',fee_policy:fee,charging_enabled:true,scope:'standard_us_domestic_card',headline:'Account payment fee',details:[]}};
 const nodes=Object.fromEntries(['step-7','ob-signup-initial-plan','ob-signup-plan-card','ob-launch-plan-btn','ob-launch-plan-hint','launch-plan-checkline','signup-review-title','signup-review-intro','ob-signup-approval'].map(id=>[id,{innerHTML:'',textContent:'',dataset:{},querySelector:()=>null}]));
 const ctx={console,URLSearchParams,planState:{publicOffer,selected:'pro',interval:'monthly',plans:publicOffer.plans},location:{pathname:'/signup',assign(){throw Error('unexpected_navigation');}},sessionStorage:{getItem:()=>null},document:{getElementById:id=>nodes[id]||null,querySelector:()=>null},token:()=>auth.token,readUserSnapshot:()=>auth.user,currentBillingRole:()=>auth.user.role,usesSubscriptionOffer:()=>true,publicOfferRenderer:()=>presentation,selectedPlan:()=>({id:'pro'}),currentSignupApproval:()=>billing.approval,approvalBlocksCheckout:()=>false,signupPayoutEligibility:()=>({country:'US',supported:true,status:'supported'}),signupCountryEligibleForOffer:()=>true,esc:s=>String(s??''),obUpdateSignupApproval(){},obJson:async(path,options)=>{requests.push({path,options});return ctx.response?ctx.response():billing;}};
 ctx.window=ctx;ctx.obSubscriptionOfferRuntimeMatches=()=>true;vm.createContext(ctx);vm.runInContext(native,ctx);
 return {ctx,billing,publicOffer,nodes,auth,requests,async render(){await ctx.obCheckSignupSubscription();ctx.renderSignupPlans();}};
}
let checks=0;
for(const [accepted,current]of [[2,0],[0,2]]){
 const h=harness(accepted,current),original=JSON.stringify(h.publicOffer);await h.render();
 const markup=h.nodes['ob-signup-plan-card'].innerHTML;
 assert.match(markup,/ACCEPTED FEATURE/);assert.doesNotMatch(markup,/PUBLIC FEATURE/);assert.match(markup,/7 additional website pages/);
 assert.match(markup,/\$77/);assert.doesNotMatch(markup,/\$99/);assert.equal(JSON.stringify(h.publicOffer),original);
 assert.notEqual(h.ctx.signupDisplayOffer(),h.publicOffer);assert.equal(h.ctx.signupDisplayOffer().software_trial.calendar_months,accepted);
 assert.match(h.nodes['ob-launch-plan-hint'].textContent,accepted?/2 calendar months/:/No software trial/);
 assert.match(h.nodes['signup-review-title'].textContent,accepted?/start your trial/:/Review your subscription/);
 assert.match(markup,accepted?/Subscription due at checkout<\/dt><dd>\$0/:/Subscription due at checkout<\/dt><dd>\$77/);
 assert.equal(h.nodes['ob-launch-plan-btn'].disabled,false);checks+=12;
 // A later public refresh must not replace accepted terms or prices.
 h.ctx.planState.publicOffer={...h.publicOffer,software_trial:{calendar_months:12},plans:plans(9,120,'NEW PUBLIC FEATURE')};h.ctx.renderSignupPlans();
 assert.equal(h.ctx.signupDisplayOffer().software_trial.calendar_months,accepted);assert.match(h.nodes['ob-signup-plan-card'].innerHTML,/ACCEPTED FEATURE/);checks+=2;
}
for(const damage of [b=>{delete b.plans;},b=>{b.plans[1].monthly_price=null;},b=>{b.plans[1].catalog_revision=9;},b=>{b.plans[0]=null;},b=>{delete b.software_trial.calendar_months;},b=>{b.payment_fee_policy=null;}]){
 const h=harness(2,0);damage(h.billing);await h.render();
 assert.match(h.nodes['ob-signup-plan-card'].innerHTML,/could not confirm your saved plan terms and current price/);
 assert.doesNotMatch(h.nodes['ob-signup-plan-card'].innerHTML,/\$99|PUBLIC FEATURE|No software trial/);
 assert.equal(h.nodes['ob-launch-plan-btn'].disabled,true);assert.equal(h.nodes['ob-launch-plan-btn'].textContent,'Account terms unavailable');checks+=4;
}
for(const rotate of [h=>{h.auth.token='credential-two';},h=>{h.auth.user={id:'expert-two',role:'expert'};}]){
 const h=harness(2,0);await h.render();rotate(h);
 assert.equal(h.ctx.currentSignupBilling(),null);assert.equal(h.ctx.signupDisplayOffer(),null);h.ctx.updateSignupCta();assert.equal(h.nodes['ob-launch-plan-btn'].disabled,true);checks+=3;
 // A pending response for the former owner cannot restore that owner's terms.
 const late=harness(2,0);let resolve;late.ctx.response=()=>new Promise(r=>resolve=r);const pending=late.ctx.obCheckSignupSubscription();rotate(late);resolve(late.billing);assert.equal(await pending,true);assert.equal(late.ctx.currentSignupBilling(),null);checks+=2;
}
{
 const h=harness(2,0);h.auth.user={role:'expert'};assert.equal(await h.ctx.obCheckSignupSubscription(),true);assert.equal(h.requests.length,0);assert.equal(h.ctx.signupDisplayOffer(),null);assert.match(h.nodes['ob-signup-plan-card'].innerHTML,/identity could not be confirmed/);checks+=4;
}
{
 const h=harness(2,0);await h.render();h.auth.token='';h.auth.user={};
 assert.equal(h.ctx.signupDisplayOffer(),h.publicOffer);h.ctx.renderSignupPlans();assert.match(h.nodes['ob-signup-plan-card'].innerHTML,/PUBLIC FEATURE/);assert.doesNotMatch(h.nodes['ob-signup-plan-card'].innerHTML,/ACCEPTED FEATURE/);checks+=3;
}
{
 const h=harness(2,0);await h.render();h.ctx.planState.publicOffer={available:false,signup_available:false,offer_version:'subscription_v2',reason:'admission_closed'};h.ctx.renderSignupPlans();assert.match(h.nodes['ob-signup-plan-card'].innerHTML,/Plans are being updated/);assert.equal(h.nodes['ob-launch-plan-btn'].disabled,true);checks+=2;
}
console.log(JSON.stringify({status:'PASS',checks,externalRequests:0,scope:'native accepted-signup display and renderer; no payment or catalog mutations'}));
