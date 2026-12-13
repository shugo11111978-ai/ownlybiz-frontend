'use strict';
// Pure build operation. A release runner must explicitly invoke and pin this
// before producing preview artifacts; no environment detection or I/O here.
const targets=Object.freeze({
 production:Object.freeze({api_base:'https://ownlybiz-backend-production.up.railway.app',service_id:'d2da7d7a-3d63-4b1d-b47e-9c0366f8a50c',environment_id:'9d2e708e-24af-4fea-a5a3-796d4cd9956f',runtime_classification:'production'}),
 staging:Object.freeze({api_base:'https://victorious-wisdom-production-a6b0.up.railway.app',service_id:'69c78756-c810-4e87-b482-3fee37eb6657',environment_id:'9d2e708e-24af-4fea-a5a3-796d4cd9956f',runtime_classification:'staging'})
});
const start='  // OPS_BUILD_TARGET_START',end='  // OPS_BUILD_TARGET_END';
function materialize(source,environment){
 if(!Object.prototype.hasOwnProperty.call(targets,environment))throw Error('OPS_BUILD_TARGET_UNSUPPORTED');
 const a=source.indexOf(start),b=source.indexOf(end,a);
 if(a<0||b<=a||source.indexOf(start,a+1)>=0||source.indexOf(end,b+1)>=0)throw Error('OPS_BUILD_TARGET_MARKERS');
 const original="  // OPS_BUILD_TARGET_START\n  var target=Object.freeze({api_base:'https://ownlybiz-backend-production.up.railway.app',service_id:'d2da7d7a-3d63-4b1d-b47e-9c0366f8a50c',environment_id:'9d2e708e-24af-4fea-a5a3-796d4cd9956f',runtime_classification:'production'});\n";
 if(source.slice(a,b)!==original)throw Error('OPS_BUILD_TARGET_SOURCE_MISMATCH');
 if(environment==='production')return source;
 return source.slice(0,a)+start+'\n  var target=Object.freeze('+JSON.stringify(targets[environment])+');\n'+source.slice(b);
}
module.exports={materialize,targets};
