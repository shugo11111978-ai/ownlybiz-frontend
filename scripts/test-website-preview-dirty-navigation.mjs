import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

// Established source-extracted Node regression: execute the unchanged native
// functions/listeners and existing routing wrapper, with synthetic DOM/events.
// No network, browser, timers, production hooks, or source substitution.
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
function range(start,end){
  const a=html.indexOf(start),b=html.indexOf(end,a+start.length);
  assert(a>=0&&b>a,`source boundary: ${start}`);return html.slice(a,b);
}
const nativeNavigation=range('window.obDashboardNavigationDecision=function(detail){','// ===== EXPERT LIVE SESSION =====');
const routeBinding=range("    if(typeof window.dbNav === 'function' && !window.dbNav._obUrlRoutingWrapped){","    if(typeof window.settingsNav === 'function' && !window.settingsNav._obUrlRoutingWrapped){");
const dirtyCapture=range("      panel.addEventListener('input',function(event){ if(event.target.closest('#sblock-website",'      MEDIA_SLOTS.forEach(function(slot)');
const markDirty=range('  function markDirty(sessionAppearanceOnly)','  function templateNode(');
const leaveGuard=range('  function confirmLeaveWebsite(){','  function activateWebsiteWorkspace(){');
const navigationLifecycle=range('  function installNavigationLifecycle(){','  function openWebsiteSurface(');
const previewSelectBinding=range("      byId('ob-ww-preview-page').addEventListener('change',", "      byId('ob-ww-preview-frame').addEventListener('load',");
const previewSelection=range('  function setPreviewPage(pageId){','  function setPreviewDevice(');
const previewClose=range('  function closeDraftPreview(){','  function openWebsitePreview(){');
const bounded={timeout:2000};

