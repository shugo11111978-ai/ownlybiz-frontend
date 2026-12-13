import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),policy=require('../assets/payment-country-policy.js');

const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
function source(a,b){const start=html.indexOf(a),end=html.indexOf(b,start+a.length);assert(start>=0&&end>start,a);return html.slice(start,end);}
const native=source('\t  function closeStripeCountryModal(', '  function supportFieldValue(')+source('\t  var previousOpenConnectorModal = window.openConnectorModal;','\t  function installBillingFirstPaintWrappers(');
const legacyFee={currency:'usd',quoted_scope:'standard_us_domestic_card',processing_included:true,basis_points:450,fixed_cents:30};
function directCountry(code){const fee={version:(code==='US'?'ownly-us-direct-fees-v1-r':'ownly-international-direct-fees-v1-r')+'2',catalog_revision:2,basis_points:160,fixed_cents:0,currency:'usd',processing_included:false,rounding:'nearest_cent_half_up'};return {code,label:code,fee_disclosure:{country:code,country_label:code,status:'available',currency:'usd',fee_policy:null,charging_enabled:true,scope:'international_direct_card_usd',headline:'Ownlybiz service fee',details:[],international_direct_disclosure:{schema:'ownly-international-direct-disclosure-v1',model:'processor_actual_plus_ownlybiz',country:code,status:'available',charging_enabled:true,charge_currency:'usd',route:{charge_type:'direct',processor_fee_payer:'connected_account'},ownlybiz_fee:fee,processor_costs:{amount:'actual',payer:'expert',collected_by:'stripe'}}}};}
const countries=[{code:'US',label:'United States',fee_disclosure:{country:'US',country_label:'United States',status:'available',currency:'usd',fee_policy:legacyFee,charging_enabled:true,scope:'standard_us_domestic_card',headline:'4.5% + $0.30',details:['Ordinary processing included.']}},directCountry('CA')];
function harness(options={countries,saved_country:null,default_country:null}){
 const qa={credential:'expert-token',user:{id:'expert',role:'expert'},requests:[],redirects:[],errors:[],busy:[],modal:null,options};
 const body={appendChild(modal){modal.parentNode=body;qa.modal=modal;},removeChild(modal){assert.equal(qa.modal,modal);qa.modal=null;}};
 const context={window:null,Promise,Error,document:{body,getElementById:id=>id==='ob-stripe-country-modal'?qa.modal:null,createElement(){
   const controls=Object.fromEntries(['select','cancel','continue'].map(key=>['#ob-stripe-country-'+key,{value:'',disabled:false,textContent:''}]));
   return{controls,remove(){body.removeChild(this);},querySelector(key){return key==='#ob-stripe-country-select'&&!this.markup.includes('id="ob-stripe-country-select"')?null:controls[key];},set innerHTML(markup){this.markup=markup;const selected=markup.match(/<option value="([A-Z]{2})" selected>/);controls['#ob-stripe-country-select'].value=selected?.[1]||'';controls['#ob-stripe-country-select'].disabled=/<select[^>]+disabled/.test(markup);},get innerHTML(){return this.markup;}};
 }},esc:s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),token:()=>qa.credential,readUserSnapshot:()=>qa.user,setStripeConnectBusy:b=>qa.busy.push(b),toastErr:message=>qa.errors.push(message),stripeConnectErrorMessage:e=>e.message,showStripeRedirectNotice(){},hideStripeRedirectNotice(){},activeDashboardPanel:()=> 'payments',dashboardReturnPath:()=>'/dash/fixture/payments',location:{origin:'https://fixture.invalid'},redirectToStripe:url=>qa.redirects.push(url),obJson:async(path,request)=>{qa.requests.push({path,request});if(qa.response)return qa.response(path,request);return path.endsWith('/options')?qa.options:{url:'https://connect.stripe.com/fixture'};}};
 context.window=context;context.OB_PAYMENT_COUNTRY_POLICY=policy;vm.createContext(context);vm.runInContext(native,context);
 return{qa,context,controls(){return qa.modal?.controls;},async opening(){const promise=context.openConnectorModal('stripe');await Promise.resolve();await Promise.resolve();return{promise};},posts(){return qa.requests.filter(r=>r.request.method==='POST');}};
}
for(const options of [undefined,{}, {countries:[],saved_country:null},{countries,saved_country:'bad'},{countries},{countries:[{code:'US',label:''}],saved_country:null},{countries:[countries[0],countries[0]],saved_country:null}]){
 const h=harness(options);if(options===undefined)h.qa.options=undefined;await h.context.openConnectorModal('stripe');assert.equal(h.posts().length,0);assert.equal(h.qa.redirects.length,0);assert.equal(h.qa.modal,null);assert.match(h.qa.errors[0],/could not be confirmed/);
}
{
 const h=harness({countries:[countries[0]],saved_country:'AU',default_country:'US'});await h.context.openConnectorModal('stripe');assert.equal(h.posts().length,0);assert.match(h.qa.errors[0],/saved business country \(AU\)/);assert.equal(h.qa.modal,null,'never replace unavailable saved country with US');
}
for(const list of [[countries[0]],countries]){
 const h=harness({countries:list,saved_country:null,default_country:'US'}),{promise}=await h.opening(),controls=h.controls();
 assert(h.qa.modal.querySelector('#ob-stripe-country-select'),'country selector remains available when no country is saved');assert.doesNotMatch(h.qa.modal.innerHTML,/id="ob-stripe-country-saved"/);
 assert.equal(controls['#ob-stripe-country-select'].value,'','single-option and legacy default cannot infer location');assert.equal(controls['#ob-stripe-country-select'].disabled,false);assert.equal(controls['#ob-stripe-country-continue'].disabled,true);controls['#ob-stripe-country-continue'].onclick();assert.equal(h.posts().length,0);
 controls['#ob-stripe-country-select'].value='XX';controls['#ob-stripe-country-select'].onchange();assert(controls['#ob-stripe-country-continue'].disabled);controls['#ob-stripe-country-continue'].onclick();assert.equal(h.posts().length,0);
 controls['#ob-stripe-country-select'].value=list.at(-1).code;controls['#ob-stripe-country-select'].onchange();assert.equal(controls['#ob-stripe-country-continue'].disabled,false);controls['#ob-stripe-country-continue'].onclick();await promise;assert.equal(h.posts().length,1);assert.equal(h.posts()[0].request.body.country,list.at(-1).code);assert.equal(h.qa.redirects.length,1);
}
for(const code of ['US','CA']){
 const h=harness({countries,saved_country:code,default_country:'US'}),{promise}=await h.opening(),controls=h.controls();
 assert.equal(h.qa.modal.querySelector('#ob-stripe-country-select'),null,'saved country is plain text, not a disabled dropdown');assert(h.qa.modal.innerHTML.includes('<p id="ob-stripe-country-saved"><strong>'+countries.find(c=>c.code===code).label+'</strong></p>'));assert.match(h.qa.modal.innerHTML,/Saved to your account\./);assert.match(h.qa.modal.innerHTML,/Stripe separately verifies payment and payout eligibility/);assert.equal(h.posts().length,0,'saved country still requires explicit continuation');
 controls['#ob-stripe-country-select'].value=code==='US'?'CA':'US';controls['#ob-stripe-country-continue'].onclick();await promise;assert.equal(h.posts()[0].request.body.country,code,'DOM tampering cannot replace saved authority');assert.equal(h.qa.redirects.length,1);
}
{
 const row=directCountry('US');row.label='Country <img src=x> & "name"';const h=harness({countries:[row],saved_country:'US'}),{promise}=await h.opening();
 assert.match(h.qa.modal.innerHTML,/Country &lt;img src=x&gt; &amp; &quot;name&quot;/);assert.doesNotMatch(h.qa.modal.innerHTML,/<img/,'saved country labels are escaped');
 h.controls()['#ob-stripe-country-cancel'].onclick();await promise;assert.equal(h.posts().length,0);
}
for(const code of ['US','CA']){
 const row=directCountry(code),h=harness({countries:[row],saved_country:code}),{promise}=await h.opening();
 assert.match(h.controls()['#ob-stripe-country-continue'].textContent,/Accept Ownlybiz fee \+ Stripe costs/);
 assert.equal(h.posts().length,0,'showing direct terms never accepts them automatically');
 h.controls()['#ob-stripe-country-continue'].onclick();await promise;
 assert.equal(h.posts()[0].request.body.country,code);
 assert.equal(h.posts()[0].request.body.direct_fee_version,row.fee_disclosure.international_direct_disclosure.ownlybiz_fee.version,'explicit action binds displayed fee version');
}
{
 const h=harness({countries:[countries[0]],saved_country:'US'}),{promise}=await h.opening();
 assert.equal(h.controls()['#ob-stripe-country-continue'].textContent,'Continue with United States');
 h.controls()['#ob-stripe-country-continue'].onclick();await promise;
 assert.equal(Object.hasOwn(h.posts()[0].request.body,'direct_fee_version'),false,'legacy onboarding has no direct acceptance payload');
}
for(const damage of [row=>{delete row.fee_disclosure;},row=>{row.fee_disclosure.international_direct_disclosure.ownlybiz_fee.version='stale';},row=>{row.fee_disclosure.charging_enabled=false;}]){
 const row=directCountry('US');damage(row);const h=harness({countries:[row],saved_country:'US'}),{promise}=await h.opening();
 assert.equal(h.controls()['#ob-stripe-country-continue'].disabled,true);h.controls()['#ob-stripe-country-continue'].onclick();assert.equal(h.posts().length,0);
 h.controls()['#ob-stripe-country-cancel'].onclick();await promise;
}
{
 const h=harness(),{promise}=await h.opening();h.controls()['#ob-stripe-country-cancel'].onclick();await promise;assert.equal(h.posts().length,0);assert.equal(h.qa.redirects.length,0);assert.deepEqual(h.qa.busy,[true,false]);
}
for(const change of ['credential','owner']){
 const h=harness({countries,saved_country:'US'}),{promise}=await h.opening();if(change==='credential')h.qa.credential='other-token';else h.qa.user={id:'other',role:'expert'};h.controls()['#ob-stripe-country-continue'].onclick();await promise;assert.equal(h.posts().length,0,'changed identity cannot consume previous profile country');assert.equal(h.qa.redirects.length,0);
}
{
 const h=harness({countries,saved_country:'US'});let resolve;h.qa.response=()=>new Promise(r=>resolve=r);const pending=h.context.openConnectorModal('stripe');h.qa.credential='other-token';resolve(h.qa.options);await pending;assert.equal(h.qa.modal,null);assert.equal(h.posts().length,0);
}
{
 const h=harness({countries,saved_country:'US'}),{promise}=await h.opening();await h.context.openConnectorModal('stripe');assert.equal(h.qa.requests.length,1,'repeated setup click cannot issue duplicate options or POST');h.controls()['#ob-stripe-country-cancel'].onclick();await promise;
}
console.log(JSON.stringify({status:'PASS',providerCalls:0,hostedWrites:0,checks:['strict options validation','no inferred US or first-option country','saved country rendered as escaped read-only text','selector retained for missing country','saved unsupported country blocked','explicit US and non-US selections','cancel is read-only','old profile credential cannot create or redirect Connect','duplicate request suppressed']}));
