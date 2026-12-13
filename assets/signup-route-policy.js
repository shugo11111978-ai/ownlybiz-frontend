/* Shared HTTP/browser policy for the ordinary signup document. Recovery,
 * authenticated return links and unknown parameters keep their native owner. */
(function(root,factory){
  var policy=factory();
  if(typeof module==='object'&&module.exports)module.exports=policy;
  else root.OB_SIGNUP_ROUTE_POLICY=policy;
})(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  var campaign=/^(?:utm_(?:source|medium|campaign|term|content|id|source_platform|creative_format|marketing_tactic)|gclid|dclid|fbclid|msclkid|gbraid|wbraid)$/;
  var choices={plan:['starter','pro','scale','launch'],interval:['monthly','annual'],entry:['pricing']};
  function eligible(params){
    for(var pair of params){
      var key=pair[0],value=pair[1];
      if(campaign.test(key))continue;
      if(!Object.prototype.hasOwnProperty.call(choices,key)||params.getAll(key).length!==1||!choices[key].includes(value))return false;
    }
    return true;
  }
  return Object.freeze({eligible:eligible});
});
