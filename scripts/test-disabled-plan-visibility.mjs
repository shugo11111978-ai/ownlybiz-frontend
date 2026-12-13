import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url);
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const ui=require('../assets/subscription-offer.js');
const commercial=require('../assets/commercial-content.js');
const fee={currency:'usd',processing_included:true,quoted_scope:'standard_us_domestic_card',basis_points:450,fixed_cents:30};
const policy={schema:'ownly-launch-marginal-fee-v1',version:'ownly-launch-fees-v1-r7',catalog_revision:7,currency:'usd',period:'calendar_month_utc',month_basis:'first_durable_capture_attempt_utc',volume_basis:'net_captured_after_discounts',refund_volume_policy:'original_month_net',bands:[{up_to_cents:100000,basis_points:1900},{up_to_cents:500000,basis_points:1200},{up_to_cents:null,basis_points:800}],fixed_cents:0,processing_included:false,rounding:'cumulative_nearest_cent_half_up'};
const limits={version:'launch-commerce-v1',max_discount_bps:5000,min_effective_per_minute_cents:100,promotions_enabled:true};
const paid=[['starter','Starter',39,390],['pro','Pro',99,990],['scale','Scale',159,1590]].map(([id,name,monthly_price,annual_price])=>({id,name,monthly_price,annual_price,currency:'usd',offer_version:'subscription_v2',enabled:true,features:['Expert website','Bookings'],quantities:{extra_pages:2,one_to_one_call_minutes:'unlimited'},trial_quantities:{creation_ai_credits:0,group_participant_minutes:0}}));
const launch={id:'launch',name:'Launch',enabled:false,billing_model:'no_subscription',monthly_price:0,annual_price:0,billing_interval:null,fee_policy:policy,commerce_limits:limits,features:['Expert website','Bookings'],quantities:{extra_pages:0,one_to_one_call_minutes:'unlimited'}};
const catalog={available:true,signup_available:true,signup_requires_approval:true,offer_version:'subscription_v2',stripe_mode:'test',catalog_revision:7,plans:[launch,...paid],payment_fee_policy:fee,software_trial:{calendar_months:2,payment_method_required:true,repeat_trial:false},payout_scope:{business_countries:['US']},comparison_rows:[{id:'extra_pages',label:'Additional pages',values:{launch:0,starter:2,pro:2,scale:2}}],feature_comparison_rows:[{id:'website',label:'Website',values:{launch:true,starter:true,pro:true,scale:true}}]};
const original=JSON.stringify(catalog);
const claim=/Pay as you earn|Launch(?: alternative| unavailable| has| needs|:| —)|How does Launch|plan(?:-card)?="launch"|plan=launch|19%|12%|8%/;
const bindings={prices:{$commercial:'planPrices'},trial:{$commercial:'trialSummary'},example:{$commercial:'paymentExampleSummary',amountCents:10000,count:1},features:{$commercial:'featureAvailability',feature:'Expert website'},quantity:{$commercial:'quantitySummary',quantity:'extra_pages',period:'paid'}};
for(const enabled of [false,true,false]){
 const data=structuredClone(catalog);data.plans[0].enabled=enabled;
 assert.equal(ui.valid(data),true,'Availability does not change raw catalog validity');
 const publicData=ui.publicOffer(data);
 assert.equal(ui.valid(publicData),true);
 assert.equal(publicData.plans.some(p=>p.id==='launch'),enabled);
 assert.equal(JSON.stringify(publicData).includes('ownly-launch-marginal-fee'),enabled,'Public bootstrap omits disabled fee policy');
 assert.equal(Object.hasOwn(publicData.comparison_rows[0].values,'launch'),enabled);
 for(const kind of ['home','pricing','choose','signup','review']){
  const rendered=ui.render(data,kind,'annual','launch');
  if(enabled)assert.match(rendered,/Launch/);else assert.doesNotMatch(rendered,claim,kind);
  if(!enabled)assert.match(rendered,kind==='home'||kind==='pricing'||kind==='choose'?/\$390/:/Starter/);
 }
 for(const output of [ui.websiteSummary(data),JSON.stringify(ui.terms(data)),JSON.stringify(commercial.resolvePosts(bindings,data)),commercial.articleCta({},data).note]){
  if(enabled)assert.match(output,/Launch/);else assert.doesNotMatch(output,claim);
 }
}
assert.equal(JSON.stringify(catalog),original,'Public projection never mutates account/catalog input');
const disabledPaid=structuredClone(catalog);disabledPaid.plans[1].enabled=false;
assert.equal(ui.valid(disabledPaid),true);
assert.doesNotMatch(ui.render(disabledPaid,'pricing'),/data-ob-plan-card="starter"|<th scope="col">Starter|over Starter/);
assert.doesNotMatch(JSON.stringify(commercial.resolvePosts(bindings,disabledPaid)),/Starter:/);
assert.doesNotMatch(ui.websiteSummary(disabledPaid),/Starter:/);
assert.match(ui.render({...catalog,plans:catalog.plans.map(p=>({...p,enabled:false}))},'pricing'),/Plans are being updated/);
assert.match(ui.launchFeeText({...launch,enabled:false}),/19% on the first/,'Accepted contract disclosure remains independent of acquisition availability');

