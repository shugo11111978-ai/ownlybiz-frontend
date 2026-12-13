import assert from 'node:assert/strict';
import {test as runTest} from 'node:test';
const test=(name,fn)=>runTest(name,{timeout:2000},fn);
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const directory=process.env.OB_POLL_SOURCE||path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const html=readFileSync(path.join(directory,'index.html'),'utf8');
const attachments=readFileSync(path.join(directory,'assets/session-conversation.js'),'utf8');
const retrySource=html.match(/<script id="ownlybiz-http-retry-policy">([\s\S]*?)<\/script>/)?.[1]||'';
function block(start,end,from=0){const i=html.indexOf(start,from),j=html.indexOf(end,i);assert(i>=0&&j>i,`missing actual source: ${start}`);return html.slice(i,j);}
const canonicalApi=block('  function api(path, opts){','  function myId(){',html.indexOf('  function refreshClientSessionCredential(){'));
const expertHelpers=block('  function abortExpertPrivateOperations(reason){','  var expertSettlementNotices =');
const pending=block('  function reconcilePendingList(list, context){','  async function resolvePendingSessionForAccept(context){');
const groupStart=html.indexOf('  var ownerAuthorityGeneration = 0;');
const groupOwner=block('  function ownerPrincipal(){','  function ownerOperationClaimCurrent(',groupStart);
const groupApi=block('  function api(path, opts){','  function esc(value){',groupStart);
const noticeSource=block('  var expertNotices=','  function startExpertNotifications(){');
const billingSource=block(html.includes('  var billingReadPending =')?'  var billingReadPending =':'  async function loadBilling(){','  function setSignupPlan(');
const billingApi=block('  async function obJson(path, opts){','  function toastOk(');
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};}
const flush=async()=>{for(let i=0;i<15;i++)await Promise.resolve();};

