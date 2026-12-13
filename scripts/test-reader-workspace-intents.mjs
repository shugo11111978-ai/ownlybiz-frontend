import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

// The complete unchanged production module executes with a synthetic DOM and
// explicit transport promises. No browser, application import or network.
const source=readFileSync(new URL('../assets/reader-workspaces.js',import.meta.url),'utf8');
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}
const response=(body,status=200)=>({ok:status>=200&&status<300,status,json:async()=>body});
function fixture({token='owner-token',hash='#reader=reader-a',base='https://api.example.invalid',invitation='',fetchHook}={}){
 const listeners={},requests=[],storage=new Map(token?[['ob_t',token]]:[]);
 let document;
 class Element{
  constructor(tag,text=''){this.tagName=tag.toUpperCase();this._text=text;this.children=[];this.parentNode=null;this.dataset={};this.attributes={};this.value='';this.disabled=false;this.checked=false;}
  get isConnected(){return this===document.body||!!this.parentNode?.isConnected;}
  get textContent(){return this._text+this.children.map(x=>x.textContent).join('');}
  set textContent(v){this._text=String(v);for(const c of this.children)c.parentNode=null;this.children=[];}
  append(...nodes){for(const n of nodes){n.parentNode=this;this.children.push(n);}}
  appendChild(n){this.append(n);return n;}
  replaceChildren(...nodes){this.textContent='';this.append(...nodes);}
  get lastChild(){return this.children.at(-1);}
  setAttribute(k,v){this.attributes[k]=String(v);}
  removeAttribute(k){delete this.attributes[k];}
  getAttribute(k){return this.attributes[k]??null;}
  reportValidity(){return true;}
 }
 document={createElement:tag=>new Element(tag),createTextNode:text=>new Element('#text',text)};document.body=new Element('body');
 const all=()=>{const rows=[];function visit(x){rows.push(x);x.children.forEach(visit);}visit(document.body);return rows;};
 document.getElementById=id=>all().find(x=>x.id===id)||null;
 const location={pathname:'/workspaces',search:'',hash,origin:'https://site.example.invalid',assign(){throw Error('Unexpected navigation');}};
 const sandbox={document,location,URLSearchParams,JSON,Promise,Error,encodeURIComponent,confirm:()=>true,navigator:{clipboard:{writeText(){throw Error('Clipboard prohibited');}}},history:{state:null,replaceState(state,unused,url){this.state=state;const u=new URL(url,location.origin);location.pathname=u.pathname;location.search=u.search;location.hash=u.hash;}},sessionStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},OWNLYBIZ_API_URL:base,__OB_READER_INVITATION:invitation,obResolveAuthToken:()=>storage.get('ob_t')||'',OB_MARKETPLACE_FINANCE:{closeAll(){}},addEventListener:(name,fn)=>{listeners[name]=fn;},fetch:async(url,opts)=>{
  const req={path:new URL(url).pathname,method:opts.method,body:opts.body?JSON.parse(opts.body):null,authorization:opts.headers.Authorization};requests.push(req);
  const custom=fetchHook?.(req);if(custom!==undefined)return custom;
  if(req.path==='/api/auth/me')return response({user:{id:'owner',role:'expert',name:'Synthetic owner'}});
  if(['/api/reader-memberships/me','/api/reader-memberships/owner'].includes(req.path))return response({memberships:[]});
  if(req.path.endsWith('/invite'))return response({invitation_token:'synthetic-invite'});
  if(req.path==='/api/reader-memberships/invitation')return response({membership:{business_name:'Synthetic business',reader_name:'Synthetic reader',invite_email:'synthetic@example.invalid'}});
  throw Error('Unplanned synthetic request');
 }};sandbox.window=sandbox;
 vm.createContext(sandbox);new vm.Script(source,{filename:'reader-workspaces.js'}).runInContext(sandbox);
 const byId=id=>document.getElementById(id),button=text=>all().find(x=>x.tagName==='BUTTON'&&x.textContent===text);
 return {requests,storage,location,byId,button,all,change(next){location.hash=next;listeners.hashchange();},submit(email='reader@example.invalid'){const input=byId('rw-invite-email');assert(input);input.value=email;return input.parentNode.onsubmit({preventDefault(){}});},idle:()=>byId('ob-reader-workspaces').getAttribute('aria-busy')!== 'true'};
}
async function until(predicate){for(let i=0;i<100;i++){if(predicate())return;await Promise.resolve();}assert.fail('Synthetic operation did not settle');}
const posts=f=>f.requests.filter(x=>x.method==='POST');

