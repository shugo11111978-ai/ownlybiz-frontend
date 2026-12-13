'use strict';
// Synthetic VM/DOM contract checks. No browser, credentials, or network.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{test}=require('node:test');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const script=fs.readFileSync(path.join(__dirname,'../assets/password-recovery.js'),'utf8');
const policy=fs.readFileSync(path.join(__dirname,'../assets/password-policy.js'),'utf8');
const settle=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};
function harness({pathname='/luna',search='',expert='luna',hostname='staging.vercel.app',timeout=false}={}){
  const calls=[],redirects=[],historyCalls=[],nodes=new Map(); let nextResponse=null;
  const document={activeElement:null,title:'',documentElement:{hasAttribute:()=>true},addEventListener(){}};
  class Element{
    constructor(tag){this.tagName=tag;this.children=[];this.attributes={};this.dataset={};this.style={setProperty:(k,v)=>{this.style[k]=v;}};this.value='';this.disabled=false;this.hidden=false;this.isConnected=false;this.listeners={};this._text='';}
    set id(v){this.attributes.id=v;nodes.set(v,this);}get id(){return this.attributes.id;}
    setAttribute(k,v){this.attributes[k]=String(v);if(k==='id')this.id=v;if(k==='class')this.className=v;if(k==='type')this.type=v;if(k==='hidden')this.hidden=true;}
    removeAttribute(k){delete this.attributes[k];}
    appendChild(el){this.children.push(el);el.parentNode=this;el.isConnected=true;return el;}
    remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(x=>x!==this);this.isConnected=false;}
    addEventListener(k,v){this.listeners[k]=v;}
    focus(){document.activeElement=this;}
    reportValidity(){return this.querySelectorAll('input').filter(e=>e.attributes.required!==undefined&&!e.disabled).every(e=>e.value&&(!e.attributes.minlength||e.value.length>=Number(e.attributes.minlength)));}
    get firstElementChild(){return this.children[0];}
    set textContent(v){this._text=String(v);this.children=[];}get textContent(){return this._text+this.children.map(x=>x.textContent).join('');}
    querySelectorAll(selector){const parts=selector.split(',');const match=el=>parts.some(s=>{s=s.trim();if(s[0]==='#')return el.id===s.slice(1);if(s[0]==='.')return(el.className||'').split(' ').includes(s.slice(1));const m=s.match(/^\[([^=\]]+)(?:=["']?([^"'\]]+)["']?)?\]$/);return m?el.attributes[m[1]]!==undefined&&(!m[2]||el.attributes[m[1]]===m[2]):el.tagName===s;});const out=[];function walk(el){for(const child of el.children){if(match(child))out.push(child);walk(child);}}walk(this);return out;}
    querySelector(s){return this.querySelectorAll(s)[0]||null;}
    set innerHTML(value){this.children=[];const stack=[this];const tokens=String(value).match(/<[^>]+>|[^<]+/g)||[];for(const token of tokens){if(token.startsWith('</')){stack.pop();continue;}if(token[0]!=='<'){stack[stack.length-1]._text+=token;continue;}const name=token.match(/^<([a-z0-9-]+)/i);if(!name)continue;const el=new Element(name[1]);const attrs=token.slice(name[0].length,-1);for(const m of attrs.matchAll(/([^\s=]+)(?:="([^"]*)")?/g))el.setAttribute(m[1],m[2]===undefined?'':m[2]);stack[stack.length-1].appendChild(el);if(!['input','img','br','meta','link'].includes(el.tagName))stack.push(el);}}
  }
  document.head=new Element('head');document.body=new Element('body');document.createElement=t=>new Element(t);document.getElementById=id=>nodes.get(id)||null;
  const location={pathname,search,hostname,hash:'',origin:'https://'+hostname,assign:v=>redirects.push(v)};
  const ctx={document,location,history:{state:null,replaceState(_s,_t,value){historyCalls.push(value);const u=new URL(value,location.origin);location.pathname=u.pathname;location.search=u.search;}},URL,URLSearchParams,TextEncoder,AbortController,setTimeout:timeout?function(fn){queueMicrotask(fn);return 1;}:setTimeout,clearTimeout,console,fetch:async(url,init={})=>{
    calls.push({url,init,body:init.body?JSON.parse(init.body):null});
    if(url.includes('/api/domains/lookup?'))return{ok:true,status:200,json:async()=>({slug:expert})};
    if((init.method||'GET')==='GET')return{ok:true,status:200,json:async()=>({expert:{slug:expert,name:'Luna Psychics',theme_color:'#ffeeaa',logo_url:'https://cdn.example.test/luna.png',website_content:JSON.stringify({profile_name:'Luna Psychics'})}})};
    if(nextResponse)return nextResponse(url,init);
    return{ok:true,status:200,json:async()=>({success:true,brand:{name:'Ownlybiz',color:'#C4622D'},sign_in_path:'/login'})};
  }};
  ctx.window=ctx;ctx.obPlatformRouteRoots={'login':1,'reset-password':1};ctx.obClientSignupExpertContext=()=>({expert_slug:expert});ctx._currentExpert={slug:expert,name:'Luna Psychics'};
  ctx.OB_OPS_TARGET_POLICY={target:{api_base:'https://fake-staging.up.railway.app'}};ctx.OBAuthSecurity={secureRequest:ctx.fetch};vm.createContext(ctx);vm.runInContext(policy,ctx);vm.runInContext(script,ctx);
  return{ctx,document,calls,redirects,historyCalls,nodes,Element,response(fn){nextResponse=fn;},source(id,value){const el=new Element('input');el.id=id;el.value=value;document.body.appendChild(el);return el;},form(){return document.body.querySelector('form');},submit(form){return form.onsubmit({preventDefault(){}});},message(form){return form.querySelector('[data-recovery-message]').textContent;}};
}
test('early reset token scrubbing removes token and untrusted expert hints with no-referrer',()=>{
  const document=fs.readFileSync(path.join(__dirname,'../reset-password.html'),'utf8');assert(!/tracking|analytics/.test(document));
  const h=harness({pathname:'/reset-password',search:'?token='+'a'.repeat(64)+'&expert_slug=luna&return_to=https://evil.test'});
  assert.deepEqual(h.historyCalls,['/reset-password']);assert(!h.ctx.location.search.includes('token'));assert.equal(h.document.head.children[0].content,'no-referrer');
});
test('all actual entry points use exact recovery context; platform binding is scoped',()=>{
  for(const [id,email] of [['bov-forgot-password','bov-email'],['bfl-forgot-password','bfl-login-email'],['cl-forgot-password','cl-email'],['pkg-forgot-password','pkg-login-email']])assert.match(html,new RegExp(`id="${id}"[^>]+emailId: '${email}'`));
  assert.match(html,/function clientForgotPasswordFromModal\(\)[\s\S]*?emailId: 'clm-login-email'/);
  assert.match(html,/var forgot=document\.getElementById\('mkt-forgot-password'\)/);
  assert.match(html,/window\.obRequestPasswordReset=function\(\)[\s\S]*?platform: true, emailId: 'mkt-login-email'/);
  assert.doesNotMatch(script,/prompt\(/);
});
test('client recovery preserves booking fields, email, focus and expert brand in each context',async()=>{
  for(const emailId of ['clm-login-email','bov-email','bfl-login-email','cl-email','pkg-login-email','ob-od-auth-email']){
    const h=harness(),source=h.source(emailId,'client@example.test');source.focus();const booking=h.source('unchanged-booking','reserved-time');
    h.ctx.OBPasswordRecovery.open({emailId});await settle();const form=h.form();assert.equal(form.querySelector('input').value,source.value);assert.equal(form.querySelector('[data-recovery-brand]').textContent,'Luna Psychics');
    assert.equal(form.style['--recovery-button-text'],'#171717');await h.submit(form);
    const request=h.calls.find(x=>x.body&&!x.url.endsWith('/context'));assert.deepEqual(request.body,{email:'client@example.test',expert_slug:'luna'});assert.match(h.message(form),/If an account matches/);assert.equal(booking.value,'reserved-time');assert.equal(h.redirects.length,0);
    form.querySelector('[type=button]').onclick();assert.equal(h.document.activeElement,source);assert.equal(booking.value,'reserved-time');
  }
});
test('platform recovery never borrows the client expert context',async()=>{
  const h=harness({pathname:'/login'});h.source('mkt-login-email','expert@example.test');h.ctx.OBPasswordRecovery.open({platform:true,emailId:'mkt-login-email'});await settle();const form=h.form();await h.submit(form);assert.equal(form.querySelector('[data-recovery-brand]').textContent,'Ownlybiz');assert.deepEqual(h.calls.find(x=>x.body&&!x.url.endsWith('/context')).body,{email:'expert@example.test'});
});
test('pending request is single-owner and prevents duplicate submissions',async()=>{
  const h=harness();let resolve;h.response(()=>new Promise(r=>resolve=r));h.ctx.OBPasswordRecovery.open({email:'client@example.test'});await settle();const form=h.form(),first=h.submit(form);await settle();await h.submit(form);assert.equal(h.calls.filter(x=>x.body&&!x.url.endsWith('/context')).length,1);assert(form.querySelector('[type=submit]').disabled);assert(form.querySelector('[type=button]').disabled);resolve({ok:true,status:200,json:async()=>({success:true})});await first;assert(!form.querySelector('[type=submit]').disabled);
});
test('HTTP, malformed200, network and security failures stay visible, never success',async()=>{
  const responses=[()=>Promise.resolve({ok:false,status:503,json:async()=>({error:'Service unavailable'})}),()=>Promise.resolve({ok:false,status:403,json:async()=>({error:'Challenge required'})}),()=>Promise.resolve({ok:false,status:429,json:async()=>({})}),()=>Promise.resolve({ok:true,status:200,json:async()=>({})}),()=>Promise.reject(new Error('Failed to fetch')),()=>Promise.reject(new Error('Security check cancelled.'))];
  for(const response of responses){const h=harness();h.response(response);h.ctx.OBPasswordRecovery.open({email:'client@example.test'});await settle();const form=h.form();await h.submit(form);assert.equal(form.querySelector('[data-recovery-message]').dataset.error,'true');assert.doesNotMatch(h.message(form),/If an account matches/);assert(!form.querySelector('[type=submit]').disabled);}
});
test('reset validates confirmation/UTF8 limit, updates once, and returns only to same expert sign-in',async()=>{
  const h=harness({pathname:'/reset-password',search:'?token='+'b'.repeat(64)+'&expert_slug=foreign&context=signed'});h.response(async()=>({ok:true,status:200,json:async()=>({success:true,brand:{name:'Luna Psychics',color:'#123456'},sign_in_path:'/luna?client_login=1'})}));h.ctx.OBPasswordRecovery.renderResetRoute();await settle();const form=h.form(),input=h.nodes.get('ob-reset-password-input'),confirm=h.nodes.get('ob-reset-password-confirm');
  assert.equal(form.querySelector('[data-recovery-brand]').textContent,'Luna Psychics');input.value='good unique passphrase';confirm.value='different unique passphrase';await h.submit(form);assert.match(h.message(form),/do not match/);assert.equal(h.calls.filter(x=>x.body&&!x.url.endsWith('/context')).length,0);
  input.value=confirm.value='😀'.repeat(19);await h.submit(form);assert.match(h.message(form),/too long/);assert.equal(h.calls.filter(x=>x.body&&!x.url.endsWith('/context')).length,0);
  input.value=confirm.value='new unique password 2026';await h.submit(form);assert.deepEqual(h.calls.find(x=>x.body&&!x.url.endsWith('/context')).body,{token:'b'.repeat(64),context:'signed',new_password:'new unique password 2026'});assert.match(h.message(form),/updated/);assert.equal(input.value,'');assert.equal(h.redirects.length,0);await h.submit(form);assert.equal(h.calls.filter(x=>x.body&&!x.url.endsWith('/context')).length,1);
  h.nodes.get('ob-reset-login-btn').onclick();assert.deepEqual(h.redirects,['/luna?client_login=1']);
});
test('expired or reused reset links return safely to sign-in to request a new link',async()=>{
  const h=harness({pathname:'/reset-password',search:'?token='+'c'.repeat(64)+'&expert_slug=luna'});h.response(()=>Promise.resolve({ok:false,status:400,json:async()=>({code:'password_reset_invalid',error:'Invalid or expired reset token'})}));h.ctx.OBPasswordRecovery.renderResetRoute();await settle();const form=h.form();h.nodes.get('ob-reset-password-input').value=h.nodes.get('ob-reset-password-confirm').value='new unique password 2026';await h.submit(form);assert.match(h.message(form),/expired or has already been used/);assert(form.querySelector('[type=submit]').hidden);assert(!h.nodes.get('ob-reset-new-link').hidden);h.nodes.get('ob-reset-new-link').onclick();await settle();assert.deepEqual(h.redirects,['/login']);
});
test('missing token never submits and expert slug cannot become an external return',async()=>{
  const h=harness({pathname:'/reset-password',search:'?expert_slug=https://evil.test'});h.ctx.OBPasswordRecovery.renderResetRoute();await settle();assert(h.form().querySelector('[type=submit]').hidden);assert.equal(h.calls.filter(x=>x.body&&!x.url.endsWith('/context')).length,0);h.nodes.get('ob-reset-login-btn').onclick();assert.deepEqual(h.redirects,['/login']);
});
test('platform reset stays platform-branded and uses normal sign-in',async()=>{
  const h=harness({pathname:'/reset-password',search:'?token='+'d'.repeat(64)});h.ctx.OBPasswordRecovery.renderResetRoute();await settle();assert.equal(h.form().querySelector('[data-recovery-brand]').textContent,'Ownlybiz');h.nodes.get('ob-reset-login-btn').onclick();assert.deepEqual(h.redirects,['/login']);
});

test('reset response declares privacy headers before general routing',()=>{
  const config=JSON.parse(fs.readFileSync(path.join(__dirname,'../vercel.json'),'utf8'));
  const route=config.routes.find(r=>r.dest==='/reset-password.html');assert(route);assert.equal(route.continue,undefined);assert.match(route.headers['Content-Security-Policy'],/script-src 'self'/);
  assert.equal(route.headers['Referrer-Policy'],'no-referrer');assert.equal(route.headers['Cache-Control'],'no-store');assert.equal(route.headers['X-Robots-Tag'],'noindex,nofollow');
});
test('written reading auth exposes recovery in both entry points',()=>{
  assert.equal((html.match(/OBPasswordRecovery\.open\(\{emailId: &quot;ob-od-auth-email&quot;\}\)/g)||[]).length,2);
});

test('custom-domain legacy reset uses generic recovery without domain lookup or untrusted assets',async()=>{
  const h=harness({pathname:'/reset-password',search:'?token='+'e'.repeat(64),hostname:'lunapsychics.example'});h.ctx.OBPasswordRecovery.renderResetRoute();await settle();assert.equal(h.form().querySelector('[data-recovery-brand]').textContent,'Ownlybiz');assert(!h.calls.some(x=>x.url.includes('/api/domains/lookup')));assert.equal(h.ctx.location.search,'');h.nodes.get('ob-reset-login-btn').onclick();assert.deepEqual(h.redirects,['/login']);
});
test('abortable submit timeout restores controls and reports failure',async()=>{
  const h=harness({pathname:'/login',timeout:true});h.response(()=>new Promise(()=>{}));h.ctx.OBPasswordRecovery.open({platform:true,email:'expert@example.test'});await settle();const form=h.form();await h.submit(form);assert.match(h.message(form),/timed out/);assert(!form.querySelector('[type=submit]').disabled);assert(h.calls.find(x=>x.body&&!x.url.endsWith('/context')).init.signal.aborted);
});
test('late brand response after closing cannot mutate a newly opened platform form',async()=>{
  const h=harness();h.ctx.OBPasswordRecovery.open({email:'client@example.test'});const first=h.form();first.querySelector('[type=button]').onclick();h.ctx.OBPasswordRecovery.open({platform:true,email:'expert@example.test'});await settle();assert.equal(h.form().querySelector('[data-recovery-brand]').textContent,'Ownlybiz');
});

function sourceBetween(first,last){const a=html.indexOf(first),b=html.indexOf(last,a+first.length);assert(a>=0&&b>a,first);return html.slice(a,b);}
test('new-password helper counts Unicode code points and UTF8 bytes without composition rules',()=>{
  const {ctx}=harness(),error=ctx.OBPasswordPolicy.error;
  assert.match(error('12345678901234'),/15 characters/);assert.equal(error('123456789012345'),'');
  assert.match(error('😀'.repeat(14)),/15 characters/);assert.equal(error('😀'.repeat(15)),'');
  assert.equal(error('a'.repeat(72)),'');assert.match(error('a'.repeat(73)),/too long/);
  assert.equal(error('é'.repeat(36)),'');assert.match(error('é'.repeat(37)),/too long/);
  assert.equal(error('  simple lowercase words  '),'');assert.equal(error('lowercase words only'),'');
});
test('reset rejects fewer than 15 code points and preserves fields/token after policy or checker errors',async()=>{
  for(const [status,code,error] of [[400,'password_policy','This password has already appeared in a breach. Choose another unique passphrase.'],[503,'password_policy_unavailable','Password safety check is temporarily unavailable. Please try again.']]){
    const h=harness({pathname:'/reset-password',search:'?token='+'f'.repeat(64)+'&expert_slug=luna'});h.ctx.OBPasswordRecovery.renderResetRoute();await settle();const form=h.form(),input=h.nodes.get('ob-reset-password-input'),confirm=h.nodes.get('ob-reset-password-confirm');
    input.value=confirm.value='😀'.repeat(14);await h.submit(form);assert.match(h.message(form),/15 characters/);assert.equal(h.calls.filter(c=>c.body&&!c.url.endsWith('/context')).length,0);
    const password='  a unique long passphrase  ';input.value=confirm.value=password;h.response(async()=>({ok:false,status,json:async()=>({code,error})}));await h.submit(form);
    assert.equal(h.message(form),error);assert.equal(input.value,password);assert(!input.disabled);assert(!form.querySelector('[type=submit]').hidden);assert(h.nodes.get('ob-reset-new-link').hidden);assert.doesNotMatch(h.message(form),/has been updated/);
    h.response(async()=>({ok:true,status:200,json:async()=>({success:true})}));await h.submit(form);assert.match(h.message(form),/has been updated/);assert.equal(h.calls.filter(c=>c.body&&!c.url.endsWith('/context')).length,2);assert.equal(h.calls.filter(c=>c.body&&!c.url.endsWith('/context'))[1].body.new_password,password);
  }
});
function bookingHarness(kind){
  const h=harness(),c=h.ctx,requests=[],errors=[];let fail=null,commits=0;
  const ids=['bov-name','bov-email','bov-pass','bov-password-hint','bov-auth-error','bfl-name','bfl-email','bfl-password','bfl-login-email','bfl-login-pass','clm-signup-name','clm-signup-email','clm-signup-pass','clm-login-email','clm-login-pass','clm-error','clm-status','ob-od-auth-name','ob-od-auth-email','ob-od-auth-pass','ob-od-password-hint'];
  for(const id of ids)h.source(id,id.includes('name')?'Client':id.includes('email')?'client@example.test':'');
  h.document.querySelector=()=>null;c.$=id=>h.nodes.get(id);c.$$=()=>[];c.val=id=>(c.$(id)?.value||'').trim();c.toast=message=>errors.push(message);c.btnLoad=()=>{};c.obBeginAuthAttempt=()=>({signal:null});c.obAuthAttemptCurrent=()=>true;
  c.clearBovAuthError=()=>{};c.showBovAuthError=message=>errors.push(message);c.Auth={save:()=>{commits++;return null;}};
  async function request(url,body){requests.push({url,body});if(fail){const e=new Error(fail.error);e.status=fail.status;e.data=fail;throw e;}return {token:'fixture',user:{name:'Client'}};}
  c.api=(_method,url,body)=>request(url,body);c.fetch=async(url,init)=>{requests.push({url,body:JSON.parse(init.body)});return{ok:!fail,status:fail?.status||200,json:async()=>fail||{token:'fixture',user:{name:'Client'}}};};
  c._bflClientToken='';c._BFL_BASE='https://fixture.test';c.localStorage=c.sessionStorage={getItem:()=>null};c.bflSaveClientAuth=()=>{commits++;return{token:'fixture'};};
  c._clmPendingAuth=null;c._BASE='https://fixture.test';c.clmAuthProgress=()=>{};c.setClientToken=()=>{commits++;return null;};
  c.state={clientMode:'signup'};c.clientSignedIn=()=>false;c.clientContext=()=>({expert_slug:'luna'});c.authApi=request;c.saveAuth=()=>{commits++;return{token:'fixture'};};
  if(kind==='bov'){
    vm.runInContext(sourceBetween('  window.bovToggleMode = function(){','  window.bovClientLogout'),c);
    vm.runInContext(sourceBetween('  window.bovSignup=async function(){','  const _origCompleteClientLogin'),c);
  }else if(kind==='bfl')vm.runInContext(sourceBetween('function bflAuthenticateAccount(attempt) {','window.bflContinueToPayment'),c);
  else if(kind==='modal'){
    vm.runInContext(sourceBetween('async function clientLoginFromModal() {','function clientForgotPasswordFromModal'),c);
    vm.runInContext(sourceBetween('async function clientSignupFromModal() {','\nfunction switchClientTab'),c);
  }else{
    vm.runInContext(sourceBetween('  window.obOdAuthMode = function(mode){','  function onDemandOwnerCurrent'),c);
    vm.runInContext(sourceBetween('  function ensureClientAuth(){','  window.obOdOpenPublic'),c);
  }
  function mode(login,password){
    for(const id of ['bov-pass','bfl-password','bfl-login-pass','clm-signup-pass','clm-login-pass','ob-od-auth-pass'])h.nodes.get(id).value=password;
    c._bovLoginMode=login;c._bflAuthMode=login?'login':'signup';c.state.clientMode=login?'login':'signup';
  }
  async function submit(login){try{return await(kind==='bov'?c.bovSignup():kind==='bfl'?c.bflAuthenticateAccount({}):kind==='modal'?(login?c.clientLoginFromModal():c.clientSignupFromModal()):c.ensureClientAuth());}catch(e){errors.push(e.message);return null;}}
  return{...h,requests,errors,mode,submit,fail(value){fail=value;},commits:()=>commits};
}
test('booking/client modal/written reading accept old eight-character sign-in and preserve passphrase spaces',async()=>{
  for(const kind of ['bov','bfl','modal','reading'])for(const password of ['oldPass8','  unique simple words  ']){
    const h=bookingHarness(kind);h.mode(true,password);await h.submit(true);assert.equal(h.requests.length,1,kind);assert.match(h.requests[0].url,/auth\/login$/);assert.equal(h.requests[0].body.password,password,kind);
  }
});
test('all client creation contexts reject short new passwords and surface policy errors without committing auth',async()=>{
  for(const kind of ['bov','bfl','modal','reading']){
    const h=bookingHarness(kind);h.mode(false,'oldPass8');await h.submit(false);assert.equal(h.requests.length,0,kind);
    for(const status of [400,503]){
      const password='  unique simple words  ';h.mode(false,password);h.fail({status,code:status===400?'password_policy':'password_policy_unavailable',error:status===400?'Password already appeared in a breach. Choose a unique passphrase.':'Password safety check is temporarily unavailable. Please try again.'});await h.submit(false);
      assert.equal(h.requests.at(-1).body.password,password,kind);assert.match(h.requests.at(-1).url,/auth\/signup$/);assert.equal(h.commits(),0,kind);
      const visible=kind==='modal'?h.nodes.get('clm-error').textContent:h.errors.at(-1);assert.match(visible,/breach|temporarily unavailable/,kind);
    }
    assert.equal(h.requests.length,2,'a policy rejection must never fall back to login: '+kind);
  }
});
test('shared login/signup controls remove new-password constraints in login mode',()=>{
  for(const kind of ['bov','reading']){
    const h=bookingHarness(kind),input=h.nodes.get(kind==='bov'?'bov-pass':'ob-od-auth-pass'),hint=h.nodes.get(kind==='bov'?'bov-password-hint':'ob-od-password-hint');
    if(kind==='bov'){h.ctx._bovLoginMode=false;h.ctx.bovToggleMode();}else h.ctx.obOdAuthMode('login');
    assert.equal(input.attributes.minlength,undefined);assert.equal(input.autocomplete,'current-password');assert(hint.hidden);
    if(kind==='bov')h.ctx.bovToggleMode();else h.ctx.obOdAuthMode('signup');
    assert.equal(input.attributes.minlength,'15');assert.equal(input.autocomplete,'new-password');assert(!hint.hidden);
  }
});

test('recovery503 guidance is allowlisted and arbitrary server500 detail stays generic',async()=>{
  for(const [status,code,expected] of [[503,'password_policy_unavailable','Password safety check is temporarily unavailable. Please try again.'],[503,'other_failure','We could not send or update your request. Please try again shortly.'],[500,'password_policy_unavailable','We could not send or update your request. Please try again shortly.']]){
    const h=harness({pathname:'/login'});h.response(async()=>({ok:false,status,json:async()=>({code,error:'Internal diagnostic must not be shown'})}));
    h.ctx.OBPasswordRecovery.open({platform:true,email:'expert@example.test'});await settle();const form=h.form();await h.submit(form);
    assert.equal(h.message(form),expected);assert.equal(form.querySelector('[data-recovery-message]').dataset.error,'true');assert(!form.querySelector('[type=submit]').disabled);
  }
});
