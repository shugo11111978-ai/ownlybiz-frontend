/* Per-instance Stripe account ownership. Only explicit call sites may retain the
 * legacy platform flow; a direct-charge marker can never use that fallback. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./stripe-payment-context.js'));
  else root.OB_STRIPE_PAYMENT_CLIENT=factory(root.OB_STRIPE_PAYMENT_CONTEXT);
})(typeof window!=='undefined'?window:globalThis,function(context){
  'use strict';
  var instances=new WeakMap();
  function invalid(){var error=new Error('The payment account changed or could not be confirmed. Reopen the secure payment form and try again.');error.code='stripe_payment_context_invalid';return error;}
  function directMarker(data){
    if(!data||typeof data!=='object')return false;
    if(data.charge_type==='direct'||data.route&&data.route.charge_type==='direct'||data.stripe_account||data.connected_account_id||/^ownly-international-direct/.test(String(data.schema||data.version||''))||data.model==='processor_actual_plus_ownlybiz')return true;
    return ['payment_fee_policy','payment_fee_policy_json','international_direct_payment','purchase'].some(function(key){
      var value=data[key];if(typeof value==='string'){try{value=JSON.parse(value);}catch(_){return /ownly-international-direct|processor_actual_plus_ownlybiz/.test(value);}}
      return value&&typeof value==='object'&&(/^ownly-international-direct/.test(String(value.schema||value.version||''))||value.charge_type==='direct'||value.model==='processor_actual_plus_ownlybiz'||(key==='purchase'&&directMarker(value)));
    });
  }
  function ownerValid(owner){return owner&&typeof owner.expertId==='string'&&/^[A-Za-z0-9_-]{1,200}$/.test(owner.expertId)&&typeof owner.principal==='string'&&owner.principal.length>0&&owner.principal.length<=2048&&!/[\r\n]/.test(owner.principal);}
  function walletMethods(data,scope){
    if(!scope||scope.charge_type!=='direct')return Object.freeze({applePay:true,googlePay:true});
    var domain=data.payment_domain,location=typeof window!=='undefined'&&window.location;
    var verified=!!(domain&&typeof domain==='object'&&!Array.isArray(domain)&&location&&location.protocol==='https:'&&typeof location.hostname==='string'&&location.hostname&&
      data.wallet_availability==='available'&&domain.version==='connected-wallet-domain-v1'&&domain.verified===true&&domain.enabled===true&&
      domain.domain===location.hostname.toLowerCase()&&domain.stripe_mode===scope.mode&&
      domain.expert_id===scope.expert_id&&domain.connected_account_id===scope.connected_account_id);
    return Object.freeze({applePay:verified&&domain.apple_pay_status==='active',googlePay:verified&&domain.google_pay_status==='active'});
  }
  function config(data,owner,options){
    if(!ownerValid(owner)||!data||typeof data!=='object')throw invalid();
    var key=data.publishable_key,match=typeof key==='string'&&/^pk_(test|live)_[A-Za-z0-9]+$/.exec(key);
    if(!match||(data.mode&&data.mode!==match[1])||(owner.mode&&owner.mode!==match[1]))throw invalid();
    var scope=null,stripeOptions={};
    if(Object.prototype.hasOwnProperty.call(data,'payment_scope')){
      var validated=context.clientConfig(data,{expertId:owner.expertId,mode:match[1]});scope=validated.paymentScope;stripeOptions=validated.options;
    }else if(!options||options.allowLegacyPlatform!==true||directMarker(data))throw invalid();
    var methods=walletMethods(data,scope);
    return Object.freeze({publishableKey:key,mode:match[1],expertId:owner.expertId,principal:owner.principal,paymentScope:scope,walletMethods:methods,walletAvailable:methods.applePay||methods.googlePay,options:Object.freeze(stripeOptions)});
  }
  function identity(stripe,owner){var bound=stripe&&instances.get(stripe);if(!bound||!ownerValid(owner)||bound.expertId!==owner.expertId||bound.principal!==owner.principal||(owner.mode&&owner.mode!==bound.mode))throw invalid();return bound;}
  function create(factory,data,owner,options){
    if(typeof factory!=='function')throw invalid();var bound=config(data,owner,options);
    var stripe=bound.paymentScope&&bound.paymentScope.charge_type==='direct'?factory(bound.publishableKey,bound.options):factory(bound.publishableKey);
    if(!stripe||typeof stripe!=='object')throw invalid();instances.set(stripe,bound);return stripe;
  }
  function matchesConfig(stripe,data,owner,options){try{var a=identity(stripe,owner),b=config(data,owner,options);return a.publishableKey===b.publishableKey&&JSON.stringify(a.paymentScope)===JSON.stringify(b.paymentScope)&&JSON.stringify(a.walletMethods)===JSON.stringify(b.walletMethods);}catch(_){return false;}}
  function assertResponse(stripe,data,owner){
    var bound=identity(stripe,owner);if(!data||typeof data!=='object'||(data.mode&&data.mode!==bound.mode)||(data.publishable_key&&data.publishable_key!==bound.publishableKey))throw invalid();
    if(bound.paymentScope){if(!context.sameScope(bound.paymentScope,data.payment_scope,{expertId:bound.expertId,mode:bound.mode}))throw invalid();}
    else if(Object.prototype.hasOwnProperty.call(data,'payment_scope')||directMarker(data))throw invalid();
    return bound;
  }
  function requestBody(stripe,owner,extra){
    var bound=identity(stripe,owner),body=Object.assign({},extra||{}, {expert_id:bound.expertId});
    delete body.payment_scope;if(bound.paymentScope)body.payment_scope=bound.paymentScope;
    return body;
  }
  function scopeForResponse(data,expertId){
    if(!data||typeof data!=='object')throw invalid();
    if(!Object.prototype.hasOwnProperty.call(data,'payment_scope')){if(directMarker(data))throw invalid();return null;}
    return context.validateScope(data.payment_scope,{expertId:String(expertId||''),mode:data.mode||data.payment_scope&&data.payment_scope.mode});
  }
  function hostedCheckoutUrl(data,expected,options){
    if(!data||typeof data!=='object'||!expected||!/^[A-Za-z0-9_-]{1,200}$/.test(expected.expertId)||!['test','live'].includes(expected.mode))throw invalid();
    if((data.mode&&data.mode!==expected.mode)||(data.stripe_mode&&data.stripe_mode!==expected.mode))throw invalid();
    if(Object.prototype.hasOwnProperty.call(data,'payment_scope'))context.validateScope(data.payment_scope,{expertId:expected.expertId,mode:expected.mode});
    else if(!options||options.allowLegacyPlatform!==true||directMarker(data))throw invalid();
    var url;try{url=new URL(data.checkout_url);}catch(_){throw invalid();}
    if(url.protocol!=='https:'||url.hostname!=='checkout.stripe.com'||url.username||url.password||url.port)throw invalid();
    return url.href;
  }
  return Object.freeze({create:create,matchesConfig:matchesConfig,assertResponse:assertResponse,requestBody:requestBody,identity:identity,scopeForResponse:scopeForResponse,hostedCheckoutUrl:hostedCheckoutUrl,directMarker:directMarker});
});
