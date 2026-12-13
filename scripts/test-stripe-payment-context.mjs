import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),api=require('../assets/stripe-payment-context.js');
let checks=0;function check(value,message){assert(value,message);checks++;}
function rejects(fn){assert.throws(fn,{code:'stripe_payment_context_invalid'});checks++;}
const scope={version:'ownly-stripe-payment-scope-v1',mode:'test',charge_type:'direct',expert_id:'expert_one',connected_account_id:'acct_TestOne'};
const expected={expertId:'expert_one',mode:'test'};
const response={payment_scope:scope,publishable_key:'pk_test_syntheticFixture',client_secret:'not-returned-by-helper'};
const frozen=Object.freeze({...response,payment_scope:Object.freeze({...scope})});
const config=api.clientConfig(frozen,expected);
check(config.publishableKey===response.publishable_key);check(config.options.stripeAccount===scope.connected_account_id);
check(Object.isFrozen(config)&&Object.isFrozen(config.options)&&Object.isFrozen(config.paymentScope));
check(!('client_secret' in config));check(JSON.stringify(frozen)===JSON.stringify(response));
for(const mode of ['test','live'])for(const charge_type of ['direct','destination']){
  const data={payment_scope:{...scope,mode,charge_type},publishable_key:'pk_'+mode+'_fixture'};
  const result=api.clientConfig(data,{...expected,mode});
  check(result.paymentScope.mode===mode);check(result.paymentScope.charge_type===charge_type);
  check(charge_type==='direct'?result.options.stripeAccount===scope.connected_account_id:Object.keys(result.options).length===0);
}
for(const patch of [{version:'unknown'},{mode:'TEST'},{mode:'live'},{charge_type:'separate'},{expert_id:'expert_two'},{expert_id:''},{connected_account_id:'acct_'},{connected_account_id:'acct_bad/route'},{connected_account_id:null},{extra:'field'}])rejects(()=>api.clientConfig({...response,payment_scope:{...scope,...patch}},expected));
for(const key of Object.keys(scope)){const value={...scope};delete value[key];rejects(()=>api.validateScope(value,expected));}
for(const value of [null,undefined,{},[],JSON.stringify(scope)])rejects(()=>api.validateScope(value,expected));
for(const value of [null,undefined,{}, {mode:'test'},{expertId:'expert_one'},{expertId:'expert_one',mode:'live'},{...expected,connectedAccountId:'acct_Other'}])rejects(()=>api.clientConfig(response,value));
for(const key of [null,undefined,'','sk_test_secret','pk_live_fixture','pk_test_<script>','pk_test_fixture?route=other'])rejects(()=>api.clientConfig({...response,publishable_key:key},expected));
for(const value of [null,{}, {publishable_key:response.publishable_key},{payment_scope:scope}])rejects(()=>api.clientConfig(value,expected));
check(api.sameScope(scope,{...scope},expected));
for(const patch of [{mode:'live'},{charge_type:'destination'},{expert_id:'expert_two'},{connected_account_id:'acct_TestTwo'},{version:'unknown'}])check(!api.sameScope(scope,{...scope,...patch},expected));
check(!api.sameScope(undefined,undefined,expected),'Two missing scopes cannot match');
const key=api.cacheKey(response,expected,'client_one');
check(key!==api.cacheKey(response,expected,'client_two'),'A different client cannot reuse Elements/payment-method caches');
check(key!==api.cacheKey({...response,publishable_key:'pk_test_rotated'},expected,'client_one'));
check(key!==api.cacheKey({...response,payment_scope:{...scope,charge_type:'destination'}},expected,'client_one'));
check(key!==api.cacheKey({...response,payment_scope:{...scope,connected_account_id:'acct_TestTwo'}},expected,'client_one'));
check(key!==api.cacheKey({...response,payment_scope:{...scope,expert_id:'expert_two'}},{...expected,expertId:'expert_two'},'client_one'));
check(key!==api.cacheKey({publishable_key:'pk_live_fixture',payment_scope:{...scope,mode:'live'}},{...expected,mode:'live'},'client_one'));
for(const principal of [null,undefined,'','Bearer secret','client@example.com'])rejects(()=>api.cacheKey(response,expected,principal));
const source=fs.readFileSync(new URL('../assets/stripe-payment-context.js',import.meta.url),'utf8');
const sandbox={window:{},fetch(){throw Error('No network');},Stripe(){throw Error('No Stripe construction');}};
vm.runInNewContext(source,sandbox);check(!!sandbox.window.OB_STRIPE_PAYMENT_CONTEXT);
check(sandbox.window.OB_STRIPE_PAYMENT_CONTEXT.cacheKey(response,expected,'client_one')===key);
check(fs.readFileSync(new URL('../index.html',import.meta.url),'utf8').includes('/assets/stripe-payment-context.js'),'Shared scope validation is loaded before runtime call sites');
console.log(JSON.stringify({status:'PASS',checks,scope:'Pure server-owned Stripe account context; no Stripe instances, network, payment, runtime wiring or provider mutations.'}));
