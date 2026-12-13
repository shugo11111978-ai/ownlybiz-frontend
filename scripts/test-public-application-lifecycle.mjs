import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {mountDemo} from '../assets/public-demo.mjs';
import * as contract from '../assets/public-route-contract.mjs';
const read=file=>fs.readFileSync(new URL('../'+file,import.meta.url),'utf8');

// Execute the actual router against a bounded synthetic DOM. Auth internals
// have separate actual-module tests; this verifies when the router revokes them.
function routerFixture({throwOnPage=null}={}) {
 const events={document:{},window:{}},mounts=[],mountUrls=[],releases=[],requests=[],meta=new Map(),fallback=[],pushes=[],commits=[],commitWaiters=[];
 let href='https://ownlybiz.com/login';
 const location={get href(){return href;},get pathname(){return new URL(href).pathname;},get search(){return new URL(href).search;},get origin(){return new URL(href).origin;},reload(){fallback.push('reload');},assign(url){fallback.push(url);},replace(url){fallback.push('replace:'+url);}};
 const history={state:{},replaceState(state,_title,url){this.state=state;href=new URL(url,href).href;},pushState(state,_title,url){pushes.push(url);this.replaceState(state,_title,url);}};
 const classes={toggle(){},contains(){return true;}};
 function element() {const attrs={};return {attrs,classList:classes,setAttribute(key,value){attrs[key]=value;},getAttribute:key=>attrs[key],hasAttribute:key=>Object.hasOwn(attrs,key),focus(){},remove(){},append(){},querySelector(){return null;},querySelectorAll(){return [];}};}
 const root=element();root.replaceChildren=()=>{};
 const route=(path,page)=>({path,page,content:'<h1>'+page+'</h1>',title:page,description:page,canonical:'https://ownlybiz.com'+path,robots:page==='login'?'noindex,nofollow':'index,follow',image:'',type:'website',twitterCard:'summary',schema:null});
 const routes={'/login':route('/login','login'),'/':route('/','home'),'/signup':route('/signup','signup')};const article=route('/blog/a-guide','blog');article.image='/assets/guide.webp';article.twitterCard='summary_large_image';
 const data={version:1,routes,articles:[article.path]};
 const document={readyState:'complete',documentElement:{getAttribute:()=> '1'},body:{append(){},classList:classes},head:{querySelector:selector=>meta.get(selector)||null,append(node){if(node.rel)meta.set('link[rel="canonical"]',node);else for(const key of ['name','property'])if(node.attrs[key])meta.set(`meta[${key}="${node.attrs[key]}"]`,node);}},
  getElementById(id){return id==='ob-public-application-data'?{textContent:JSON.stringify(data)}:id==='ob-public-route'?root:null;},querySelector:()=>null,querySelectorAll:()=>[],
  createElement(tag){const node=element();if(tag==='template')node.content={querySelector:()=>null,querySelectorAll:()=>[]};return node;},
  addEventListener(type,fn){events.document[type]=fn;},dispatchEvent(event){
    if (event.type!=='ob:public-route') return;
    commits.push(event.detail.path);
    for (const waiter of [...commitWaiters]) if (waiter.path===event.detail.path) waiter.finish();
  }};
 const window={scrollX:0,scrollY:0,scrollTo(){},addEventListener(type,fn){events.window[type]=fn;}};
 const fetch=(url,options)=>new Promise(resolve=>requests.push({url,signal:options.signal,resolve}));
 const source=read('assets/public-router.mjs').replace(/^import .*;\n/gm,'');
 vm.runInNewContext(source,{...contract,window,document,location,history,URL,AbortController,Event,CustomEvent:class{constructor(type,init){this.type=type;this.detail=init?.detail;}},requestAnimationFrame:()=>1,fetch,
  mountPublicPage(_root,page,options){assert.equal(_root,root,'one public document root');assert.equal(options.url.href,href,'controller sees committed URL');mounts.push(page.page);mountUrls.push(options.url.href);if(page.page===throwOnPage)throw new Error('Synthetic controller mount failure');return()=>releases.push(page.page);}});
 const click=path=>events.document.click({button:0,preventDefault(){},target:{closest:()=>({getAttribute:key=>key==='href'?path:null,hasAttribute:()=>false})}});
 const pop=path=>{href='https://ownlybiz.com'+path;events.window.popstate({state:{scroll:[0,0]}});};
 const settle=request=>request.resolve({ok:true,redirected:false,url:'https://ownlybiz.com'+article.path,headers:{get:()=>contract.ROUTE_MEDIA},json:async()=>({version:1,route:article})});
 const committed=(path,action)=>new Promise((resolve,reject)=>{
   const waiter={path,finish(){clearTimeout(deadline);commitWaiters.splice(commitWaiters.indexOf(waiter),1);resolve();}};
   const deadline=setTimeout(()=>{commitWaiters.splice(commitWaiters.indexOf(waiter),1);reject(new Error('Expected public route commit was not observed: '+path));},1000);
   commitWaiters.push(waiter);
   try {action();} catch (error) {clearTimeout(deadline);commitWaiters.splice(commitWaiters.indexOf(waiter),1);reject(error);}
 });
 // A cancelled request intentionally emits no route commit. Deliver its response
 // and cross one event-loop boundary so all cross-realm Promise jobs drain; this
 // is not a guessed number of microtask ticks or a wall-clock sleep.
 const settleCancelled=async request=>{assert.equal(request.signal.aborted,true);settle(request);await new Promise(setImmediate);};
 return {events,mounts,mountUrls,releases,requests,root,click,pop,settle,settleCancelled,committed,commits,meta,fallback,pushes,article};
}
const first=routerFixture();first.click('/blog/a-guide');
assert.deepEqual(first.releases,['login'],'login cancelled synchronously before article resolves');assert.equal(first.requests.length,1);assert.equal(first.root.inert,true);
first.pop('/login');assert.equal(first.requests[0].signal.aborted,true);assert.deepEqual(first.mounts,['login','login'],'return to current remounts cancelled form');assert.equal(first.root.inert,false);
await first.settleCancelled(first.requests[0]);assert.deepEqual([...first.mounts],['login','login'],'stale article never mounts');assert.deepEqual(first.commits,[]);
const cached=routerFixture();cached.pop('/blog/a-guide');assert.deepEqual(cached.releases,['login']);
cached.events.window.pagehide();assert.equal(cached.requests[0].signal.aborted,true);assert.equal(cached.root.attrs['aria-busy'],'false');
cached.events.window.pageshow({persisted:true});assert.equal(cached.requests.length,2,'BFcache retries the restored URL, not stale Login');assert.deepEqual(cached.mounts,['login']);
await cached.settleCancelled(cached.requests[0]);assert.deepEqual([...cached.mounts],['login']);assert.deepEqual(cached.commits,[]);
await cached.committed('/blog/a-guide',()=>cached.settle(cached.requests[1]));assert.deepEqual([...cached.mounts],['login','blog']);assert.equal(cached.root.inert,false);assert.equal(cached.root.attrs['aria-busy'],'false');
assert.equal(cached.meta.get('meta[name="twitter:card"]').content,'summary_large_image');
await cached.committed('/',()=>cached.click('/'));assert.equal(cached.meta.get('meta[name="twitter:card"]').content,'summary');assert.deepEqual(cached.fallback,[]);assert.deepEqual(cached.commits,['/blog/a-guide','/']);