class Node {
  constructor(id,parent=null,classes=[]){
    this.id=id;this.parent=parent;this.listeners=[];this.value='';this.textContent='';
    const names=new Set(classes);this.classList={contains:name=>names.has(name),add:(...values)=>values.forEach(value=>names.add(value)),remove:(...values)=>values.forEach(value=>names.delete(value))};
  }
  closest(selector){for(let node=this;node;node=node.parent)if(selector.split(',').some(part=>part.trim()==='#'+node.id))return node;return null;}
  querySelector(){return null;}
  addEventListener(type,fn,capture=false){this.listeners.push({type,fn,capture});}
  emit(type){
    const event={type,target:this},path=[];for(let node=this;node;node=node.parent)path.push(node);
    for(const node of [...path].reverse())for(const entry of node.listeners)if(entry.type===type&&entry.capture)entry.fn.call(node,event);
    for(const node of path)for(const entry of node.listeners)if(entry.type===type&&!entry.capture)entry.fn.call(node,event);
  }
}
class CustomEvent {
  constructor(type,options={}){this.type=type;this.detail=options.detail;this.cancelable=!!options.cancelable;this.defaultPrevented=false;}
  preventDefault(){if(this.cancelable)this.defaultPrevented=true;}
}
function harness(){
  const nodes=new Map(),make=(id,parent,classes)=>{const node=new Node(id,parent,classes);nodes.set(id,node);return node;};
  const view=make('view-3',null,['active']),panel=make('db-panel-website-editor',view,['active']),payments=make('db-panel-payments',view);
  const websiteNav=make('website-nav',view,['active']),pricingNav=make('pricing-nav',view),title=make('db-page-title',view);
  title.textContent='Website';
  const dialog=make('ob-ww-preview-dialog',panel),select=make('ob-ww-preview-page',dialog),frame=make('ob-ww-preview-frame',dialog);
  dialog.open=true;dialog.close=()=>{dialog.open=false;};dialog.removeAttribute=()=>{};
  select.options=[{value:'home'},{value:'custom-guide'},{value:'about'}];
  const profile=make('we-profile-name',panel),seo=make('sfield-meta-title',panel),media=make('we-photo-input',panel),colors=make('ob-site-color-controls',panel),color=make('we-color',colors);
  const appearance=make('ob-session-appearance',panel),accent=make('ob-room-accent',appearance);
  const address=make('ob-ww-address-card',panel),addressInput=make('ob-ww-address-input',address);
  const listeners=new Map(),writes=[],events=[],prompts=[];
  let allowLeave=false,headerWrites=0,colorValidations=0,deactivations=0,releases=0;
  const state={dirty:false,hydrating:false,editVersion:0,error:'',navigationInstalled:false,previewUrl:'blob:synthetic-preview',previewPage:'home'};
  const root={addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,[]);listeners.get(type).push(fn);},
    dispatchEvent(event){events.push(event);for(const fn of listeners.get(event.type)||[])fn(event);return !event.defaultPrevented;},
    confirm(message){prompts.push(message);return allowLeave;}};
  const document={getElementById:id=>nodes.get(id)||null,
    querySelector:selector=>selector==='.db-tab-panel.active'?[panel,payments].find(node=>node.classList.contains('active'))||null:null,
    querySelectorAll:selector=>selector==='.db-nav-item'?[websiteNav,pricingNav]:selector==='.db-tab-panel'?[panel,payments]:[]};
  const context={window:root,root,document,panel,state,CustomEvent,byId:document.getElementById,
    clean:value=>String(value||'').trim(),updateHeader(){headerWrites++;},renderDesignValidation(){colorValidations++;},
    activateWebsiteWorkspace(){},deactivateWebsiteWorkspace(){deactivations++;},releasePreviewUrl(){releases++;},
    applyingRoute:false,writeUrl:path=>writes.push(path),dashboardUrl:panel=>'/dash/synthetic/'+panel,
    activeDashboardPanel:()=>panel.classList.contains('active')?'website-editor':'pricing',closeDbSidebar(){},syncBottomTabs(){}};
  vm.createContext(context);
  vm.runInContext(nativeNavigation,context,{timeout:1000});root.dbNav=context.dbNav;
  vm.runInContext([routeBinding,markDirty,leaveGuard,navigationLifecycle,previewSelection,previewClose,dirtyCapture,previewSelectBinding,'installNavigationLifecycle();'].join('\n'),context,{timeout:1000});
  return {root,state,panel,payments,websiteNav,pricingNav,title,select,frame,dialog,profile,seo,media,color,accent,addressInput,writes,events,prompts,
    allowLeave(value){allowLeave=value;},close:()=>context.closeDraftPreview(),
    counts:()=>({headerWrites,colorValidations,deactivations,releases})};
}
test('Home/custom/About preview input and change events remain clean and navigation succeeds',bounded,()=>{
  const h=harness();
  for(const page of ['home','custom-guide','about']){h.select.value=page;h.select.emit('input');h.select.emit('change');assert.equal(h.state.previewPage,page);assert.equal(h.frame.src,'blob:synthetic-preview#'+page);}
  h.close();assert.equal(h.dialog.open,false);assert.equal(h.counts().releases,1);
  assert.equal(h.state.dirty,false);assert.equal(h.state.editVersion,0);assert.equal(h.counts().headerWrites,0);
  assert.equal(h.root.dbNav(h.pricingNav,'pricing'),true);
  assert.equal(h.prompts.length,0);assert.equal(h.panel.classList.contains('active'),false);
  assert.equal(h.payments.classList.contains('active'),true);assert.equal(h.payments.classList.contains('show-pricing'),true);
  assert.deepEqual(h.writes,['/dash/synthetic/pricing']);assert.equal(h.title.textContent,'Services & Rates');
});
test('real content input retains dirty guard and cancelled native navigation leaves URL and panel unchanged',bounded,()=>{
  const h=harness();h.profile.value='Changed name';h.profile.emit('input');
  assert.equal(h.state.dirty,true);assert.equal(h.state.editVersion,1);assert.equal(h.counts().headerWrites,1);
  assert.equal(h.root.dbNav(h.pricingNav,'pricing'),false);
  assert.equal(h.prompts.length,1);assert.equal(h.writes.length,0);
  assert.equal(h.panel.classList.contains('active'),true);assert.equal(h.payments.classList.contains('active'),false);
  assert.equal(h.websiteNav.classList.contains('active'),true);assert.equal(h.pricingNav.classList.contains('active'),false);
  assert.equal(h.title.textContent,'Website');assert.equal(h.events.filter(event=>event.type==='ownlybiz:dashboard-panel-changed').length,0);
});
test('accepting the real dirty confirmation still performs native navigation and one route write',bounded,()=>{
  const h=harness();h.seo.emit('change');h.allowLeave(true);
  assert.equal(h.state.dirty,true);assert.equal(h.root.dbNav(h.pricingNav,'pricing'),true);
  assert.equal(h.prompts.length,1);assert.deepEqual(h.writes,['/dash/synthetic/pricing']);
  assert.equal(h.panel.classList.contains('active'),false);assert.equal(h.payments.classList.contains('show-pricing'),true);
  assert.equal(h.counts().deactivations,1);
});
test('media, SEO and color edits still mark dirty while owned address inputs remain excluded',bounded,()=>{
  const h=harness();h.addressInput.emit('input');h.addressInput.emit('change');assert.equal(h.state.editVersion,0);
  h.media.emit('change');h.seo.emit('input');h.color.emit('input');
  assert.equal(h.state.editVersion,3);assert.equal(h.state.dirty,true);assert.equal(h.counts().colorValidations,1);
  h.select.value='about';h.select.emit('change');assert.equal(h.state.editVersion,3,'preview does not create another edit or clear a genuine draft');
  assert.equal(h.state.dirty,true);
});

test('standalone appearance edits stay isolated and a combined website edit retains the complete draft',bounded,()=>{
  const h=harness();h.accent.emit('change');assert.equal(h.state.appearanceOnly,true);
  h.profile.emit('input');h.accent.emit('input');assert.equal(h.state.appearanceOnly,false);
  const other=harness();other.profile.emit('change');other.accent.emit('change');assert.equal(other.state.appearanceOnly,false);
});