function harness(kind){
 let now=Date.parse('2026-10-13T12:00:00Z'),credential='token-a',principal='expert-a',generation=0,role='expert',ownerAbort=new AbortController();
 const requests=[],timers=new Map(),intervals=new Map(),teardown=[];let timerId=0;
 class Clock extends Date{static now(){return now;}}
 const original={id:'keep',kind:'booking_request',unread:true,current_plan:{id:'pro'},media_usage:{remaining:100}};
 const map=new Map([['keep',{id:'keep'}]]);
 const realtime={identity:{token:credential,role},principalKey:principal,principalGeneration:0,credentialGeneration:0,focusedRoomId:'room-a',rtcSessionId:'room-a',
  checkIdentity(){this.identity={token:credential,role};this.principalKey=principal;this.principalGeneration=generation;this.credentialGeneration=generation;},
  isExpertIdentity(){this.checkIdentity();return role==='expert'&&!!credential;},pendingIds:()=>[...map.keys()],clearPending:id=>map.delete(id),rememberPendingRequest:d=>map.set(d.session.id,d.session)};
 const r={window:null,console,Date:Clock,Math,Number,String,Array,Object,Promise,Map,Set,WeakSet,AbortController,URL,URLSearchParams,JSON,atob,
  location:{pathname:'/dash/expert-a/live-session',search:''},document:{hidden:false,readyState:'loading',addEventListener(){},getElementById(){return null;}},
  setTimeout(fn,ms){const id=++timerId;timers.set(id,{fn,ms});return id;},clearTimeout(id){timers.delete(id);},setInterval(fn,ms){const id=++timerId;intervals.set(id,{fn,ms});return id;},clearInterval(id){intervals.delete(id);},
  addEventListener(){},sessionStorage:{getItem(k){return k==='ob_t'?credential:k==='ob_u'?JSON.stringify({id:principal,role}):null;},setItem(){}},localStorage:{getItem(){return null;},setItem(){}},
  BASE:'https://fixture.invalid',OWNLYBIZ_API_URL:'https://fixture.invalid',apiBase:()=> 'https://fixture.invalid',tok:()=>credential,token:()=>credential,hdr:()=>({Authorization:'Bearer '+credential}),headers:()=>({Authorization:'Bearer '+credential}),role:()=>role,myRole:()=>role,
  fetch(url,options){const d=deferred();requests.push({url,options,...d});return d.promise;},
  OB_CLIENT_CONTEXT:{capture(){return {token:credential,principal,role,identityGeneration:generation,credentialGeneration:generation,signal:ownerAbort.signal};},isCurrent(c){return c.token===credential&&c.principal===principal&&c.identityGeneration===generation&&!c.signal.aborted;},isTokenCurrent:t=>t===credential,token:()=>credential},
  expertPrivateOperations:{epoch:0,controllers:new Set(),byKey:Object.create(null)},expertRealtime:realtime,_obExpertRealtime:realtime,_obActiveSessId:'room-a',_sid:'room-a',_sessId:'room-a',
  isMiniSuiteRealtimeRoute:()=>false,requestSidFromDom:()=>'',hideRequestOverlay(){},getComputedStyle:()=>({display:'none'}),showLiveSessionRequestFromWs(){},schedulePendingRequestVisible(){},int:(v,d)=>Number(v)||d,
  currentUser:()=>({id:principal,role}),isExpertDashRoute:()=>true,ownerLoadSequence:0,ownerAuthorityGeneration:0,ownerOperationSequence:0,ownerLatestOperations:{},
  readUserSnapshot:()=>({id:principal,role}),canLoadExpertBilling:()=>role==='expert',isNewSubscriptionOffer:()=>false,usesSubscriptionOffer:()=>false,updateSignupCta(){},
  planState:{billing:structuredClone(original),current:{id:'pro'},plans:[]},readBillingSnapshot(){return r.planState.billing;},writeBillingSnapshot(d){r.planState.billing=d;},
  requestHeaders:(_json,opts)=>({Authorization:'Bearer '+opts.token}),obUpdateSignupApproval(){},
  OB_RTC:{isActive:()=>true,getSid:()=> 'room-a',cleanup(){teardown.push('cleanup');},end(){teardown.push('end');},resetExpertContext(){teardown.push('reset');}},
  clientEndSession(){teardown.push('client-end');},endLiveSession(){teardown.push('expert-end');},clearAccountScopedClientSessionRuntime(){teardown.push('clear-session');},__OB_TEST_HOOKS__:{},
 };
 r.window=r;vm.createContext(r);vm.runInContext(retrySource,r);
 let read,state,newStore,store;
 if(kind==='pending'){
  vm.runInContext(canonicalApi+expertHelpers+pending,r);read=()=>r.reconcileExpertPendingRequests(true);state=()=>JSON.stringify([...map]);
 }else if(kind==='notifications'){
  vm.runInContext(groupOwner+groupApi+noticeSource,r);
  r.renderExpertNoticeAlert=()=>{};r.renderExpertNotifications=()=>{};r.updateExpertNoticeAlerts=()=>{};
  r.expertNotices.items=[structuredClone(original)];r.expertNotices.unread=1;
  read=()=>r.fetchExpertNotifications();state=()=>JSON.stringify({items:r.expertNotices.items,unread:r.expertNotices.unread});
 }else if(kind==='billing'){
  vm.runInContext(billingApi+billingSource,r);read=()=>r.loadBilling();state=()=>JSON.stringify(r.planState.billing);
 }else{
  vm.runInContext(attachments,r);const hooks=r.__OB_TEST_HOOKS__.sessionConversation;
  newStore=(sid='room-a')=>{store={key:principal+':'+generation+':'+sid,owner:r.OB_CLIENT_CONTEXT.capture(),sid,loading:false,sequence:0,lastLoaded:0,attachments:[structuredClone(original)],usage:{},limits:{},loaded:true};hooks.stores.set(store.key,store);return store;};newStore();
  read=(force=true)=>hooks.load(store,force);state=()=>JSON.stringify(store.attachments);
 }
 function respond(index,{status=200,retryAfter=null,body,jsonError=false}={}){
  const data=body??(kind==='pending'?{sessions:[{id:'keep'}]}:kind==='notifications'?{items:[structuredClone(original)],unread_count:1}:kind==='billing'?structuredClone(original):{attachments:[structuredClone(original)],enabled:true,can_upload:true});
  requests[index].resolve({ok:status>=200&&status<300,status,headers:{get:k=>k.toLowerCase()==='retry-after'?retryAfter:null},json:()=>jsonError?Promise.reject(new Error('invalid JSON')):Promise.resolve(data)});
 }
 function rotate({token='token-b',id='expert-b',nextRole='expert'}={}){ownerAbort.abort();ownerAbort=new AbortController();credential=token;principal=id;role=nextRole;generation++;realtime.checkIdentity();if(newStore)newStore();}
 return{r,read,state,requests,respond,rotate,newStore,getStore:()=>store,advance:ms=>now+=ms,now:()=>now,timers,intervals,teardown,async settle(p){await p.catch(()=>{});await flush();}};
}

