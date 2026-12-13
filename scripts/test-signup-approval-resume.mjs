import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const presentation=createRequire(import.meta.url)('../assets/subscription-offer.js');
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
function source(a,b){const start=html.indexOf(a),end=html.indexOf(b,start+a.length);assert(start>=0&&end>start,a);return html.slice(start,end);}
const native=source('  window.obSubscriptionOfferRuntimeMatches=function(offer){','  window.obSignupBusinessCountries=function(offer){')+source('  function noSubscriptionPlan(plan){','  function isNewSubscriptionOffer(data){')+source('  function acceptedLaunchEnrollment(billing){','  var expertEntryRequest=null,expertEntryAdmission=null;')+source('  function setSignupPlan(plan, interval){','  function currentExpertSlug(){')+source('  async function finishSignupLaunch(){','  function signupCheckoutPlanName(')+source('  function signupCheckoutPlanName(','  function renderStarterPendingApproval(')+source('  function applyMarketingRoute(route, event){','  function applyGroupRoute(');
// Load native entry/plan predicates too: resume catches missing dependencies as a failed account check.
const approved={status:'signup_incomplete',checkout_allowed:true,review_completed:true};
const pending={status:'pending_review',checkout_allowed:false,review_completed:false};
const plans=['starter','pro','scale'].map(id=>({id,name:id,enabled:true,offer_version:'subscription_v2',catalog_revision:4,currency:'usd',monthly_price:39,annual_price:390,features:[],quantities:{},trial_quantities:{}}));
const paymentFee={currency:'usd',quoted_scope:'standard_us_domestic_card',processing_included:true,basis_points:450,fixed_cents:30};
const offer={available:true,signup_available:true,offer_version:'subscription_v2',stripe_mode:'test',catalog_revision:4,payment_fee_policy:paymentFee,software_trial:{calendar_months:2,payment_method_required:true,repeat_trial:false},plans,payout_scope:{business_countries:['US'],currency:'usd',card_countries:['US']}};
function harness({role='expert',authenticated=true,search='?resume=1',approval=approved,billingPatch={},authPatch={}}={}){
 const qa={credential:authenticated?'expert-token':'',user:authenticated?{id:'owner',role}: {},identity:1,step:1,requests:[],redirects:[],checkouts:[],renders:[],offerRoutes:0,notices:[],history:[],response:null};
 const nodes=Object.fromEntries(['signup-review-title','signup-review-intro','ob-signup-plan-card','ob-signup-initial-plan','ob-signup-approval','ob-launch-plan-btn','ob-launch-plan-hint','launch-plan-checkline','step-7','ob-save-signup-country','ob-resume-country-error'].map(id=>[id,{innerHTML:'',textContent:'',dataset:{},hidden:false,disabled:false}]));
 const insertNotice=card=>{nodes[card.id]=card;qa.notices.push(card.innerHTML);};
 const launch={firstChild:null,insertBefore:insertNotice};
 nodes['step-7'].querySelector=selector=>selector==='.launch-screen'?launch:null;
 nodes['step-7'].insertBefore=insertNotice;
 const stored=new Map([['ob_signup_plan','starter'],['ob_signup_interval','monthly'],['ob_signup_payout_country','AU']]);
 const billing={offer_version:'subscription_v2',current_plan:{id:'scale'},subscription:{status:'signup_draft',interval:'annual'},plans,payment_fee_policy:paymentFee,software_trial:{calendar_months:2,already_started:false,started_at:null},payout_country_eligibility:{country:'US',status:'supported',supported:true},approval,...billingPatch};
 const auth={user:{id:'owner',role:'expert'},profile:{slug:'fixture-expert',approval_status:approval.status,subscription_status:billing.subscription.status,subscription_plan:'scale',subscription_interval:'annual',payout_country:'US'},approval,...authPatch};
 const location={pathname:'/signup',search,replace:p=>qa.redirects.push({method:'replace',path:p}),assign:p=>qa.redirects.push({method:'assign',path:p})};
 Object.defineProperty(location,'href',{get:()=>`https://ownlybiz.com${location.pathname}${location.search}`});
 const ctx={console,AbortController,URLSearchParams,URL,setTimeout,clearTimeout,qa,planState:{selected:'starter',interval:'monthly',plans,publicOffer:offer},planDefaults:plans,location,history:{state:null,replaceState(_state,_title,path){const url=new URL(path,'https://ownlybiz.com');location.pathname=url.pathname;location.search=url.search;qa.history.push(url.pathname+url.search);}},sessionStorage:{getItem:k=>stored.get(k)||null,setItem:(k,v)=>stored.set(k,v)},document:{getElementById:id=>nodes[id]||null,createElement:()=>({style:{},remove(){if(this.id)delete nodes[this.id];}}),querySelector:s=>s==='#view-2.active'?{}:null,querySelectorAll:()=>[]},token:()=>qa.credential,readUserSnapshot:()=>qa.user,currentBillingRole:()=>qa.user.role||'',normalizePlanId:p=>p,usesSubscriptionOffer:()=>true,selectedPlan:()=>plans.find(p=>p.id===ctx.planState.selected),selectedSignupPlanForLaunch:()=>plans.find(p=>p.id===ctx.planState.selected),plansById:ps=>Object.fromEntries(ps.map(p=>[p.id,p])),esc:s=>String(s??''),signupPayoutEligibility:()=>ctx.planState.billing?.payout_country_eligibility,publicOfferRenderer:()=>({...presentation,updateSignup:(_target,_data,kind,interval,plan)=>qa.renders.push({kind,interval,plan})}),goStep:n=>qa.step=n,switchView:()=>{},applyPlatformFallbackSeo:()=>{},obApplySignupOfferRoute:()=>{qa.offerRoutes++;},obJson:async(path,options)=>{qa.requests.push({path,method:options.method,body:options.body});if(qa.response)return qa.response(path,options);if(path==='/api/billing/payout-countries')return {countries:[{code:'US',label:'United States',supported:true},{code:'AU',label:'Australia',supported:false}]};if(path==='/api/billing/signup-country'){assert.equal(options.method,'POST');const country=JSON.parse(options.body).payout_country;return {success:true,payout_country_eligibility:{country,status:country==='US'?'supported':'unsupported',supported:country==='US',country_label:country==='US'?'United States':'Australia'}};}assert.equal(options.method,'GET');return path==='/api/auth/me'?auth:billing;},openSubscriptionCheckout:async(...args)=>qa.checkouts.push(args)};
 ctx.OB_CLIENT_CONTEXT={capture:()=>({generation:qa.identity}),isCurrent:c=>c.generation===qa.identity};ctx.window=ctx;ctx.OWNLYBIZ_IS_STAGING=true;vm.createContext(ctx);vm.runInContext(native,ctx);
 assert.equal(vm.runInContext('[acceptedLaunchEnrollment,expertEntryDecision,planById].every(fn=>typeof fn==="function")',ctx),true,'resume native dependency closure');
 return {ctx,qa,nodes,stored,billing,auth,async resume(){assert.equal(ctx.obResumeSignupRoute(),true);await vm.runInContext('signupResumeState && signupResumeState.promise',ctx);await vm.runInContext('signupResumeState && signupResumeState.countryPromise',ctx);},async settle(){await vm.runInContext('signupResumeState && signupResumeState.promise',ctx);await vm.runInContext('signupResumeState && signupResumeState.countryPromise',ctx);}};
}
{
 const h=harness({authenticated:false,search:''});assert.equal(h.ctx.obResumeSignupRoute(),false);assert.equal(h.qa.step,1);assert.equal(h.qa.requests.length,0);assert.equal(h.qa.redirects.length,0);
 const e=harness({authenticated:false});await e.resume();assert.equal(e.stored.get('ob_next'),'/signup?resume=1');assert.equal(e.qa.redirects[0].path,'/login?resume=signup');assert.equal(e.qa.requests.length,0);
}
{
 const search='?billing=cancelled&checkout_plan=scale&checkout_source=signup';
 const anonymous=harness({authenticated:false,search});
 anonymous.ctx.applyMarketingRoute({page:'signup'});
 assert.equal(anonymous.qa.redirects[0].path,'/login?resume=signup');
 assert.equal(anonymous.stored.get('ob_next'),'/signup?billing=cancelled&checkout_plan=scale&checkout_source=signup&resume=1');
 assert.equal(anonymous.qa.offerRoutes,0,'a cancelled signup Checkout owns the resume route before authentication');
 const restoring=harness({role:'',search});
 restoring.ctx.applyMarketingRoute({page:'signup'});
 await restoring.settle();
 assert.equal(restoring.qa.step,7);
 assert.equal(restoring.stored.get('ob_signup_plan'),'scale');
 assert.equal(restoring.qa.notices.length,1);
 assert.match(restoring.qa.notices[0],/Stripe checkout was not completed/);
 assert.match(restoring.qa.notices[0],/subscription is not active/);
 assert.deepEqual(restoring.qa.history,['/signup?resume=1']);
 assert.equal(restoring.ctx.location.search,'?resume=1');
 assert.equal(restoring.qa.offerRoutes,0,'a cancelled signup Checkout cannot fall through to the marketing signup route while identity restores');
 restoring.ctx.applyMarketingRoute({page:'signup'});
 await restoring.settle();
 assert.equal(restoring.qa.notices.length,1,'the cancelled Checkout notice is rendered once by the resume owner');
 assert.equal(restoring.qa.offerRoutes,0,'the canonical resume URL stays out of the fresh-signup marketing path');
}
for(const search of ['?resume=1','', '?resume=1&plan=starter&interval=monthly']){
 const h=harness({search});h.ctx.applyMarketingRoute({page:'signup'},{obExplicitNavigation:true});await h.settle();assert.equal(h.qa.step,7);assert.equal(h.stored.get('ob_signup_plan'),'scale');assert.equal(h.stored.get('ob_signup_interval'),'annual');assert.equal(h.stored.get('ob_signup_payout_country'),'US');assert.equal(h.nodes['ob-launch-plan-btn'].disabled,false);assert.match(h.nodes['signup-review-title'].textContent,/Review and start/);assert.equal(h.qa.requests.length,2);assert.equal(h.qa.checkouts.length,0);
 assert.equal(h.qa.offerRoutes,0,'saved expert resume must not apply marketing plan parameters');
 h.ctx.setSignupPlan('pro','monthly');h.ctx.applyMarketingRoute({page:'signup'});await h.settle();assert.equal(h.stored.get('ob_signup_plan'),'pro');assert.equal(h.stored.get('ob_signup_interval'),'monthly');assert.equal(h.qa.requests.length,2,'background route does not restore over the changed selection');
 await h.ctx.finishSignupLaunch();assert.equal(h.qa.checkouts.length,1);assert.deepEqual([...h.qa.checkouts[0]],['pro','monthly','signup']);
}
{
 const h=harness({approval:pending});await h.resume();assert.equal(h.qa.step,7);assert.match(h.nodes['signup-review-title'].textContent,/under review/);assert(h.nodes['ob-launch-plan-btn'].disabled);await assert.rejects(h.ctx.finishSignupLaunch(),/needs approval/);assert.equal(h.qa.checkouts.length,0);
 const c=harness({billingPatch:{subscription:{status:'checkout_expired',pending_plan:'pro',pending_interval:'monthly',interval:'annual'}}});await c.resume();assert.equal(c.stored.get('ob_signup_plan'),'pro');assert.equal(c.stored.get('ob_signup_interval'),'monthly');assert.equal(c.qa.checkouts.length,0);
}
for(const billingPatch of [{offer_version:'legacy',subscription:{status:'active'}},{subscription:{status:'trialing',stripe_subscription_id:'existing'}},{subscription:{status:'canceled'},software_trial:{already_started:true,started_at:1}}]){
 const h=harness({billingPatch,approval:{status:'approved',required:false,checkout_allowed:false,review_completed:true}});await h.resume();assert.equal(h.qa.redirects[0].path,'/dashboard/billing');assert.equal(h.qa.checkouts.length,0);assert.equal(h.qa.renders.length,0);
}
for(const role of ['admin','client']){
 const h=harness({role});await h.resume();assert.equal(h.qa.requests.length,0);assert.equal(h.qa.step,1);assert.equal(h.qa.redirects[0].path,'/login?resume=signup');assert.equal(h.stored.get('ob_next'),'/signup?resume=1');
 const bare=harness({role,search:''});assert.equal(bare.ctx.obResumeSignupRoute(),false);bare.qa.step=7;bare.ctx.applyMarketingRoute({page:'signup'},{obExplicitNavigation:true});assert.equal(bare.qa.step,1);assert.equal(bare.qa.offerRoutes,1);assert.equal(bare.qa.redirects.length,0);assert.equal(bare.qa.requests.length,0);
 const mismatch=harness({authPatch:{user:{id:'owner',role}}});await mismatch.resume();assert.equal(mismatch.qa.requests.length,1);assert.equal(mismatch.qa.redirects[0].path,'/login?resume=signup');assert.equal(mismatch.stored.get('ob_next'),'/signup?resume=1');
}
for(const billingPatch of [{subscription:{status:'unknown'}},{software_trial:null},{current_plan:{id:'not-a-plan'}},{subscription:{status:'signup_draft',interval:'weekly'}},{payout_country_eligibility:null},{approval:{status:'unknown'}}]){
 const h=harness({billingPatch});await h.resume();assert(h.nodes['ob-launch-plan-btn'].disabled);assert.match(h.nodes['ob-signup-plan-card'].innerHTML,/Try again/);assert.equal(h.qa.checkouts.length,0);await assert.rejects(h.ctx.finishSignupLaunch(),/saved account setup/);
}
{
 const h=harness();h.qa.response=async()=>{throw Error('network');};await h.resume();assert(h.nodes['ob-launch-plan-btn'].disabled);assert.match(h.nodes['ob-signup-plan-card'].innerHTML,/Try again/);h.qa.response=null;h.ctx.obRetrySignupResume();await h.settle();assert.equal(h.nodes['ob-launch-plan-btn'].disabled,false);assert.equal(h.stored.get('ob_signup_interval'),'annual');
 const expired=harness();expired.qa.response=async()=>{const e=Error('expired');e.status=401;throw e;};await expired.resume();assert.equal(expired.qa.redirects[0].path,'/login?resume=signup');assert.equal(expired.stored.get('ob_next'),'/signup?resume=1');
 const unsupported=harness({billingPatch:{payout_country_eligibility:{country:'AU',status:'unsupported',supported:false}}});await unsupported.resume();assert(unsupported.nodes['ob-launch-plan-btn'].disabled);assert.equal(unsupported.qa.checkouts.length,0);
}
for(const change of ['identity','navigation','leave-return']){
 const h=harness();let resolve;h.qa.response=()=>new Promise(r=>resolve=r);h.ctx.obResumeSignupRoute();const old=vm.runInContext('signupResumeState.promise',h.ctx);assert(h.nodes['ob-launch-plan-btn'].disabled);await assert.rejects(h.ctx.finishSignupLaunch(),/saved account setup/);
 if(change==='identity'){h.qa.credential='new-token';h.qa.user={id:'other',role:'expert'};h.qa.identity++;}
 else {h.ctx.location.pathname='/pricing';h.ctx.obLeaveSignupRoute();if(change==='leave-return'){h.ctx.location.pathname='/signup';h.qa.response=null;await h.resume();}}
 const markup=h.nodes['ob-signup-plan-card'].innerHTML,selection=h.stored.get('ob_signup_plan');resolve(h.auth);await old;assert.equal(h.nodes['ob-signup-plan-card'].innerHTML,markup);assert.equal(h.stored.get('ob_signup_plan'),selection);assert.equal(h.qa.redirects.length,0);assert.equal(h.qa.checkouts.length,0);
}
// Migrated, approved accounts confirm their own country; there is no inferred/default location.
const missingCountry={payout_country_eligibility:{country:null,status:'missing',supported:false}};
{
 const h=harness({billingPatch:missingCountry});await h.resume();
 assert.match(h.nodes['signup-review-title'].textContent,/Confirm your business country/);
 assert.match(h.nodes['ob-signup-plan-card'].innerHTML,/Choose your business country/);
 assert.match(h.nodes['ob-signup-plan-card'].innerHTML,/Australia/,'unsupported countries remain available for truthful selection');
 assert.doesNotMatch(h.nodes['ob-signup-plan-card'].innerHTML,/<option[^>]+selected/,'no default country');
 assert.equal(h.stored.get('ob_signup_payout_country'),'','discard another session’s old country');
 assert.equal(h.qa.requests.filter(r=>r.method==='POST').length,0);
 assert.equal(h.qa.checkouts.length,0);assert(h.nodes['ob-launch-plan-btn'].disabled);
 await h.ctx.obSaveSignupBusinessCountry();assert.equal(h.qa.requests.filter(r=>r.method==='POST').length,0);assert.match(h.nodes['ob-signup-plan-card'].innerHTML,/Choose the country/);
 h.ctx.obSelectSignupBusinessCountry('US');assert.equal(h.qa.requests.filter(r=>r.method==='POST').length,0,'selection alone never saves');
 await h.ctx.obSaveSignupBusinessCountry();assert.equal(h.qa.requests.filter(r=>r.method==='POST').length,1);assert.equal(h.stored.get('ob_signup_payout_country'),'US');assert.equal(h.nodes['ob-launch-plan-btn'].disabled,false);assert.match(h.nodes['signup-review-title'].textContent,/Review and start/);assert.equal(h.qa.checkouts.length,0,'saving never creates Checkout');
 await h.ctx.finishSignupLaunch();assert.equal(h.qa.checkouts.length,1);
}
{
 const h=harness({billingPatch:missingCountry});await h.resume();h.ctx.obSelectSignupBusinessCountry('AU');await h.ctx.obSaveSignupBusinessCountry();
 assert.equal(h.stored.get('ob_signup_payout_country'),'AU');assert(h.nodes['ob-launch-plan-btn'].disabled);assert.match(h.nodes['ob-launch-plan-hint'].textContent,/Australia/);assert.match(h.nodes['ob-launch-plan-hint'].textContent,/not currently confirmed by the offer and country policy/);assert.doesNotMatch(h.nodes['ob-launch-plan-hint'].textContent,/United States/);assert.equal(h.nodes['launch-plan-checkline'].textContent,'');assert.doesNotMatch(h.nodes['signup-review-title'].textContent,/start your trial/);await assert.rejects(h.ctx.finishSignupLaunch(),/business country is not confirmed/);assert.equal(h.qa.checkouts.length,0);
 const pendingCountry=harness({approval:pending,billingPatch:missingCountry});await pendingCountry.resume();assert.match(pendingCountry.nodes['signup-review-title'].textContent,/under review/);assert.equal(pendingCountry.qa.requests.length,2);await pendingCountry.ctx.obSaveSignupBusinessCountry();assert.equal(pendingCountry.qa.requests.length,2);
}
{
 const h=harness({billingPatch:missingCountry});h.qa.response=async(path)=>{if(path==='/api/auth/me')return h.auth;if(path==='/api/billing/me')return h.billing;throw Error('network');};await h.resume();assert.match(h.nodes['ob-signup-plan-card'].innerHTML,/Try loading countries again/);h.qa.response=null;h.ctx.obRetrySignupCountryOptions();await h.settle();assert.match(h.nodes['ob-signup-plan-card'].innerHTML,/Australia/);
 h.ctx.obSelectSignupBusinessCountry('US');h.qa.response=async()=>{throw Error('Could not save. Please retry.');};await h.ctx.obSaveSignupBusinessCountry();assert.match(h.nodes['ob-signup-plan-card'].innerHTML,/Could not save/);assert.match(h.nodes['ob-signup-plan-card'].innerHTML,/<option value="US" selected/);h.qa.response=null;await h.ctx.obSaveSignupBusinessCountry();assert.equal(h.nodes['ob-launch-plan-btn'].disabled,false);
}
for(const change of ['identity','navigation']){
 const h=harness({billingPatch:missingCountry});await h.resume();h.ctx.obSelectSignupBusinessCountry('US');let resolve;h.qa.response=()=>new Promise(r=>resolve=r);const saving=h.ctx.obSaveSignupBusinessCountry();
 const before=h.qa.requests.length;await h.ctx.obSaveSignupBusinessCountry();assert.equal(h.qa.requests.length,before,'repeated submit is ignored while saving');
 if(change==='identity'){h.qa.credential='new-token';h.qa.user={id:'other',role:'expert'};h.qa.identity++;}else{h.ctx.location.pathname='/pricing';h.ctx.obLeaveSignupRoute();}
 const markup=h.nodes['ob-signup-plan-card'].innerHTML;resolve({success:true,payout_country_eligibility:{country:'US',status:'supported',supported:true}});await saving;assert.equal(h.nodes['ob-signup-plan-card'].innerHTML,markup);assert.equal(h.stored.get('ob_signup_payout_country'),'');assert.equal(h.qa.checkouts.length,0);
}
for(const eligibility of [{country:null,status:'supported',supported:true},{country:'US',status:'missing',supported:false}]){
 const h=harness({billingPatch:{payout_country_eligibility:eligibility}});await h.resume();assert.match(h.nodes['ob-signup-plan-card'].innerHTML,/Try again/);assert.equal(h.qa.requests.filter(r=>r.path==='/api/billing/payout-countries').length,0);
}
for(const eligibility of [{country:'US',status:'supported',supported:false},{country:'US',status:'supported'},{country:'AU',status:'supported',supported:true}]){
 const h=harness({billingPatch:{payout_country_eligibility:eligibility}});await h.resume();assert(h.nodes['ob-launch-plan-btn'].disabled);assert.equal(h.stored.get('ob_signup_payout_country'),eligibility.country);await assert.rejects(h.ctx.finishSignupLaunch(),/business country is not confirmed/);assert.equal(h.qa.checkouts.length,0);
}
// Execute the original login handler through its successful login and redirect.
{
 const stored=new Map(),deferred=[],user={id:'expert',role:'expert',name:'Expert'};
 const nodes={'mkt-login-email':{value:'expert@example.invalid'},'mkt-login-pass':{value:'password'},'mkt-login-btn':{textContent:'Sign in'},'mkt-login-error':{style:{}}};
 const ctx={console:{log(){},error(){}},URL,URLSearchParams,location:{origin:'https://ownlybiz.com',search:'?resume=signup'},document:{getElementById:id=>nodes[id]||null},sessionStorage:{getItem:k=>stored.get(k)||'',setItem:(k,v)=>stored.set(k,v),removeItem:k=>stored.delete(k)},localStorage:{setItem(){},removeItem(){}},setTimeout:fn=>deferred.push(fn),obBeginAuthAttempt:()=>({}),obAuthAttemptCurrent:()=>true,obCommitAuthAttempt:()=>({}),fetch:async path=>({ok:true,status:200,json:async()=>path.endsWith('/login')?{token:'signed-in',user}: {}})};ctx.window=ctx;vm.createContext(ctx);vm.runInContext(source('    window.obLoginReturnPath = function(value, role) {','  </script>'),ctx);await ctx.handleMarketingLogin();deferred.forEach(fn=>fn());assert.equal(ctx.location.href,'/signup?resume=1');assert.equal(stored.has('ob_next'),false);
}
{
 const stored=new Map([['ob_next','/signup?resume=1&billing=cancelled&checkout_plan=pro']]);let committed=0;
 const nodes={'mkt-login-email':{value:'admin@example.invalid'},'mkt-login-pass':{value:'password'},'mkt-login-btn':{textContent:'Sign in'},'mkt-login-error':{style:{},textContent:''}};
 const ctx={console:{log(){},error(){}},URL,URLSearchParams,location:{origin:'https://ownlybiz.com',search:'?resume=signup'},document:{getElementById:id=>nodes[id]||null},sessionStorage:{getItem:k=>stored.get(k)||'',setItem:(k,v)=>stored.set(k,v),removeItem:k=>stored.delete(k)},localStorage:{setItem(){},removeItem(){}},setTimeout(){},obBeginAuthAttempt:()=>({}),obAuthAttemptCurrent:()=>true,obCommitAuthAttempt:()=>{committed++;return{};},fetch:async()=>({ok:true,status:200,json:async()=>({token:'admin-token',user:{id:'admin',role:'admin',name:'Admin'}})})};ctx.window=ctx;vm.createContext(ctx);vm.runInContext(source('    window.obLoginReturnPath = function(value, role) {','  </script>'),ctx);await ctx.handleMarketingLogin();assert.equal(committed,0);assert.match(nodes['mkt-login-error'].textContent,/expert account/);assert.equal(nodes['mkt-login-error'].style.display,'block');assert.equal(stored.get('ob_next'),'/signup?resume=1&billing=cancelled&checkout_plan=pro');assert.equal(ctx.location.href,undefined);
}
assert.match(html,/<a href="\/login\?resume=signup">Log in/);
assert.match(html,/cancel_return_path = '\/signup\?resume=1'/);
assert.match(source('  async function applyBillingAliasRoute(generation){','  function renderMarketingLoginContext(route){'),/signupLaunch\|\|!entry\.published\?'\/overview':'\/settings\/billing'/);
assert.match(source('  async function applyBillingAliasRoute(generation){','  function renderMarketingLoginContext(route){'),/new URLSearchParams\(originalSearch\)/);
assert.match(source('  function applyRoute(event){','  function syncNavHrefs(){'),/obLeaveSignupRoute/);
console.log(JSON.stringify({status:'PASS',externalRequests:0,checks:['new anonymous signup unchanged','approval link requires expert sign in and preserves its return path','cancelled signup Checkout restores one notice, canonical resume URL, and no marketing fallback','bare signup does not expose Review to Admin/client sessions','wrong-role login stays on login without replacing the active principal','new and older signed-in email links restore server plan, annual/monthly interval and country','reviewed/pending states and current Checkout choice','approved existing subscription enters its canonical overview','no checkout on resume GET','malformed/unavailable state fails closed with retry','stale principal and leave/return responses ignored','background refresh preserves changed selection','successful expert login returns to signup resume','Checkout cancellation resumes through expert login','billing alias preserves signup return and unpublished overview routing','missing-country resume accepts only explicit missing eligibility','approved unstarted account confirms country without inferred defaults','pending review cannot save country','all countries available; unsupported selection blocks Checkout using the current offer and country policy','country options and save failures are retryable','late country save response and duplicate submission ignored']}));
