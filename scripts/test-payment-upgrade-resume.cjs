'use strict';
// Local DOM fixture only. Native asset, events and request handlers execute in a
// VM; all network requests and navigation terminate in synthetic adapters.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const asset=fs.readFileSync(path.resolve(__dirname,'../assets/expert-payment-upgrade.js'),'utf8');
const terms={version:'ownly-us-direct-fees-v1-r12',catalog_revision:12,basis_points:160,fixed_cents:0,currency:'usd',processing_included:false,rounding:'nearest_cent_half_up'};
const upgrade={id:'upgrade-fixture',revision:3,state:'invited',business_country:'US',previous_account_id:'acct_original',pending_account_id:null,can_set_contact_email:true,creation_contact_email:null,terms,terms_digest:'a'.repeat(64),acceptance_source:'admin_attested_expert_approval',accepted_at:1791200000};
const model={version:'expert-payment-upgrade.v1',mode:'live',expert_id:'expert-fixture',eligible:true,upgrade,offer:null,blockers:[],can_onboard:true,can_approve:false};
const copy=x=>JSON.parse(JSON.stringify(x)),pending=()=>({...copy(model),upgrade:{...copy(upgrade),revision:4,state:'onboarding',pending_account_id:'acct_pending',can_set_contact_email:false,creation_contact_email:'stripe@example.invalid'}});
const tick=()=>new Promise(resolve=>setTimeout(resolve,5)),checks=[];
class Element{
  constructor(tag='section',attrs={}){this.tagName=tag.toUpperCase();this.attrs=attrs;this.handlers={};this.nodes=new Map();this.isConnected=true;this.hidden=false;this.disabled=false;this.value='';this.checked=false;this.textContent='';this._html='';const classes=new Set();this.classList={add:(...values)=>values.forEach(x=>classes.add(x)),remove:(...values)=>values.forEach(x=>classes.delete(x)),contains:x=>classes.has(x)};}
  setAttribute(key,value){this.attrs[key]=value;}
  addEventListener(name,fn){(this.handlers[name]||=[]).push(fn);}
  async emit(name){for(const fn of this.handlers[name]||[])await fn({target:this});}
  async click(){if(!this.disabled)await this.emit('click');}
  get validity(){return {valid:this.attrs.type!=='email'||/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.value)};}
  set innerHTML(value){this._html=value;this.nodes.clear();for(const match of value.matchAll(/<(button|input|textarea|p)\b([^>]*\bdata-upgrade="([^"]+)"[^>]*)>/g)){const attrs={};for(const a of match[2].matchAll(/([\w-]+)="([^"]*)"/g))attrs[a[1]]=a[2];const el=new Element(match[1],attrs);const rest=value.slice(match.index+match[0].length);el.textContent=match[1]==='input'?'':rest.slice(0,rest.indexOf('</'+match[1]+'>')).replace(/<[^>]+>/g,'');this.nodes.set(match[3],el);}}
  get innerHTML(){return this._html;}
  querySelector(selector){const key=selector.match(/^\[data-upgrade="([^"]+)"\]$/)?.[1];return key?this.nodes.get(key)||null:null;}
  querySelectorAll(selector){const tags=selector.split(',').map(x=>x.trim().toUpperCase());return [...this.nodes.values()].filter(el=>tags.includes(el.tagName));}
  replaceChildren(){this.innerHTML='';}
}
async function fixture({data=copy(model),failure='',active=true,hold=false}={}){
  const host=new Element(),panel=new Element();host.hidden=true;if(active)panel.classList.add('active');
  const events={},q={data,failure,calls:[],navigations:[],valid:true,storedUser:JSON.stringify({id:'expert-fixture',role:'expert',email:'login@example.invalid'}),hold,release:null};
  const owner={role:'expert',token:'synthetic-owner-token',principal:JSON.stringify(['expert-fixture','expert','']),signal:new AbortController().signal};
  const root={OWNLYBIZ_IS_STAGING:false,OWNLYBIZ_API_URL:'https://ownlybiz-backend-production.up.railway.app',location:{origin:'https://ownlybiz.com',pathname:'/dash/fixture/'+(active?'payments':'overview'),assign:url=>q.navigations.push(url)},setTimeout,sessionStorage:{getItem:key=>key==='ob_u'?q.storedUser:null,setItem:(key,value)=>{if(key==='ob_u')q.storedUser=value;}},
    addEventListener:(name,fn)=>(events[name]||=[]).push(fn),OB_CLIENT_CONTEXT:{capture:()=>owner,isCurrent:value=>q.valid&&value===owner,register:(_name,adapter)=>q.adapter=adapter},
    fetch:async(url,options={})=>{const request={path:new URL(url).pathname,method:options.method||'GET',body:options.body?JSON.parse(options.body):undefined};q.calls.push(request);if(request.method==='GET'&&q.hold){q.hold=false;await new Promise(resolve=>q.release=resolve);}if(q.failure)throw Error(q.failure);const value=copy(request.method==='POST'?q.postResult:q.data);return {ok:true,json:async()=>value};}};
  const document={readyState:'complete',getElementById:id=>id==='db-panel-payments'?panel:id==='ob-expert-payment-upgrade'?host:null,addEventListener:()=>{}};
  vm.runInNewContext(asset,{window:root,document,URL,AbortController,console},{filename:'expert-payment-upgrade.js'});await tick();
  return {q,root,host,panel,node:key=>host.querySelector('[data-upgrade="'+key+'"]'),emit:async(name,event={})=>{for(const fn of events[name]||[])fn(event);await tick();}};
}
(async()=>{
  let f=await fixture({hold:true});assert.equal(f.host.hidden,false);assert.match(f.node('status').textContent,/Checking/);assert.equal(f.node('reload').disabled,true);assert.equal(f.node('onboarding'),null);f.q.release();await tick();assert(f.node('onboarding'));checks.push('First GET has visible loading status without mutation controls');

  f=await fixture({failure:'Status is temporarily unavailable'});assert.equal(f.host.hidden,false);assert.equal(f.node('status').attrs.role,'alert');assert.equal(f.node('reload').disabled,false);assert.equal(f.node('onboarding'),null);f.q.failure='';f.q.data=pending();await f.node('reload').click();await tick();assert.match(f.node('onboarding').textContent,/Continue Stripe setup/);assert.equal(f.q.calls.filter(x=>x.method==='POST').length,0);checks.push('First GET error remains visible and explicit retry restores pending setup');

  f=await fixture({data:pending()});assert(!f.host.innerHTML.includes('stripe@example.invalid'));assert.match(f.host.innerHTML,/Your Ownlybiz login and notification email stays unchanged/);const before=f.q.calls.length;f.q.data.upgrade.revision=5;await f.emit('pageshow',{persisted:true});assert.equal(f.q.calls.length,before+1);assert.match(f.node('onboarding').textContent,/Continue Stripe setup/);f.q.postResult={url:'https://connect.stripe.com/setup/synthetic',status:copy(f.q.data)};await f.node('onboarding').click();assert.deepEqual(f.q.calls.at(-1).body,{upgrade_id:'upgrade-fixture',expected_revision:5,return_url:'https://ownlybiz.com/dash/fixture/payments'});assert.equal(f.q.navigations.length,1);checks.push('Browser Back restoration GETs fresh revision and resumes the same pending account without an email or activation write');

  f=await fixture({active:false,data:pending()});assert.equal(f.q.calls.length,0);f.panel.classList.add('active');const entering=f.emit('ownlybiz:dashboard-panel-changed');f.root.location.pathname='/dash/fixture/payments';await entering;assert.match(f.node('onboarding').textContent,/Continue Stripe setup/);f.panel.classList.remove('active');await f.emit('ownlybiz:dashboard-panel-changed');assert.equal(f.host.hidden,true);f.root.location.pathname='/dash/fixture/overview';f.panel.classList.add('active');const reenter=f.emit('ownlybiz:dashboard-panel-changed');f.root.location.pathname='/dash/fixture/payments';await reenter;assert.equal(f.q.calls.filter(x=>x.method==='GET').length,2);checks.push('Panel return mounts after native route update and leaving clears the prior owner UI');

  f=await fixture();const savedUser=f.root.sessionStorage.getItem('ob_u');assert.equal(f.node('stripe-contact-email').value,'');assert.equal(f.node('onboarding').disabled,true);f.node('stripe-contact-email').value='not-an-email';await f.node('stripe-contact-email').emit('input');assert.equal(f.node('onboarding').disabled,true);f.node('stripe-contact-email').value='stripe@example.invalid';await f.node('stripe-contact-email').emit('input');assert.equal(f.node('onboarding').disabled,false);f.q.postResult={url:'https://connect.stripe.com/setup/synthetic',status:pending()};await f.node('onboarding').click();assert.equal(f.q.calls.at(-1).body.stripe_contact_email,'stripe@example.invalid');assert.equal(f.root.sessionStorage.getItem('ob_u'),savedUser);assert.equal(f.node('stripe-contact-email'),null);assert.match(f.node('onboarding').textContent,/Continue Stripe setup/);assert.equal(f.q.calls.filter(x=>x.method==='POST').length,1);checks.push('First creation requires a blank separate Stripe email field, preserves login state, then removes the field for reserved account resume');

  f=await fixture({hold:true});f.q.valid=false;f.q.adapter.teardown();f.q.release();await tick();assert.equal(f.host.hidden,true);assert.equal(f.host.innerHTML,'');await f.emit('pageshow',{persisted:true});assert.equal(f.q.calls.length,1);checks.push('Late response and browser return cannot revive a changed principal');

  f=await fixture({data:{...pending(),expert_id:'other-expert'}});assert.equal(f.node('onboarding'),null);assert.equal(f.node('stripe-contact-email'),null);assert.equal(f.node('reload').disabled,false);assert(!f.host.innerHTML.includes('acct_pending'));checks.push('Wrong-owner response exposes only generic retry UI');
  f=await fixture({data:{...copy(model),upgrade:null,eligible:false,can_onboard:false}});assert.equal(f.host.hidden,true);f.q.failure='Unavailable';await f.emit('pageshow',{persisted:true});assert.equal(f.host.hidden,false);assert.equal(f.node('onboarding'),null);checks.push('Verified uninvited state stays hidden while later load failure remains retryable');
  console.log(JSON.stringify({status:'PASS',checks,browserUsed:false,networkCalls:0,hostedWrites:0,scope:'Native asset lifecycle and payload handlers in a synthetic local DOM'}));
})().catch(error=>{console.error(error);process.exitCode=1;});