// Exercise the real server reader, llms and blog JSON with public fixture data.
let active=structuredClone(catalog);const reads=[];
const previousFetch=globalThis.fetch,previousCwd=process.cwd();
globalThis.fetch=async url=>{reads.push(String(url));assert.match(String(url),/\/api\/billing\/public-offer$/);return {ok:true,json:async()=>structuredClone(active)};};
process.chdir(root);
try{
 const {readPublicSubscriptionOffer}=require('../lib/public-subscription-offer.js');
 const llms=require('../api/llms.js'),blog=require('../api/blog-index.js');
 async function response(handler){const result={headers:{}};await handler({url:'/llms.txt',method:'GET',headers:{host:'ownlybiz.com'}},{setHeader(k,v){result.headers[k]=v;},status(code){result.status=code;return this;},send(body){result.body=body;},json(body){result.body=JSON.stringify(body);}});assert.equal(result.status,200);return String(result.body);}
 for(const enabled of [false,true]){
  active.plans[0].enabled=enabled;
  const publicData=await readPublicSubscriptionOffer();assert.equal(publicData.plans.some(p=>p.id==='launch'),enabled);
  const text=await response(llms);assert.equal(text.includes('- Launch:'),enabled);if(!enabled)assert.doesNotMatch(text,claim);else assert.doesNotMatch(text,/\$0\/year/);
  const json=await response(blog);if(!enabled)assert.doesNotMatch(json,claim);
 }
}finally{globalThis.fetch=previousFetch;process.chdir(previousCwd);}

// Client refresh drops a disabled query/stored choice and restores an enabled plan.
let offered=structuredClone(catalog);const storage=new Map();
const context={window:{OB_SUBSCRIPTION_OFFER:ui,OWNLYBIZ_IS_STAGING:true,OWNLYBIZ_API_URL:'https://fixture.invalid'},location:{href:'https://ownlybiz.com/signup?plan=launch'},sessionStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,String(v))},localStorage:{getItem:()=>null},URL,AbortController,setTimeout,clearTimeout,fetch:async()=>({ok:true,json:async()=>structuredClone(offered)})};
vm.createContext(context);vm.runInContext(fs.readFileSync(path.join(root,'assets/signup-runtime.js'),'utf8'),context);
const runtime=context.window.OBSignupRuntime;runtime.applyRoute();await runtime.loadOffer();
assert.equal(runtime.state.selected,'starter');assert.equal(runtime.setPlan('launch','monthly'),false);
assert.doesNotMatch(JSON.stringify(context.window.__OB_PUBLIC_OFFER__),/ownly-launch-marginal-fee|"launch"/);
offered.plans[0].enabled=true;await runtime.loadOffer();assert.equal(runtime.setPlan('launch','monthly'),true);assert.equal(runtime.state.selected,'launch');
offered.plans[0].enabled=false;await runtime.loadOffer();assert.equal(runtime.state.selected,'starter');
assert.equal(reads.length,6);
console.log('PASS disabled/enabled public plans, bootstrap projection, comparison, signup refresh, website/legal/blog/llms output and retained accepted terms; zero network or account writes');
