const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const ui=require('../assets/ops-media-stability.js');
const producer=require('../../backend/lib/mediaNetworkObservations.js');
let now=Date.now()-1000000;
const store=producer.create({now:()=>now});
function snapshot(){const value=JSON.parse(JSON.stringify(store.snapshot()));assert(producer.validSummary(value));assert(ui.validate(value,new Date(now).toISOString()));assert.deepEqual(ui.safe(value),value);return value;}
const empty=snapshot();assert.match(ui.render(empty),/Not measured/);assert(!ui.render(empty).includes('100.0%'));
assert.equal(ui.validate(undefined),true);assert.equal(ui.validate(null),true);assert.equal(ui.safe(undefined),null);assert.match(ui.render(null),/unavailable/);
function accept(id,transport,channel,overrides={}){assert.equal(store.accept({participantId:id,sessionId:'same-call',generation:1,transport,channel,observation:{version:1,leg:transport==='peer'?'peer':'sfu_recv',limited:false,protocol:'udp',local_candidate_type:'host',relay_protocol:null,rtt_ms:50,jitter_ms:0,loss_pct:0,...overrides}}),null);}
accept('first','peer','voice');accept('second','sfu','voice',{local_candidate_type:'relay',relay_protocol:'tcp',jitter_ms:null,loss_pct:null});
accept('third','peer','video',{protocol:'tcp',local_candidate_type:'srflx',rtt_ms:200,jitter_ms:20,loss_pct:5});
accept('fourth','sfu','video',{protocol:null,local_candidate_type:null,rtt_ms:null,jitter_ms:null,loss_pct:null});
const full=snapshot();assert.equal(full.latest.observations,4);assert.equal(full.latest.protocol.udp,2);assert.equal(full.latest.protocol.tcp,1);assert.equal(full.latest.protocol.unknown,1);assert.equal(full.latest.relay_protocol.tcp,1);
const rendered=ui.render(full);for(const text of ['not call counts','SFU send leg is not measured','Client-to-TURN','last 15 minute buckets','Approx. p95 upper bound','Video · SFU · receive'])assert(rendered.includes(text),text);
const malformed=[v=>v.extra='secret',v=>v.rows.reverse(),v=>v.latest.protocol.udp++,v=>v.latest.observations='4',v=>v.latest.rtt_ms.mean=-1,v=>v.latest.rtt_ms.p95_upper=123,v=>v.latest.rtt_ms.bins[0]++,v=>v.rows[0].latest.rtt_ms.mean=49,v=>v.latest.relay_protocol.tls++,v=>v.window_coverage_complete=true,v=>v.diagnostics.extra='private',v=>v.rows[0].session_id='private'];
for(const mutate of malformed){const v=structuredClone(full);mutate(v);assert.equal(ui.validate(v),false);assert.equal(ui.safe(v),null);assert.match(ui.render(v),/unavailable/);}
now+=45001;const expired=snapshot();assert.equal(expired.latest.observations,0);assert.equal(expired.trailing.observations,4);assert.equal(expired.latest.rtt_ms.mean,null);
now+=900000;const aged=snapshot();assert.equal(aged.trailing.observations,0);assert.equal(aged.window_coverage_complete,true);
// Prove every preexisting overview predicate remains byte-identical after stripping
// only named diagnostic returns and the additive media guard. This complements
// runtime producer/consumer cases without replacing the established trust suite.
const current=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const previous=fs.readFileSync(path.join(__dirname,'../../../candidate-r1/frontend/index.html'),'utf8');
function extract(s,start,end){const a=s.indexOf(start),b=s.indexOf(end,a);assert(a>=0&&b>a);return s.slice(a,b).trim();}
const oldValidator=extract(previous,'function validOpsOverview(data){','async function fetchOverview');
let newValidator=extract(current,'function validOpsOverview(data,diagnostic){','function validateOpsOverview');
newValidator=newValidator.replace('function validOpsOverview(data,diagnostic){','function validOpsOverview(data){').replace(/\n\s*function reject\(code\)\{[^\n]+\}/,'').replace(/\n\s*if\(websocket&&websocket\.media_stability[^\n]+/,'').replace(/return reject\('[a-z_.]+'\);/g,'return false;').replace("||reject('overview.derived_status')",'');
assert.equal(newValidator,oldValidator,'existing acceptance predicates are unchanged');
const hooks={opsPlainRecord:v=>v!==null&&typeof v==='object'&&!Array.isArray(v)};vm.createContext(hooks);
new vm.Script(extract(current,'function validOpsOverview(data,diagnostic){','async function fetchOverview')+'\nthis.check=validateOpsOverview;').runInContext(hooks);
assert.deepEqual(JSON.parse(JSON.stringify(hooks.check(null))),{valid:false,section:'overview',rule:'overview.shape'});
assert.deepEqual(ui.diagnostic(hooks.check(null)),{valid:false,section:'overview',rule:'overview.shape'});
assert.equal(ui.diagnostic({valid:false,section:'private',rule:'private.secret'}),null);
console.log(JSON.stringify({status:'PASS',scope:'actual producer/UI contract, expiry, fixed diagnostics and unchanged existing predicates'}));
