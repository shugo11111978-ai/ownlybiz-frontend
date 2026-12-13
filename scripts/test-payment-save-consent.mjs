import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const source=fs.readFileSync(new URL('../assets/payment-save-consent.js',import.meta.url),'utf8');
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const owner={expertId:'expert_one',principal:'client_one'};
let cases=0;
function harness(capability,receipt){
 if(arguments.length<2)receipt=capability;
 const writes=[],reads=[];let current=true;
 const sandbox={window:null,OB_STRIPE_PAYMENT_CLIENT:{assertResponse(_stripe,data,who){assert.equal(who,owner);if(data.foreign)throw Error('wrong account');},scopeForResponse(_data,expert){assert.equal(expert,owner.expertId);}},fetch:async(url,options)=>{
  if(options.method==='POST'){writes.push(url);const data={payment_method_save_opt_in:receipt};return {ok:true,clone:()=>({json:async()=>data})};}
  reads.push({url,options});return {ok:true,json:async()=>({payment_method_save_opt_in:capability})};
 }};sandbox.window=sandbox;vm.runInNewContext(source,sandbox);
 return {api:sandbox.OB_PAYMENT_SAVE_CONSENT,writes,reads,sandbox,current:()=>current,expire:()=>{current=false;}};
}
for(const capability of [undefined,false,'true',1]){
 for(const flow of ['setup','prepaid']){
  const h=harness(capability);await assert.rejects(async()=>{
   if(flow==='setup')await h.api.setup('/fixture',{},owner,{method:'POST'},h.current);
   else {await h.api.preflight('/fixture',owner,null,h.current);h.writes.push('prepaid-intent');}
  },e=>e.code==='payment_form_refresh_required'&&e.message.includes('Refresh this page'));
  assert.equal(h.writes.length,0);cases++;
 }
}
for(const receipt of [undefined,false,'true']){
 const h=harness(true,receipt);await assert.rejects(()=>h.api.setup('/fixture',{},owner,{method:'POST'},h.current),{code:'payment_form_refresh_required'});
 assert.equal(h.writes.length,1);assert.throws(()=>h.api.assertResponse({payment_method_save_opt_in:receipt}),{code:'payment_form_refresh_required'});cases++;
}
{
 const h=harness(true);await h.api.setup('/fixture',{},owner,{method:'POST'},h.current);
 await h.api.preflight('/fixture',owner,null,h.current);h.api.assertResponse({payment_method_save_opt_in:true});
 assert.equal(h.writes.length,1);assert.equal(h.reads.length,2);assert(h.reads.every(r=>r.options.cache==='no-store'&&r.url.endsWith('expert_id=expert_one')));cases++;
}
{
 const h=harness(true);h.expire();await assert.rejects(()=>h.api.setup('/fixture',{},owner,{method:'POST'},h.current));assert.equal(h.reads.length,0);assert.equal(h.writes.length,0);cases++;
}
{
 const h=harness(true);h.sandbox.fetch=async()=>{h.expire();return {ok:true,json:async()=>({payment_method_save_opt_in:true})};};
 await assert.rejects(()=>h.api.setup('/fixture',{},owner,{method:'POST'},h.current));assert.equal(h.writes.length,0);cases++;
}
{
 const h=harness(true);h.sandbox.OB_STRIPE_PAYMENT_CLIENT.assertResponse=()=>{throw Error('wrong account');};
 await assert.rejects(()=>h.api.setup('/fixture',{},owner,{method:'POST'},h.current),/wrong account/);assert.equal(h.writes.length,0);cases++;
}
assert.equal((html.match(/OB_PAYMENT_SAVE_CONSENT\.setup\(/g)||[]).length,4);
assert(!html.includes('/api/payments/methods/setup'));
assert(html.includes('OB_PAYMENT_SAVE_CONSENT.preflight(BASE,paymentContext,null,creditCurrent)'));
assert(html.includes('OB_PAYMENT_SAVE_CONSENT.assertResponse(d);\n    state.intent = d;'));
cases++;
console.log(JSON.stringify({status:'PASS',cases,providerCalls:0,scope:'Missing/false API capability blocks session and prepaid creation; receipt guards block mixed-version confirmation; uncached owned checks preserve saved-card bypass.'}));
