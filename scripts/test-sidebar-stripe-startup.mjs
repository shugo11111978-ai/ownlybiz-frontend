import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html=fs.readFileSync(process.argv[2] || new URL('../index.html',import.meta.url),'utf8');
const authorityStart=html.indexOf("var EXPERT_CONNECT_CONTRACT_FIELDS=");
const authorityEnd=html.indexOf('function setExpertStripeAction(',authorityStart);
const moduleStart=html.indexOf('function stripeState(data, forced){');
const moduleEnd=html.indexOf('\n})();\n</script>',moduleStart);
assert(authorityStart>0&&authorityEnd>authorityStart&&moduleEnd>moduleStart);
const authority=html.slice(authorityStart,authorityEnd);
const source=html.slice(moduleStart,moduleEnd);
let checks=0;
const equal=(a,b)=>{checks++;assert.deepEqual(a,b);};
const ok=value=>{checks++;assert(value);};
const pending=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const ready={connected:true,paid_sessions_ready:true,expert_share_transfer_ready:false,
  account_namespace:'v2',recipient_transfers_status:null,connect_balance_status:'not_included',
  connect_bank_payouts_status:'not_included',charge_type:'direct',processor_fee_payer:'connected_account',
  merchant_card_payments_status:'active',account_id:'acct_fixture'};
const domestic={connected:true,paid_sessions_ready:true,expert_share_transfer_ready:true,
  account_namespace:'v1',recipient_transfers_status:'active',connect_balance_status:'not_included',
  connect_bank_payouts_status:'not_included'};
const none={connected:false,paid_sessions_ready:false,expert_share_transfer_ready:false,
  account_namespace:null,recipient_transfers_status:null,connect_balance_status:'not_included',
  connect_bank_payouts_status:'not_included'};

function harness({role='expert',token='token-a',route='/dash/expert-a',context=true}={}){
  const status={textContent:'',style:{},dataset:{}},badge={style:{},dataset:{}};
  const events=new Map(),documentEvents=new Map(),adapters=new Map(),timers=new Map(),requests=[],updates=[];
  let timerId=0,identity={principal:token?'expert-a':'',role,token,identityGeneration:1,credentialGeneration:1};
  const listeners=(map,name,fn)=>{map.set(name,[...(map.get(name)||[]),fn]);};
  const window={location:{pathname:route},updateStripeUI(value){updates.push(value);},
    addEventListener(name,fn){listeners(events,name,fn);}};
  if(context)window.OB_CLIENT_CONTEXT={
    capture(_scope,extra){return {...identity,...extra};},
    isCurrent(owner,options){assert.equal(options.exactCredential,true);return !!owner&&!!identity.principal
      &&owner.principal===identity.principal&&owner.token===identity.token&&owner.role===identity.role
      &&owner.identityGeneration===identity.identityGeneration&&owner.credentialGeneration===identity.credentialGeneration;},
    register(name,adapter){adapters.set(name,adapter);}
  };
  const document={readyState:'loading',querySelectorAll(selector){return selector==='.db-stripe-status'?[status]:selector==='.db-stripe-badge'?[badge]:[];},
    getElementById(){return null;},querySelector(){return null;},addEventListener(name,fn){listeners(documentEvents,name,fn);}};
  vm.runInNewContext(authority+'\n(function(){'+source+'\n})();',{
    window,document,AbortController,
    setTimeout(fn,ms){timers.set(++timerId,{fn,ms});return timerId;},clearTimeout(id){timers.delete(id);},
    jsonFetch(path,options){const task=pending();requests.push({path,options,...task});return task.promise;}
  },{timeout:1000});
  return {window,status,badge,requests,updates,adapters,timers,
    request:()=>window.obRefreshSidebarStripeStatus(),
    emit:async name=>Promise.all((events.get(name)||[]).map(fn=>fn())),
    boot:async()=>Promise.all((documentEvents.get('DOMContentLoaded')||[]).map(fn=>fn())),
    identity(next,method='changed'){
      const adapter=adapters.get('expert-sidebar-stripe-readiness');
      if(method!=='credentialRotated')adapter?.teardown();
      identity={...identity,...next};adapter?.[method](identity);
    },
    async flushResume(){for(const [id,item]of [...timers])if(item.ms===0){timers.delete(id);item.fn();}await Promise.resolve();},
    async response(index,value){requests[index].resolve(value);await Promise.resolve();await Promise.resolve();},
    async failure(index){requests[index].reject(new Error('network unavailable'));await Promise.resolve();await Promise.resolve();}
  };
}


import test from 'node:test';