test('completed first invite then same-document second reader renders and targets the second form once',async()=>{
 const f=fixture();await until(f.idle);assert.equal(f.location.hash,'');assert(f.byId('rw-invite-email'));
 f.submit();await until(f.idle);assert.equal(f.byId('rw-invite-email'),null);assert.equal(posts(f)[0].path,'/api/reader-memberships/owner/readers/reader-a/invite');
 f.change('#reader=reader-b');await until(f.idle);assert.equal(f.location.hash,'');assert(f.byId('rw-invite-email'));assert.equal(posts(f).length,1);
 f.submit();await until(f.idle);assert.equal(posts(f).length,2);assert.equal(posts(f)[1].path,'/api/reader-memberships/owner/readers/reader-b/invite');assert(f.requests.every(x=>x.authorization==='Bearer owner-token'));
});
test('same or empty fragment does not reload or repeat mutations',async()=>{
 const f=fixture();await until(f.idle);f.submit();await until(f.idle);const n=f.requests.length;
 f.change('#reader=reader-a');f.change('');await until(f.idle);assert.equal(f.requests.length,n);assert.equal(posts(f).length,1);
});
test('pending bootstrap is invalidated, only latest intent loads and stale controls cannot act',async()=>{
 const held=deferred();let auth=0;const f=fixture({fetchHook:r=>r.path==='/api/auth/me'&&++auth===1?held.promise:undefined});
 f.change('#reader=reader-b');f.change('#reader=reader-c');assert.equal(f.requests.length,1);
 held.resolve(response({user:{id:'owner',role:'expert'}}));await until(f.idle);assert.equal(posts(f).length,0);
 const oldForm=f.byId('rw-invite-email').parentNode;f.change('#reader=reader-d');oldForm.onsubmit({preventDefault(){}});await until(f.idle);assert.equal(posts(f).length,0);
 f.submit();await until(f.idle);assert.equal(posts(f)[0].path,'/api/reader-memberships/owner/readers/reader-d/invite');assert.equal(f.requests.filter(x=>x.path==='/api/auth/me').length,3);
});
test('in-flight invite is never retried or redirected; latest intent waits and shows outcome notice',async()=>{
 const held=deferred();const f=fixture({fetchHook:r=>r.path.endsWith('/reader-a/invite')?held.promise:undefined});await until(f.idle);
 f.submit();await until(()=>posts(f).length===1);f.change('#reader=reader-b');f.change('#reader=reader-c');assert.equal(posts(f).length,1);assert.equal(f.idle(),false);
 held.resolve(response({invitation_token:'old-secret'}));await until(f.idle);assert.equal(posts(f).length,1);assert(f.byId('rw-invite-email'));assert.match(f.byId('rw-status').textContent,/may have completed/);assert(!f.byId('ob-reader-workspaces').textContent.includes('old-secret'));
 f.submit();await until(f.idle);assert.equal(posts(f)[1].path,'/api/reader-memberships/owner/readers/reader-c/invite');
});
test('unknown mutation transport outcome stays un-retried while latest selection becomes usable',async()=>{
 const held=deferred();const f=fixture({fetchHook:r=>r.path.endsWith('/reader-a/invite')?held.promise:undefined});await until(f.idle);f.submit();await until(()=>posts(f).length===1);f.change('#reader=reader-b');held.reject(Error('Synthetic transport failure'));await until(f.idle);
 assert.equal(posts(f).length,1);assert.match(f.byId('rw-status').textContent,/not retried/);assert(f.byId('rw-invite-email'));
});
test('same-document invitation consumes secret, reads only, and still requires explicit confirmation',async()=>{
 const f=fixture();await until(f.idle);const stale=f.button('This reader profile represents me');f.change('#invite=private-synthetic-secret');stale.onclick();await until(f.idle);
 assert.equal(f.location.hash,'');assert.equal(posts(f).length,1);assert.equal(posts(f)[0].path,'/api/reader-memberships/invitation');assert(!f.byId('ob-reader-workspaces').textContent.includes('private-synthetic-secret'));
 f.button('Accept invitation').onclick();await until(f.idle);assert.equal(posts(f).length,1);assert.match(f.byId('rw-status').textContent,/Confirm/);
 f.change('#invite=private-synthetic-secret');await until(f.idle);assert.equal(posts(f).length,1);
});
test('signed-out navigation keeps sign-in and never queries or invites without a token',async()=>{
 const f=fixture({token:''});await until(f.idle);assert(f.byId('rw-password'));f.change('#reader=reader-b');await until(f.idle);assert(f.byId('rw-password'));assert.equal(f.requests.length,0);
});
test('native sign-in generation advance retains its new account load and visible failure handling',async()=>{
 const f=fixture({token:'',fetchHook:r=>r.path==='/api/auth/login'?response({token:'new-owner-token'}):r.path==='/api/auth/me'?response({error:'Synthetic account read failed'},503):undefined});await until(f.idle);
 f.byId('rw-email').value='synthetic@example.invalid';f.byId('rw-password').value='synthetic-not-a-credential';f.byId('rw-password').parentNode.onsubmit({preventDefault(){}});await until(f.idle);
 assert.equal(posts(f).length,1);assert.equal(f.storage.get('ob_reader_account_token'),'new-owner-token');assert.equal(f.requests.find(x=>x.path==='/api/auth/me').authorization,'Bearer new-owner-token');assert.match(f.byId('rw-status').textContent,/Synthetic account read failed/);
});
test('missing API initialization reports a visible error; ambiguous fragment cannot change target',async()=>{
 const f=fixture({base:''});await until(f.idle);assert.match(f.byId('rw-status').textContent,/connection is unavailable/);assert.equal(f.requests.length,0);
 const good=fixture();await until(good.idle);good.change('#reader=reader-b&invite=private');assert.equal(good.location.hash,'');assert.match(good.byId('rw-status').textContent,/one workspace/);good.submit();await until(good.idle);assert.equal(posts(good)[0].path,'/api/reader-memberships/owner/readers/reader-a/invite');
});
