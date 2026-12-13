// Native controller tests with a tiny DOM double, not browser automation.
// Every request is synthetic. No application, provider or hosted setting writes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import http from 'node:http';
import {createRequire} from 'node:module';
import {webcrypto} from 'node:crypto';
const source=fs.readFileSync(new URL('../assets/admin-commercial-catalog.js',import.meta.url),'utf8');
const css=fs.readFileSync(new URL('../assets/admin-commercial-catalog.css',import.meta.url),'utf8');
const presentation=createRequire(import.meta.url)('../assets/subscription-offer.js');
const labels={website:'Expert website',bookings:'Bookings',chat:'Human chat',voice:'Human voice',video:'Human video',prepaid_credit:'Prepaid client credit',fixed_session_packages:'Fixed-session packages',custom_domain:'Connect owned domain',extra_pages:'Additional website pages',promotions:'Promotions',email_marketing:'Email campaigns and journeys',creation_ai:'Website and email creation AI',ai_credit_topups:'Creation AI credit top-ups',group_sessions:'Group sessions',written_answers:'Written answers',reply_assistant:'Reply Assistant',automatic_ai:'Automatic AI chat',support_ai_replies:'AI support replies'};
const quantities={extra_pages:{label:'Additional pages',min:0,max:1000,supports_unlimited:true,enable_feature:'extra_pages'},creation_ai_credits:{label:'Creation credits',min:0,max:1000000,supports_unlimited:false,enable_feature:'creation_ai'},chat_concurrency:{label:'Client chats',min:0,max:20,supports_unlimited:false,enable_feature:'chat'},group_capacity:{label:'Group capacity',min:0,max:50,supports_unlimited:false,enable_feature:'group_sessions'},free_intro_minutes:{label:'Introductory minutes',min:0,max:60,supports_unlimited:false,enable_feature:null},one_to_one_call_minutes:{label:'Call minutes',min:0,max:100000,supports_unlimited:true,enable_feature:null},group_participant_minutes:{label:'Group credits',min:0,max:1000000,supports_unlimited:false,enable_feature:'group_sessions'}};
const model={catalog:{mode:'test',currency:'usd',revision:3,plans:Object.fromEntries(['starter','pro','scale'].map((id,i)=>[id,{monthly_cents:[3900,9900,15900][i],annual_cents:[39000,99000,159000][i],features:Object.fromEntries(Object.keys(labels).map((key,j)=>[key,j%2===0])),quantities:Object.fromEntries(Object.keys(quantities).map(key=>[key,key==='extra_pages'?20:key==='one_to_one_call_minutes'?'unlimited':0]))}])),software_trial:{calendar_months:2,payment_method_required:true,repeat_trial:false},payment_fee:{basis_points:450,fixed_cents:30}},publish_mode:'test',admission_enabled:true,features:{plan_model_controls:true},plan_model_registry:{version:'plan-model-v1',features:Object.fromEntries(Object.entries(labels).map(([id,label])=>[id,{label,operational_readiness_required:true}])),quantities,trial:{min_calendar_months:0,max_calendar_months:12,payment_method_required:true,repeat_trial:false}},limits:{subscription_min_cents:100,subscription_max_cents:10000000,basis_points_max:10000,fixed_cents_max:100000}};
const backendModule=process.env.OWNLYBIZ_PLAN_MODEL_BACKEND_MODULE||new URL('../../backend-expert-subdomains-20260927/lib/subscriptionPlanModel.js',import.meta.url);
let registrySource='portable representative fixture';
if(fs.existsSync(backendModule)){
 const backend=createRequire(import.meta.url)(backendModule instanceof URL?backendModule.pathname:backendModule);
 model.plan_model_registry=backend.registry();
 for(const id of ['starter','pro','scale'])Object.assign(model.catalog.plans[id],backend.planDefaults(id));
 registrySource='actual backend subscriptionPlanModel.registry() and planDefaults()';
}
function control(attributes={}){return {value:attributes.value||'',checked:!!attributes.checked,disabled:!!attributes.disabled,textContent:'',innerHTML:'',type:attributes.type||'text',attributes,listeners:{},parentNode:{firstChild:{textContent:'Synthetic field'}},addEventListener(event,fn){this.listeners[event]=fn;},setAttribute(key,value){this.attributes[key]=value;},getAttribute(key){return this.attributes[key]??null;}};}
function makeHost(){
 const host={isConnected:true,nodes:{},inputs:[],buttons:[],retry:null,firstElementChild:{appendChild(node){host.retry=node;}},querySelector(selector){return this.nodes[selector.match(/data-catalog="([^"]+)"/)?.[1]]||null;},querySelectorAll(selector){if(selector==='input')return this.inputs;if(selector==='input,select,button')return [...this.inputs,...this.buttons];const name=selector.match(/^\[(data-[^\]]+)\]$/)?.[1];return name?this.inputs.filter(node=>Object.hasOwn(node.attributes,name)):[];}};
 Object.defineProperty(host,'innerHTML',{get(){return this.markup||'';},set(markup){this.markup=markup;this.nodes={};this.inputs=[];this.buttons=[];for(const match of markup.matchAll(/<(input|button|div|p|fieldset)[^>]*>/g)){const attrs={};for(const attr of match[0].matchAll(/([\w-]+)="([^"]*)"/g))attrs[attr[1]]=attr[2];attrs.checked=/\schecked(?:\s|>)/.test(match[0]);attrs.disabled=/\sdisabled(?:\s|>)/.test(match[0]);const node=control(attrs);if(attrs['data-catalog'])this.nodes[attrs['data-catalog']]=node;if(match[1]==='input')this.inputs.push(node);if(match[1]==='button')this.buttons.push(node);}}});return host;
}
const clone=structuredClone;
function proposed(body,base){const next=clone(base.catalog),changes=[];function merge(dst,src,prefix){for(const [key,value]of Object.entries(src)){const path=prefix?prefix+'.'+key:key;if(value&&typeof value==='object'&&!Array.isArray(value)){if(!dst[key])dst[key]={};merge(dst[key],value,path);}else{changes.push({path,before:dst[key]??null,after:value});dst[key]=value;}}}merge(next,body.changes,'');next.revision++;if(body.changes.plans?.launch?.fee_policy?.bands)Object.assign(next.plans.launch.fee_policy,{version:'ownly-launch-fees-v1-r'+next.revision,catalog_revision:next.revision});if(body.changes.international_direct_payment_fee)Object.assign(next.international_direct_payment_fee,{version:'ownly-international-direct-fees-v1-r'+next.revision,catalog_revision:next.revision,currency:'usd',processing_included:false,rounding:'nearest_cent_half_up'});return {proposed:next,publish_mode:next.mode,admission_enabled:base.admission_enabled,preview_hash:'synthetic-reviewed-hash',changes};}
async function fixture({staging=true,data=clone(model),respond}={}){
 const host=makeHost(),requests=[];let active=true;
 const context={window:null,crypto:webcrypto,OB_SUBSCRIPTION_OFFER:presentation,document:{createElement:()=>control()}};context.window=context;context.OWNLYBIZ_IS_STAGING=staging;vm.createContext(context);vm.runInContext(source,context);
 context.OB_ADMIN_COMMERCIAL_CATALOG.mount({container:host,isCurrent:()=>active,request:async(path,options)=>{requests.push({path,...clone(options)});if(respond){const custom=respond(path,options);if(custom!==undefined)return custom;}if(path.endsWith('/preview'))return proposed(options.body,data);if(path.endsWith('/publish'))return {...clone(data),catalog:proposed(options.body,data).proposed};return clone(data);}});
 await Promise.resolve();await Promise.resolve();await Promise.resolve();
 return {host,requests,setActive(value){active=value;},field(path){return host.inputs.find(el=>el.attributes['data-model-field']===path||el.attributes['data-catalog-field']===path);},edit(path,value){const el=this.field(path);assert(el,'Field exists: '+path);if(el.type==='checkbox')el.checked=value;else el.value=String(value);el.listeners.input?.();return el;}};
}
let passed=0;const failures=[];
async function test(name,run){try{await run();passed++;}catch(error){failures.push({name,message:error.message});}}
await test('plan model controls require matching runtime/catalog and feature flag',async()=>{
 for(const opts of [{staging:false},{data:{...clone(model),catalog:{...clone(model.catalog),mode:'live'},publish_mode:'live'}}]){const f=await fixture(opts);assert.equal(f.host.inputs.length,0,'A mismatched catalog cannot expose editable prices.');assert.equal(f.host.nodes.status.attributes.role,'alert');}
 const disabled=await fixture({data:{...clone(model),features:{plan_model_controls:false}}});assert.equal(disabled.host.inputs.some(el=>el.attributes['data-model-field']),false);assert(disabled.field('plans.starter.monthly_cents'),'Matching catalog pricing remains available when plan-model controls are disabled.');
 const f=await fixture();assert.equal(f.host.inputs.filter(el=>el.attributes['data-model-field']).length,3*(Object.keys(labels).length+Object.keys(quantities).length)+1);
});
await test('every feature and quantity, unlimited and trial zero preview exact changes and publish reviewed snapshot',async()=>{
 const f=await fixture(),expected={plans:{},software_trial:{calendar_months:0}};
 for(const id of ['starter','pro','scale']){expected.plans[id]={features:{},quantities:{}};for(const key of Object.keys(model.plan_model_registry.features)){const value=!model.catalog.plans[id].features[key];expected.plans[id].features[key]=value;f.edit('plans.'+id+'.features.'+key,value);}for(const [key,rule]of Object.entries(model.plan_model_registry.quantities)){const old=model.catalog.plans[id].quantities[key],value=rule.supports_unlimited&&old!=='unlimited'?'unlimited':old===rule.max?0:rule.max;expected.plans[id].quantities[key]=value;f.edit('plans.'+id+'.quantities.'+key,value);}}
 f.edit('software_trial.calendar_months',0);f.host.nodes.reason.value='Synthetic plan model review';await f.host.nodes.preview.onclick();
 const preview=f.requests.find(r=>r.path.endsWith('/preview'));assert.deepEqual(preview.body,{expected_revision:3,changes:expected});assert.equal(f.host.nodes.publish.disabled,false);
 assert(!/NaN|\$Infinity|\[object Object\]/.test(f.host.nodes.review.innerHTML));assert.match(f.host.nodes.review.innerHTML,/Included|Not included/);assert.match(f.host.nodes.review.innerHTML,/unlimited/);assert.match(f.host.nodes.review.innerHTML,/Initial trial \(calendar months\).*2.*0/);
 await f.host.nodes.publish.onclick();const publication=f.requests.find(r=>r.path.endsWith('/publish'));assert.deepEqual(publication.body.changes,preview.body.changes);assert.equal(publication.body.expected_revision,3);assert.equal(publication.body.reason,'Synthetic plan model review');assert.equal(publication.body.preview_hash,'synthetic-reviewed-hash');assert.match(publication.body.operation_id,/^catalog_/);assert.match(f.host.nodes.status.textContent,/Revision 4/);assert.equal(f.host.nodes.publish.disabled,true);
});
await test('editing feature, quantity or reason invalidates prior preview',async()=>{
 for(const kind of ['feature','quantity','reason']){const f=await fixture();f.host.nodes.reason.value='Valid review reason';f.edit('software_trial.calendar_months',0);await f.host.nodes.preview.onclick();assert.equal(f.host.nodes.publish.disabled,false);if(kind==='feature')f.edit('plans.pro.features.website',false);else if(kind==='quantity')f.edit('plans.pro.quantities.chat_concurrency',7);else{f.host.nodes.reason.value='Changed review reason';f.host.nodes.reason.listeners.input();}assert.equal(f.host.nodes.publish.disabled,true);assert.equal(f.host.nodes.review.textContent,'');await f.host.nodes.publish.onclick();assert.equal(f.requests.filter(r=>r.path.endsWith('/publish')).length,0);}
});
await test('invalid trial and finite/unlimited quantities never make a preview request',async()=>{
 for(const [path,value]of [['software_trial.calendar_months',''],['software_trial.calendar_months',-1],['software_trial.calendar_months',13],['software_trial.calendar_months',1.5],['plans.pro.quantities.chat_concurrency','unlimited'],['plans.pro.quantities.chat_concurrency',21],['plans.pro.quantities.extra_pages','1e2'],['plans.pro.quantities.extra_pages',-1],['plans.pro.quantities.extra_pages','NaN']]){const f=await fixture();f.host.nodes.reason.value='Invalid form test';f.edit(path,value);await f.host.nodes.preview.onclick();assert.equal(f.requests.filter(r=>r.path.endsWith('/preview')).length,0,path+' '+value);assert.equal(f.host.nodes.status.attributes.role,'alert');assert.equal(f.host.nodes.publish.disabled,true);}
});
await test('malformed or missing registry fails closed',async()=>{
 for(const alter of [data=>{delete data.plan_model_registry;},data=>{data.catalog.plans.pro.features.website='true';},data=>{data.catalog.plans.scale.quantities.group_capacity=51;},data=>{data.catalog.software_trial.calendar_months=13;}]){const data=clone(model);alter(data);const f=await fixture({data});assert.equal(f.host.inputs.length,0);assert.equal(f.host.nodes.status.attributes.role,'alert');assert(f.host.retry);}
});
await test('malformed proposed plan model cannot be published',async()=>{
 const f=await fixture({respond(path,options){if(path.endsWith('/preview')){const result=proposed(options.body,model);delete result.proposed.plans.pro.features.website;return result;}}});f.host.nodes.reason.value='Bad response fixture';f.edit('software_trial.calendar_months',0);await f.host.nodes.preview.onclick();assert.equal(f.host.nodes.publish.disabled,true);assert.equal(f.host.nodes.status.attributes.role,'alert');
});
await test('feature and quantity labels are escaped in markup and review',async()=>{
 const data=clone(model);data.plan_model_registry.features.website.label='<script>bad</script>';data.plan_model_registry.quantities.extra_pages.label='<img src=x onerror=bad()>';const f=await fixture({data});assert(!f.host.innerHTML.includes('<script>bad</script>'));assert(f.host.innerHTML.includes('&lt;script&gt;bad&lt;/script&gt;'));f.host.nodes.reason.value='Escaped labels test';f.edit('plans.pro.features.website',false);await f.host.nodes.preview.onclick();assert(f.host.nodes.review.innerHTML.includes('&lt;script&gt;bad&lt;/script&gt;'));
});
await test('shared core tools are read-only, escaped and never submitted as plan switches',async()=>{
 const data=clone(model);data.plan_model_registry.shared_core_tools=[{id:'shared_tool',label:'<img src=x onerror=bad()>',description:'Own records & <script>bad</script>'}];const f=await fixture({data});
 assert.match(f.host.innerHTML,/Shared account tools — not plan switches/);assert(f.host.innerHTML.includes('&lt;img src=x onerror=bad()&gt;'));assert(f.host.innerHTML.includes('Own records &amp; &lt;script&gt;bad&lt;/script&gt;'));assert(!f.host.innerHTML.includes('<script>bad</script>'));
 assert.equal(f.host.inputs.some(el=>Object.values(el.attributes).some(value=>typeof value==='string'&&value.includes('shared_tool'))),false);
 f.host.nodes.reason.value='Read-only core tools fixture';f.edit('software_trial.calendar_months',0);await f.host.nodes.preview.onclick();assert.deepEqual(f.requests.find(r=>r.path.endsWith('/preview')).body.changes,{software_trial:{calendar_months:0}});
 for(const shared of [undefined,null,{},[{id:'bad',label:42,description:'Bad response'}]]){const missing=clone(model);missing.plan_model_registry.shared_core_tools=shared;const fallback=await fixture({data:missing});assert(!fallback.host.innerHTML.includes('Shared account tools — not plan switches'));assert(fallback.field('plans.starter.monthly_cents'),'An absent optional read-only list does not block the validated plan editor.');}
});
await test('narrow-layout CSS has a single-column rule and non-overflowing fieldsets',async()=>{
 assert.match(css,/@media\(max-width:540px\)[\s\S]*\.ob-commercial-plans\{grid-template-columns:1fr\}/);assert.match(css,/fieldset\{min-width:0/);assert.match(css,/\.ob-commercial-feature input\{[^}]*flex:0 0 18px/);
});
await test('returning after hidden preview completion is usable',async()=>{
 // The native index mount's isCurrent is identity-scoped, not panel-scoped.
 let complete;const f=await fixture({respond(path,options){if(path.endsWith('/preview'))return new Promise(resolve=>{complete=()=>resolve(proposed(options.body,model));});}});f.host.nodes.reason.value='Hidden preview fixture';f.edit('software_trial.calendar_months',0);const review=f.host.nodes.preview.onclick();f.host.hidden=true;complete();await review;f.host.hidden=false;assert.equal(f.host.nodes.preview.disabled,false,'Hidden same-owner response must release busy state.');assert.equal(f.host.nodes.publish.disabled,false);
});
await test('uncertain publication retries same operation; a definite rejection recovers editing',async()=>{
 let attempts=0;const f=await fixture({respond(path){if(path.endsWith('/publish')){attempts++;const error=new Error(attempts===1?'Unknown outcome':'Revision changed');error.status=attempts===1?503:409;return Promise.reject(error);}}});f.host.nodes.reason.value='Uncertain publication fixture';f.edit('software_trial.calendar_months',0);await f.host.nodes.preview.onclick();await f.host.nodes.publish.onclick();assert.equal(f.host.nodes.publish.disabled,false);await f.host.nodes.publish.onclick();const writes=f.requests.filter(r=>r.path.endsWith('/publish'));assert.deepEqual(writes[0].body,writes[1].body);assert.equal(f.host.nodes.reason.disabled,false,'Definite rejection must clear uncertain lock.');assert.equal(f.host.nodes.reload.disabled,false);
});
function directModel(){const data=clone(model);data.features.international_direct_fee_controls=true;data.catalog.international_direct_payment_fee=null;return data;}
await test('estimate adjustments and direct service-fee preview remain distinct without claiming charging disabled',async()=>{
 const data=directModel();data.features.international_fee_controls=true;data.limits.international_basis_points_max=10000;
 data.catalog.international_payment_fee={version:'ownly-international-fees-v1-r3',catalog_revision:3,international_card_basis_points:150,payment_conversion_basis_points:100,currency:'usd',processing_country:'US'};
 const f=await fixture({data});f.host.nodes.reason.value='Synthetic direct service-fee review';f.edit('international_direct_payment_fee.basis_points','1.60');f.edit('international_direct_payment_fee.fixed_cents','0');await f.host.nodes.preview.onclick();
 assert.equal(f.host.nodes.publish.disabled,false);assert.deepEqual(f.requests.find(r=>r.path.endsWith('/preview')).body.changes,{international_direct_payment_fee:{basis_points:160,fixed_cents:0}});
 const text=f.host.nodes.review.innerHTML;assert.match(text,/adjustments govern estimates only/);assert.match(text,/not the Ownlybiz service fee for international direct payments/);assert.match(text,/does not change country admission, verified payment routing or actual payment collection/);assert.match(text,/service fees exclude Stripe’s actual charges/);assert.match(text,/separate admission and verified provider readiness/);assert.doesNotMatch(text,/International charging remains disabled/);
 assert.match(f.host.innerHTML,/Publishing this fee alone does not enable countries, migrate existing experts, or collect a payment/);
});
await test('direct service-fee controls require staging, test mode and explicit feature flag; unset stays blank',async()=>{
 for(const options of [{staging:false,data:directModel()},{data:{...directModel(),features:{international_direct_fee_controls:false}}},{data:{...directModel(),catalog:{...directModel().catalog,mode:'live'},publish_mode:'live'}}]){const f=await fixture(options);assert(!f.field('international_direct_payment_fee.basis_points'));}
 const f=await fixture({data:directModel()});assert.equal(f.field('international_direct_payment_fee.basis_points').value,'');assert.equal(f.field('international_direct_payment_fee.fixed_cents').value,'');assert.match(f.host.innerHTML,/Not configured/);assert.match(f.host.innerHTML,/Stripe charges the expert its actual/);
 f.host.nodes.reason.value='Leave unconfigured';await f.host.nodes.preview.onclick();assert.deepEqual(f.requests.find(r=>r.path.endsWith('/preview')).body.changes,{});
});
await test('first direct fee requires both explicit amounts; explicit zero is not a default',async()=>{
 for(const path of ['basis_points','fixed_cents']){const f=await fixture({data:directModel()});f.host.nodes.reason.value='Incomplete direct fee';f.edit('international_direct_payment_fee.'+path,0);await f.host.nodes.preview.onclick();assert.equal(f.requests.filter(r=>r.path.endsWith('/preview')).length,0);assert.match(f.host.nodes.status.textContent,/both/);}
 const f=await fixture({data:directModel()});f.host.nodes.reason.value='Explicit synthetic zero service fee';f.edit('international_direct_payment_fee.basis_points',0);f.edit('international_direct_payment_fee.fixed_cents',0);await f.host.nodes.preview.onclick();assert.deepEqual(f.requests.find(r=>r.path.endsWith('/preview')).body.changes,{international_direct_payment_fee:{basis_points:0,fixed_cents:0}});assert.equal(f.host.nodes.publish.disabled,false);assert.match(f.host.nodes.review.innerHTML,/Not configured.*0\.00%/);assert(!/NaN|final net payout is promised(?!\.)/.test(f.host.nodes.review.innerHTML));
 await f.host.nodes.publish.onclick();assert.equal(f.field('international_direct_payment_fee.basis_points').value,'0.00');assert.equal(f.field('payment_fee.basis_points').value,'4.50');assert.equal(f.field('payment_fee.fixed_cents').value,'0.30');
});
await test('direct fee accepts later partial edits and invalidates reviewed publication',async()=>{
 const data=directModel();data.catalog.international_direct_payment_fee={version:'ownly-international-direct-fees-v1-r3',catalog_revision:3,basis_points:125,fixed_cents:10,currency:'usd',processing_included:false,rounding:'nearest_cent_half_up'};
 const f=await fixture({data});f.host.nodes.reason.value='Synthetic fee adjustment';f.edit('international_direct_payment_fee.basis_points','1.37');await f.host.nodes.preview.onclick();assert.deepEqual(f.requests.find(r=>r.path.endsWith('/preview')).body.changes,{international_direct_payment_fee:{basis_points:137}});f.edit('international_direct_payment_fee.fixed_cents','0.11');assert.equal(f.host.nodes.publish.disabled,true);await f.host.nodes.publish.onclick();assert.equal(f.requests.filter(r=>r.path.endsWith('/publish')).length,0);
});
await test('invalid direct fee amounts and malformed server policy fail closed',async()=>{
 for(const [key,value]of [['basis_points','-1'],['basis_points','100.01'],['basis_points','1e2'],['fixed_cents','1000.01'],['fixed_cents','NaN']]){const f=await fixture({data:directModel()});f.host.nodes.reason.value='Invalid fixture';f.edit('international_direct_payment_fee.basis_points','1');f.edit('international_direct_payment_fee.fixed_cents','.30');f.edit('international_direct_payment_fee.'+key,value);await f.host.nodes.preview.onclick();assert.equal(f.requests.filter(r=>r.path.endsWith('/preview')).length,0);}
 for(const policy of [undefined,{}, {basis_points:450,fixed_cents:30}]){const data=directModel();data.catalog.international_direct_payment_fee=policy;const f=await fixture({data});assert.equal(f.host.inputs.length,0);assert.equal(f.host.nodes.status.attributes.role,'alert');}
});
function launchModel(){
 const data=clone(model);data.plan_model_registry.version='plan-model-v2';
 const enabled=['website','bookings','chat','voice','video','prepaid_credit','custom_domain','promotions','creation_ai','ai_credit_topups','reply_assistant'];
 data.catalog.plans.launch={billing_model:'no_subscription',enabled:true,monthly_cents:0,annual_cents:0,
  features:Object.fromEntries(Object.keys(data.plan_model_registry.features).map(key=>[key,enabled.includes(key)])),
  quantities:Object.fromEntries(Object.keys(data.plan_model_registry.quantities).map(key=>[key,key==='chat_concurrency'?1:key==='one_to_one_call_minutes'?'unlimited':0])),
  fee_policy:{schema:'ownly-launch-marginal-fee-v1',version:'ownly-launch-fees-v1-r3',catalog_revision:3,currency:'usd',period:'calendar_month_utc',month_basis:'first_durable_capture_attempt_utc',volume_basis:'net_captured_after_discounts',refund_volume_policy:'original_month_net',bands:[{up_to_cents:100000,basis_points:1900},{up_to_cents:500000,basis_points:1200},{up_to_cents:null,basis_points:800}],fixed_cents:0,processing_included:false,rounding:'cumulative_nearest_cent_half_up'},
  commerce_limits:{version:'launch-commerce-v1',max_discount_bps:5000,min_effective_per_minute_cents:100,promotions_enabled:true},
  delivery:{paid_only:true,recordings_allowed:false}};
 return data;
}
function launchField(f,key){const el=f.host.inputs.find(el=>el.attributes['data-launch-field']===key);assert(el,'Launch field '+key);return el;}
function editLaunch(f,key,value){const el=launchField(f,key);if(el.type==='checkbox')el.checked=value;else el.value=String(value);el.listeners.input?.();return el;}
function editBand(f,index,key,value){const el=f.host.inputs.find(el=>el.attributes['data-launch-band']===String(index)&&el.attributes['data-launch-key']===key);assert(el,'Launch band '+index+' '+key);el.value=String(value);el.listeners.input?.();}
await test('AI support can be included in a Launch plan through the actual plan picker',async()=>{
 const data=launchModel();
 data.plan_model_registry.version='plan-model-v3';
 const f=await fixture({data}),path='plans.launch.features.support_ai_replies';
 assert.equal(f.field(path).disabled,false);
 assert.equal(f.field(path).checked,false);
 f.edit(path,true);
 f.host.nodes.reason.value='Offer AI replies to client inquiries';
 await f.host.nodes.preview.onclick();
 assert.equal(f.host.nodes.publish.disabled,false);
 await f.host.nodes.publish.onclick();
 const writes=f.requests.filter(r=>r.method==='PUT');
 assert.equal(writes.length,1);
 assert.deepEqual(writes[0].body.changes,{plans:{launch:{features:{support_ai_replies:true}}}});
 assert.equal(f.field(path).checked,true);
});
await test('Launch v2 previews exact fee bands, availability, limits and eligibility before one explicit publication',async()=>{
 const data=launchModel(),before=clone(data),f=await fixture({data});
 editLaunch(f,'enabled',false);editLaunch(f,'max_discount_bps','25');editLaunch(f,'min_effective_per_minute_cents','1.75');editLaunch(f,'promotions_enabled',false);
 editBand(f,0,'basis_points','18');editBand(f,0,'up_to_cents','1200');editBand(f,1,'basis_points','11');editBand(f,1,'up_to_cents','6000');editBand(f,2,'basis_points','7');
 f.edit('plans.launch.features.reply_assistant',false);f.edit('plans.launch.quantities.extra_pages',2);f.host.nodes.reason.value='Review Launch terms for future enrollments';
 await f.host.nodes.publish.onclick();assert.equal(f.requests.filter(r=>r.method==='PUT').length,0);
 await f.host.nodes.preview.onclick();
 const expected={plans:{launch:{features:{reply_assistant:false},quantities:{extra_pages:2},enabled:false,commerce_limits:{max_discount_bps:2500,min_effective_per_minute_cents:175,promotions_enabled:false},fee_policy:{bands:[{up_to_cents:120000,basis_points:1800},{up_to_cents:600000,basis_points:1100},{up_to_cents:null,basis_points:700}]}}}};
 const preview=f.requests.find(r=>r.path.endsWith('/preview'));assert.deepEqual(preview.body,{expected_revision:3,changes:expected});
 assert.equal(f.requests.filter(r=>r.method==='PUT').length,0);assert.deepEqual(data,before,'Preview does not mutate saved terms.');
 assert.match(f.host.nodes.review.innerHTML,/Launch availability/);assert.match(f.host.nodes.review.innerHTML,/Launch marginal monthly fee bands/);assert.match(f.host.nodes.review.innerHTML,/18% up to \$1200\.00/);assert.match(f.host.nodes.review.innerHTML,/25\.00%/);assert.match(f.host.nodes.review.innerHTML,/\$1\.75/);assert.doesNotMatch(f.host.nodes.review.innerHTML,/NaN|\[object Object\]/);
 assert.match(f.host.innerHTML,/existing paid and Launch contracts keep their terms/);
 await f.host.nodes.publish.onclick();
 const writes=f.requests.filter(r=>r.method==='PUT');assert.equal(writes.length,1);assert.deepEqual(writes[0].body.changes,expected);assert.equal(writes[0].body.expected_revision,3);assert.equal(writes[0].body.preview_hash,'synthetic-reviewed-hash');assert.match(writes[0].body.operation_id,/^catalog_/);
 assert.equal(launchField(f,'enabled').checked,false);assert.equal(launchField(f,'max_discount_bps').value,'25.00');assert.equal(launchField(f,'min_effective_per_minute_cents').value,'1.75');
});
await test('Launch fixed billing, delivery, free allowance and excluded tools stay immutable through publication',async()=>{
 const data=launchModel(),f=await fixture({data});
 for(const path of ['plans.launch.monthly_cents','plans.launch.annual_cents','plans.launch.billing_model','plans.launch.delivery.paid_only','plans.launch.delivery.recordings_allowed'])assert.equal(f.field(path),undefined);
 const fixed=f.host.inputs.filter(el=>el.attributes['data-catalog-fixed']==='1');assert(fixed.length>=4);
 for(const el of fixed){assert.equal(el.disabled,true);if(el.type==='checkbox')el.checked=!el.checked;else el.value='42';}
 editLaunch(f,'enabled',false);f.host.nodes.reason.value='Only availability changes';await f.host.nodes.preview.onclick();
 assert.deepEqual(f.requests.find(r=>r.path.endsWith('/preview')).body.changes,{plans:{launch:{enabled:false}}});
 for(const el of fixed)assert.equal(el.disabled,true,'Preview unlock preserves fixed field lock.');
 await f.host.nodes.publish.onclick();for(const el of f.host.inputs.filter(el=>el.attributes['data-catalog-fixed']==='1'))assert.equal(el.disabled,true);
});
await test('Launch minimum, maximum discount and band constraints reject invalid input before a request',async()=>{
 const cases=[f=>editLaunch(f,'min_effective_per_minute_cents','0.99'),f=>editLaunch(f,'max_discount_bps','50.01'),f=>editBand(f,0,'basis_points','100'),f=>editBand(f,1,'basis_points','20'),f=>editBand(f,2,'basis_points','13'),f=>editBand(f,0,'up_to_cents','0'),f=>editBand(f,1,'up_to_cents','1000')];
 for(const alter of cases){const f=await fixture({data:launchModel()});f.host.nodes.reason.value='Invalid Launch input';alter(f);await f.host.nodes.preview.onclick();assert.equal(f.requests.filter(r=>r.path.endsWith('/preview')).length,0);assert.equal(f.host.nodes.publish.disabled,true);assert.equal(f.host.nodes.status.attributes.role,'alert');}
});
await test('Launch term edits invalidate the reviewed publication',async()=>{
 const f=await fixture({data:launchModel()});f.host.nodes.reason.value='Review availability';editLaunch(f,'enabled',false);await f.host.nodes.preview.onclick();assert.equal(f.host.nodes.publish.disabled,false);
 editLaunch(f,'max_discount_bps','25');assert.equal(f.host.nodes.publish.disabled,true);await f.host.nodes.publish.onclick();assert.equal(f.requests.filter(r=>r.method==='PUT').length,0);
});
await test('Launch stale revision rejection requires reload and a fresh preview',async()=>{
 const f=await fixture({data:launchModel(),respond(path){if(path.endsWith('/publish')){const error=new Error('Catalog revision changed');error.status=409;return Promise.reject(error);}}});
 f.host.nodes.reason.value='Stale Launch review';editLaunch(f,'enabled',false);await f.host.nodes.preview.onclick();await f.host.nodes.publish.onclick();
 assert.equal(f.host.nodes.publish.disabled,true);assert.equal(f.host.nodes.reload.disabled,false);assert.match(f.host.nodes.status.textContent,/Reload pricing and review again/);
 await f.host.nodes.publish.onclick();assert.equal(f.requests.filter(r=>r.method==='PUT').length,1);await f.host.nodes.reload.onclick();assert.equal(launchField(f,'enabled').checked,true);assert.equal(f.host.nodes.publish.disabled,true);
});
await test('Launch uncertain publication locks edits and reconciles with the same operation and reviewed body',async()=>{
 let attempts=0;const f=await fixture({data:launchModel(),respond(path){if(path.endsWith('/publish')&&++attempts===1){const error=new Error('Outcome unknown');error.status=503;return Promise.reject(error);}}});
 f.host.nodes.reason.value='Reconcile Launch publication';editLaunch(f,'min_effective_per_minute_cents','1.75');await f.host.nodes.preview.onclick();await f.host.nodes.publish.onclick();
 assert.equal(launchField(f,'enabled').disabled,true);assert.equal(f.host.nodes.reload.disabled,true);assert.equal(f.host.nodes.publish.disabled,false);
 const count=f.requests.length;await f.host.nodes.preview.onclick();await f.host.nodes.reload.onclick();assert.equal(f.requests.length,count);
 await f.host.nodes.publish.onclick();const writes=f.requests.filter(r=>r.method==='PUT');assert.equal(writes.length,2);assert.deepEqual(writes[0].body,writes[1].body);assert.equal(launchField(f,'enabled').disabled,false);assert.equal(f.host.nodes.publish.disabled,true);
});
await test('Launch malformed proposed policy fails closed before publication',async()=>{
 const data=launchModel(),f=await fixture({data,respond(path,options){if(path.endsWith('/preview')){const result=proposed(options.body,data);result.proposed.plans.launch.commerce_limits.min_effective_per_minute_cents=99;return result;}}});
 f.host.nodes.reason.value='Reject malformed Launch preview';editLaunch(f,'enabled',false);await f.host.nodes.preview.onclick();assert.equal(f.host.nodes.publish.disabled,true);assert.match(f.host.nodes.status.textContent,/Launch preview could not be verified/);await f.host.nodes.publish.onclick();assert.equal(f.requests.filter(r=>r.method==='PUT').length,0);
});
console.log(JSON.stringify({status:failures.length?'FAIL':'PASS',passed,failed:failures.length,failures,registrySource,browser:false,externalRequests:0,providerWrites:0,layout:'CSS contract checked only; real narrow-viewport rendering requires CUA.'},null,2));
if(failures.length)process.exitCode=1;
if(process.argv.includes('--serve')&&!failures.length){
 const root=new URL('../',import.meta.url),html=fs.readFileSync(new URL('index.html',root),'utf8');
 const inlineStyles=[...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map(match=>'<style>'+match[1]+'</style>').join('');
 const server=http.createServer((req,res)=>{
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'none'; img-src 'none'; font-src 'none'; form-action 'none'; base-uri 'none'");
  if(req.method!=='GET'){res.writeHead(405);res.end();return;}
  if(['/assets/admin-commercial-catalog.js','/assets/admin-commercial-catalog.css'].includes(req.url)){res.setHeader('Content-Type',req.url.endsWith('.js')?'text/javascript; charset=utf-8':'text/css; charset=utf-8');res.end(fs.readFileSync(new URL(req.url.slice(1),root)));return;}
  if(req.url!=='/'&&req.url!=='/?narrow=1'){res.writeHead(404);res.end();return;}
  const narrow=req.url.includes('narrow=1');
  res.setHeader('Content-Type','text/html; charset=utf-8');
  res.end('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+inlineStyles+'<link rel="stylesheet" href="/assets/admin-commercial-catalog.css"><style>body{opacity:1!important;margin:0;padding:0}.fixture-notice{margin:12px;padding:12px;border:2px solid #ae5528}#view-6{display:block!important;width:100%;min-height:100vh;padding:8px}#fixture-main{max-width:1100px;min-width:0;margin:auto}'+(narrow?'#fixture-main{max-width:375px}.ob-commercial-plans{grid-template-columns:1fr}.ob-commercial-card{padding:16px}':'')+'</style></head><body class="ownly-ready ob-ui-light"><div id="view-6"><main id="fixture-main"><p class="fixture-notice">LOCAL SYNTHETIC QA ONLY. No real account, pricing or provider changes. <a href="/?narrow=1">375px content-width preview</a> · <a href="/">Desktop</a> <button onclick="document.body.classList.toggle(\'ob-ui-light\');document.body.classList.toggle(\'ob-ui-dark\')">Toggle theme</button></p><section id="fixture-editor"></section></main></div><script src="/assets/admin-commercial-catalog.js"></script><script>window.OWNLYBIZ_IS_STAGING=true;var fixtureModel='+JSON.stringify(model).replace(/</g,'\\u003c')+';var fixtureRequests=[];var fixtureHistory=[];'+proposed.toString().replace('clone(base.catalog)','structuredClone(base.catalog)')+';OB_ADMIN_COMMERCIAL_CATALOG.mount({container:document.getElementById("fixture-editor"),isCurrent:()=>true,request:async function(path,options){fixtureRequests.push({path,...structuredClone(options)});if(path.endsWith("/history"))return{history:fixtureHistory};if(path.endsWith("/preview"))return proposed(options.body,fixtureModel);if(path.endsWith("/publish")){var next=proposed(options.body,fixtureModel);fixtureModel.catalog=next.proposed;fixtureHistory.push({revision:next.proposed.revision,actor_id:"synthetic-admin",reason:options.body.reason});}return structuredClone(fixtureModel);}});</script></body></html>');
 });
 server.listen(Number(process.env.OWNLYBIZ_PLAN_MODEL_FIXTURE_PORT||8944),'127.0.0.1',()=>console.log('Synthetic plan editor fixture: http://127.0.0.1:'+server.address().port+'/'));
}
