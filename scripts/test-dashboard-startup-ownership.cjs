'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const html=fs.readFileSync(process.env.OWNLYBIZ_FRONTEND_SOURCE||path.join(__dirname,'../index.html'),'utf8');
function section(a,b){const i=html.indexOf(a),j=html.indexOf(b,i+a.length);assert(i>=0&&j>i,a);return html.slice(i,j);}
const coordinator=section('// Initial dashboard visibility follows the real profile/data projection.','// THE single function for all dashboard loading.');
const owner=section('// THE single function for all dashboard loading.','\n// \\u2500\\u2500\\u2500 URL routing:');
const profile=section('// Fix 2: loadSettings - fetches /me/dashboard, stores slug into _currentExpert','// Fix 3: loadClients - enhanced with client detail view');
const canonical=section('  function applyDashRoute(route,generation){','  function applyAdminRoute(route){');
const switchOwner=section('  const _origSwitchView=window.switchView;','  /* ── Logout');
const clientInit=section('    // Canonical admin routes','    var _qe=new URLSearchParams(window.location.search).get(\'expert\');');
const adminProfile=section('// loadSettings: when admin context, fetch from admin endpoint', '// loadExpertPricing: when admin context, use rates');
const legacyPlan=html.includes('  function loadPlan(){')?section('  function loadPlan(){','  var _origSaveSettingsPlan=window.saveSettingsBlock;'):'';
const legacyCold=html.includes('var rawPath = (window.location.pathname')?section('var rawPath = (window.location.pathname','\n})();'):'';
const flush=async()=>{for(let n=0;n<12;n++)await Promise.resolve();};
function fixture(){
 const storage=new Map([['ob_t','token-a'],['ob_u',JSON.stringify({id:'a',role:'expert',slug:'alice'})]]),requests=[],timers=[],listeners={},plans=[],projections=[],views=[],errors=[];
 const ctx={window:null,location:{pathname:'/dash/alice/live-session',search:'?session=fixture-session'},sessionStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,String(v))},
 document:{readyState:'loading',querySelector:s=>s==='#view-3.active'?{}:s==='#view-3 .db-main'?{firstChild:null,insertBefore:n=>errors.push(n.textContent)}:null,querySelectorAll:()=>[],getElementById:()=>null,createElement:()=>({style:{},setAttribute(){}}),addEventListener:(k,f)=>(listeners[k]||=[]).push(f)},
 setTimeout:(fn,ms)=>(timers.push({fn,ms}),timers.length),clearTimeout(){},AbortController,Promise,Error,JSON,Object,decodeURIComponent,URLSearchParams,CustomEvent:class{constructor(type,options){this.type=type;this.detail=options?.detail;}},
 fetch:(url,options={})=>new Promise((resolve,reject)=>{const r={path:new URL(url).pathname,options,resolve,reject};requests.push(r);options.signal?.addEventListener('abort',()=>reject(Object.assign(new Error('aborted'),{name:'AbortError'})),{once:true});}),
 dispatchEvent(){},switchView:n=>views.push(n),loadClients(){},_applyProfile:p=>projections.push(p),loadExpertPricing(){},obSelectPlan:p=>plans.push(p),ensurePlanSettings(){},_markRouteReady(){},tok:()=>storage.get('ob_t'),BASE:'https://fixture.invalid',routeApplicationGeneration:1,applyingRoute:false,
 supportSessionActive:()=>false,userRole:()=>JSON.parse(storage.get('ob_u')||'{}').role,liveSessionParam:()=> 'fixture-session',dashRouteStillCurrent:()=>true,findByOnclick:()=>null,dashboardPanelReady:()=>true,dbNav(){},history:{replaceState(){}},clean:x=>String(x||'')};
 ctx.window=ctx;vm.createContext(ctx);for(const code of [coordinator,owner,profile,legacyPlan,legacyCold,canonical])vm.runInContext(code,ctx);
 const respond=(r,data,status=200)=>r.resolve({ok:status>=200&&status<300,status,json:async()=>data});
 const runTimers=ms=>timers.filter(t=>t.ms===ms&&!t.ran).forEach(t=>{t.ran=true;t.fn();});
 const select=(id,credential='token-'+id,role='expert')=>{storage.set('ob_t',credential);storage.set('ob_u',JSON.stringify({id,role,slug:id}));ctx.location.pathname='/dash/'+id+'/live-session';};
 return{ctx,storage,requests,timers,listeners,plans,projections,views,errors,respond,runTimers,select};
}
test('actual canonical and legacy cold-route owners perform one account load, then reuse its profile for plan',async()=>{
 const f=fixture();f.ctx.applyDashRoute({slug:'alice',panel:'live-session'},1);(f.listeners.DOMContentLoaded||[]).forEach(fn=>fn());f.runTimers(300);
 assert.equal(f.requests.length,1);f.respond(f.requests[0],{profile:{slug:'alice'}});await flush();f.runTimers(350);
 assert.equal(f.requests.filter(r=>r.path==='/api/auth/me').length,1);
 f.respond(f.requests.find(r=>r.path==='/api/auth/me'),{user:{id:'a'},profile:{subscription_plan:'scale'}});f.respond(f.requests.at(-1),{profile:{slug:'alice'}});await flush();assert.deepEqual(f.plans,['scale']);
});
test('same account and slug share the exact pending dashboard promise under a slow response',()=>{
 const f=fixture(),a=f.ctx.loadDashboard('alice'),b=f.ctx.loadDashboard('alice');assert(a&&typeof a.then==='function');assert.equal(a,b);assert.equal(f.requests.length,1);
});
test('account switch gets a new operation and old completion cannot publish or clear it',async()=>{
 const f=fixture(),old=f.ctx.loadDashboard('alice');f.select('bob');const next=f.ctx.loadDashboard('bob');assert.notEqual(old,next);f.respond(f.requests[0],{profile:{slug:'alice'}});await old;assert.equal(f.requests.length,2);assert.equal(f.ctx.loadDashboard('bob'),next);f.respond(f.requests[1],{profile:{slug:'bob'}});await next;assert.equal(f.requests.filter(r=>r.path==='/api/auth/me').length,1);
});
test('credential rotation fences an old profile response and plan projection',async()=>{
 const f=fixture();f.ctx.OB_DASHBOARD_FIRST_PAINT.begin('alice');const p=f.ctx.loadSettings();f.storage.set('ob_t','rotated');f.respond(f.requests[0],{user:{id:'a'},profile:{subscription_plan:'scale'}});f.respond(f.requests[1],{profile:{slug:'alice'}});await p;assert.deepEqual(f.plans,[]);assert.deepEqual(f.projections,[]);
});
test('leaving dashboard before response cannot reopen it or render profile data',async()=>{
 const f=fixture(),p=f.ctx.loadDashboard('alice');f.ctx.location.pathname='/login';f.respond(f.requests[0],{profile:{slug:'alice'}});await p;assert.equal(f.requests.length,1);assert.deepEqual(f.views,[]);
});
test('role or account identity drift with unchanged token cannot reuse or publish old load',async()=>{
 const f=fixture(),old=f.ctx.loadDashboard('alice');f.select('alice','token-a','admin');const next=f.ctx.loadDashboard('alice');assert.notEqual(old,next);assert.match(f.requests[1].path,/admin\/experts\/by-slug/);f.respond(f.requests[0],{profile:{slug:'alice'}});await old;assert.equal(f.requests.length,2);assert.deepEqual(f.views,[]);
});
test('direct settings navigation loads fresh account data and legacy free plan maps to starter',async()=>{
 const f=fixture();f.ctx.OB_DASHBOARD_FIRST_PAINT.begin('alice');let p=f.ctx.loadSettings();f.respond(f.requests[0],{user:{id:'a'},profile:{subscription_plan:'free'}});f.respond(f.requests[1],{profile:{slug:'alice'}});await p;assert.deepEqual(f.plans,['starter']);
 p=f.ctx.loadSettings();assert.equal(f.requests.length,4);f.respond(f.requests[2],{user:{id:'a'},profile:{subscription_plan:'pro'}});f.respond(f.requests[3],{profile:{slug:'alice'}});await p;assert.deepEqual(f.plans,['starter','pro']);
});
test('a completed dashboard load is not a cache; a later reload after profile mutation reads again',async()=>{
 const f=fixture(),first=f.ctx.loadDashboard('alice');f.respond(f.requests[0],{profile:{slug:'alice'}});await first;f.respond(f.requests[1],{user:{id:'a'},profile:{subscription_plan:'pro'}});f.respond(f.requests[2],{profile:{slug:'alice'}});await flush();const next=f.ctx.loadDashboard('alice');assert.notEqual(next,first);assert.equal(f.requests.length,4);f.respond(f.requests[3],{profile:{slug:'alice'}});await next;f.respond(f.requests[4],{user:{id:'a'},profile:{subscription_plan:'scale'}});f.respond(f.requests[5],{profile:{slug:'alice'}});await flush();assert.deepEqual(f.plans,['pro','scale']);
});
test('dashboard failure releases the pending operation for a fresh explicit retry',async()=>{
 const f=fixture(),first=f.ctx.loadDashboard('alice');f.requests[0].reject(new Error('offline'));await first;assert(f.errors.length>0);const before=f.requests.length,next=f.ctx.loadDashboard('alice');assert.notEqual(first,next);assert.equal(f.requests.length,before+1);
});
test('existing twelve-second first-paint timeout releases the load without extending it',async()=>{
 const f=fixture(),first=f.ctx.loadDashboard('alice');assert.equal(f.timers[0].ms,12000);f.runTimers(12000);await first;const before=f.requests.length;f.ctx.loadDashboard('alice');assert.equal(f.requests.length,before+1);
});
test('login and wrong-role guards preserve redirect behavior without a request',()=>{
 const f=fixture();f.storage.delete('ob_t');f.ctx.loadDashboard('alice');assert.equal(f.requests.length,0);assert.match(f.storage.get('ob_next'),/^\/dash\/alice\/live-session/);f.select('alice','token-c','client');f.ctx.loadDashboard('alice');assert.equal(f.ctx.location.href,'/');assert.equal(f.requests.length,0);
});
test('actual legacy switchView loader stays available outside canonical routes but does not duplicate /dash loads',()=>{
 const f=fixture();let calls=0;Object.assign(f.ctx,{READY:true,Auth:{isExpert:true},loadExpertDashboard:()=>calls++,loadMarketing(){}});vm.runInContext(switchOwner,f.ctx);f.ctx.switchView(3);f.runTimers(160);assert.equal(calls,0);f.ctx.location.pathname='/login';f.ctx.switchView(3);f.runTimers(160);assert.equal(calls,1);
});
test('actual generic init no longer competes with expert or admin route owners',()=>{
 const f=fixture();let experts=0,admins=0;Object.assign(f.ctx,{Auth:{ok:true,isExpert:true,isAdmin:false},loadExpertDashboard:()=>experts++,loadAdminDashboard:()=>admins++});vm.runInContext(clientInit,f.ctx);assert.equal(experts,0);f.ctx.Auth.isAdmin=true;f.ctx.location.pathname='/admin';vm.runInContext(clientInit,f.ctx);assert.equal(admins,0);
});