const signup=routerFixture();
await signup.committed('/signup',()=>signup.click('/signup?plan=scale&interval=annual&entry=pricing'));
assert.equal(signup.mountUrls.at(-1),'https://ownlybiz.com/signup?plan=scale&interval=annual&entry=pricing');
await signup.committed('/signup',()=>signup.pop('/signup?plan=pro&interval=monthly'));
assert.equal(signup.mountUrls.at(-1),'https://ownlybiz.com/signup?plan=pro&interval=monthly');
assert.deepEqual(signup.releases,['login','signup'],'query-only Back retires previous signup');
await signup.committed('/',()=>signup.click('/'));
await signup.committed('/signup',()=>signup.pop('/signup?plan=scale&interval=annual&entry=pricing'));
signup.events.window.pagehide();signup.events.window.pageshow({persisted:true});
assert.equal(signup.mountUrls.at(-1),'https://ownlybiz.com/signup?plan=scale&interval=annual&entry=pricing');
assert.deepEqual(signup.fallback,[],'ordinary signup entry/Exit/Back use the existing document');
assert.equal(signup.requests.length,0,'core signup navigation downloads no native document or route payload');

const failedMount=routerFixture({throwOnPage:'signup'});
failedMount.click('/signup?plan=pro');
assert.deepEqual(failedMount.pushes,['/signup?plan=pro']);
assert.deepEqual(failedMount.fallback,['replace:https://ownlybiz.com/signup?plan=pro'],'committed mount failure replaces rather than adding another history entry');
assert.equal(failedMount.meta.get('link[rel="canonical"]').href,'https://ownlybiz.com/signup');
assert.deepEqual(failedMount.commits,[],'failed controller emits no successful route event');

