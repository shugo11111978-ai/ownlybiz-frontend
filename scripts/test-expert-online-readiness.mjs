import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source = fs.readFileSync(new URL('../index.html', import.meta.url),'utf8');
assert.equal((source.match(/(?:async )?function toggleOnlineStatus\(/g)||[]).length,1);
assert.equal((source.match(/function setExpertOnlineStatus\(/g)||[]).length,1);
assert.equal((source.match(/function _applyOnlineUI\(/g)||[]).length,1);
assert.doesNotMatch(source,/window\.toggleOnlineStatus\s*=(?!=)/);
assert.doesNotMatch(source,/window\.setExpertOnlineStatus\s*=(?!=)/);
assert.doesNotMatch(source,/var expertOnline\s*=\s*true/);
const start=source.indexOf('async function toggleOnlineStatus()');
const end=source.indexOf('// 5. _applyProfile',start);
const nodes = new Map();
function element(id){if(!nodes.has(id))nodes.set(id,{style:{},textContent:'',setAttribute(){},querySelector(){return null;}});return nodes.get(id);}
let resolveResponse;
let requests=0;
const messages=[];
const context={
  expertOnline:false,expertIsOnline:false,expertOnlineUpdatePending:false,
  document:{getElementById:element,querySelectorAll(){return[];}},
  sessionStorage:{getItem(){return 'test-token';}},localStorage:{getItem(){return null;}},
  _showToast(message){messages.push(message);},_isAdminCtx(){return false;},
  fetch(){requests++;return new Promise(resolve=>{resolveResponse=resolve;});},
};
context.window=context;
context.__obExpertStripeAuthority={state:'none'};
vm.createContext(context);vm.runInContext(source.slice(start,end),context);
await context.toggleOnlineStatus();
assert.equal(requests,0,'missing Connect cannot optimistically go online');
assert.match(messages.pop(),/Finish Stripe setup/);
context.__obExpertStripeAuthority={state:'connected'};
let task=context.toggleOnlineStatus();
assert.equal(requests,1);assert.equal(context.expertOnline,false,'wait for server confirmation');
await context.toggleOnlineStatus();assert.equal(requests,1,'pending click cannot double write');
resolveResponse({ok:false,async json(){return{error:'Finish Stripe setup in Payments & Payouts before going online.'};}});
await task;
assert.equal(context.expertOnline,false);assert.equal(context.expertOnlineUpdatePending,false);
task=context.toggleOnlineStatus();
resolveResponse({ok:true,async json(){return{success:true,is_online:true};}});await task;
assert.equal(context.expertOnline,true);assert.equal(context.expertIsOnline,true);
assert.equal(element('golive-label').textContent,'Online');
context.__obExpertStripeAuthority={state:'none'};
task=context.toggleOnlineStatus();
resolveResponse({ok:true,async json(){return{success:true,is_online:false};}});await task;
assert.equal(context.expertOnline,false,'offline is always allowed');
context.setExpertOnlineStatus('0');assert.equal(context.expertOnline,false);
context.setExpertOnlineStatus(1);assert.equal(context.expertOnline,true);
console.log('test-expert-online-readiness: PASS');