test('boot/pageshow/dashboard-ready/focus share one pending exact-owner request',async()=>{
  const h=harness(),boot=h.boot(),pageshow=h.emit('pageshow'),dashboard=h.emit('ownlybiz:dashboard-ready'),focus=h.emit('focus');
  assert.equal(h.requests.length,1);
  assert.equal(h.requests[0].options.signal.aborted,false);
  assert.equal([...h.timers.values()].filter(t=>t.ms===15000).length,1);
  await h.response(0,ready);await Promise.all([boot,pageshow,dashboard,focus]);
  assert.equal(h.status.dataset.obStripeState,'connected');assert.equal(h.updates.length,1);assert.equal(h.timers.size,0);
});
test('same pending read is not a cache: settled read is refreshed normally',async()=>{
  const h=harness(),a=h.request(),b=h.request();assert.equal(h.requests.length,1);
  await h.response(0,ready);await Promise.all([a,b]);const next=h.request();assert.equal(h.requests.length,2);
  await h.response(1,none);await next;assert.equal(h.status.dataset.obStripeState,'none');assert.equal(h.updates.length,2);
});
test('coalescing does not extend the existing 15-second timeout',async()=>{
  const h=harness(),a=h.request(),timer=[...h.timers.entries()].find(([,v])=>v.ms===15000),b=h.request();
  assert.equal(h.requests.length,1);assert.equal(h.timers.size,1);assert.equal([...h.timers.keys()][0],timer[0]);
  timer[1].fn();assert.equal(h.requests[0].options.signal.aborted,true);await h.failure(0);await Promise.all([a,b]);
  assert.equal(h.status.dataset.obStripeState,'unknown');assert.deepEqual(h.updates,[null]);assert.equal(h.timers.size,0);
});
test('already-aborted request cannot be reused while its rejection is pending',async()=>{
  const h=harness(),a=h.request();[...h.timers.values()].find(t=>t.ms===15000).fn();const b=h.request();
  assert.equal(h.requests.length,2);await h.failure(0);await a;assert.equal(h.updates.length,0);
  await h.response(1,ready);await b;assert.equal(h.status.dataset.obStripeState,'connected');
});
for(const outcome of ['success','failure'])test('old identity '+outcome+' cannot update new owner',async()=>{
  const h=harness(),a=h.request();h.window.location.pathname='/dash/expert-b';h.identity({principal:'expert-b',token:'token-b',identityGeneration:2});await h.flushResume();
  const b=h.request();assert.equal(h.requests.length,2);assert.equal(h.requests[0].options.signal.aborted,true);assert.equal(h.requests[1].options.token,'token-b');
  await h.response(1,ready);await b;if(outcome==='failure')await h.failure(0);else await h.response(0,none);await a;
  assert.equal(h.status.dataset.obStripeState,'connected');assert.equal(h.updates.length,1);
});
for(const change of [{token:'token-rotated',credentialGeneration:2},{credentialGeneration:2}])test('credential rotation is never coalesced: '+JSON.stringify(change),async()=>{
  const h=harness(),a=h.request();h.identity(change,'credentialRotated');await h.flushResume();const b=h.request();
  assert.equal(h.requests.length,2);assert.equal(h.requests[0].options.signal.aborted,true);
  assert.equal(h.requests[1].options.token,change.token||'token-a');await h.response(1,ready);await b;await h.response(0,none);await a;
  assert.equal(h.status.dataset.obStripeState,'connected');assert.equal(h.updates.length,1);
});
test('different dashboard invalidates and cancels the pending read',async()=>{
  const h=harness(),a=h.request();h.window.location.pathname='/dash/expert-b';const b=h.request();assert.equal(h.requests.length,2);assert.equal(h.requests[0].options.signal.aborted,true);
  await h.response(0,none);await a;assert.equal(h.updates.length,0);await h.response(1,ready);await b;assert.equal(h.status.dataset.obStripeState,'connected');
});
test('same-dashboard pane changes may share the pending read',async()=>{
  const h=harness(),a=h.request();h.window.location.pathname='/dash/expert-a/live-session';const b=h.request();assert.equal(h.requests.length,1);
  await h.response(0,ready);await Promise.all([a,b]);assert.equal(h.updates.length,1);
});
for(const identity of [{principal:'',role:'',token:'',identityGeneration:2},{role:'client',identityGeneration:2}])test('logout or role change cancels without a new private read: '+identity.role,async()=>{
  const h=harness(),a=h.request();h.identity(identity);await h.flushResume();assert.equal(h.requests.length,1);assert.equal(h.requests[0].options.signal.aborted,true);
  await h.response(0,ready);await a;assert.equal(h.updates.length,0);assert.equal(h.status.dataset.obStripeState,'unknown');
});
test('leaving the dashboard cancels and does not create another read',async()=>{
  const h=harness(),a=h.request();h.window.location.pathname='/app';await h.request();assert.equal(h.requests.length,1);assert.equal(h.requests[0].options.signal.aborted,true);
  await h.response(0,ready);await a;assert.equal(h.updates.length,0);
});
test('real request failures remain unknown and are not interpreted as readiness',async()=>{
  const h=harness(),a=h.request(),b=h.request();assert.equal(h.requests.length,1);await h.failure(0);await Promise.all([a,b]);
  assert.equal(h.status.dataset.obStripeState,'unknown');assert.deepEqual(h.updates,[null]);
});
