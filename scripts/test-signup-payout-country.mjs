import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const presentation=createRequire(import.meta.url)('../assets/subscription-offer.js');
const countryPolicy=createRequire(import.meta.url)('../assets/payment-country-policy.js');

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

assert.match(html, /id="signup-payout-country"/, 'signup has a payout-country field');
assert.match(html, /class="tos-details ob-payout-country-details"/, 'signup uses the existing expandable-details pattern');
assert.match(html, /id="signup-payout-country-summary"/, 'expandable country guidance retains the existing visible text');
assert.match(html, /class="ob-payout-country-toggle"/, 'expandable country guidance has a bold text affordance');
assert.match(html, />Learn more</, 'collapsed country guidance identifies the expandable action');
assert.match(html, />Show less</, 'expanded country guidance identifies the collapse action');
assert.doesNotMatch(html, /\.ob-payout-country-details summary::after/, 'country guidance does not add a second arrow');
assert.match(html, /aria-describedby="signup-payout-country-summary"/, 'country selector describes its live guidance accessibly');
assert.match(html, /for="signup-payout-country">Business country/, 'signup uses a plain business-country label');
assert.match(html, /obSignupBusinessCountries/, 'the new offer reads its business-country scope from the API');
assert.match(html, /Use the country where your Stripe connected account will be legally based, which is separate from where your clients live/, 'expanded guidance distinguishes business country from client location');
assert.match(html, /check Stripe Connect onboarding and paid-plan availability[\s\S]*does not confirm current balance or bank-payout eligibility/,
  'expanded country guidance limits Ownlybiz eligibility claims and keeps bank-payout authority in Stripe');
assert.doesNotMatch(html, /class="ob-payout-country-help"/, 'question-mark tooltip is removed');
assert.match(html, /noteSummaryText\.textContent = 'Supported for Ownlybiz paid plans and Stripe Connect onboarding\. Bank-payout status is verified in Stripe\.'/,
  'supported country guidance does not claim provider balance or bank-payout readiness');
assert.match(html, /noteSummaryText\.textContent = 'Ownlybiz paid plans and Stripe Connect onboarding are not available for this country yet\.'/,
  'step-one unsupported guidance does not imply a platform-controlled payout decision');
assert.match(html, /\/api\/billing\/payout-countries/, 'signup loads the server country catalog');
assert.match(html, /payout_country:payoutCountry/, 'signup sends payout country to the backend');
assert.match(html, /Choose Starter to submit your account for manual review/, 'the later plan step explains Starter review');
assert.match(html, /for="ob-stripe-country-select">Business country<\/label>/,
  'Connect onboarding asks for the business country without implying a platform payout account');
assert.match(html, /Stripe separately verifies payment and payout eligibility/, 'provider eligibility remains explicit');
assert.doesNotMatch(html, /Stripe payout account is legally based/,
  'signup and Connect onboarding avoid the obsolete payout-account description');
assert.match(html, /paidBlocked = \(v2 \|\| p\.id !== 'starter'\)/, 'legacy paid plans and every new subscription tier are country-gated');
assert.match(html, /btn\.disabled = paidBlocked/, 'unsupported paid checkout button is disabled');
assert.match(
  html,
  /function requestHeaders\(json, requestOptions\)[\s\S]*?Object\.prototype\.hasOwnProperty\.call\(requestOptions,'token'\)/,
  'billing requests resolve token overrides from their explicit request-options argument',
);
assert.match(
  html,
  /requestHeaders\(body !== undefined, opts\)/,
  'the billing JSON client passes its local request options into header construction',
);
assert.doesNotMatch(
  html,
  /function headers\(json\)[\s\S]{0,300}?hasOwnProperty\.call\(opts,'token'\)/,
  'billing header construction cannot capture an out-of-scope opts binding',
);
assert.match(html, /\['Payout country', payoutCountry\]/, 'Admin Expert Info shows payout country');
assert.match(html, /\['Paid plan eligibility', payoutStatus\]/, 'Admin Expert Info shows country eligibility');

