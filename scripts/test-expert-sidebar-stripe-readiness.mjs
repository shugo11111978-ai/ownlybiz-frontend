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

// A pre-login boot is not evidence of a disconnected Stripe account. Login and
// confirmed dashboard entry independently refresh using the exact new identity.
const login=harness({role:'',token:'',route:'/login'});
await login.boot();equal(login.status.dataset.obStripeState,'unknown');equal(login.requests.length,0);
login.window.location.pathname='/dash/expert-a';
login.identity({principal:'expert-a',role:'expert',token:'token-a',identityGeneration:2});
await login.flushResume();equal(login.requests.length,1);equal(login.status.dataset.obStripeState,'loading');
equal(login.requests[0].path,'/api/experts/stripe/status');equal(login.requests[0].options.token,'token-a');
await login.response(0,ready);equal(login.status.textContent,'Stripe Ready');equal(login.updates.length,1);
const eventRequest=login.emit('ownlybiz:dashboard-ready');equal(login.requests.length,2);
await login.response(1,ready);await eventRequest;equal(login.status.dataset.obStripeState,'connected');

for(const [value,expected]of [[ready,'connected'],[domestic,'connected'],[none,'none'],
  [{...ready,paid_sessions_ready:false,merchant_card_payments_status:'pending'},'pending'],
  [{connected:true},'unknown'],[{...ready,expert_share_transfer_ready:true},'unknown'],
  [{...ready,merchant_card_payments_status:undefined},'unknown'],[{error:'no authority'},'unknown']]){
  const h=harness(),promise=h.request();await h.response(0,value);await promise;equal(h.status.dataset.obStripeState,expected);
}

// No admin, client, anonymous, missing-authority, or public-page token is used
// for this expert-private read, and none is mislabeled as not connected.
for(const options of [{role:'admin'},{role:'client'},{token:''},{context:false},{route:'/expert-a/book'},{route:'/admin/experts'}]){
  const h=harness(options);await h.request();equal(h.requests.length,0);equal(h.status.dataset.obStripeState,'unknown');
}

// Same-owner refreshes share the pending request; a later refresh reads again.
const race=harness(),old=race.request(),fresh=race.request();equal(race.requests.length,1);ok(!race.requests[0].options.signal.aborted);
await race.response(0,ready);await Promise.all([old,fresh]);
equal(race.status.dataset.obStripeState,'connected');equal(race.updates.length,1);
const afterSettled=race.request();equal(race.requests.length,2);await race.response(1,none);await afterSettled;
equal(race.status.dataset.obStripeState,'none');equal(race.updates.length,2);

// Identity switching cancels the old request. Neither its success nor failure
// can change any sidebar or broader Stripe UI belonging to the new expert.
for(const fails of [false,true]){
  const h=harness(),old=h.request();h.window.location.pathname='/dash/expert-b';
  h.identity({principal:'expert-b',token:'token-b',identityGeneration:2});await h.flushResume();
  equal(h.requests[1].options.token,'token-b');ok(h.requests[0].options.signal.aborted);
  await h.response(1,ready);
  if(fails)await h.failure(0);else await h.response(0,none);
  await old;equal(h.status.dataset.obStripeState,'connected');equal(h.updates.length,1);
}

const rotation=harness(),rotationOld=rotation.request();
rotation.identity({token:'token-a-rotated',credentialGeneration:2},'credentialRotated');await rotation.flushResume();
equal(rotation.requests[1].options.token,'token-a-rotated');await rotation.response(1,ready);
await rotation.response(0,none);await rotationOld;equal(rotation.status.dataset.obStripeState,'connected');equal(rotation.updates.length,1);

const logout=harness(),logoutOld=logout.request();
logout.identity({principal:'',role:'',token:'',identityGeneration:2});await logout.flushResume();
await logout.response(0,ready);await logoutOld;equal(logout.requests.length,1);equal(logout.status.dataset.obStripeState,'unknown');equal(logout.updates.length,0);

const routeChange=harness(),routeOld=routeChange.request();routeChange.window.location.pathname='/dash/expert-b';
await routeChange.response(0,ready);await routeOld;equal(routeChange.updates.length,0);
const failure=harness(),failed=failure.request();await failure.failure(0);await failed;
equal(failure.status.dataset.obStripeState,'unknown');equal(failure.updates.length,1);equal(failure.updates[0],null);
const timedOut=harness(),timedRequest=timedOut.request();
[...timedOut.timers.values()].find(timer=>timer.ms===15000).fn();
ok(timedOut.requests[0].options.signal.aborted);await timedOut.failure(0);await timedRequest;
equal(timedOut.status.dataset.obStripeState,'unknown');equal(timedOut.updates[0],null);
const malformed=harness(),malformedRequest=malformed.request();await malformed.response(0,{connected:true});await malformedRequest;
equal(malformed.status.dataset.obStripeState,'unknown');equal(malformed.updates[0],null);

for(const event of ['pageshow','focus']){const h=harness(),promise=h.emit(event);equal(h.requests.length,1);await h.response(0,domestic);await promise;equal(h.status.dataset.obStripeState,'connected');}
const unsolicited=harness();await unsolicited.boot();unsolicited.window.updateStripeUI(ready);
equal(unsolicited.status.dataset.obStripeState,'loading');equal(unsolicited.requests.length,1);
ok(!source.includes('previousUpdateStripeUI'));ok(!source.includes("syncSidebarStripeStatus(null, 'none')"));
equal((source.match(/window\.updateStripeUI\s*=(?!=)/g)||[]).length,0);
console.log(JSON.stringify({status:'PASS',checks,providerCalls:0,browserActions:0,scope:'Identity-bound sidebar readiness; direct and domestic canonical capability states'}));
