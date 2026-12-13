/* Optional-save checkout requires both a current API capability and a scoped
 * response receipt. No capability result is cached across checkout operations. */
(function(root){
  'use strict';
  function unavailable(){
    var error=new Error('The payment form has been updated. Refresh this page before entering your payment method again.');
    error.code='payment_form_refresh_required';return error;
  }
  function assertResponse(data){
    if(!data||data.payment_method_save_opt_in!==true)throw unavailable();
    return data;
  }
  function assertCurrent(current){if(current&&current()===false)throw unavailable();}
  async function preflight(base,owner,stripe,current){
    assertCurrent(current);
    if(!owner||!owner.expertId||!owner.principal)throw unavailable();
    var response=await root.fetch(String(base).replace(/\/+$/,'')+'/api/payments/config?expert_id='+encodeURIComponent(owner.expertId),{cache:'no-store',signal:owner.signal});
    var data=await response.json().catch(function(){return {};});
    assertCurrent(current);
    if(!response.ok)throw unavailable();
    assertResponse(data);
    if(stripe)root.OB_STRIPE_PAYMENT_CLIENT.assertResponse(stripe,data,owner);
    else root.OB_STRIPE_PAYMENT_CLIENT.scopeForResponse(data,owner.expertId);
    return data;
  }
  async function setup(base,stripe,owner,options,current){
    await preflight(base,owner,stripe,current);
    assertCurrent(current);
    var response=await root.fetch(String(base).replace(/\/+$/,'')+'/api/payments/methods/setup',options);
    assertCurrent(current);
    if(response.ok){
      var data=await response.clone().json().catch(function(){return {};});
      assertCurrent(current);assertResponse(data);
      root.OB_STRIPE_PAYMENT_CLIENT.assertResponse(stripe,data,owner);
    }
    return response;
  }
  root.OB_PAYMENT_SAVE_CONSENT=Object.freeze({preflight:preflight,setup:setup,assertResponse:assertResponse});
})(typeof window!=='undefined'?window:globalThis);