function adminFixture(){
 const f=fixture();f.select('admin','admin-token','admin');
 Object.assign(f.ctx,{_isAdminCtx:()=>true,_adminPath:p=>'https://fixture.invalid/api/admin/experts/'+f.ctx._adminViewingExpertId+p,_fixDashboardDate(){},setExpertOnlineStatus(){},console:{error(){}}});
 vm.runInContext(adminProfile,f.ctx);
 f.view=(id,slug)=>{f.ctx._adminViewingExpertId=id;f.ctx._adminViewingExpertSlug=slug;f.ctx.location.pathname='/dash/'+slug+'/settings';f.ctx.OB_DASHBOARD_FIRST_PAINT.begin(slug);f.ctx.loadSettings();};
 return f;
}
test('admin settings plan comes from the current viewed expert and is refreshed on expert switch',async()=>{
 const f=adminFixture();f.view('expert-1','alice');f.respond(f.requests[0],{user:{id:'expert-1'},profile:{subscription_plan:'scale'}});f.respond(f.requests[1],{});await flush();assert.deepEqual(f.plans,['scale']);
 f.view('expert-2','bob');f.respond(f.requests[2],{user:{id:'expert-2'},profile:{subscription_plan:'free'}});f.respond(f.requests[3],{});await flush();assert.deepEqual(f.plans,['scale','starter']);assert.equal(f.requests.filter(r=>r.path==='/api/auth/me').length,0);
});
test('late admin viewed-expert profile cannot overwrite the next expert plan or fields',async()=>{
 const f=adminFixture();f.view('expert-1','alice');f.ctx._adminViewingExpertId='expert-2';f.ctx._adminViewingExpertSlug='bob';
 f.respond(f.requests[0],{user:{id:'expert-1'},profile:{subscription_plan:'scale'}});f.respond(f.requests[1],{});await flush();assert.deepEqual(f.plans,[]);assert.deepEqual(f.projections,[]);
});
test('admin credential change fences the prior expert profile and plan',async()=>{
 const f=adminFixture();f.view('expert-1','alice');f.storage.set('ob_t','new-admin-token');f.respond(f.requests[0],{user:{id:'expert-1'},profile:{subscription_plan:'scale'}});f.respond(f.requests[1],{});await flush();assert.deepEqual(f.plans,[]);assert.deepEqual(f.projections,[]);
});