// Actual tracking functions: revisits each produce one view, while repeated boot
// and consent callbacks within that navigation retain their normal dedupe.
const tracking=read('assets/platform-tracking.js');
const begin=tracking.indexOf('  function routeEventKey('),end=tracking.indexOf('  function trackSignupStarted(){',begin);
let pathname='/',sent=[];const state={config:{},routeDedupe:{'signup_started|signup-flow':true,'purchase|protected':true}};
const context={state,location:{get pathname(){return pathname;}},sanitizePath:value=>value,routeRoot:()=>pathname.slice(1),routePageType:()=>pathname.slice(1)||'home',scopeAllowed:()=>true,globalEnabled:()=>true,analyticsConsent:()=>true,marketingConsent:()=>false,activeSignupFunnel:()=>false,activate(){},track(name){sent.push(name+':'+pathname);}};
vm.createContext(context);vm.runInContext(tracking.slice(begin,end),context);
context.trackRouteEvents();context.trackRouteEvents();pathname='/features';context.trackPublicRoute();context.trackRouteEvents();pathname='/';context.trackPublicRoute();context.trackRouteEvents();
assert.deepEqual(sent,['page_view:/','page_view:/features','page_view:/']);assert.equal(state.routeDedupe['signup_started|signup-flow'],true);assert.equal(state.routeDedupe['purchase|protected'],true);

// Actual demo controller: unload on route/pagehide, restore exact source on
// retained-DOM remount, no automatic play and no duplicate cleanup.
const demoSrc='/assets/ownlybiz-demo-75s-d2d7a094.mp4',attrs={src:demoSrc};let loads=0,pauses=0;
const base={addEventListener(){},classList:{contains:()=>true},getClientRects:()=>[],getBoundingClientRect:()=>({height:0}),style:{}};
const video={...base,dataset:{},paused:true,ended:false,getAttribute:key=>attrs[key]||null,setAttribute(key,value){attrs[key]=value;},removeAttribute(key){delete attrs[key];},querySelectorAll:()=>[],load(){loads++;},pause(){pauses++;},play(){assert.fail('mount never autoplays');}};
const play={...base,disabled:true};const home={...base,isConnected:true};const header={...base};const section={...base,querySelector:()=>header};
const nodes={'ob-demo-player':{...base},'ob-demo-video':video,'ob-demo-play':play,'ob-demo-error':{...base},'mkt-page-home':home,'ownlybiz-demo':section,'ob-demo-title':{...base}};
const demoRoot={querySelector:selector=>nodes[selector.slice(1)]||null,closest:()=>({...base,querySelector:()=>null})};
const priorWindow=globalThis.window,priorDocument=globalThis.document;
globalThis.window={addEventListener(){}};globalThis.document={};
try {const cleanup=mountDemo(demoRoot);cleanup();cleanup();assert.equal(attrs.src,undefined);assert.equal(loads,1);assert.equal(pauses,1);const restored=mountDemo(demoRoot);assert.equal(attrs.src,demoSrc);assert.equal(loads,2);assert.equal(play.disabled,false);restored();assert.equal(loads,3);} finally {globalThis.window=priorWindow;globalThis.document=priorDocument;}
console.log(JSON.stringify({status:'PASS',contracts:'router departure/stale fetch/BFcache reconciliation, destination card, navigation view ownership, demo unload/remount',externalRequests:0}));