// Execute the original catalog loader and change handler: the initial empty
// selection was the post-load path that replaced the compact helper.
const start=html.indexOf('  window._obSignupPayoutCountries = [];');
const end=html.indexOf("  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', window.obLoadSignupPayoutCountries);",start);
assert(start>=0&&end>start);
const catalog=[{code:'US',label:'United States',supported:true},{code:'CA',label:'Canada',supported:true},{code:'AU',label:'Australia',supported:false}];
// Current authority envelope: runtime, country revision, fee catalog revision
// and published per-country terms are required by the accepted Launch source.
const fixtureFee={currency:'usd',quoted_scope:'standard_us_domestic_card',processing_included:true,basis_points:450,fixed_cents:30};
const fixtureTerms={
 US:{country:'US',country_label:'United States',status:'available',currency:'usd',fee_policy:fixtureFee,charging_enabled:true,scope:'standard_us_domestic_card',headline:'4.5% + $0.30',details:['US-issued cards in USD.']},
 CA:{country:'CA',country_label:'Canada',status:'available',currency:'usd',fee_policy:null,charging_enabled:true,scope:'international_direct',headline:'Ownlybiz fee plus Stripe actual costs',details:['Stripe charges separately.'],international_direct_disclosure:{schema:'ownly-international-direct-disclosure-v1',model:'processor_actual_plus_ownlybiz',country:'CA',status:'available',charging_enabled:true,charge_currency:'usd',route:{charge_type:'direct',processor_fee_payer:'connected_account'},ownlybiz_fee:{version:'ownly-international-direct-fees-v1-r1',catalog_revision:1,basis_points:125,fixed_cents:7,currency:'usd',processing_included:false,rounding:'nearest_cent_half_up'},processor_costs:{amount:'actual',payer:'expert',collected_by:'stripe'}}},
 AU:{country:'AU',country_label:'Australia',status:'unavailable',currency:null,fee_policy:null,charging_enabled:false,scope:'not_ready',headline:'Payments not enabled',details:['No US payment rate is assumed.']}
};
for(const code of ['US','CA','AU'])assert(countryPolicy.valid(fixtureTerms[code],code));
const countryPayload=(countries,overrides={})=>({countries,mode:'test',environment:'staging',country_policy_revision:0,catalog_revision:0,...overrides});
function harness(saved){
 const elements={
  'signup-payout-country':{value:'',disabled:true,innerHTML:''},
  'signup-payout-country-note':{style:{}},
  'signup-payout-country-summary-text':{textContent:''},
  'signup-payout-country-retry':{hidden:true},
  // Replacing the summary itself would erase the nested text/expand controls.
  'signup-payout-country-summary':{set textContent(_value){throw Error('Do not destroy summary children');}},
  'signup-fname':{value:'Expert'},'signup-lname':{value:'Example'},'signup-email':{value:'fixture@example.invalid'},'signup-pass':{value:'fixture-only-password'},'tos-check':{checked:true},'signup-step1-btn':{disabled:false,textContent:'Create account'},'signup-step1-error':{style:{}}
 };
 const stored=new Map(saved?[['ob_signup_payout_country',saved]]:[]),qa={mode:'subscription_v2',requests:[],authAttempts:0,errors:[],timers:new Set()};
 const context={window:null,console:{log(){},error(){}},AbortController,OWNLYBIZ_IS_STAGING:true,OB_PAYMENT_COUNTRY_POLICY:countryPolicy,OB_SUBSCRIPTION_OFFER:presentation,__OB_PUBLIC_OFFER__:{available:true,signup_available:true,stripe_mode:'test',country_policy_revision:0,catalog_revision:0,country_disclosures:structuredClone(fixtureTerms),payout_scope:{business_countries:['US']}},document:{getElementById:id=>elements[id]},sessionStorage:{getItem:k=>stored.has(k)?stored.get(k):null,setItem:(k,v)=>stored.set(k,v)},obSubscriptionOfferMode:()=>qa.mode,obLoadPublicOffer:async()=>{},setTimeout:fn=>{qa.timers.add(fn);return fn;},clearTimeout:fn=>qa.timers.delete(fn),obBeginAuthAttempt:()=>{qa.authAttempts++;return{};},obAuthAttemptCurrent:()=>true,obSignupOfferPayload:async()=>({offer_version:'subscription_v2'}),obErr:(_el,message)=>qa.errors.push(message),fetch:async(url,options)=>{qa.requests.push({url,options});if(qa.response)return qa.response(url,options);if(url.endsWith('/api/auth/signup'))return {ok:false,status:400,json:async()=>({error:'Fixture response; no account created'})};return{ok:true,json:async()=>countryPayload(structuredClone(catalog))};}};
 context.window=context;vm.createContext(context);vm.runInContext(html.slice(start,end),context);
 const submitStart=html.indexOf('  window.realExpertSignup = async function() {'),submitEnd=html.indexOf('  // ── Claim subdomain',submitStart);context.TextEncoder=TextEncoder;vm.runInContext(html.match(/<script id="ownlybiz-password-policy">([\s\S]*?)<\/script>/)[1],context);vm.runInContext(html.slice(submitStart,submitEnd),context);
 return{context,qa,elements,stored,async load(){return context.obLoadSignupPayoutCountries();},select(code){elements['signup-payout-country'].value=code;context.obUpdateSignupPayoutCountry();},timeout(){for(const fn of [...qa.timers])fn();},posts(){return qa.requests.filter(r=>r.options?.method==='POST');}};
}
{
 const h=harness();await h.load();assert.equal(h.elements['signup-payout-country'].disabled,false);assert.equal(h.elements['signup-payout-country'].value,'','never default to US');assert.equal(h.context._obSignupPayoutCountries.length,3,'all valid countries remain truthful choices');
 assert.equal(h.elements['signup-payout-country-summary-text'].textContent,'Select the country where your business is legally based.');
 h.select('US');assert(h.context.obSignupCountryAdmission('US').allowed);assert.match(h.elements['signup-payout-country-summary-text'].textContent,/eligible to continue signup.*Stripe separately verifies/);assert.doesNotMatch(h.elements['signup-payout-country-summary-text'].textContent,/Payments are available/);
 await h.context.realExpertSignup();assert.equal(h.posts().length,1);assert.equal(JSON.parse(h.posts()[0].options.body).payout_country,'US','US signup retains explicit country');assert.equal(h.elements['signup-step1-btn'].disabled,false);
}
for(const country of ['CA','AU']){
 const h=harness(country);await h.load();assert.equal(h.elements['signup-payout-country'].value,country);h.select(country);assert.match(h.elements['signup-payout-country-summary-text'].textContent,/Signup is not currently available/);await h.context.realExpertSignup();assert.equal(h.posts().length,0,'unavailable selection cannot create an account');assert.equal(h.qa.authAttempts,0);assert.match(h.qa.errors[0],/No account, trial or payment/);await h.load();assert.equal(h.stored.get('ob_signup_payout_country'),country);assert.equal(h.elements['signup-payout-country'].value,country);
 const restored=harness(h.stored.get('ob_signup_payout_country'));await restored.load();assert.equal(restored.elements['signup-payout-country'].value,country,'reload preserves actual unavailable country');
}
{
 const h=harness('CA');h.context.__OB_PUBLIC_OFFER__.payout_scope.business_countries=['US','CA','AU'];await h.load();assert(h.context.obSignupCountryAdmission('CA').allowed);assert.equal(h.context.obSignupCountryAdmission('AU').allowed,false,'offer scope alone never overrides unsupported server entry');
 h.select('CA');h.qa.response=async()=>({ok:true,json:async()=>countryPayload(catalog.map(c=>({...c,supported:false})))});await h.context.realExpertSignup();assert.equal(h.posts().length,0,'submit revalidates a newly disabled server country');assert.equal(h.elements['signup-payout-country'].value,'CA');
}
for(const scope of [undefined,{}, {business_countries:[]},{business_countries:['US','bad']},{business_countries:['US','US']},{business_countries:'US'}]){
 const h=harness('US');h.context.__OB_PUBLIC_OFFER__.payout_scope=scope;await h.load();assert(h.elements['signup-payout-country'].disabled);assert.equal(h.context.obSignupCountryAdmission('US').allowed,false);await h.context.realExpertSignup();assert.equal(h.posts().length,0);assert.equal(h.stored.get('ob_signup_payout_country'),'US');
}
for(const overrides of [{mode:'live'},{environment:'production'},{country_policy_revision:1},{catalog_revision:1},{mode:undefined},{environment:undefined},{country_policy_revision:undefined},{catalog_revision:undefined}]){
 const h=harness('US');h.qa.response=async()=>({ok:true,json:async()=>countryPayload(structuredClone(catalog),overrides)});await h.load();
 assert(h.elements['signup-payout-country'].disabled);assert.equal(h.context._obSignupPayoutCountriesReady,false);assert.equal(h.context.obSignupCountryAdmission('US').allowed,false);assert.equal(h.stored.get('ob_signup_payout_country'),'US');
}
for(const countries of [null,[],[{code:'US',label:'United States'}],[...catalog,catalog[0]],[{code:'U<',label:'Bad',supported:true}],[{code:'US',label:'',supported:true}]]){
 const h=harness('AU');h.qa.response=async()=>({ok:true,json:async()=>countryPayload(countries)});await h.load();assert(h.elements['signup-payout-country'].disabled);assert.equal(h.context._obSignupPayoutCountriesReady,false);assert.equal(h.elements['signup-payout-country-retry'].hidden,false);assert.equal(h.stored.get('ob_signup_payout_country'),'AU');
}
{
 const h=harness('AU');await h.load();h.qa.response=async()=>{throw Error('offline');};await h.load();assert.match(h.elements['signup-payout-country-summary-text'].textContent,/selection has not changed/);assert.equal(h.elements['signup-payout-country'].value,'AU');assert.equal(h.context.obSignupCountryAdmission('AU').allowed,false);h.qa.response=null;await h.load();assert.equal(h.elements['signup-payout-country'].value,'AU');assert.equal(h.elements['signup-payout-country-retry'].hidden,true);assert.match(h.elements['signup-payout-country-summary-text'].textContent,/Australia/);
}
for(const phase of ['offer','body']){
 const h=harness('AU');let finish;
 if(phase==='offer')h.context.obLoadPublicOffer=()=>new Promise(resolve=>finish=resolve);
 else h.qa.response=async()=>({ok:true,json:()=>new Promise(resolve=>finish=resolve)});
 const loading=h.load();for(let i=0;i<8&&!finish;i++)await Promise.resolve();h.timeout();await loading;
 assert(h.elements['signup-payout-country'].disabled);assert.equal(h.elements['signup-payout-country-retry'].hidden,false,phase+' timeout offers retry');assert.match(h.elements['signup-payout-country-summary-text'].textContent,/Try loading countries again/);finish(phase==='body'?countryPayload(catalog):undefined);
 h.context.obLoadPublicOffer=async()=>{};h.qa.response=null;await h.load();assert.equal(h.elements['signup-payout-country'].value,'AU');
}
{
 const h=harness('US');let finish;h.qa.response=async()=>({ok:true,json:()=>new Promise(resolve=>finish=resolve)});const old=h.load();for(let i=0;i<8&&!finish;i++)await Promise.resolve();
 h.stored.set('ob_signup_payout_country','AU');h.qa.response=null;await h.load();finish(countryPayload([catalog[0]]));await old;assert.equal(h.elements['signup-payout-country'].value,'AU','late earlier response cannot replace current real selection');assert.equal(h.context._obSignupPayoutCountries.length,3);
}
{
 const h=harness();h.qa.mode='legacy';await h.load();h.select('CA');assert.match(h.elements['signup-payout-country-summary-text'].textContent,/Supported for Ownlybiz paid plans/,'legacy country disclosure stays unchanged');
}
{
 const h=harness('US'),fee={currency:'usd',quoted_scope:'standard_us_domestic_card',processing_included:true,basis_points:450,fixed_cents:30};
 h.context.OWNLYBIZ_IS_STAGING=true;h.context.OB_PAYMENT_COUNTRY_POLICY=countryPolicy;
 h.context.__OB_PUBLIC_OFFER__.country_policy_revision=3;
 h.context.__OB_PUBLIC_OFFER__.catalog_revision=9;
 h.context.__OB_PUBLIC_OFFER__.country_disclosures={US:{country:'US',country_label:'United States',status:'available',currency:'usd',fee_policy:fee,charging_enabled:true,scope:'standard_us_domestic_card',headline:'4.5% + $0.30',details:['US-issued cards in USD.']}};
 let serverRevision=3,serverCatalogRevision=9,refreshes=0,offerLoads=0;
 h.context.obRefreshSignupCountryDisclosure=()=>refreshes++;
 h.context.obLoadPublicOffer=async()=>{offerLoads++;};
 h.qa.response=async(url)=>url.endsWith('/api/auth/signup')?{ok:false,status:400,json:async()=>({error:'Synthetic response, no account created'})}:{ok:true,json:async()=>countryPayload(structuredClone(catalog),{country_policy_revision:serverRevision,catalog_revision:serverCatalogRevision})};
 await h.load();assert(h.context.obSignupCountryAdmission('US').allowed);assert(refreshes>=2,'loading immediately clears old disclosure, final snapshot refreshes it');
 await h.context.realExpertSignup();assert.equal(JSON.parse(h.posts()[0].options.body).country_policy_revision,3,'signup sends the exact authoritative country revision');
 serverRevision=4;await h.load();assert.equal(h.context._obSignupPayoutCountriesReady,false);assert.equal(h.context._obSignupCountryPolicyRevision,null);assert.equal(h.context.obSignupCountryAdmission('US').allowed,false);assert.equal(h.elements['signup-payout-country'].value,'US','policy mismatch preserves entered country');
 h.context.obLoadPublicOffer=async()=>{offerLoads++;h.context.__OB_PUBLIC_OFFER__.country_policy_revision=4;};
 await h.load();assert(h.context.obSignupCountryAdmission('US').allowed);assert.equal(h.context._obSignupCountryPolicyRevision,4);assert(offerLoads>=3,'retry refreshes authoritative public offer as well as country list');
 serverCatalogRevision=10;await h.load();assert.equal(h.context._obSignupPayoutCountriesReady,false,'fee catalog update invalidates a snapshot even if country revision did not change');assert.equal(h.context._obSignupCountryCatalogRevision,null);assert.equal(h.context.obSignupCountryAdmission('US').allowed,false);assert.equal(h.elements['signup-payout-country'].value,'US');
 h.context.obLoadPublicOffer=async()=>{h.context.__OB_PUBLIC_OFFER__.catalog_revision=10;};await h.load();assert(h.context.obSignupCountryAdmission('US').allowed);assert.equal(h.context._obSignupCountryCatalogRevision,10);
 delete h.context.__OB_PUBLIC_OFFER__.country_disclosures.US;assert.equal(h.context.obSignupCountryAdmission('US').allowed,false,'missing country-specific terms never authorize signup');
}

const scripts = html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi);
let scriptCount = 0;
for (const match of scripts) {
  scriptCount += 1;
  if (match[1].trim()) new vm.Script(match[1], { filename: `index.html#script-${scriptCount}` });
}
assert(scriptCount > 0, 'inline scripts were parsed');

console.log('signup payout country frontend smoke: ok');
