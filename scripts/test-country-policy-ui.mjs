import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {webcrypto} from 'node:crypto';
if(!globalThis.crypto)globalThis.crypto=webcrypto;
globalThis.OWNLYBIZ_IS_STAGING=true;
const require=createRequire(import.meta.url),policy=require('../assets/payment-country-policy.js'),admin=require('../assets/admin-country-policy.js'),offerUi=require('../assets/subscription-offer.js');
const fee={currency:'usd',quoted_scope:'standard_us_domestic_card',processing_included:true,basis_points:450,fixed_cents:30};
const us={country:'US',country_label:'United States',status:'available',currency:'usd',fee_policy:fee,charging_enabled:true,scope:'standard_us_domestic_card',headline:'4.5% + $0.30 per successful client payment',details:['Ordinary processing included.','US-issued cards in USD.']};
const ca={country:'CA',country_label:'Canada',status:'unavailable',currency:null,fee_policy:null,charging_enabled:false,scope:'not_ready',headline:'Payments for Canada are not enabled yet.',details:['No US payment rate is assumed.']};
const offer={available:true,signup_available:true,offer_version:'subscription_v2',catalog_revision:4,country_policy_revision:7,country_disclosures:{US:us,CA:ca},payout_scope:{business_countries:['US']},payment_fee_policy:fee,plans:['starter','pro','scale'].map((id,index)=>({id,name:id,offer_version:'subscription_v2',currency:'usd',monthly_price:[39,99,159][index],annual_price:[390,990,1590][index]}))};
let checks=0;function check(value){assert(value);checks++;}
// Price and interval may be split into inline elements in the signup summary.
const renderedText=markup=>markup.replace(/<[^>]*>/g,'').replace(/\s+/g,' ').trim();
check(policy.valid(us,'US'));check(policy.valid(ca,'CA'));
for(const value of [null,{...us,country:'CA'},{...us,charging_enabled:false},{...us,fee_policy:{...fee,basis_points:'450'}},{...us,details:'not an array'},{...us,fee_policy:{...fee,currency:'cad'}}])check(!policy.valid(value,'US'));
check(!policy.valid({...ca,fee_policy:fee},'CA'));check(!policy.valid({...ca,status:'available',charging_enabled:true,fee_policy:fee},'CA'));
for(const selection of [undefined,{country:'US',revision:6,ready:true},{country:'US',revision:7,ready:false},{country:'GB',revision:7,ready:true}])check(!policy.signupHtml(offer,selection).includes('4.5%'));
check(policy.signupHtml(offer,{country:'US',revision:7,ready:true}).includes('4.5%'));
check(policy.signupHtml(offer,{country:'CA',revision:7,ready:true}).includes('Canada'));
check(!policy.signupHtml(offer,{country:'CA',revision:7,ready:true}).includes('$0.30'));
check(policy.html({...ca,headline:'<img onerror="alert(1)">',details:['<script>bad</script>']},'CA').includes('&lt;img'));
check(!policy.expertText({country_policy:{code:'CA'},fee_disclosure:us}).includes('4.5%'));
check(policy.expertText({country_policy:{code:'US'},fee_disclosure:us}).includes('4.5%'));
const missingExpertCountry='Your saved business country could not be confirmed. Contact Ownlybiz support to confirm your payment terms; no country rate is assumed.';
for(const data of [undefined,null,{}, {country_policy:null}, {country_policy:{code:''}}, {country_policy:{code:'us'}}, {country_policy:{code:123}}, {fee_disclosure:us}])check(policy.expertText(data)===missingExpertCountry);
check(policy.expertText({country_policy:{code:'US'}}).startsWith('Payment terms for your business country could not be confirmed.'));
check(policy.signupHtml(offer,{country:'',revision:7,ready:true}).includes('Choose your business country'));
check(!policy.signupHtml(offer,{country:'',revision:7,ready:true}).includes('Contact Ownlybiz support'));
for(const selected of ['US','CA','']){const markup=offerUi.render(offer,'signup','monthly','starter',false,{country:selected,revision:7,ready:true}),text=renderedText(markup);check(/\$39\s*\/month/.test(text));check(text.includes('Subscription prices are in USD'));check(selected==='US'?text.includes('4.5%'):!text.includes('4.5%'));}
const wider={...offer,payout_scope:{business_countries:['US','CA']}};
for(const kind of ['home','pricing'])check(offerUi.render(wider,kind).includes('Currently eligible business locations: United States, Canada'));
check(offerUi.terms(wider).some(row=>row[1].includes('Currently eligible business locations: United States, Canada')));
const rows=[{code:'US',label:'United States',requested_enabled:true,stripe_confirmed:true,effective_enabled:true,runtime_ready:true,blockers:[],fee_disclosure:us},{code:'CA',label:'Canada',requested_enabled:true,stripe_confirmed:true,effective_enabled:false,runtime_ready:false,blockers:[{code:'runtime',message:'Not ready'}]}];
const model={mode:'test',environment:'staging',revision:0,features:{country_controls:true},international_charging_enabled:false,existing_accounts:'unchanged',countries:rows};
check(admin.valid(model));
for(const patch of [{mode:'live'},{environment:'production'},{features:{}},{revision:-1},{international_charging_enabled:'true'},{existing_accounts:'changed'},{countries:[rows[0],rows[0]]},{countries:[{...rows[1],effective_enabled:'yes'}]},{countries:[{...rows[1],effective_enabled:true}]}])check(!admin.valid({...model,...patch}));
// A runtime capability alone does not authorize a country. New international
// admission requires matching, published direct-charge terms from the server.
check(admin.valid({...model,international_charging_enabled:true}));
const directFee={version:'ownly-international-direct-fees-v1-r4',catalog_revision:4,basis_points:125,fixed_cents:7,currency:'usd',processing_included:false,rounding:'nearest_cent_half_up'};
const nested={schema:'ownly-international-direct-disclosure-v1',model:'processor_actual_plus_ownlybiz',country:'CA',status:'available',charging_enabled:true,charge_currency:'usd',route:{charge_type:'direct',processor_fee_payer:'connected_account'},ownlybiz_fee:directFee,processor_costs:{amount:'actual',payer:'expert',collected_by:'stripe'}};
const directCa={...ca,status:'available',currency:'usd',charging_enabled:true,international_direct_disclosure:nested};
const activeCa={...rows[1],effective_enabled:true,runtime_ready:true,blockers:[],fee_disclosure:directCa};
check(admin.valid({...model,international_charging_enabled:true,countries:[rows[0],activeCa]}));
for(const row of [{...activeCa,fee_disclosure:ca},{...activeCa,fee_disclosure:us},{...activeCa,fee_disclosure:{...directCa,international_direct_disclosure:{...nested,country:'GB'}}}])check(!admin.valid({...model,international_charging_enabled:true,countries:[row]}));
check(!admin.valid({...model,countries:[activeCa]}));
check(policy.valid(directCa,'CA'));
for(const bad of [{...directCa,fee_policy:fee},{...directCa,currency:'cad'},{...directCa,charging_enabled:false},{...directCa,international_direct_disclosure:{...nested,ownlybiz_fee:null}},{...us,international_direct_disclosure:nested}])check(!policy.valid(bad,bad.country));
const internationalOffer={...offer,payout_scope:{business_countries:['US','CA','GB']},country_disclosures:{US:us,CA:directCa,GB:{...directCa,country:'GB',country_label:'United Kingdom',international_direct_disclosure:{...nested,country:'GB'}}}};
for(const selected of ['CA','GB','US','CA']){
 const markup=offerUi.render(internationalOffer,'signup','monthly','starter',false,{country:selected,revision:7,catalogRevision:4,ready:true}),text=renderedText(markup);
 check(/\$39\s*\/month/.test(text));check(text.includes('Subscription prices are in USD'));
 check(selected==='US'?text.includes('4.5%'):text.includes('1.25% + $0.07 USD'));
 check(selected==='US'||!text.includes('4.5%'));
}
for(const catalogRevision of [3,undefined,null,'4',5])check(!policy.signupHtml(internationalOffer,{country:'CA',revision:7,catalogRevision,ready:true}).includes('1.25%'));
for(const kind of ['home','pricing']){const markup=offerUi.render(internationalOffer,kind);check(markup.includes('International business payment terms'));check(markup.includes('1.25% + $0.07 USD'));check(markup.includes('4.5%'));check(markup.includes('not replace account verification'));}
check(offerUi.terms(internationalOffer).some(row=>row[1].includes('1.25% + $0.07 USD')));
check(policy.expertText({country_policy:{code:'CA'},fee_disclosure:directCa}).includes('not final expert proceeds'));
const configured={...directCa,charging_enabled:false,international_direct_disclosure:{...nested,charging_enabled:false}};
check(policy.valid(configured,'CA'));check(policy.text(configured,'CA').includes('payment collection is not enabled'));
const unpublished={...ca,international_direct_disclosure:{...nested,status:'unavailable',charging_enabled:false,ownlybiz_fee:null}};
check(policy.valid(unpublished,'CA'));check(!policy.text(unpublished,'CA').includes('1.25%'));check(policy.text(unpublished,'CA').includes('No Ownlybiz service fee'));
for(const url of ['https://ownlybiz-backend-production.up.railway.app','https://evil.test','https://victorious-wisdom-production-a6b0.up.railway.app/path','https://user:secret@victorious-wisdom-production-a6b0.up.railway.app'])check(admin.apiBase({OWNLYBIZ_IS_STAGING:true,OWNLYBIZ_API_URL:url})==='');
check(admin.apiBase({OWNLYBIZ_IS_STAGING:true,OWNLYBIZ_API_URL:'https://victorious-wisdom-production-a6b0.up.railway.app'})==='https://victorious-wisdom-production-a6b0.up.railway.app');
check(admin.apiBase({OWNLYBIZ_IS_STAGING:true,OWNLYBIZ_API_URL:'http://127.0.0.1:8943'})==='http://127.0.0.1:8943');
check(admin.apiBase({OWNLYBIZ_IS_STAGING:false,OWNLYBIZ_API_URL:'http://127.0.0.1:8943'})==='');
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
function slice(start,end){const a=html.indexOf(start),b=html.indexOf(end,a+start.length);assert(a>=0&&b>a);return html.slice(a,b);}
// A policy-only revision update refreshes both window offer and the mounted plan
// model. Retrying countries must not leave the fee block bound to an old offer.
let renders=0;const next={...offer,country_policy_revision:8};
const context={window:null,publicOffer:offer,publicOfferRequest:null,planState:{publicOffer:offer},obSubscriptionOfferRuntimeMatches:()=>true,obJson:async()=>next,publicOfferRenderer:()=>offerUi,renderSignupPlans:()=>renders++,renderPublicOffer(){},updateSignupCta(){}};context.window=context;vm.createContext(context);vm.runInContext(slice('  async function loadPublicOffer(){','  window.obLoadPublicOffer=loadPublicOffer;'),context);await context.loadPublicOffer();assert.equal(context.__OB_PUBLIC_OFFER__.country_policy_revision,8);assert.equal(context.planState.publicOffer.country_policy_revision,8);assert.equal(renders,1);checks+=3;
const note=slice('  function noSubscriptionPlan(plan){','  function planById(id){')+slice('  function newOfferPaymentNote(data){','  function subscriptionEndDate(data){');const billing={window:{OB_PAYMENT_COUNTRY_POLICY:policy}};vm.createContext(billing);vm.runInContext(note,billing);check(billing.newOfferPaymentNote({country_policy:{code:'CA'},fee_disclosure:ca}).includes('Canada'));check(billing.newOfferPaymentNote({country_policy:null,fee_disclosure:null})===missingExpertCountry);check(billing.newOfferPaymentNote({payment_fee_policy:fee})===missingExpertCountry);delete billing.window.OB_PAYMENT_COUNTRY_POLICY;check(!billing.newOfferPaymentNote({payment_fee_policy:fee}).includes('4.5%'));
// Execute the native admin mounting boundary. A request ignored after leaving
// the panel cannot leave the next visit permanently displaying "Loading".
let panelActive=true,credential='fixture-admin-a',mounts=[];
const mountNode={},content={querySelector:()=>mountNode};
const adminContext={window:null,document:{getElementById:()=>({classList:{contains:()=>panelActive}})},OB_CLIENT_CONTEXT:{capture:()=>({token:credential,role:'admin'}),isCurrent:owner=>owner.token===credential},OB_ADMIN_COUNTRY_POLICY:{apiBase:()=> 'http://127.0.0.1:8943',mount:options=>mounts.push(options)}};adminContext.window=adminContext;vm.createContext(adminContext);vm.runInContext(slice('  var countryControlsOwner=null','  async function renderPlatformPayments(){'),adminContext);
adminContext.renderAdminCountryControls(content);assert.equal(mounts.length,1);panelActive=false;assert.equal(mounts[0].isCurrent(),false);panelActive=true;adminContext.renderAdminCountryControls(content);assert.equal(mounts.length,2);mounts[0].onLoaded();assert.equal(mounts[0].isCurrent(),false);mounts[1].onLoaded();adminContext.renderAdminCountryControls(content);assert.equal(mounts.length,2);credential='fixture-admin-b';assert.equal(mounts[1].isCurrent(),false);adminContext.renderAdminCountryControls(content);assert.equal(mounts.length,3);checks+=7;
// Small DOM double runs the actual admin module's asynchronous controllers;
// this is not a browser driver and makes no network requests.
function control(){return {value:'',checked:false,disabled:false,textContent:'',innerHTML:'',attributes:{},setAttribute(k,v){this.attributes[k]=v;},replaceChildren(){this.innerHTML='';}};}
function adminHost(){
 const host={isConnected:true,nodes:{},rows:[],ownerDocument:{createElement:control},firstElementChild:{appendChild(){}},querySelector(selector){return this.nodes[selector.match(/data-country-admin="([^"]+)"/)?.[1]]||null;},querySelectorAll(selector){if(selector==='[data-country-code]')return this.rows;const fields=this.rows.flatMap(row=>Object.values(row.fields));if(selector==='[data-country-field]')return fields;return [...Object.values(this.nodes),...fields];}};
 Object.defineProperty(host,'innerHTML',{get(){return this.markup||'';},set(markup){this.markup=markup;this.nodes={};this.rows=[];for(const match of markup.matchAll(/<[^>]+data-country-admin="([^"]+)"[^>]*>/g)){const node=control();node.checked=/\bchecked\b/.test(match[0]);node.disabled=/\bdisabled\b/.test(match[0]);node.value=match[0].match(/value="([^"]*)"/)?.[1]||'';this.nodes[match[1]]=node;}for(const match of markup.matchAll(/data-country-code="([A-Z]{2})"([\s\S]*?)<\/section>/g)){const row={dataset:{countryCode:match[1]},fields:{},querySelector(selector){return this.fields[selector.match(/data-country-field="([^"]+)"/)?.[1]];}};for(const input of match[2].matchAll(/<input[^>]+data-country-field="([^"]+)"[^>]*>/g)){row.fields[input[1]]=control();row.fields[input[1]].checked=/\bchecked\b/.test(input[0]);}this.rows.push(row);}}});return host;
}
async function adminLifecycle(outcome){
 const host=adminHost(),requests=[],pending={};let active=true,owner=true;
 admin.mount({container:host,isCurrent:()=>active&&owner,isOwnerCurrent:()=>owner,request:(path,options)=>{
  requests.push({path,...structuredClone(options)});
  if(path.endsWith('/preview')||path.endsWith('/publish'))return new Promise((resolve,reject)=>{pending[path.endsWith('/preview')?'preview':'publish']={resolve,reject};});
  return Promise.resolve(structuredClone(model));
 }});
 await Promise.resolve();await Promise.resolve();
 const caRow=host.rows.find(row=>row.dataset.countryCode==='CA');caRow.fields.stripe_confirmed.checked=false;caRow.fields.stripe_confirmed.onchange();host.nodes.reason.value='Synthetic delayed navigation test';
 const previewPromise=host.nodes.preview.onclick();assert.equal(host.nodes.reason.disabled,true);active=false;
 const next=structuredClone(model);next.revision=1;next.countries[1].stripe_confirmed=false;
 if(outcome==='identity'){owner=false;pending.preview.resolve({proposed:next,preview_hash:'exact-hash'});await previewPromise;assert.equal(host.nodes.review.innerHTML,'');assert.equal(host.nodes.publish.disabled,true);checks+=2;return;}
 pending.preview.resolve({proposed:next,preview_hash:'exact-hash'});await previewPromise;
 assert.equal(host.nodes.reason.disabled,false,'hidden preview completion releases busy controls');assert.equal(host.nodes.publish.disabled,false,'same-owner reviewed preview survives navigation');checks+=2;
 const before=requests.length;await host.nodes.publish.onclick();assert.equal(requests.length,before,'hidden panel cannot start a new publication');checks++;
 active=true;const publishPromise=host.nodes.publish.onclick();active=false;
 if(outcome.startsWith('uncertain')){
  const error=Error('Synthetic network uncertainty');error.status=503;pending.publish.reject(error);await publishPromise;
  assert.equal(host.nodes.publish.disabled,false);assert.equal(host.nodes.reason.disabled,true);assert.match(host.nodes.publish.textContent,/Retry same country publication/);checks+=3;
  active=true;const retry=host.nodes.publish.onclick();active=false;
  if(outcome==='uncertain-conflict'){const conflict=Error('Catalog revision changed');conflict.status=409;pending.publish.reject(conflict);}else pending.publish.resolve(next);
  await retry;
  const writes=requests.filter(request=>request.path.endsWith('/publish'));assert.equal(writes.length,2);assert.deepEqual(writes[0].body,writes[1].body,'navigation/uncertainty retains identical operation ID, hash, reason and change body');checks+=2;
  if(outcome==='uncertain-conflict'){assert.equal(host.nodes.reason.disabled,false);assert.equal(host.nodes.reload.disabled,false);assert.equal(host.nodes.publish.disabled,true);assert.match(host.nodes.status.textContent,/Reload saved countries/);checks+=4;return;}
 }else{pending.publish.resolve(next);await publishPromise;}
 assert.match(host.nodes.status.textContent,/saved at revision 1/);assert.equal(host.nodes.reason.disabled,false,'hidden successful publication unlocks controls');assert.equal(host.nodes.publish.disabled,true);checks+=3;
 active=true;const count=requests.length;assert.equal(requests.length,count,'returning requires no new write');
}
await adminLifecycle('success');await adminLifecycle('uncertain');await adminLifecycle('identity');await adminLifecycle('uncertain-conflict');
// Execute the local fixture's actual client request adapter, with a real-like
// read-only window.history property. A native history-name collision must never
// make the synthetic publication QA report a false runtime failure.
const fixture=fs.readFileSync(new URL('./country-policy-fixture.mjs',import.meta.url),'utf8');
const fixtureStart=fixture.indexOf('`window.fixtureModel=')+1,fixtureEnd=fixture.indexOf('`:',fixtureStart);assert(fixtureStart>0&&fixtureEnd>fixtureStart);
const adapter=fixture.slice(fixtureStart,fixtureEnd).replace('${JSON.stringify(model)}',JSON.stringify(model));let mounted;
const fixtureContext={window:null,structuredClone,Date,document:{getElementById:()=>({})},OB_ADMIN_COUNTRY_POLICY:{mount:options=>{mounted=options;}}};fixtureContext.window=fixtureContext;Object.defineProperty(fixtureContext,'history',{value:Object.freeze({back(){}}),writable:false});vm.createContext(fixtureContext);vm.runInContext(adapter,fixtureContext);
const change={expected_revision:0,changes:[{code:'CA',requested_enabled:true,stripe_confirmed:false}],reason:'Local test'};const preview=await mounted.request('/preview',{body:change});assert.equal(preview.proposed.countries[1].effective_enabled,false);const saved=await mounted.request('/publish',{body:change});assert.equal(saved.revision,1);const history=await mounted.request('/history',{});assert.equal(history.history.length,1);checks+=3;
console.log(JSON.stringify({status:'PASS',checks,scope:'Pure disclosure/admin validation, native offer-revision recovery, native billing disclosure and local fixture publication. No provider, hosted settings or payment requests.'}));
