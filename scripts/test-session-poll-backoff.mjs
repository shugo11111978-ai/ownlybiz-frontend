import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const retrySource=html.match(/<script id="ownlybiz-http-retry-policy">([\s\S]*?)<\/script>/)[1];
function block(start,end){const i=html.indexOf(start),j=html.indexOf(end,i);assert(i>=0&&j>i,`missing source block: ${start}`);return html.slice(i,j);}
const apiStart=html.indexOf('  function api(path, opts){',html.indexOf('  function refreshClientSessionCredential(){'));
const apiEnd=html.indexOf('  function myId(){',apiStart);
assert(apiStart>=0&&apiEnd>apiStart,'missing canonical api source');
const apiSource=html.slice(apiStart,apiEnd);
const clientSource=block('  var clientSessionSyncPending = null;','  function startClientPoller(');
const expertHelpers=block('  function abortExpertPrivateOperations(reason){','  var expertSettlementNotices =');
const expertSource=block('  var expertSessionSyncPending = null;','\t  window._obPreferModernLiveSessionHandlers');
const activeExpertSource=block('\t  function activeExpertSessionId(){','\tfunction applyPanelMessageDelivery(');

let now=1_800_000_000_000;
class FakeDate extends Date { static now(){return now;} }
function deferred(){let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};}
function storage(initial){const data=new Map(Object.entries(initial));return {getItem:key=>data.get(key)||null,setItem:(key,value)=>data.set(key,String(value)),removeItem:key=>data.delete(key),clear:()=>data.clear(),snapshot:()=>Object.fromEntries(data)};}

function harness(kind){
  let token='token-a', generation=0, principalGeneration=0;
  const calls=[], timers=[], counters={ui:0,transcript:0,ended:0,rtcEnds:0,sessionClears:0,terminalReads:0,expertMerges:0};
  const snapshot={id:'room-a',status:'active',messages:[{id:'keep'}]};
  const auth={ob_t:token,ob_u:JSON.stringify({id:kind+'-a',role:kind})};
  const sessionStorage=storage(auth),localStorage=storage(auth),rtc={active:true,sid:'room-a'};
  const realtime={identity:{token:'token-a',role:'expert'},principalKey:'expert-a',principalGeneration:0,credentialGeneration:0,focusedRoomId:'room-a',rtcSessionId:'room-a',roomsById:{'room-a':{session:snapshot}},
    checkIdentity(){this.identity.token=token;this.principalGeneration=principalGeneration;this.credentialGeneration=generation;},
    mergeSnapshot(){counters.expertMerges++;}};
  const r={window:null,console,Date:FakeDate,Math,Number,String,Array,Object,Promise,Map,Set,WeakSet,AbortController,URL,URLSearchParams,BASE:'/api',
    fetch(url,opts){const d=deferred();calls.push({url,opts,...d});return d.promise;},
    setTimeout(fn,ms){timers.push({fn,ms});return timers.length;},clearTimeout(){},
    sessionStorage,localStorage,location:{pathname:kind==='expert'?'/dash/x':'/client',search:''},
    _obActiveSessId:'room-a',_sessId:'room-a',_sid:'room-a',_obClientSessionSnapshot:snapshot,_obExpertRealtime:realtime,expertRealtime:realtime,
    OB_CLIENT_CONTEXT:{capture(){return {token,generation};},isCurrent(c){return c.token===token&&c.generation===generation;},isTokenCurrent(t){return token===t;},token(){return token;}},
    tok(){return token;},clientTokenCurrent(t){return token===t;},
    obReduceClientSessionTerminal(){counters.terminalReads++;return false;},applyClientSessionUi(){counters.ui++;},mergeClientTranscript(){counters.transcript++;},
    prepareExpertMessagePanel(){},obIsTerminalSessionStatus(status){return status==='ended';},applyExpertEnded(){counters.ended++;},applyExpertSessionUi(){counters.ui++;},
    expertPrivateOperations:{epoch:0,controllers:new Set(),byKey:Object.create(null)},
    OB_RTC:{isActive:()=>rtc.active,getSid:()=>rtc.sid,end(){counters.rtcEnds++;rtc.active=false;},cleanup(){counters.rtcEnds++;rtc.active=false;},resetExpertContext(){counters.rtcEnds++;rtc.active=false;}},
    clearAccountScopedClientSessionRuntime(){counters.sessionClears++;},clientEndSession(){counters.ended++;},endLiveSession(){counters.ended++;},
  };
  r.window=r;
  if(kind==='client')r.role=()=> 'client'; else r.role=()=> 'expert';
  vm.createContext(r);
  vm.runInContext(retrySource+apiSource+activeExpertSource+expertHelpers+clientSource+expertSource,r);
  const sync=kind==='client'?r.syncClientSession:r.syncExpertSession;
  function response(call,{status=200,body={session:{id:'room-a',status:'active'},messages:[]},retryAfter=null}={}){
    call.resolve({ok:status>=200&&status<300,status,headers:{get(name){return name==='Retry-After'?retryAfter:null;}},json:async()=>body});
  }
  return {r,calls,timers,counters,snapshot,sync,response,
    setToken(v){token=v;generation++;realtime.identity.token=v;realtime.credentialGeneration=generation;sessionStorage.setItem('ob_t',v);localStorage.setItem('ob_t',v);},
    setPrincipal(v){principalGeneration=v;realtime.principalGeneration=v;realtime.principalKey='expert-'+v;},
    advance(ms){now+=ms;}};
}

