import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),adapter=require('../assets/stripe-payment-client.js');
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
let checks=0;function check(value,message){assert(value,message);checks++;}
function slice(start,end){const a=html.indexOf(start),b=html.indexOf(end,a+start.length);assert(a>=0&&b>a,start);return html.slice(a,b);}
const scope={version:'ownly-stripe-payment-scope-v1',mode:'test',charge_type:'direct',expert_id:'expert_one',connected_account_id:'acct_One'};
const intent={mode:'test',publishable_key:'pk_test_fixture',payment_scope:scope,stripe_account:'acct_One',client_secret:'pi_fixture_secret_fixture',payment_intent_id:'pi_fixture',purchase:{id:'purchase_fixture'}};
// Run the actual prepaid payment mount, card confirmation and completion code
// with an in-memory Stripe/DOM double. No browser, server or provider requests.
function creditHarness(){
 let active=true,confirmCalls=0,finishes=0;
 const calls=[],errors=[],nodes=Object.fromEntries(['ob-credit-payment-element','ob-credit-express-wrap','ob-credit-modal-primary'].map(id=>[id,{style:{},classList:{remove(){}},innerHTML:'',textContent:''}]));
 const state={mountSeq:1,amount:10,context:'manual'};
 const owner={expertId:'expert_one',principal:'fixture_client',token:'fixture',amount:10,purchaseContext:'manual'};
 const sandbox={window:null,state,document:{getElementById:id=>nodes[id]||null},expertId:()=>owner.expertId,token:()=>owner.token,OB_CLIENT_CONTEXT:{},OB_STRIPE_PAYMENT_CLIENT:adapter,captureClientCreditOperation:()=>owner,clientCreditOperationCurrent:()=>active,renderModalSummary(){},setModalError:value=>errors.push(value),creditPaymentConfig:async()=>({known:true}),resetCreditPaymentMount(){},setTimeout(){},toastMsg(){finishes++;},injectBookingCredit(){},renderSessionCreditBar(){},obCreditCloseModal(){},creditApiForClientOperation:async(method,path,body)=>{calls.push({method,path,body});return path==='/payment-intents'?structuredClone(intent):{balance:10};},Stripe:(key,options)=>({key,options,elements:()=>({create:type=>({mount(){},on(){},type})}),confirmCardPayment:async()=>{confirmCalls++;return{paymentIntent:{id:'pi_fixture'}};}})};
 sandbox.window=sandbox;vm.createContext(sandbox);vm.runInContext(slice('  function creditPaymentContextCurrent(context,seq){','  function visibleSessionTargets(){'),sandbox);
 return{sandbox,state,owner,calls,errors,nodes,async mount(){await sandbox.mountCreditPayment(1);},deactivate(){active=false;},get confirms(){return confirmCalls;},get finishes(){return finishes;}};
}
{
 const h=creditHarness();await h.mount();check(h.state.stripe.options.stripeAccount==='acct_One');check(h.state.paymentMounted);check(h.nodes['ob-credit-express-wrap'].style.display==='none','Direct wallet cannot mount from platform domain configuration.');check(h.nodes['ob-credit-payment-element'].innerHTML.includes('Card details are handled securely by Stripe for this expert.'));
 await h.sandbox.obCreditContinuePayment();check(h.confirms===1);check(h.finishes===1);assert.deepEqual(h.calls[1].body,{payment_intent_id:'pi_fixture',expert_id:'expert_one',payment_scope:scope});checks++;
}
for(const mutate of [h=>{h.state.intent.payment_scope.connected_account_id='acct_Two';},h=>{h.state.intent.payment_scope.expert_id='expert_two';},h=>{delete h.state.intent.payment_scope;},h=>{h.owner.principal='other_client';}]){
 const h=creditHarness();await h.mount();mutate(h);await h.sandbox.obCreditContinuePayment();check(h.confirms===0);check(h.calls.length===1);check(h.finishes===0);check(h.errors.some(value=>/payment account changed/.test(value)));
}
{
 const h=creditHarness();await h.mount();h.deactivate();await h.sandbox.obCreditContinuePayment();check(h.confirms===0);check(h.calls.length===1);check(h.finishes===0);
}
// Execute both group checkout handlers. The expert is captured from the loaded
// room, never copied from the payment response being validated.
for(const action of ['obGroupRegisterForRoom','obGroupPayRegistration']){
 for(const outcome of ['direct','legacy','wrong-expert','wrong-mode','missing-scope','unsafe-url','changed-owner']){
  const response={checkout_url:'https://checkout.stripe.com/c/pay/fixture',payment_scope:structuredClone(scope),stripe_mode:'test'};
  if(outcome==='legacy')delete response.payment_scope;
  if(outcome==='wrong-expert')response.payment_scope.expert_id='expert_two';
  if(outcome==='wrong-mode')response.stripe_mode='live';
  if(outcome==='missing-scope'){delete response.payment_scope;response.charge_type='direct';}
  if(outcome==='unsafe-url')response.checkout_url='https://evil.test/';
  const errors=[],sandbox={window:null,location:{href:''},OB_STRIPE_PAYMENT_CLIENT:adapter,OWNLYBIZ_IS_STAGING:true,capturePublicContext:()=>({expertId:'expert_one'}),publicContextCurrent:()=>outcome!=='changed-owner',api:async()=>response,toast:message=>errors.push(message),obGroupRefreshPublicRoom(){}};sandbox.window=sandbox;
  vm.runInNewContext(slice('  window.obGroupRegisterForRoom = function(roomId){','  window.obGroupRefreshPublicRoom = function(roomId,options){'),sandbox);
  await sandbox[action]('fixture-id');check(['direct','legacy'].includes(outcome)?sandbox.location.href===response.checkout_url:sandbox.location.href==='');
  check(['direct','legacy','changed-owner'].includes(outcome)?errors.length===0:errors.length===1);
 }
}
// Actual written-answer submission retains its expert, bucket and principal
// through auth, and rejects another merchant's checkout before navigation.
for(const outcome of ['direct','legacy','wrong-expert','wrong-mode','missing-scope','unsafe-url','changed-expert']){
 const response={checkout_url:'https://checkout.stripe.com/c/pay/fixture',payment_scope:structuredClone(scope),stripe_mode:'test',request:{id:'request_fixture'}};
 if(outcome==='legacy')delete response.payment_scope;
 if(outcome==='wrong-expert')response.payment_scope.expert_id='expert_two';
 if(outcome==='wrong-mode')response.payment_scope.mode='live';
 if(outcome==='missing-scope'){delete response.payment_scope;response.charge_type='direct';}
 if(outcome==='unsafe-url')response.checkout_url='https://evil.test/';
 const state={publicSlug:'expert-slug',publicConfig:{expert:{id:'expert_one'}}},errors=[],stored=[],bucket={getAttribute:()=> 'bucket_one'},button={};
 const sandbox={window:null,state,location:{href:''},OB_STRIPE_PAYMENT_CLIENT:adapter,OWNLYBIZ_IS_STAGING:true,document:{getElementById:id=>id==='ob-od-submit'?button:id==='ob-od-consent'?{checked:true}:null,querySelector:()=>bucket},setPublicStatus:(kind,message)=>{if(kind==='error')errors.push(message);},collectPublicFields:()=>({missing:[],values:{question:'Synthetic question'}}),expertSlug:()=>state.publicSlug,ensureClientAuth:()=>Promise.resolve({context:{token:'fixture'}}),onDemandOwnerCurrent:()=>true,api:async()=>{if(outcome==='changed-expert')state.publicConfig.expert.id='expert_two';return response;},localStorage:{setItem(...args){stored.push(args);}},toastMsg(){}};sandbox.window=sandbox;
 vm.runInNewContext(slice('  window.obOdSubmitPublic = function(){','  function renderClientStatus(request){'),sandbox);sandbox.obOdSubmitPublic();for(let i=0;i<12;i++)await Promise.resolve();
 check(['direct','legacy'].includes(outcome)?sandbox.location.href===response.checkout_url:sandbox.location.href==='');
 check(['direct','legacy','changed-expert'].includes(outcome)?errors.length===0:errors.length===1);
 check(stored.length===(['direct','legacy'].includes(outcome)?1:0),'Rejected checkout response cannot persist a pending reading request.');
}
// Package checkout uses the same guard after its existing immutable intent and
// principal checks. It cannot choose the expert from an unverified response.
const packages=fs.readFileSync(new URL('../assets/session-packages-client.js',import.meta.url),'utf8');
check(packages.includes('hostedCheckoutUrl(data,{expertId:intent.expertId,mode:paymentMode()}'));
check(!/location\.href\s*=\s*d\.checkout_url/.test(html));
console.log(JSON.stringify({status:'PASS',checks,scope:'Native prepaid mount/card/confirm and group/written checkout guards',providerCalls:0,browser:false}));
