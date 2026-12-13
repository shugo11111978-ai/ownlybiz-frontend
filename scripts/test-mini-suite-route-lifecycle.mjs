import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

// Execute unchanged production function blocks and actual delayed boot callbacks.
// Native timers, DOM, credentials and transport are synthetic; no browser/network.
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
function block(start,end){const a=html.indexOf(start),b=html.indexOf(end,a);assert(a>=0&&b>a);return html.slice(a,b);}
const credentials=block('  var miniSuiteState = {','  function miniSuiteRoot(){');
const rootFunction=block('  function miniSuiteRoot(){','  function miniSuiteShell(content){');
const lifecycle=block('  function disposeMiniSuiteRoute(reason){','  if(window.__OB_TEST_HOOKS__){\n    window.__OB_TEST_HOOKS__.miniSuite');
const events=['pagehide','pageshow','popstate'].map(event=>{const marker="  window.addEventListener('"+event+"',function(){";const start=html.indexOf(marker,html.indexOf('  function disposeMiniSuiteRoute(reason){'));assert(start>=0);return html.slice(start,html.indexOf('\n',start));}).join('\n');
const bootStart=html.indexOf('\t  function boot(){',html.indexOf('window.__OB_TEST_HOOKS__.marketplacePublicTransitions'));
const bootEnd=html.indexOf('[250,900,1800,3600,6500].forEach(function(ms){ setTimeout(boot, ms); });',bootStart);
assert(bootStart>=0&&bootEnd>bootStart);
const actualBoot=html.slice(bootStart,bootEnd)+'[250,900,1800,3600,6500].forEach(function(ms){ setTimeout(boot, ms); });';
function jwt(subject,version){const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');return enc({alg:'none'})+'.'+enc({marketplace_expert_id:subject,version})+'.signature';}
function fixture(){
 const handlers={},documentHandlers={},timeouts=[],intervals=new Map(),storage=new Map(),loads=[];
 let root=null,disposals=0,transportReleases=0,serial=0,domWrites=0;
 const document={readyState:'loading',getElementById:id=>id==='ob-mini-suite-app'?root:null,addEventListener:(name,fn)=>{documentHandlers[name]=fn;},createElement:()=>{
  const element={parentNode:null,draft:null};let markup='';Object.defineProperty(element,'innerHTML',{get:()=>markup,set:value=>{domWrites++;markup=String(value);if(element.draft)element.draft.connected=false;element.draft=null;}});return element;
 },body:{appendChild:e=>{root=e;e.parentNode=document.body;return e;},removeChild:e=>{if(e.draft)e.draft.connected=false;e.parentNode=null;if(root===e)root=null;}}};
 const sandbox={console,JSON,Promise,URLSearchParams,atob,document,API_ROOT:'https://example.invalid/api',location:{pathname:'/mini-suite/owner/reader-a',search:'',hash:''},history:{replaceState(){}},sessionStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,String(v))},setTimeout:(fn,ms)=>{timeouts.push({fn,ms});return ++serial;},clearTimeout(){},setInterval:(fn,ms)=>{const id=++serial;intervals.set(id,{fn,ms});return id;},clearInterval:id=>intervals.delete(id),addEventListener:(name,fn)=>{handlers[name]=fn;},rememberPlainPublicShell(){},addStyle(){},fetch(){throw Error('Network prohibited');},releaseMiniRtcSurface(){transportReleases++;},OB_READER_OPERATIONS:{dispose(){disposals++;}},loadMiniSuite(tab){if(tab)sandbox.miniSuiteState.tab=tab;loads.push({tab,root});return Promise.resolve();}};
 sandbox.window=sandbox;storage.set('ob_mini_suite_token',jwt('reader-a',1));vm.createContext(sandbox);new vm.Script(credentials+rootFunction+lifecycle+events+actualBoot,{filename:'native-mini-suite-lifecycle.js'}).runInContext(sandbox);
 documentHandlers.DOMContentLoaded();
 return {sandbox,handlers,storage,timeouts,intervals,loads,get root(){return root;},counts:()=>({disposals,transportReleases,domWrites}),dirty(){sandbox.miniSuiteState.tab='operations';root.draft={value:'73',connected:true,dirty:true};return root.draft;},poll(){assert.equal(intervals.size,1);[...intervals.values()][0].fn();}};
}
test('all actual delayed boot callbacks preserve dirty reader form, value and selected tab',()=>{
 const f=fixture(),initialRoot=f.root,draft=f.dirty(),before=f.counts();
 assert.deepEqual(f.timeouts.map(x=>x.ms),[250,900,1800,3600,6500]);for(const timer of f.timeouts)timer.fn();
 assert.equal(f.root,initialRoot);assert.equal(f.root.draft,draft);assert.equal(draft.value,'73');assert.equal(draft.connected,true);assert.equal(draft.dirty,true);assert.equal(f.sandbox.miniSuiteState.tab,'operations');assert.equal(f.loads.length,1);assert.equal(f.intervals.size,1);assert.deepEqual(f.counts(),before);
});
test('normal polling still refreshes data without reinitializing the form or creating another poll',()=>{
 const f=fixture(),draft=f.dirty(),before=f.counts();f.poll();f.poll();assert.equal(f.loads.length,3);assert.equal(f.loads[1].tab,undefined);assert.equal(f.root.draft,draft);assert.equal(draft.connected,true);assert.equal(f.sandbox.miniSuiteState.tab,'operations');assert.equal(f.intervals.size,1);assert.deepEqual(f.counts(),before);
});
test('same-principal credential rotation is detected by polling and disposes the stale form once',()=>{
 const f=fixture(),draft=f.dirty(),context=f.sandbox.miniSuiteContext();f.storage.set('ob_mini_suite_token',jwt('reader-a',2));f.poll();
 assert.equal(draft.connected,false);assert.equal(f.counts().disposals,1);assert.equal(f.sandbox.miniSuiteContextCurrent(context),false);assert.equal(f.loads.length,2);assert.equal(f.loads[1].tab,'live');assert.equal(f.intervals.size,1);const counts=f.counts();f.sandbox.bootMiniSuiteRoute();assert.deepEqual(f.counts(),counts);assert.equal(f.loads.length,2);
});
test('new reader route and credential scrub prior private data and restart one owned shell',()=>{
 const f=fixture(),draft=f.dirty();f.sandbox.miniSuiteState.data={private:'old-reader'};f.sandbox.miniSuiteState.messages=[{private:'old'}];f.storage.set('ob_mini_suite_token',jwt('reader-b',1));f.sandbox.location.pathname='/mini-suite/owner/reader-b';f.handlers.popstate();
 assert.equal(draft.connected,false);assert.equal(f.sandbox.miniSuiteState.data,null);assert.equal(f.sandbox.miniSuiteState.messages.length,0);assert.equal(f.sandbox.miniSuiteState.principalKey,'mini|reader-b');assert.equal(f.counts().disposals,1);assert.equal(f.loads.length,2);assert.equal(f.intervals.size,1);
});
test('route exit disposes controller, poll, shell and transport; stale native GET cannot restore it',async()=>{
 const f=fixture(),draft=f.dirty(),context=f.sandbox.miniSuiteContext();let resolveResponse;f.sandbox.fetch=()=>new Promise(resolve=>{resolveResponse=resolve;});const pending=f.sandbox.miniApi('/experts/mini-suite/me');pending.catch(()=>{});f.sandbox.location.pathname='/workspaces';f.handlers.popstate();assert.equal(f.root,null);assert.equal(draft.connected,false);assert.equal(f.intervals.size,0);assert.equal(f.sandbox.miniSuiteState.routeOwner,null);assert.equal(f.counts().disposals,1);assert.ok(f.counts().transportReleases>=1);assert.equal(f.sandbox.miniSuiteContextCurrent(context),false);resolveResponse({ok:true,json:async()=>({private:'stale'})});await assert.rejects(pending,error=>error.code==='mini_suite_context_stale');assert.equal(f.root,null);
 f.sandbox.location.pathname='/mini-suite/owner/reader-a';f.handlers.popstate();assert.ok(f.root);assert.equal(f.loads.length,2);assert.equal(f.intervals.size,1);f.handlers.pageshow();assert.equal(f.loads.length,2);
});
test('pagehide disposes the owned route and pageshow restores once for bfcache',()=>{
 const f=fixture(),draft=f.dirty();f.handlers.pagehide();assert.equal(draft.connected,false);assert.equal(f.root,null);assert.equal(f.intervals.size,0);assert.equal(f.counts().disposals,1);f.handlers.pageshow();assert.ok(f.root);assert.equal(f.loads.length,2);assert.equal(f.intervals.size,1);f.handlers.pageshow();assert.equal(f.loads.length,2);assert.equal(f.counts().disposals,1);
});
