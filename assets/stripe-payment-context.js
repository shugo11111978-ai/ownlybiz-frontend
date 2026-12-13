/* Pure Stripe.js account-context boundary. Callers still own authentication,
 * request lifetimes and Elements teardown. No Stripe instance, payment, stored
 * credential or country eligibility is created by this module. */
(function(root,factory){
  var api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.OB_STRIPE_PAYMENT_CONTEXT=api;
})(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  var KEYS=['version','mode','charge_type','expert_id','connected_account_id'];
  var EXPERT=/^[A-Za-z0-9_-]{1,200}$/;
  function invalid(){var error=new Error('The payment account could not be confirmed. Reload secure payment setup before continuing.');error.code='stripe_payment_context_invalid';return error;}
  function validateScope(value,expected){
    if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==KEYS.length
      ||KEYS.some(function(key){return !Object.prototype.hasOwnProperty.call(value,key);})
      ||value.version!=='ownly-stripe-payment-scope-v1'||!['test','live'].includes(value.mode)
      ||!['direct','destination'].includes(value.charge_type)||typeof value.expert_id!=='string'||!EXPERT.test(value.expert_id)
      ||typeof value.connected_account_id!=='string'||!/^acct_[A-Za-z0-9]+$/.test(value.connected_account_id)
      ||!expected||typeof expected.expertId!=='string'||!EXPERT.test(expected.expertId)
      ||!['test','live'].includes(expected.mode)||value.expert_id!==expected.expertId||value.mode!==expected.mode
      ||(expected.connectedAccountId!==undefined&&value.connected_account_id!==expected.connectedAccountId))throw invalid();
    return Object.freeze(Object.fromEntries(KEYS.map(function(key){return [key,value[key]];})));
  }
  function clientConfig(response,expected){
    if(!response||typeof response!=='object'||Array.isArray(response)
      ||!Object.prototype.hasOwnProperty.call(response,'payment_scope')
      ||!Object.prototype.hasOwnProperty.call(response,'publishable_key'))throw invalid();
    var scope=validateScope(response.payment_scope,expected),key=response.publishable_key;
    if(typeof key!=='string'||!new RegExp('^pk_'+scope.mode+'_[A-Za-z0-9]+$').test(key))throw invalid();
    return Object.freeze({publishableKey:key,paymentScope:scope,
      options:Object.freeze(scope.charge_type==='direct'?{stripeAccount:scope.connected_account_id}:{})});
  }
  function sameScope(left,right,expected){
    try{var a=validateScope(left,expected),b=validateScope(right,expected);return KEYS.every(function(key){return a[key]===b[key];});}
    catch(_){return false;}
  }
  function cacheKey(response,expected,principal){
    // Principal is the authenticated account identifier, never its bearer token.
    if(typeof principal!=='string'||!EXPERT.test(principal))throw invalid();
    var config=clientConfig(response,expected),scope=config.paymentScope;
    return JSON.stringify([principal,config.publishableKey,scope.version,scope.mode,scope.charge_type,scope.expert_id,scope.connected_account_id]);
  }
  return Object.freeze({validateScope:validateScope,clientConfig:clientConfig,sameScope:sameScope,cacheKey:cacheKey});
});