const retryCases=[
  ['seconds','7',7000],
  ['HTTP date',()=>new Date(now+9000).toUTCString(),9000],
  ['missing',null,30000],
  ['malformed','soon-ish',30000],
  ['negative','-1',30000],
  ['non-HTTP date','2026-10-13',30000],
  ['zero','0',1000],
  ['past HTTP date','Sun, 06 Nov 1994 08:49:37 GMT',1000],
  ['RFC850 date','Sunday, 06-Nov-94 08:49:37 GMT',1000],
  ['asctime date','Sun Nov  6 08:49:37 1994',1000],
];

for(const kind of ['client','expert'])for(const [label,header,delay] of retryCases)test(`${kind} poll honors Retry-After ${label}, preserves live state and recovers`,async()=>{
  const h=harness(kind);const retry=typeof header==='function'?header():header;
  const before={counters:{...h.counters},snapshot:JSON.stringify(h.snapshot),session:h.r.sessionStorage.snapshot(),local:h.r.localStorage.snapshot(),activeSid:h.r._obActiveSessId};
  const first=h.sync('room-a');assert.equal(h.calls.length,1);
  h.response(h.calls[0],{status:429,retryAfter:retry,body:{error:'rate limited'}});await first;
  assert.equal(JSON.stringify(h.snapshot),before.snapshot);assert.equal(h.r._obActiveSessId,before.activeSid);
  assert.equal(h.r.tok(),'token-a');assert.deepEqual(h.counters,before.counters);assert.equal(h.r.OB_RTC.isActive(),true);assert.equal(h.r.OB_RTC.getSid(),'room-a');
  assert.deepEqual(h.r.sessionStorage.snapshot(),before.session);assert.deepEqual(h.r.localStorage.snapshot(),before.local);
  assert.equal(h.sync('room-a') instanceof Promise,true);await h.sync('room-a');assert.equal(h.calls.length,1,'suppressed poll must not issue another GET');
  h.advance(delay-1);await h.sync('room-a');assert.equal(h.calls.length,1,'deadline has not elapsed');
  h.advance(1);const recovered=h.sync('room-a');assert.equal(h.calls.length,2);h.response(h.calls[1]);await recovered;
  assert.equal(kind==='client'?h.counters.transcript:h.counters.expertMerges,1,'success applies recovered server state');
});