test('actual SEO save followed by settings navigation reads fresh profile data with no response cache',async()=>{
 const f=fixture();f.ctx.OB_DASHBOARD_FIRST_PAINT.begin('alice');let p=f.ctx.loadSettings();f.respond(f.requests[0],{user:{id:'a'},profile:{subscription_plan:'pro'}});f.respond(f.requests[1],{profile:{slug:'alice',meta_title:'Before'}});await p;
 const fields={'sfield-slug':'alice','sfield-meta-title':'After'};f.ctx.document.getElementById=id=>Object.hasOwn(fields,id)?{value:fields[id]}:null;
 Object.assign(f.ctx,{token:()=>f.storage.get('ob_t'),toastMsg(){},api:(url,options)=>f.ctx.fetch('https://fixture.invalid/api'+url,options).then(r=>r.json())});
 vm.runInContext(section('\t  function readText(id){','\t\t  window.obSaveSeoSettings = saveSeoSettings;'),f.ctx);
 const saving=f.ctx.saveSeoSettings();assert.equal(f.requests[2].path,'/api/auth/me');assert.equal(f.requests[2].options.method,'PUT');assert.equal(JSON.parse(f.requests[2].options.body).meta_title,'After');f.respond(f.requests[2],{success:true});assert.equal(await saving,true);
 p=f.ctx.loadSettings();assert.equal(f.requests[3].path,'/api/auth/me');f.respond(f.requests[3],{user:{id:'a'},profile:{subscription_plan:'scale'}});f.respond(f.requests[4],{profile:{slug:'alice',meta_title:'After'}});await p;assert.deepEqual(f.plans,['pro','scale']);assert.equal(f.projections.at(-1).meta_title,'After');
});
