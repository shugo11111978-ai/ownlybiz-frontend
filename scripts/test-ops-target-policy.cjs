'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {materialize,targets}=require('./ops-target-materializer.cjs');
const source=fs.readFileSync(path.join(__dirname,'../assets/ops-target-policy.js'),'utf8'),html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
function block(id){const m=html.match(new RegExp('<script id="'+id+'">([\\s\\S]*?)<\\/script>'));assert(m,id);return m[1];}
function range(s,a,b){const x=s.indexOf(a),y=s.indexOf(b,x);assert(x>=0&&y>x,a);return s.slice(x,y);}
const monitor=block('ownlybiz-ops-monitor-trust-20260901'),action=block('ob-admin-live-ops-20260516-script');
const monitorVerify=range(monitor,'  function opsIdentityVerification(data){','  window.obVerifyOpsBackendIdentity');
const actionVerify=range(action,'  function opsIdentityVerification(){','  function captureOpsActionContext');
const serializers=range(action,'\t\t  function safeOpsRuntimeIdentity(value){','\t  function safeOpsProvenanceMap');
const scalarHelpers=range(action,'\t  function opsRecord(value){','\t  function safeOpsProvenance(value){');
const provenanceHelper=range(action,'\t  function safeOpsProvenance(value){','\t  function safeOpsMediaSfu(value){');
const declarations=range(action,'  var OPS_BOUND_TARGET=','  var OPS_SERVER_MUTATIONS_ENABLED=');
const requestSource=range(action,'  var OPS_BOUND_TARGET=','  function refreshAfterAction(){');
async function main(){
for(const environment of ['production','staging']){
 const target=targets[environment],code=materialize(source,environment),identity={service_id:target.service_id,environment_id:target.environment_id,runtime_classification:environment};
 const box={window:null,base:()=>target.api_base,api:target.api_base,snapshot:{data:{runtime_identity:identity}}};box.window=box;box.obGetOpsSnapshot=()=>box.snapshot;vm.createContext(box);new vm.Script(code).runInContext(box);
 assert.deepEqual(JSON.parse(JSON.stringify(box.OB_OPS_TARGET_POLICY.target)),target);assert(Object.isFrozen(box.OB_OPS_TARGET_POLICY.target));
 new vm.Script(monitorVerify+'\nthis.monitorVerify=opsIdentityVerification;').runInContext(box);
 new vm.Script(declarations+actionVerify+'\nthis.actionVerify=opsIdentityVerification;').runInContext(box);
 new vm.Script(scalarHelpers+provenanceHelper+serializers+'\nthis.project=safeOpsRuntimeIdentity;this.projectVerification=safeOpsIdentityVerification;').runInContext(box);
 assert.equal(box.monitorVerify({runtime_identity:identity}).environment,environment);assert.equal(box.actionVerify().environment,environment);assert.equal(box.project(identity).runtime_classification,environment);assert.equal(box.projectVerification({verified:true},identity).environment,environment);
 for(const bad of [{...identity,service_id:'wrong-service'},{...identity,environment_id:'wrong-environment'},{...identity,runtime_classification:environment==='production'?'staging':'production'},{}]){assert.equal(box.monitorVerify({runtime_identity:bad}).verified,false);box.snapshot={data:{runtime_identity:bad}};assert.equal(box.actionVerify().verified,false);assert.equal(box.project(bad).runtime_classification,null);assert.equal(box.projectVerification({verified:true},bad).verified,false);}
 box.snapshot={data:{runtime_identity:identity}};
 for(const api of ['',targets[environment==='production'?'staging':'production'].api_base,'https://untrusted.example']){box.base=()=>api;assert.equal(box.monitorVerify({runtime_identity:identity}).verified,false);assert.equal(box.actionVerify().verified,false);assert.equal(box.project(identity).runtime_classification,null);assert.equal(box.projectVerification({verified:true},identity).verified,false);}
 box.base=()=>target.api_base;delete box.OB_OPS_TARGET_POLICY;assert.equal(box.monitorVerify({runtime_identity:identity}).verified,false);assert.equal(box.actionVerify().verified,false);assert.equal(box.project(identity).runtime_classification,null);assert.equal(box.projectVerification({verified:true},identity).verified,false);
 let fetches=0;
 const requestBox={window:null,base:()=>target.api_base,role:()=> 'admin',token:()=> 'fixture-token',document:{hidden:false,querySelectorAll:()=>[]},actionResult:()=>{},AbortController,setTimeout,clearTimeout,fetch:async()=>{fetches++;throw new Error('Unexpected fixture request');}};
 requestBox.window=requestBox;vm.createContext(requestBox);new vm.Script(code).runInContext(requestBox);
 new vm.Script(requestSource+'\nthis.get=opsGet;').runInContext(requestBox);
 const policy=requestBox.OB_OPS_TARGET_POLICY;delete requestBox.OB_OPS_TARGET_POLICY;
 await assert.rejects(()=>requestBox.get('/admin/observability/events'),error=>error.code==='ops_api_base_unverified');
 requestBox.OB_OPS_TARGET_POLICY=policy;
 for(const api of ['',targets[environment==='production'?'staging':'production'].api_base]){
  requestBox.base=()=>api;
  await assert.rejects(()=>requestBox.get('/admin/observability/events'),error=>error.code==='ops_api_base_unverified');
 }
 assert.equal(fetches,0,environment+' missing policy, absent API and crossed API send no request');
}
assert.equal(materialize(source,'production'),source);assert.throws(()=>materialize(source,'preview'),/UNSUPPORTED/);assert.throws(()=>materialize(source.replace('d2da7d7a','invalid1'),'staging'),/SOURCE_MISMATCH/);
const invalid={window:null};invalid.window=invalid;vm.createContext(invalid);new vm.Script(source.replace("runtime_classification:'production'","runtime_classification:'unknown'")).runInContext(invalid);assert.equal(invalid.OB_OPS_TARGET_POLICY.target,null);assert.equal(invalid.OB_OPS_TARGET_POLICY.matchesApi(targets.production.api_base),false);
// Runtime flags, hostnames and response fields cannot select a different target.
assert(!source.includes('OWNLYBIZ_IS_STAGING'));assert(!source.includes('location.'));
console.log(JSON.stringify({status:'PASS',scope:'both materialized target policies, real monitor/action/identity serializers, crossed and absent bindings'}));
}
main().catch(error=>{console.error(error);process.exitCode=1;});
