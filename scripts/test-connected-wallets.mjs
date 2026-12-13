import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {randomUUID} from 'node:crypto';
// Native assets/controllers with an in-memory DOM and Stripe double. No browser,
// tokens, application requests, Stripe requests or financial operations.
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const contextSource=fs.readFileSync(new URL('../assets/stripe-payment-context.js',import.meta.url),'utf8');
const consentSource=fs.readFileSync(new URL('../assets/payment-save-consent.js',import.meta.url),'utf8');
const clientSource=fs.readFileSync(new URL('../assets/stripe-payment-client.js',import.meta.url),'utf8');
function extract(start,end){const a=html.indexOf(start),b=html.indexOf(end,a);assert(a>=0&&b>a,start);return html.slice(a,b);}
const walletStart=html.lastIndexOf('(function(){',html.indexOf('if(window._obClientWalletGoogleApprovalInstalled) return;'));
const walletSource=html.slice(walletStart,html.indexOf('  function providerTarget(){',walletStart))+'})();';
const creditSource=extract('  function creditReaderId(){','  function visibleSessionTargets(){');
const owner={expertId:'expert_one',principal:'client_one',token:'synthetic',amount:10,purchaseContext:'manual'};
function config(host='expert.ownlybiz.com',mode='live'){
 return {payment_method_save_opt_in:true,publishable_key:'pk_'+mode+'_fixture',mode,payment_scope:{version:'ownly-stripe-payment-scope-v1',mode,charge_type:'direct',expert_id:owner.expertId,connected_account_id:'acct_One'},wallet_availability:'available',payment_domain:{version:'connected-wallet-domain-v1',domain:host,stripe_mode:mode,expert_id:owner.expertId,connected_account_id:'acct_One',verified:true,enabled:true,apple_pay_status:'active',google_pay_status:'active'},client_secret:'pi_fixture_secret_fixture',payment_intent_id:'pi_fixture',purchase:{id:'purchase_fixture'}};
}
function node(){return{style:{display:'none'},dataset:{},innerHTML:'',textContent:'',classList:{remove(){}},replaceChildren(){this.innerHTML='';},querySelector(){return null;}};}
function harness({host='expert.ownlybiz.com',protocol='https:',toggles={apple_pay_enabled:true,google_pay_enabled:true},deferred=false,configError=false}={}){
 const nodes=Object.fromEntries(['bov-save-for-future','bfl-save-for-future','ob-credit-save-for-future','bov-wallet-section','bov-wallet-button','bov-card-error','bov-pay-btn','bfl-wallet-section','bfl-wallet-button','bfl-card-error','bfl-card-saved','ob-credit-payment-element','ob-credit-express-wrap','ob-credit-express-element','ob-credit-modal-primary'].map(id=>[id,node()]));
 const h={nodes,elements:[],requests:[],constructors:[],confirms:[],generation:1,principal:owner.principal,expertId:owner.expertId,resolvers:[],finishes:0,holds:0};
 const sandbox={window:null,crypto:{randomUUID},obSessionCheckoutTerms:()=>({validate:()=>true}),obSessionTermsNeedAttention:()=>false,OB_EXPERT_CHECKOUT:{post:(send,body)=>send(body)},bflSavedCardChoice:{},sessionStorage:{getItem(){return '';},setItem(){},removeItem(){}}, location:{protocol,hostname:host,href:protocol+'//'+host+'/'},document:{getElementById:id=>nodes[id]||null,createElement:node},setTimeout(){},clearTimeout(){},localStorage:{setItem(){}},__OB_TEST_HOOKS__:{},OWNLYBIZ_API_URL:'https://synthetic.invalid',_currentExpertId:owner.expertId,selectedChannel:{id:'chat'},toastMsg(){h.finishes++;},obAuthorizeSessionHold:async opts=>{h.holds++;h.holdSetupId=opts.sessionPaymentSetupId;},obCompleteSessionAuthorizationUi(){},fetch:async(url,init={})=>{
  h.requests.push({url,init});
  if(url.endsWith('/api/config')){const response={ok:!configError,json:async()=>({client_payments:toggles})};return deferred?new Promise(resolve=>h.resolvers.push(()=>resolve(response))):response;}
  if(url.includes('/api/payments/config?'))return{ok:true,json:async()=>config(host)};
  if(url.endsWith('/api/payments/methods/setup')){const data={payment_method_save_opt_in:true,mode:'live',payment_scope:config().payment_scope,client_secret:'seti_fixture_secret_fixture',payment_method_revision:2};return{ok:true,json:async()=>data,clone:()=>({json:async()=>data})};}
  if(url.endsWith('/api/payments/methods/default'))return{ok:true,json:async()=>({mode:'live',payment_scope:config().payment_scope})};
  throw new Error('Unexpected synthetic route');
 },OB_CLIENT_CONTEXT:{capture:(kind,extra)=>({...extra,token:'synthetic',principal:h.principal,generation:h.generation}),isCurrent:value=>value.principal===h.principal&&value.generation===h.generation,token:()=> 'synthetic',register(name,callbacks){h.lifecycle=callbacks;}},Stripe:(...args)=>{
  h.constructors.push(args);
  return{elements:options=>({submit:async()=>({}),create:(type,opts)=>{const element={type,options:opts,elementsOptions:options,handlers:{},mount(selector){this.selector=selector;},on(event,handler){this.handlers[event]=handler;},unmount(){this.unmounted=true;},destroy(){this.destroyed=true;}};h.elements.push(element);return element;}}),confirmSetup:async input=>{h.confirms.push(input);return{setupIntent:{id:'seti_fixture',payment_method:'pm_fixture'}};},confirmPayment:async input=>{h.confirms.push(input);return{paymentIntent:{id:'pi_fixture'}};}};
 }};
 sandbox.window=sandbox;vm.createContext(sandbox);vm.runInContext(contextSource,sandbox);vm.runInContext(clientSource,sandbox);vm.runInContext(consentSource,sandbox);h.sandbox=sandbox;h.api=sandbox.OB_STRIPE_PAYMENT_CLIENT;
 h.create=(response=config(host),who=owner)=>h.api.create(sandbox.Stripe,response,who,{allowLegacyPlatform:true});
 h.shared=()=>vm.runInContext(walletSource,sandbox);
 h.tick=async()=>{for(let i=0;i<60;i++)await Promise.resolve();};
 h.mount=(stripe,kind='bov')=>sandbox[kind==='bov'?'_obMountBovWallet':'_obMountBflWallet'](stripe);
 h.credit=async(response=config(host))=>{
  const state={mountSeq:1,amount:10,context:'manual'};sandbox.state=state;
  Object.assign(sandbox,{BASE:'https://synthetic.invalid',expertId:()=>h.expertId,token:()=>owner.token,captureClientCreditOperation:(_kind,extra)=>({...owner,...extra,generation:h.generation}),clientCreditOperationCurrent:context=>sandbox.OB_CLIENT_CONTEXT.isCurrent(context),renderModalSummary(){},setModalError(message){h.error=message;},creditPaymentConfig:async()=>({known:!configError,...toggles}),resetCreditPaymentMount(){},injectBookingCredit(){},renderSessionCreditBar(){},obCreditCloseModal(){},creditApiForClientOperation:async(method,path,body)=>{h.requests.push({path,body});if(path==='/payment-intents')return structuredClone(response);if(path.endsWith('/confirm'))return{balance:10};throw Error('Unexpected credit route');}});
  vm.runInContext(creditSource,sandbox);await sandbox.mountCreditPayment(1);return state;
 };
 return h;
}
let groups=0;
// Exact host/account/mode/expert/version/verified flags, not legacy platform proof.
for(const host of ['expert.ownlybiz.com','example-expert.com'])for(const mode of ['live','test']){
 const h=harness({host}),response=config(host,mode),stripe=h.create(response);
 assert.equal(h.constructors[0][1].stripeAccount,'acct_One');
 assert.deepEqual(JSON.parse(JSON.stringify(h.api.identity(stripe,owner).walletMethods)),{applePay:true,googlePay:true});
 assert.equal(h.api.matchesConfig(stripe,response,owner),true);
 for(const patch of [{domain:'someone-else.com'},{expert_id:'other'},{connected_account_id:'acct_Other'},{stripe_mode:mode==='test'?'live':'test'},{version:'unknown'},{verified:false},{verified:'true'},{enabled:false},{apple_pay_status:'inactive',google_pay_status:'inactive'}]){
  const bad={...response,payment_domain:{...response.payment_domain,...patch}};
  assert.equal(h.api.identity(h.create(bad),owner).walletAvailable,false);
  assert.equal(h.api.matchesConfig(stripe,bad,owner),false,'Changed readiness requires a fresh instance.');
 }
 for(const patch of [{wallet_availability:'unavailable_until_connected_account_domain_verified'},{payment_domain:null},{wallet_availability:undefined}])assert.equal(h.api.identity(h.create({...response,...patch}),owner).walletAvailable,false);
 assert.throws(()=>h.api.identity(stripe,{...owner,principal:'other'}),{code:'stripe_payment_context_invalid'});
 assert.throws(()=>h.api.identity(stripe,{...owner,expertId:'other'}),{code:'stripe_payment_context_invalid'});
}
{const h=harness({protocol:'http:'});assert.equal(h.api.identity(h.create(),owner).walletAvailable,false);}
groups++;
// Shared pay-by-minute and scheduled booking use individual provider flags,
// platform switches and Stripe's device-ready result, with card surfaces untouched.
for(const kind of ['bov','bfl']){
 const h=harness();h.shared();const response=config();response.payment_domain.google_pay_status='inactive';
 h.mount(h.create(response),kind);await h.tick();const express=h.elements[0];
 assert.equal(express.elementsOptions.mode,'setup');
 assert.deepEqual(Array.from(express.elementsOptions.allowedPaymentMethodTypes),['card'],'Direct deferred Elements must allow card wallets without inheriting a card-only default configuration.');
 assert.equal(express.options.paymentMethods.applePay,'always');assert.equal(express.options.paymentMethods.googlePay,'never');
 express.handlers.ready({availablePaymentMethods:{googlePay:true}});assert.equal(h.nodes[kind+'-wallet-section'].style.display,'none');
 express.handlers.ready({availablePaymentMethods:{applePay:true}});assert.equal(h.nodes[kind+'-wallet-section'].style.display,'block');
 express.handlers.loaderror({});assert.equal(h.nodes[kind+'-wallet-section'].style.display,'none');
 assert.equal(h.requests.length,1);assert.equal(h.confirms.length,0);
}
for(const opts of [{toggles:{apple_pay_enabled:false,google_pay_enabled:false}},{configError:true}]){
 const h=harness(opts);h.shared();h.mount(h.create());await h.tick();assert.equal(h.elements.length,0);
}
groups++;
// A refresh that changes readiness replaces existing Elements; principal/expert
// changes fence both pending config callbacks and old confirmation callbacks.
{
 const h=harness();h.shared();const first=h.create();h.mount(first);await h.tick();const old=h.elements[0];
 const next=config();next.payment_domain.apple_pay_status='inactive';const second=h.create(next);
 h.mount(second);await h.tick();assert.equal(old.destroyed,true);assert.equal(h.elements.length,2);assert.equal(h.elements[1].options.paymentMethods.applePay,'never');
 h.principal='client_two';h.generation++;
 h.elements[1].handlers.confirm({paymentFailed(){}});await h.tick();assert.equal(h.confirms.length,0);assert.equal(h.requests.length,1);
 h.lifecycle.teardown();assert.equal(h.elements[1].destroyed,true);
}
{
 const h=harness({deferred:true});h.shared();h.mount(h.create());await h.tick();h.principal='client_two';h.generation++;h.resolvers[0]();await h.tick();assert.equal(h.elements.length,0);
}
groups++;
// Native direct setup confirmation stays merchant-scoped all the way through
// saving the default method and the existing minute/booking success paths.
for(const kind of ['bov','bfl'])for(const saveForFuture of [false,true]){
 const h=harness();h.shared();h.mount(h.create(),kind);await h.tick();const express=h.elements[0];
 h.nodes[kind+'-save-for-future'].checked=saveForFuture;
 express.handlers.click({expressPaymentType:'apple_pay',resolve(){}});
 express.handlers.confirm({paymentFailed(){throw Error('Unexpected failed synthetic confirmation');}});await h.tick();
 assert.equal(h.confirms.length,1);assert.equal(h.confirms[0].clientSecret,'seti_fixture_secret_fixture');
 const writes=h.requests.filter(r=>r.init.method==='POST');assert.equal(writes.length,saveForFuture?2:1);
 const setup=JSON.parse(writes[0].init.body);assert.equal(setup.save_for_future,saveForFuture);
 for(const request of writes)assert.equal(JSON.parse(request.init.body).payment_scope.connected_account_id,'acct_One');
 if(saveForFuture)assert.equal(JSON.parse(writes[1].init.body).setup_intent_id,'seti_fixture');
 assert.equal(h.holds,kind==='bov'?1:0);
 assert.equal(kind==='bfl'?h.sandbox.bflSavedCardChoice.preparedSetupId:h.holdSetupId,'seti_fixture');
}
groups++;
// Prepaid mounts card + eligible wallet on the same connected instance. Its
// confirmation reuses the exact intent/owner/scope and rejects stale owners.
for(const stale of [false,true])for(const saveForFuture of [true,false]){
 const h=harness();h.nodes['ob-credit-save-for-future'].checked=saveForFuture;const response=config();response.payment_domain.apple_pay_status='inactive';const state=await h.credit(response);
 assert.equal(h.requests.find(r=>r.path==='/payment-intents').body.save_for_future,saveForFuture);
 const express=h.elements.find(e=>e.type==='expressCheckout');assert(express);assert(h.elements.some(e=>e.type==='card'));
 assert.equal(express.elementsOptions.clientSecret,response.client_secret);
 assert.equal(Object.hasOwn(express.elementsOptions,'allowedPaymentMethodTypes'),false,'Prepaid uses its existing card PaymentIntent.');
 assert.equal(express.options.paymentMethods.applePay,'never');assert.equal(express.options.paymentMethods.googlePay,'always');
 express.handlers.ready({availablePaymentMethods:{applePay:true}});assert.equal(h.nodes['ob-credit-express-wrap'].style.display,'none');
 express.handlers.ready({availablePaymentMethods:{googlePay:true}});assert.equal(h.nodes['ob-credit-express-wrap'].style.display,'block');
 if(stale){h.principal='other';h.generation++;}
 express.handlers.confirm({paymentFailed(){}});await h.tick();assert.equal(h.confirms.length,stale?0:1);
 const creditWrites=h.requests.filter(r=>r.path);assert.equal(creditWrites.length,stale?1:2);if(!stale)assert.equal(creditWrites[1].body.payment_scope.connected_account_id,'acct_One');
 assert.equal(state.stripe===undefined,false);
}
for(const opts of [{configError:true},{toggles:{apple_pay_enabled:false,google_pay_enabled:false}}]){
 const h=harness(opts);await h.credit();assert(h.elements.some(e=>e.type==='card'));assert(!h.elements.some(e=>e.type==='expressCheckout'));
}
{const h=harness();const response=config();response.payment_domain.domain='other.example';await h.credit(response);assert(h.elements.some(e=>e.type==='card'));assert(!h.elements.some(e=>e.type==='expressCheckout'));}
groups++;
// Legacy destination / explicitly permitted old platform setup retain wallets
// without requiring a connected-domain payload or stripeAccount constructor.
for(const destination of [false,true]){
 const h=harness(),response={publishable_key:'pk_live_fixture',mode:'live'};if(destination)response.payment_scope={...config().payment_scope,charge_type:'destination'};
 h.shared();const stripe=h.create(response);assert.equal(h.constructors[0].length,1);h.mount(stripe);await h.tick();assert.equal(h.elements.length,1);
 assert.equal(Object.hasOwn(h.elements[0].elementsOptions,'allowedPaymentMethodTypes'),false,'Legacy deferred Elements settings remain unchanged.');
 h.elements[0].handlers.ready({availablePaymentMethods:{applePay:true}});assert.equal(h.nodes['bov-wallet-section'].style.display,'block');
}
groups++;
console.log(JSON.stringify({status:'PASS',groups,providerCalls:0,browser:false,scope:'Verified connected-account wallets: hostname/mode/expert/account isolation, per-method readiness, native BOV/BFL/prepaid mounts, refresh/owner fencing, scoped confirmations, legacy preservation'}));