for(const kind of ['client','expert'])test(`${kind} poll coalesces in-flight requests and does not long-backoff non-429 errors`,async()=>{
  const h=harness(kind);const a=h.sync('room-a'),b=h.sync('room-a');assert.equal(h.calls.length,1);assert.equal(a,b,'concurrent callers share the actual request promise');
  h.response(h.calls[0],{status:500,body:{error:'temporary server error'}});await Promise.all([a,b]);
  const c=h.sync('room-a');assert.equal(h.calls.length,2,'non-429 failure permits immediate retry');
  h.response(h.calls[1]);await c;
});

test('client credential rotation and session switch ignore old 429 and allow the new owner',async()=>{
  const h=harness('client');const old=h.sync('room-a');h.setToken('token-b');h.r._obActiveSessId='room-b';h.r._sessId='room-b';
  const current=h.sync('room-b');assert.equal(h.calls.length,2);h.response(h.calls[0],{status:429,retryAfter:'120'});await old;
  h.response(h.calls[1],{body:{session:{id:'room-b',status:'active'},messages:[]}});await current;
  assert.equal(h.counters.transcript,1);const next=h.sync('room-b');assert.equal(h.calls.length,3,'stale429 cannot throttle current session');h.response(h.calls[2],{body:{session:{id:'room-b',status:'active'},messages:[]}});await next;
});

test('expert principal generation and session switch ignore old 429 and allow the new owner',async()=>{
  const h=harness('expert');const old=h.sync('room-a');h.setPrincipal(1);h.r._obActiveSessId='room-b';h.r._sid='room-b';h.r._sessId='room-b';
  const current=h.sync('room-b');assert.equal(h.calls.length,2);h.response(h.calls[0],{status:429,retryAfter:'120'});await old;
  h.response(h.calls[1],{body:{session:{id:'room-b',status:'active'},messages:[]}});await current;
  assert.equal(h.counters.expertMerges,1);const next=h.sync('room-b');assert.equal(h.calls.length,3,'stale429 cannot throttle current principal');h.response(h.calls[2],{body:{session:{id:'room-b',status:'active'},messages:[]}});await next;
});

for(const kind of ['client','expert'])test(`${kind} credential roundtrip rejects old429 for the same session`,async()=>{
  const h=harness(kind);const old=h.sync('room-a');h.setToken('token-b');h.setToken('token-a');
  const current=h.sync('room-a');assert.equal(h.calls.length,2);assert.equal(h.calls[0].opts.signal.aborted,true);
  h.response(h.calls[0],{status:429,retryAfter:'120'});await old;h.response(h.calls[1]);await current;
  const next=h.sync('room-a');assert.equal(h.calls.length,3);h.response(h.calls[2]);await next;
});

for(const kind of ['client','expert'])test(`${kind} repeated429 renews its deadline without applying error payload as a session`,async()=>{
  const h=harness(kind);const first=h.sync('room-a');h.response(h.calls[0],{status:429,retryAfter:'2',body:{error:'limited',session:{id:'room-a',status:'ended'}}});await first;
  h.advance(2000);const second=h.sync('room-a');h.response(h.calls[1],{status:429,retryAfter:'7'});await second;
  h.advance(6999);await h.sync('room-a');assert.equal(h.calls.length,2);assert.equal(h.counters.ended,0);assert.equal(h.counters.ui,0);assert.equal(h.r.OB_RTC.isActive(),true);
  h.advance(1);const next=h.sync('room-a');assert.equal(h.calls.length,3);h.response(h.calls[2]);await next;
});

for(const kind of ['client','expert'])test(`${kind} terminal success response still reaches terminal handling`,async()=>{
  const h=harness(kind);if(kind==='client')h.r.obReduceClientSessionTerminal=()=>{h.counters.ended++;return true;};
  const p=h.sync('room-a');h.response(h.calls[0],{body:{session:{id:'room-a',status:'ended'},messages:[]}});await p;
  assert.equal(h.counters.ended,1);assert.equal(h.counters.ui,0);
});