for(const kind of ['pending','attachments','notifications','billing']){
 test(`${kind}: actual reader coalesces one in-flight request`,async()=>{
  const h=harness(kind),a=h.read(),b=h.read();assert.equal(h.requests.length,1);assert.equal(a,b,'callers share the actual owned promise');h.respond(0);await h.settle(a);
 });
 for(const [label,header,delay] of [['seconds','120',120000],['HTTP-date',now=>new Date(now+90000).toUTCString(),90000],['missing',null,30000],['negative','-1',30000],['malformed','tomorrow',30000],['zero','0',1000]]){
  test(`${kind}: ${label}429 waits, retains data and media, and resumes once`,async()=>{
   const h=harness(kind),before=h.state(),p=h.read();h.respond(0,{status:429,retryAfter:typeof header==='function'?header(h.now()):header,body:{error:'Too many requests'}});await h.settle(p);
   assert.equal(h.state(),before,'valid existing data survives429');assert.equal(h.r._obActiveSessId,'room-a');assert.equal(h.r.OB_RTC.isActive(),true);assert.deepEqual(h.teardown,[]);
   h.advance(delay-1);const blocked=h.read();assert.equal(h.requests.length,1,'forced/event/periodic reads obey deadline');await blocked;
   h.advance(1);const a=h.read(),b=h.read();assert.equal(h.requests.length,2,'exactly one retry at deadline');h.respond(1);await h.settle(a);await h.settle(b);
   assert.deepEqual(h.teardown,[]);
  });
 }
 test(`${kind}: non429 failure does not create a long backoff`,async()=>{
  const h=harness(kind),p=h.read();h.respond(0,{status:503,body:{error:'Unavailable'}});await h.settle(p);const next=h.read();assert.equal(h.requests.length,2);h.respond(1);await h.settle(next);
 });
 for(const failure of [false,true])test(`${kind}: stale ${failure?'429':'success'} cannot affect a replacement owner`,async()=>{
  const h=harness(kind),old=h.read();h.rotate();const current=h.read();assert.equal(h.requests.length,2,'new credential/identity starts independently');const before=h.state();
  h.respond(0,{status:failure?429:200,retryAfter:'120',body:failure?{error:'rate limited'}:{sessions:[],items:[],unread_count:0,current_plan:{id:'wrong-owner'},attachments:[]}});await h.settle(old);assert.equal(h.state(),before);
  assert.equal(h.read(),current,'old completion cannot clear replacement in-flight read');h.respond(1);await h.settle(current);
  const next=h.read();assert.equal(h.requests.length,3,'stale429 did not throttle current owner');h.respond(2);await h.settle(next);assert.deepEqual(h.teardown,[]);
 });
 test(`${kind}: credential roundtrip clears old retry ownership`,async()=>{
  const h=harness(kind),p=h.read();h.respond(0,{status:429,retryAfter:'120',body:{error:'limited'}});await h.settle(p);h.rotate();h.rotate({token:'token-a',id:'expert-a'});const next=h.read();assert.equal(h.requests.length,2,'same token after a principal generation change is a new owner');h.respond(1);await h.settle(next);
 });
 test(`${kind}: logout ignores stale completion and never endsRTC`,async()=>{
  const h=harness(kind),p=h.read();h.rotate({token:'',id:'',nextRole:'guest'});h.respond(0,{status:429,retryAfter:'120'});await h.settle(p);
  if(kind==='attachments'){h.r.__OB_TEST_HOOKS__.sessionConversation.reset();}
  const blocked=h.read();assert.equal(h.requests.length,1);await blocked;assert.deepEqual(h.teardown,[]);
 });
}

