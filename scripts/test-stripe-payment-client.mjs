import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),api=require('../assets/stripe-payment-client.js'),context=require('../assets/stripe-payment-context.js');
let checks=0;const check=(v,m)=>{assert(v,m);checks++;},reject=fn=>{assert.throws(fn,{code:'stripe_payment_context_invalid'});checks++;};
const owner={expertId:'expert_one',principal:'["client_one","client",""]'};
const scope={version:'ownly-stripe-payment-scope-v1',mode:'test',charge_type:'direct',expert_id:owner.expertId,connected_account_id:'acct_One'};
const response={publishable_key:'pk_test_synthetic',mode:'test',payment_scope:scope};
const calls=[],factory=(...args)=>{calls.push(args);return {elements(){},confirmCardSetup(){}};};
const client=api.create(factory,response,owner);
check(calls.length===1&&calls[0][1].stripeAccount==='acct_One');
check(api.matchesConfig(client,response,owner));
check(api.identity(client,owner).walletAvailable===false,'Connected-account wallets remain unavailable until a verified domain contract is implemented.');
for(const alt of [{...owner,expertId:'expert_two'},{...owner,principal:'["client_two","client",""]'},{...owner,mode:'live'}]){
 check(!api.matchesConfig(client,response,alt));reject(()=>api.requestBody(client,alt));reject(()=>api.assertResponse(client,response,alt));
}
for(const other of [{...response,publishable_key:'pk_test_rotated'},{...response,payment_scope:{...scope,connected_account_id:'acct_Two'}},{...response,payment_scope:{...scope,charge_type:'destination'}},{...response,publishable_key:'pk_live_other',mode:'live',payment_scope:{...scope,mode:'live'}}]){
 check(!api.matchesConfig(client,other,owner));reject(()=>api.assertResponse(client,other,owner));
}
const body=api.requestBody(client,owner,{expert_id:'attacker',payment_scope:{charge_type:'destination'},sample:'preserved'});
assert.deepEqual(body,{expert_id:owner.expertId,payment_scope:scope,sample:'preserved'});checks++;
check(Object.isFrozen(body.payment_scope));api.assertResponse(client,{client_secret:'synthetic',mode:'test',payment_scope:{...scope}},owner);checks++;
for(const data of [{},{mode:'live'},{mode:'test',payment_scope:null},{mode:'test',payment_scope:{...scope,expert_id:'expert_two'}}])reject(()=>api.assertResponse(client,data,owner));
const legacy={publishable_key:'pk_test_synthetic',mode:'test'};
reject(()=>api.create(factory,legacy,owner));
const platform=api.create(factory,legacy,owner,{allowLegacyPlatform:true});check(calls.at(-1).length===1,'Explicit legacy remains the platform constructor.');
assert.deepEqual(api.requestBody(platform,owner),{expert_id:owner.expertId});checks++;
api.assertResponse(platform,{mode:'test',client_secret:'synthetic'},owner);checks++;
for(const marker of [{charge_type:'direct'},{stripe_account:'acct_One'},{payment_fee_policy_json:JSON.stringify({schema:'ownly-international-direct-payment-v1'})},{purchase:{payment_fee_policy_json:{charge_type:'direct'}}},{payment_scope:undefined},{payment_scope:null}]){
 reject(()=>api.create(factory,{...legacy,...marker},owner,{allowLegacyPlatform:true}));
 reject(()=>api.assertResponse(platform,marker,owner));
}
const destination=api.create(factory,{...response,payment_scope:{...scope,charge_type:'destination'}},owner);
check(calls.at(-1).length===1);check(!api.matchesConfig(destination,legacy,owner,{allowLegacyPlatform:true}),'Explicit destination cannot become an unscoped legacy instance.');
check(api.scopeForResponse(legacy,owner.expertId)===null);assert.deepEqual(api.scopeForResponse(response,owner.expertId),scope);checks++;
reject(()=>api.scopeForResponse({charge_type:'direct'},owner.expertId));
reject(()=>api.scopeForResponse(response,'other'));
const checkout={checkout_url:'https://checkout.stripe.com/c/pay/synthetic',mode:'test',payment_scope:scope};
check(api.hostedCheckoutUrl(checkout,{expertId:owner.expertId,mode:'test'})===checkout.checkout_url);
check(api.hostedCheckoutUrl({checkout_url:checkout.checkout_url,stripe_mode:'test'},{expertId:owner.expertId,mode:'test'},{allowLegacyPlatform:true})===checkout.checkout_url);
for(const patch of [{mode:'live'},{stripe_mode:'live'},{payment_scope:{...scope,expert_id:'other'}},{payment_scope:{...scope,mode:'live'}},{payment_scope:null},{checkout_url:'https://checkout.stripe.com.evil.test/pay'},{checkout_url:'http://checkout.stripe.com/pay'},{checkout_url:'https://user@checkout.stripe.com/pay'},{checkout_url:'https://checkout.stripe.com:444/pay'},{checkout_url:'javascript:alert(1)'}])reject(()=>api.hostedCheckoutUrl({...checkout,...patch},{expertId:owner.expertId,mode:'test'}));
reject(()=>api.hostedCheckoutUrl({checkout_url:checkout.checkout_url,charge_type:'direct'},{expertId:owner.expertId,mode:'test'},{allowLegacyPlatform:true}));
for(const expected of [{expertId:'',mode:'test'},{expertId:owner.expertId,mode:''},{expertId:'other',mode:'test'}])reject(()=>api.hostedCheckoutUrl(checkout,expected));
// Execute the real default-method request boundary. All requests are synthetic.
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8'),start=html.indexOf('  window._obSaveDefaultPaymentMethod = async function('),end=html.indexOf('  async function createSetupIntent(',start);
check(start>0&&end>start);
const requests=[],sandbox={window:{OB_STRIPE_PAYMENT_CLIENT:api,OB_STRIPE_PAYMENT_CONTEXT:context},apiBase:()=>'/synthetic',token:value=>value,currentExpertId:()=>owner.expertId,fetch:async(url,options)=>{requests.push({url,body:JSON.parse(options.body)});return {ok:true,json:async()=>({mode:'test',payment_scope:scope})};}};
vm.runInNewContext(html.slice(start,end),sandbox);
await sandbox.window._obSaveDefaultPaymentMethod('pm_test','not-a-real-token',{save_for_future:true,setup_intent_id:'seti_fixture',expert_id:owner.expertId,stripe_mode:'test',payment_scope:scope,payment_method_revision:0});
assert.deepEqual(requests[0].body,{save_for_future:true,setup_intent_id:'seti_fixture',payment_method:'pm_test',expert_id:owner.expertId,stripe_mode:'test',payment_scope:scope,payment_method_revision:0});checks++;
for(const revision of [undefined,-1,0.5,'1']){await assert.rejects(()=>sandbox.window._obSaveDefaultPaymentMethod('pm_test','not-a-real-token',{save_for_future:true,setup_intent_id:'seti_fixture',expert_id:owner.expertId,stripe_mode:'test',payment_scope:scope,payment_method_revision:revision}));checks++;}
await assert.rejects(()=>sandbox.window._obSaveDefaultPaymentMethod('pm_test','not-a-real-token',{save_for_future:true,setup_intent_id:'seti_fixture',expert_id:'other',stripe_mode:'test',payment_scope:scope}));checks++;check(requests.length===1);
const intent={id:'seti_once',payment_method:'pm_once'},setup={mode:'test',payment_scope:scope,payment_method_revision:1};
for(const choice of [undefined,false,'true']){
  assert.equal(await sandbox.window.obCompletePaymentMethodSetup(intent,setup,owner,choice),'seti_once');
  assert.equal(requests.length,1);checks+=2;
}
await sandbox.window.obCompletePaymentMethodSetup(intent,setup,{...owner,token:'fixture'},true);
assert.equal(requests[1].body.setup_intent_id,intent.id);checks++;
check(!html.includes('window.Stripe('),'All application-owned Stripe constructors use explicit instance context, not global account defaults.');
check(html.includes('matchesConfig(window._bovStripe,config,stripeOwner'),'Live card reuse checks owner and full provider configuration.');
check(!html.includes('if (cachedKey) return installCard'),'A publishable-key-only cache cannot hide account scope changes.');
check(html.includes('existing.stripe===stripe'),'Wallet Elements are not reused across Stripe instance scopes.');
for(const marker of ['requestBody(_bflStripe,operation,{save_for_future:','requestBody(stripe,stripeOwner,{save_for_future:','requestBody(stripe,owner,{save_for_future:','assertResponse(_bflStripe,d,operation)','assertResponse(stripe,setup,stripeOwner)'])check(html.includes(marker),marker);
// Execute actual legacy card mount with real account adapter and synthetic DOM.
const boundary=html.slice(html.indexOf('// ===== LEGACY BOOKING CARD OWNERSHIP BOUNDARY ====='),html.indexOf('// ===== END LEGACY BOOKING CARD OWNERSHIP BOUNDARY ====='));
let principal=owner.principal,constructed=0,destroyed=0;
const overlay={style:{display:'flex'}},cardMount={innerHTML:''};
const native={window:null,document:{getElementById:id=>id==='booking-overlay'?overlay:id==='bov-card-element'?cardMount:null},OB_STRIPE_PAYMENT_CLIENT:api,_currentExpert:{user_id:owner.expertId},selectedChannel:{id:'chat'},OB_CLIENT_CONTEXT:{capture:(name,extras)=>({...extras,scope:name,token:'synthetic',role:'client',principal}),isCurrent:value=>value.principal===principal},Stripe:(...args)=>{constructed++;return {args,elements:()=>({create:()=>({mount(){},destroy(){destroyed++;}})})};}};
native.window=native;vm.createContext(native);vm.runInContext(boundary,native);
const firstOwner=native.obCaptureLegacyBookingCardOwner(owner.expertId,'chat');
await native.obMountLegacyBookingCard(firstOwner,response);check(constructed===1);check(native._bovStripe.args[1].stripeAccount==='acct_One');
principal='["client_two","client",""]';await native.obMountLegacyBookingCard(firstOwner,response);check(constructed===1,'A queued prior-client config cannot construct or replace the next client card.');
const nextOwner=native.obCaptureLegacyBookingCardOwner(owner.expertId,'chat');await native.obMountLegacyBookingCard(nextOwner,{...response,payment_scope:{...scope,connected_account_id:'acct_Two'}});check(constructed===2);check(destroyed===1,'Replacing a previous context destroys its old card.');check(native._bovStripe.args[1].stripeAccount==='acct_Two');
await assert.rejects(()=>native.obMountLegacyBookingCard(nextOwner,{...response,payment_scope:{...scope,expert_id:'different'}}),{code:'stripe_payment_context_invalid'});checks++;check(constructed===2);
console.log(JSON.stringify({status:'PASS',checks,providerCalls:0,browser:false,scope:'Per-client/expert/mode/account Stripe ownership and native request boundary.'}));
