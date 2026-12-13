"use strict";
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{test}=require('node:test');
const root=path.resolve(process.env.WP1_FRONTEND_ROOT || path.join(__dirname,'..'));
const script=fs.readFileSync(path.join(root,'assets/password-recovery.js'),'utf8');
const policy=fs.readFileSync(path.join(root,'assets/password-policy.js'),'utf8');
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
    return{ok:true,status:200,json:async()=>({success:true})};
  }};
  ctx.window=ctx;ctx.obPlatformRouteRoots={'login':1,'reset-password':1};ctx.obClientSignupExpertContext=()=>({expert_slug:expert});ctx._currentExpert={slug:expert,name:'Luna Psychics'};
  ctx.OB_OPS_TARGET_POLICY={target:{api_base:'https://fake-staging.up.railway.app'}};ctx.OBAuthSecurity={secureRequest:ctx.fetch};vm.createContext(ctx);vm.runInContext(policy,ctx);vm.runInContext(script,ctx);
  return{ctx,document,calls,redirects,historyCalls,nodes,Element,response(fn){nextResponse=fn;},source(id,value){const el=new Element('input');el.id=id;el.value=value;document.body.appendChild(el);return el;},form(){return document.body.querySelector('form');},submit(form){return form.onsubmit({preventDefault(){}});},message(form){return form.querySelector('[data-recovery-message]').textContent;}};
}

test('token page strips all hints, uses bound API and trusts only server text/color',async()=>{
 const h=harness({pathname:'/reset-password',search:'?token='+'a'.repeat(64)+'&expert_slug=foreign&context=signed'});
 assert.deepEqual(h.historyCalls,['/reset-password']);h.response(async(url)=>({ok:true,status:200,json:async()=>({success:true,brand:{name:'Ann "The Coach" Lee',color:'#123456',logo:'https://foreign.test/pixel'},sign_in_path:'/good?client_login=1'})}));
 h.ctx.OBPasswordRecovery.renderResetRoute();await settle();const form=h.form();assert.equal(form.querySelector('[data-recovery-brand]').textContent,'Ann "The Coach" Lee');assert.equal(form.querySelector('[data-recovery-logo]').hidden,true);assert.equal(h.calls.length,1);assert.equal(h.calls[0].url,'https://fake-staging.up.railway.app/api/auth/reset-password/context');
 assert.equal(h.calls[0].body.context,'signed');assert(!h.calls.some(c=>/experts|domains/.test(c.url)));
 form.querySelector('#ob-reset-password-input').value='A sample safe passphrase';form.querySelector('#ob-reset-password-confirm').value='A sample safe passphrase';await h.submit(form);form.querySelector('#ob-reset-login-btn').onclick();assert.deepEqual(h.redirects,['/good?client_login=1']);
});
test('direct document path, tampered slug and legacy link stay generic; missing API binding fails closed',async()=>{
 const h=harness({pathname:'/reset-password.html',search:'?token='+'a'.repeat(64)+'&expert_slug=foreign'});h.ctx.OBPasswordRecovery.renderResetRoute();await settle();h.form().querySelector('#ob-reset-login-btn').onclick();assert.deepEqual(h.redirects,['/login']);assert(!h.calls.some(c=>/experts|domains/.test(c.url)));
 const missing=harness({pathname:'/reset-password',search:'?token='+'a'.repeat(64)});delete missing.ctx.OB_OPS_TARGET_POLICY;missing.ctx.OBPasswordRecovery.renderResetRoute();await settle();assert.equal(missing.calls.length,0);
});
test('static reset document is exported, isolated from full app, tracking and third-party assets',()=>{
 const html=fs.readFileSync(path.join(root,'reset-password.html'),'utf8');assert(!/tracking|analytics|https?:|iframe/i.test(html));assert.match(html,/data-recovery-document/);
 const config=JSON.parse(fs.readFileSync(path.join(root,'vercel.json'),'utf8'));const route=config.routes.find(r=>r.dest==='/reset-password.html');assert(route);assert.equal(route.headers['Referrer-Policy'],'no-referrer');assert.equal(route.headers['Cache-Control'],'no-store');assert.match(route.headers['Content-Security-Policy'],/script-src 'self'/);assert(!route.continue);
 assert.match(fs.readFileSync(path.join(root,'build-public-shell.mjs'),'utf8'),/'reset-password.html'/);
});
