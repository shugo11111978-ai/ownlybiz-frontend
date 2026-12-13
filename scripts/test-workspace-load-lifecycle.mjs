import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

// Execute whole production modules against a synthetic DOM and deferred GETs.
// No source extraction/replacement, test hooks, browser, network, provider, or timers.
// DOM/parser adapted from the established test-admin-live-capacity-ui harness.
const fleetSource = readFileSync(new URL('../assets/media-fleet-admin.js', import.meta.url), 'utf8');
const packageSource = readFileSync(new URL('../assets/session-package-drafts.js', import.meta.url), 'utf8');
const decode = value => String(value).replace(/&(?:amp|lt|gt|quot|#39);/g, item => ({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&#39;':"'"})[item]);
const deferred = () => { let resolve, reject; const promise = new Promise((a,b) => { resolve=a; reject=b; }); return {promise,resolve,reject}; };
const response = (body, status=200) => ({ok:status>=200&&status<300,status,json:async()=>body});
const flush = async () => { for(let n=0;n<4;n++) await new Promise(resolve=>setImmediate(resolve)); };
const bounded = { timeout: 2000 };

class Element {
  constructor(tag, document) {
    this.tagName=tag.toUpperCase(); this.ownerDocument=document; this.children=[]; this.parentNode=null;
    this.attributes=new Map(); this.style={}; this.dataset={}; this.listeners=new Map(); this._text=''; this._html='';
    this._value=''; this.hidden=false; this.disabled=false; this.checked=false; this.selected=false; this.innerHtmlWrites=0;
    this.classList={toggle:(name,on)=>{const add=on??!this.classList.contains(name);this.classList[add?'add':'remove'](name);return add;},contains:name=>this.className.split(/\s+/).includes(name),add:(...names)=>{this.className=[...new Set([...this.className.split(/\s+/),...names])].join(' ');},remove:(...names)=>{this.className=this.className.split(/\s+/).filter(name=>!names.includes(name)).join(' ');}};
  }
  get isConnected(){return this.ownerDocument.body.contains(this)||this.ownerDocument.head.contains(this);}
  get elements(){return Object.fromEntries(descendants(this).filter(n=>n.getAttribute('name')).map(n=>[n.getAttribute('name'),n]));}
  get id(){return this.attributes.get('id')||'';} set id(value){this.setAttribute('id',value);}
  get className(){return this.attributes.get('class')||'';} set className(value){this.attributes.set('class',String(value));}
  get firstChild(){return this.children[0]||null;} get firstElementChild(){return this.firstChild;}
  get parentElement(){return this.parentNode;}
  get value(){return this._value;} set value(value){this._value=String(value??'');}
  get textContent(){return this._text+this.children.map(child=>child.textContent).join('');}
  set textContent(value){this.clear();this._text=String(value??'');}
  get innerHTML(){return this._html;}
  set innerHTML(value){this.clear();this._html=String(value);this.innerHtmlWrites++;parseMarkup(this,this._html);}
  clear(){if(this.children.some(child=>child.contains(this.ownerDocument.activeElement)))this.ownerDocument.activeElement=this.ownerDocument.body;for(const child of this.children)child.parentNode=null;this.children=[];this._text='';this._html='';}
  appendChild(child){child.parentNode=this;this.children.push(child);return child;}
  append(...children){children.forEach(child=>this.appendChild(child));}
  prepend(child){child.parentNode=this;this.children.unshift(child);}
  insertBefore(child,before){child.parentNode=this;const index=this.children.indexOf(before);this.children.splice(index<0?this.children.length:index,0,child);}
  remove(){this.parentNode?.removeChild(this);}
  removeChild(child){this.children=this.children.filter(item=>item!==child);child.parentNode=null;return child;}
  contains(node){return this===node||this.children.some(child=>child.contains(node));}
  setAttribute(name,value){name=String(name);value=String(value);this.attributes.set(name,value);if(name==='value')this.value=decode(value);if(['hidden','disabled','checked','selected'].includes(name))this[name]=true;if(name.startsWith('data-'))this.dataset[name.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=value;}
  getAttribute(name){return this.attributes.get(String(name))??null;}
  removeAttribute(name){this.attributes.delete(name);if(['hidden','disabled','checked','selected'].includes(name))this[name]=false;}
  addEventListener(name,fn){if(!this.listeners.has(name))this.listeners.set(name,[]);this.listeners.get(name).push(fn);}
  dispatchEvent(event){event.target??=this;for(const fn of this.listeners.get(event.type)||[])fn.call(this,event);}
  focus(){if(!this.disabled)this.ownerDocument.activeElement=this;}
  scrollIntoView(){}
  querySelectorAll(selector){return descendants(this).filter(node=>matches(node,selector));}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  closest(selector){for(let node=this;node;node=node.parentNode)if(matches(node,selector))return node;return null;}
}
function descendants(node){return node.children.flatMap(child=>[child,...descendants(child)]);}
function matches(node,selector){
  return selector.split(',').some(raw=>{
    const part=raw.trim(), chain=part.split(/\s+/);
    if(chain.length>1){if(!matches(node,chain.pop()))return false;let ancestor=node.parentNode;while(chain.length){const wanted=chain.pop();while(ancestor&&!matches(ancestor,wanted))ancestor=ancestor.parentNode;if(!ancestor)return false;ancestor=ancestor.parentNode;}return true;}
    if(part.startsWith('#'))return node.id===part.slice(1);
    if(part.startsWith('.'))return node.classList.contains(part.slice(1));
    const attr=part.match(/^\[([^=*\]]+)(?:([*]?=)["']?([^"'\]]*)["']?)?\]$/);
    if(attr){const value=node.getAttribute(attr[1]);return value!==null&&(!attr[2]||(attr[2]==='*='?value.includes(attr[3]):value===attr[3]));}
    return node.tagName.toLowerCase()===part.toLowerCase();
  });
}
function parseMarkup(parent,markup){
  const stack=[parent],voidTags=new Set(['input','br','hr','img','meta','link']);
  for(const token of markup.match(/<!--[\s\S]*?-->|<[^>]*>|[^<]+/g)||[]){
    if(token.startsWith('<!--'))continue;
    if(token.startsWith('</')){const name=(token.match(/^<\/\s*([^\s>]+)/)||[])[1]?.toUpperCase();for(let i=stack.length-1;i>0;i--)if(stack[i].tagName===name){stack.length=i;break;}continue;}
    if(token.startsWith('<')){
      const match=token.match(/^<\s*([\w-]+)([\s\S]*?)\/?\s*>$/);if(!match)continue;
      const element=new Element(match[1],parent.ownerDocument);
      for(const attr of match[2].matchAll(/([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g))element.setAttribute(attr[1],decode(attr[2]??attr[3]??attr[4]??''));
      stack.at(-1).appendChild(element);if(!voidTags.has(match[1].toLowerCase()))stack.push(element);
    }else stack.at(-1)._text+=decode(token);
  }
  for(const node of descendants(parent)){
    if(node.tagName==='TEXTAREA')node.value=node.textContent;
    if(node.tagName==='SELECT'){const option=node.children.find(child=>child.selected)||node.children[0];node.value=option?.value||'';}
  }
}
class Document {
  constructor(){this.readyState='loading';this.listeners=new Map();this.body=new Element('body',this);this.head=new Element('head',this);this.activeElement=this.body;}
  createElement(tag){return new Element(tag,this);}
  getElementById(id){return [...descendants(this.body),...descendants(this.head)].find(node=>node.id===id)||null;}
  querySelectorAll(selector){return this.body.querySelectorAll(selector);}
  querySelector(selector){return this.body.querySelector(selector);}
  addEventListener(name,fn){if(!this.listeners.has(name))this.listeners.set(name,[]);this.listeners.get(name).push(fn);}
}
function requests(path) {
  const calls=[];
  return { calls, fetch(url, options) {
    assert.equal(new URL(url).hostname,'127.0.0.1');
    assert.equal(new URL(url).pathname,path);
    assert.equal(options.method,'GET','regressions must never mutate an API');
    const call=deferred();calls.push(call);return call.promise;
  }};
}
function fleetHarness() {
  const document=new Document(),view=document.createElement('main'),parent=document.createElement('div');
  view.id='view-6';view.className='active';document.body.append(view);view.append(parent);
  const queue=requests('/api/admin/media-fleet');let credential='synthetic-admin';
  const root={BASE:'http://127.0.0.1:8998'};
  const storage={getItem:key=>key==='ob_t'?credential:null};
  vm.runInNewContext(fleetSource,{window:root,document,sessionStorage:storage,localStorage:storage,
    fetch:queue.fetch,AbortSignal:{timeout:()=>undefined},clearInterval(){},
    setInterval(){throw new Error('Unexpected polling in mount regression');}}, {timeout:1000});
  return {document,view,parent,queue,api:root.OwnlyMediaFleetAdmin,
    credential(value){credential=value;},section:()=>document.getElementById('ob-media-fleet')};
}
test('fleet rejection after leave neither throws nor writes to detached section',bounded,async()=>{
  const h=fleetHarness(),pending=h.api.mount(h.parent),old=h.section();
  h.api.leave();h.queue.calls[0].reject(new Error('late failure'));
  await pending;
  assert.equal(h.section(),null);
  assert.equal(old.querySelector('[data-cap-status]').textContent,'Checking your servers…');
  assert.equal(old.querySelector('button'),null);
});
test('old fleet rejection cannot overwrite the new mount after leave',bounded,async()=>{
  const h=fleetHarness(),oldPending=h.api.mount(h.parent);
  h.api.leave();const newPending=h.api.mount(h.parent),current=h.section();
  h.queue.calls[0].reject(new Error('old failure'));await oldPending;
  assert.equal(current.querySelector('[data-cap-status]').textContent,'Checking your servers…');
  assert.equal(current.querySelector('button'),null);
  h.queue.calls[1].reject(new Error('current failure'));await newPending;
  assert.equal(current.querySelector('[data-cap-status]').textContent,'current failure');
  assert.equal(current.querySelector('button').textContent,'Try again');
  assert.equal(typeof current.querySelector('button').onclick,'function');
});
test('repeated initial fleet mounts retain one working retry owned by the current failure',bounded,async()=>{
  const h=fleetHarness(),first=h.api.mount(h.parent),second=h.api.mount(h.parent);
  h.queue.calls[1].reject(new Error('newest failure'));await second;
  const retry=h.section().querySelector('[data-cap-retry]');
  assert(retry,'current failed mount retains a retry even when it reused the initial surface');
  assert.equal(retry.textContent,'Try again');assert.equal(retry.disabled,false);
  h.queue.calls[0].reject(new Error('outdated failure'));await first;
  assert.equal(h.section().querySelector('[data-cap-status]').textContent,'newest failure');
  assert.equal(h.section().querySelectorAll('[data-cap-retry]').length,1);
  const third=h.api.mount(h.parent);h.queue.calls[2].reject(new Error('third failure'));await third;
  assert.equal(h.section().querySelector('[data-cap-retry]'),retry,'reuse the existing retry');
  assert.equal(h.section().querySelectorAll('button').length,1,'no duplicate retry buttons');
  const retried=retry.onclick();await flush();
  assert.equal(h.queue.calls.length,4,'retry reaches the native refresh GET');
  h.queue.calls[3].reject(new Error('retry unavailable'));await retried;
  assert.match(h.section().querySelector('[data-cap-status]').textContent,/retry unavailable/);
  assert.equal(retry.disabled,false);assert.equal(h.section().querySelectorAll('button').length,1);
});
test('failed remount preserves rendered fleet controls and their native refresh',bounded,async()=>{
  const h=fleetHarness(),first=h.api.mount(h.parent);
  h.queue.calls[0].resolve(response({policy:{per_node_participant_limit:4},template:{capacity_units:4},cost:{},capacity:{},nodes:[],jobs:[],audit:[]}));await first;
  const target=h.section(),refresh=target.querySelector('[data-refresh]'),add=target.querySelector('[data-add]'),capacity=target.querySelector('[data-capacity]');
  assert.equal(typeof refresh?.onclick,'function','successful mount installed native refresh');
  assert.equal(typeof capacity?.onsubmit,'function','successful mount completed control binding');
  const second=h.api.mount(h.parent);h.queue.calls[1].reject(new Error('refresh unavailable'));await second;
  assert.equal(target.querySelector('[data-refresh]'),refresh);
  assert.equal(target.querySelector('[data-add]'),add);
  assert.equal(target.querySelector('[data-capacity]'),capacity);
  assert.equal(target.querySelector('[data-cap-retry]'),null,'native refresh remains the retry on rendered surfaces');
  assert.equal(target.querySelector('[data-cap-status]').textContent,'refresh unavailable');
});
test('stale successful fleet response does not enter its renderer',bounded,async()=>{
  const h=fleetHarness(),first=h.api.mount(h.parent);
  h.api.leave();const second=h.api.mount(h.parent);let policyReads=0;
  const data={get policy(){policyReads++;throw new Error('stale renderer entered');}};
  h.queue.calls[0].resolve(response(data));await first;
  assert.equal(policyReads,0);
  assert.equal(h.section().querySelector('[data-cap-status]').textContent,'Checking your servers…');
  h.queue.calls[1].reject(new Error('current unavailable'));await second;
});
test('delayed fleet initialization is ignored outside active admin',bounded,async()=>{
  const h=fleetHarness();h.view.classList.remove('active');
  await h.api.mount(h.parent);
  assert.equal(h.queue.calls.length,0);assert.equal(h.section(),null);
  h.view.classList.add('active');const pending=h.api.mount(h.parent),target=h.section();
  h.view.classList.remove('active');h.queue.calls[0].reject(new Error('inactive failure'));await pending;
  assert.equal(target.querySelector('[data-cap-status]').textContent,'Checking your servers…');
  assert.equal(target.querySelector('button'),null);
});
test('fleet credential changes discard a pending error',bounded,async()=>{
  const h=fleetHarness(),pending=h.api.mount(h.parent);
  h.credential('different-synthetic-admin');h.queue.calls[0].reject(new Error('old account failure'));await pending;
  assert.equal(h.section().querySelector('[data-cap-status]').textContent,'Checking your servers…');
  assert.equal(h.section().querySelector('button'),null);
});
function packageHarness() {
  const document=new Document(),panel=document.createElement('div'),host=document.createElement('div');
  panel.id='db-panel-payments';panel.className='active show-pricing';host.id='ob-pricing-panel-packages';
  document.body.append(panel);panel.append(host);
  const queue=requests('/api/session-packages/me'),listeners=new Map();
  const operation={token:'synthetic-expert-token',principal:'synthetic-expert',role:'expert'};
  const root={OWNLYBIZ_IS_STAGING:true,OWNLYBIZ_SESSION_PACKAGE_DRAFTS_ENABLED:true,
    OWNLYBIZ_SESSION_PACKAGES_ENABLED:false,OWNLYBIZ_API_URL:'http://127.0.0.1:8998',
    location:{pathname:'/dash/synthetic-expert/pricing'},fetch:queue.fetch,
    OB_CLIENT_CONTEXT:{capture:()=>operation,isCurrent:()=>true,register(){}},
    confirm:()=>false,addEventListener(type,fn){listeners.set(type,fn);}};
  vm.runInNewContext(packageSource,{window:root,document,URL,Set,AbortController},{timeout:1000});
  document.listeners.get('DOMContentLoaded')[0]();
  return {queue,el:id=>document.getElementById('ob-sp-'+id),
    activate(){listeners.get('ownlybiz:dashboard-panel-changed')({detail:{to:'pricing'}});}};
}
const draft={id:'synthetic-draft',title:'Verified draft',description:'Saved description',session_count:4,
  duration_minutes:30,channel:'video',price_cents:12000,currency:'usd',status:'draft',revision:2};
const verified=()=>({capabilities:{drafts_enabled:true,purchasing_enabled:false,publication_enabled:false},packages:[{...draft}]});
test('package initial 404 reaches terminal state and native reload recovers',bounded,async()=>{
  const h=packageHarness();assert.equal(h.queue.calls.length,1);
  assert.equal(h.el('count-label').textContent,'Checking draft access…');
  h.queue.calls[0].resolve(response({error:'Unavailable'},404));await flush();
  assert.equal(h.el('count-label').textContent,'Draft access unavailable');
  assert.match(h.el('status').textContent,/not enabled/);
  assert.equal(h.el('workspace').getAttribute('aria-busy'),'false');
  assert.equal(h.el('reload').disabled,false);assert.equal(h.el('save').disabled,true);
  h.el('reload').dispatchEvent({type:'click'});
  assert.equal(h.el('count-label').textContent,'Checking draft access…');
  h.queue.calls[1].resolve(response(verified()));await flush();
  assert.equal(h.el('count-label').textContent,'1 saved drafts');
  assert.equal(h.el('body').hidden,false);assert.equal(h.el('save').disabled,false);
});
test('disabled package capability terminates checking without enabling authoring',bounded,async()=>{
  const h=packageHarness();h.queue.calls[0].resolve(response({capabilities:{drafts_enabled:false},packages:[]}));await flush();
  assert.equal(h.el('count-label').textContent,'Draft access unavailable');
  assert.match(h.el('status').textContent,/not enabled/);
  assert.equal(h.el('workspace').getAttribute('aria-busy'),'false');
  assert.equal(h.el('fields').disabled,true);assert.equal(h.el('reload').disabled,false);
});
test('failed package refresh preserves verified records and unsaved edits',bounded,async()=>{
  const h=packageHarness();h.queue.calls[0].resolve(response(verified()));await flush();
  const button=h.el('list').querySelector('button');h.el('list').dispatchEvent({type:'click',target:button});
  assert.equal(h.el('title').value,draft.title);
  h.el('title').value='Unsaved local title';h.el('form').dispatchEvent({type:'input',target:h.el('title')});
  assert.equal(h.el('edit-state').textContent,'Unsaved changes');
  const list=h.el('list').innerHTML;h.activate();
  h.queue.calls[1].reject(new Error('Synthetic network unavailable'));await flush();
  assert.equal(h.el('count-label').textContent,'1 saved draft · Refresh unavailable');
  assert.equal(h.el('title').value,'Unsaved local title');
  assert.equal(h.el('edit-state').textContent,'Unsaved changes');
  assert.equal(h.el('list').innerHTML,list);assert.equal(h.el('body').hidden,false);
  assert.equal(h.el('fields').disabled,true);assert.equal(h.el('reload').disabled,false);
  h.activate();h.queue.calls[2].resolve(response(verified()));await flush();
  assert.equal(h.el('count-label').textContent,'1 saved drafts');
  assert.equal(h.el('title').value,'Unsaved local title');
  assert.equal(h.el('save').disabled,false);assert.equal(h.el('edit-state').textContent,'Unsaved changes');
});
