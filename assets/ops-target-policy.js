/* Build-bound Ops identity. Preview builds must atomically replace this descriptor
 * through the reviewed materializer; API-string substitution alone is invalid. */
(function(root,factory){var policy=factory();if(typeof module==='object'&&module.exports)module.exports=policy;if(root)root.OB_OPS_TARGET_POLICY=policy;})(typeof window==='object'?window:null,function(){
  'use strict';
  // OPS_BUILD_TARGET_START
  var target=Object.freeze({api_base:'https://ownlybiz-backend-production.up.railway.app',service_id:'d2da7d7a-3d63-4b1d-b47e-9c0366f8a50c',environment_id:'9d2e708e-24af-4fea-a5a3-796d4cd9956f',runtime_classification:'production'});
  // OPS_BUILD_TARGET_END
  var valid=Object.keys(target).sort().join(',')==='api_base,environment_id,runtime_classification,service_id'&&/^https:\/\/[a-z0-9-]+\.up\.railway\.app$/.test(target.api_base)&&/^[a-f0-9-]{36}$/.test(target.service_id)&&/^[a-f0-9-]{36}$/.test(target.environment_id)&&['production','staging'].indexOf(target.runtime_classification)>=0;
  function matchesApi(api){return valid&&typeof api==='string'&&api===target.api_base;}
  function verify(api,identity){
    identity=identity&&typeof identity==='object'?identity:{};
    var verified=matchesApi(api)&&identity.service_id===target.service_id&&identity.environment_id===target.environment_id&&identity.runtime_classification===target.runtime_classification;
    return {verified:verified,state:verified?'verified':'unverified',environment:verified?target.runtime_classification:'unknown',api_base:typeof api==='string'?api:'',expected_api_base:valid?target.api_base:null,expected_service_id:valid?target.service_id:null,expected_environment_id:valid?target.environment_id:null,raw_identity:identity,reason:verified?'Exact build-bound backend identity matched.':'Configured API or runtime identity does not match this build target.'};
  }
  return Object.freeze({target:valid?target:null,matchesApi:matchesApi,verify:verify});
});