test('actual legacy boot and modern pending scheduler register just one polling interval',async()=>{
 const h=harness('pending');Object.assign(h.r,{connectExpertWs(){},handleWsMsg(){},appendMsg(){},fixExpertDashboard(){}});
 const start=html.indexOf('  var _sessId=null,'),init=block('\t  function init(){','  if(document.readyState',start);
 const legacy=html.includes('  function expertPoll(){')?block('  function expertPoll(){','  function obMessageDate(ts)'):'';
 vm.runInContext(legacy+init+'\ninit();',h.r);
 assert.equal([...h.intervals.values()].filter(v=>[10000,12000].includes(v.ms)).length,1,'legacy and modern boot must not duplicate pending requests');
 const periodic=[...h.intervals.values()].find(v=>v.ms===10000);periodic.fn();const p=h.read();assert.equal(h.requests.length,1);h.respond(0);await h.settle(p);
});
test('pending scheduler pauses hidden and resumes a visible owner without bypassing429',async()=>{
 const h=harness('pending'),poll=[...h.intervals.values()].find(v=>v.ms===10000);h.r.document.hidden=true;poll.fn();assert.equal(h.requests.length,0);h.r.document.hidden=false;poll.fn();const p=h.read();assert.equal(h.requests.length,1,'polling and direct read coalesce');h.respond(0,{status:429,retryAfter:'60'});await h.settle(p);poll.fn();assert.equal(h.requests.length,1);h.advance(60000);poll.fn();assert.equal(h.requests.length,2);h.respond(1);await flush();
});
test('pending readers have a finite20s abort and can retry on the next schedule',async()=>{
 const h=harness('pending'),p=h.read(),timeout=[...h.timers.values()].find(v=>v.ms===20000);assert(timeout);timeout.fn();assert.equal(h.requests[0].options.signal.aborted,true);h.requests[0].reject(Object.assign(new Error('aborted'),{name:'AbortError'}));await h.settle(p);const next=h.read();assert.equal(h.requests.length,2);h.respond(1);await h.settle(next);
});
test('attachment malformed429 body still respects its HTTP Retry-After',async()=>{
 const h=harness('attachments'),p=h.read();h.respond(0,{status:429,retryAfter:'120',jsonError:true});await h.settle(p);h.advance(6000);const blocked=h.read();assert.equal(h.requests.length,1);await blocked;
});
test('attachment session switch cannot project the old session into the new store',async()=>{
 const h=harness('attachments'),old=h.read();h.newStore('room-b');const next=h.read(),before=h.state();h.respond(0,{body:{attachments:[{id:'old-room-file'}]}});await h.settle(old);assert.equal(h.state(),before);assert.equal(h.getStore().sid,'room-b');h.respond(1,{body:{attachments:[{id:'new-room-file'}]}});await h.settle(next);assert.match(h.state(),/new-room-file/);assert.doesNotMatch(h.state(),/old-room-file/);
});
test('billing usage429 preserves cached usage and delays all reads for that owner',async()=>{
 const h=harness('billing');h.r.isNewSubscriptionOffer=()=>true;const p=h.read();h.respond(0);await flush();assert.equal(h.requests.length,2);h.respond(1,{status:429,retryAfter:'90',body:{error:'limited'}});await h.settle(p);assert.equal(h.r.planState.billing.media_usage.remaining,100);h.advance(30000);const blocked=h.read();assert.equal(h.requests.length,2);await blocked;h.advance(60000);const next=h.read();assert.equal(h.requests.length,3);h.respond(2);await flush();h.respond(3);await h.settle(next);
});
test('billing20s timeout aborts current read without starting overlapping requests',async()=>{
 const h=harness('billing'),p=h.read(),timeout=[...h.timers.values()].find(v=>v.ms===20000);assert(timeout);timeout.fn();assert.equal(h.requests[0].options.signal.aborted,true);h.requests[0].reject(Object.assign(new Error('aborted'),{name:'AbortError'}));await h.settle(p);const next=h.read();assert.equal(h.requests.length,2);h.respond(1);await h.settle(next);
});
test('all inline JavaScript remains syntactically valid',()=>{
 for(const [,attrs,code]of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){if(/src=|application\/ld\+json|application\/json/.test(attrs)||!code.trim())continue;new vm.Script(code);}
});

test('accept lookup joins the canonical pending reader without a second pending GET',async()=>{
 const h=harness('pending');vm.runInContext(block('  async function resolvePendingSessionForAccept(context){','  function hideRequestOverlay(sid){'),h.r);
 h.r.rememberPendingSession=()=>{};h.r.applyRequestFreeText=()=>{};
 const operation=h.r.captureExpertPrivateOperation('accept','','accept'),read=h.read(),lookup=h.r.resolvePendingSessionForAccept(operation);
 assert.equal(h.requests.length,1,'manual lookup and periodic work share one pending read');h.respond(0);await h.settle(read);assert.equal(await lookup,'keep');
});
