import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const direct=require('../assets/international-direct-payment-terms.js'),country=require('../assets/payment-country-policy.js');
const offerUi=require('../assets/subscription-offer.js'),content=require('../assets/commercial-content.js');
const adminCountry=require('../assets/admin-country-policy.js');
let checks=0;
const ok=(v,label)=>{assert(v,label);checks++;};
const equal=(a,b,label)=>{assert.deepEqual(a,b,label);checks++;};
const legacy={currency:'usd',quoted_scope:'standard_us_domestic_card',processing_included:true,basis_points:450,fixed_cents:30};
const fee=(code,basis_points=160,fixed_cents=0,revision=3)=>({version:(code==='US'?'ownly-us-direct-fees-v1-r':'ownly-international-direct-fees-v1-r')+revision,catalog_revision:revision,basis_points,fixed_cents,currency:'usd',processing_included:false,rounding:'nearest_cent_half_up'});
function disclosure(code,policy=fee(code)){
  return {country:code,country_label:{US:'United States',CA:'Canada',AU:'Australia',GB:'United Kingdom'}[code],status:'available',currency:'usd',fee_policy:null,charging_enabled:true,scope:'international_direct_card_usd',headline:'Server direct fee',details:[],international_direct_disclosure:{schema:'ownly-international-direct-disclosure-v1',model:'processor_actual_plus_ownlybiz',country:code,status:'available',charging_enabled:true,charge_currency:'usd',route:{charge_type:'direct',processor_fee_payer:'connected_account'},ownlybiz_fee:policy,processor_costs:{amount:'actual',payer:'expert',collected_by:'stripe'}}};
}
function offer(usFee=fee('US')){return {available:true,signup_available:true,offer_version:'subscription_v2',catalog_revision:3,country_policy_revision:7,payout_scope:{business_countries:['US','CA','AU','GB']},payment_fee_policy:legacy,payment_fee_model:'processor_actual_plus_ownlybiz',us_direct_payment_fee:usFee,country_disclosures:Object.fromEntries(['US','CA','AU','GB'].map(code=>[code,disclosure(code,code==='US'?usFee:fee(code,225,7))])),software_trial:{calendar_months:2,payment_method_required:true,repeat_trial:false},plans:['starter','pro','scale'].map((id,i)=>({id,name:id,offer_version:'subscription_v2',currency:'usd',monthly_price:[39,99,159][i],annual_price:[390,990,1590][i]}))};}
const browser={window:{},fetch(){throw Error('offline only');}};
for(const name of ['international-direct-payment-terms','payment-country-policy','subscription-offer','commercial-content'])vm.runInNewContext(fs.readFileSync(new URL('../assets/'+name+'.js',import.meta.url),'utf8'),browser);
for(const [bp,fixed,formula]of [[160,0,'1.6%'],[333,7,'3.33% + $0.07'],[0,0,'0%'],[0,30,'0% + $0.30']]){
 const data=offer(fee('US',bp,fixed)),before=JSON.stringify(data),value=data.country_disclosures.US;
 ok(offerUi.valid(data));ok(country.valid(value,'US'));equal(offerUi.feeText(data),formula+' per successful payment');
 for(const kind of ['home','pricing','signup','review']){
  const html=offerUi.render(data,kind,'monthly','starter',false,{country:'US',revision:7,catalogRevision:3,ready:true});
  ok(html.includes(formula),kind+' uses US fee');ok(html.includes('processing is not included'),kind+' Stripe separate');
  ok(!html.includes('4.5%')&&!html.includes('ordinary processing is already included'),kind+' no compatibility-fee leak');
  if(!fixed)ok(!/% \+ \$0(?:\.00)?(?: USD)?(?: |<|$)/.test(html),kind+' zero fixed omitted');
  equal(browser.window.OB_SUBSCRIPTION_OFFER.render(data,kind,'monthly','starter',false,{country:'US',revision:7,catalogRevision:3,ready:true}),html,'browser/server parity');
 }
 const ca=offerUi.render(data,'signup','monthly','starter',false,{country:'CA',revision:7,catalogRevision:3,ready:true});
 ok(ca.includes('2.25% + $0.07 USD'),'international fee is independently configured');
 ok(country.expertText({country_policy:{code:'US'},fee_disclosure:value}).includes(formula));
 ok(offerUi.terms(data).some(row=>row[1].includes(formula)&&row[1].includes('processing is not included')));
 const q=direct.quote(value.international_direct_disclosure,10000);equal(q.ownlybizFeeCents,bp+fixed);equal(q.beforeStripeCostsCents,10000-bp-fixed);
 equal(content.resolvePosts({$commercial:'paymentExample',amountCents:10000,count:1,metric:'fees'},data),offerUi.money(bp+fixed));
 ok(content.resolvePosts({$commercial:'paymentExampleSummary',amountCents:10000,count:1},data).includes('Stripe’s actual'));
 equal(JSON.stringify(data),before,'no published-policy mutation');
}
const current=offer(),legacyOffer={...current};delete legacyOffer.payment_fee_model;delete legacyOffer.us_direct_payment_fee;
legacyOffer.country_disclosures={US:{country:'US',country_label:'United States',status:'available',currency:'usd',fee_policy:legacy,charging_enabled:true,scope:'standard_us_domestic_card',headline:'4.5% + $0.30 legacy accepted fee',details:['Ordinary processing included.']}};
equal(offerUi.feeText(legacyOffer),'4.5% + $0.30 per successful payment');ok(offerUi.paymentNote(legacyOffer).includes('single combined fee'));
ok(country.expertText({country_policy:{code:'US'},fee_disclosure:legacyOffer.country_disclosures.US}).includes('legacy accepted fee'));
for(const mutate of [d=>{delete d.country_disclosures.US;},d=>{d.country_disclosures.US.international_direct_disclosure.ownlybiz_fee=fee('CA');},d=>{d.us_direct_payment_fee={...d.us_direct_payment_fee,basis_points:999};},d=>{d.country_disclosures.US.international_direct_disclosure.processor_costs.amount='estimated';},d=>{d.country_disclosures.US.international_direct_disclosure.ownlybiz_fee.fixed_cents='0';}]){
 const data=structuredClone(current);mutate(data);ok(!offerUi.valid(data),'invalid US terms fail closed');ok(!offerUi.render(data,'pricing').includes('4.5%'),'never borrow legacy compatibility fee');
}
const posts=JSON.parse(fs.readFileSync(new URL('../data/ownlybiz-blog-posts.json',import.meta.url))),rendered=JSON.stringify(content.resolvePosts(posts,current));
ok(!/includes ordinary processing|ordinary processing is already included|do not add a second ordinary processing|eligible US-issued cards/.test(rendered),'current articles cannot claim processing included');
ok(rendered.includes('Stripe’s actual'));ok(rendered.includes('1.6%'));ok(!rendered.includes('4.5%'));
for(const name of ['paymentCostsNote','paymentScope','paymentCostFormula'])ok(!content.resolvePosts({$commercial:name},current).includes('Current pricing and plan details could not be confirmed'),'new payment binding resolves: '+name);
const usRow={code:'US',label:'United States',requested_enabled:true,stripe_confirmed:true,effective_enabled:true,runtime_ready:true,blockers:[],fee_disclosure:current.country_disclosures.US};
const model={mode:'test',environment:'staging',revision:7,features:{country_controls:true},international_charging_enabled:true,existing_accounts:'unchanged',countries:[usRow]};
ok(adminCountry.valid(model));ok(!adminCountry.valid({...model,international_charging_enabled:false}));
ok(!adminCountry.valid({...model,countries:[{...usRow,fee_disclosure:null}]}));

// Actual native admin controller, with a small in-memory DOM and request stub.
function control(){return {value:'',textContent:'',disabled:false,setAttribute(){},addEventListener(){}};}
function host(){const h={isConnected:true,nodes:{},fields:[],firstElementChild:{appendChild(){}},querySelector(s){return this.nodes[s.match(/data-catalog="([^"]+)"/)?.[1]];},querySelectorAll(s){return s==='[data-model-field]'?[]:s==='[data-catalog-field]'?this.fields:[...this.fields,...Object.values(this.nodes)];}};
 Object.defineProperty(h,'innerHTML',{get(){return this.markup||'';},set(markup){this.markup=markup;this.nodes={};this.fields=[];for(const m of markup.matchAll(/<[^>]+data-catalog="([^"]+)"[^>]*>/g))this.nodes[m[1]]=control();for(const m of markup.matchAll(/<input[^>]+data-catalog-field="([^"]+)"[^>]*value="([^"]*)"[^>]*>/g)){const c=control();c.value=m[2];c.getAttribute=()=>m[1];c.parentNode={firstChild:{textContent:m[1]}};this.fields.push(c);}}});return h;}
const adminSource=fs.readFileSync(new URL('../assets/admin-commercial-catalog.js',import.meta.url),'utf8');
async function adminHarness(usPolicy=null){
 const container=host(),requests=[];let catalog={mode:'test',currency:'usd',revision:3,plans:Object.fromEntries(['starter','pro','scale'].map(id=>[id,{monthly_cents:3900,annual_cents:39000}])),payment_fee:{basis_points:450,fixed_cents:30},us_direct_payment_fee:usPolicy,international_direct_payment_fee:fee('CA',225,7)};
 const response=()=>({catalog:structuredClone(catalog),publish_mode:'test',admission_enabled:false,features:{us_direct_fee_controls:true,international_direct_fee_controls:true},direct_fee_defaults:{basis_points:160,fixed_cents:0,currency:'usd',processing_included:false},limits:{subscription_max_cents:10000000,subscription_min_cents:100,basis_points_max:10000,fixed_cents_max:100000}});
 const next=body=>{const c=structuredClone(catalog);c.revision++;for(const[k,v]of Object.entries(body.changes))c[k]={...c[k],...v};for(const [key,code]of [['us_direct_payment_fee','US'],['international_direct_payment_fee','CA']])if(c[key])c[key]=fee(code,c[key].basis_points,c[key].fixed_cents,c.revision);return c;};
 const sandbox={window:{OWNLYBIZ_IS_STAGING:true},crypto:{randomUUID:()=> 'fixture-operation'},document:{createElement:control}};
 vm.runInNewContext(adminSource,sandbox);
 sandbox.window.OB_ADMIN_COMMERCIAL_CATALOG.mount({container,isCurrent:()=>true,request:async(path,options)=>{requests.push({path,options:JSON.parse(JSON.stringify(options))});if(path.endsWith('/preview')){const proposed=next(options.body),changes=[];for(const[k,v]of Object.entries(options.body.changes))for(const[field,value]of Object.entries(v))changes.push({path:k+'.'+field,before:catalog[k]?.[field]??null,after:value});return {proposed,changes,preview_hash:'fixture-hash',publish_mode:'test',admission_enabled:false};}if(path.endsWith('/publish')){catalog=next(options.body);return response();}return response();}});
 await Promise.resolve();await Promise.resolve();
 return {container,requests,field:p=>container.fields.find(c=>c.getAttribute()===p),catalog:()=>catalog};
}
{
 const h=await adminHarness();ok(h.container.innerHTML.includes('Suggested initial setting: 1.60%.'),'admin reference omits zero fixed component');
 equal(h.field('us_direct_payment_fee.basis_points').value,'','default is not silently published');equal(h.field('us_direct_payment_fee.fixed_cents').value,'');
 h.container.nodes.reason.value='Review US direct service fees';h.field('us_direct_payment_fee.basis_points').value='1.60';await h.container.nodes.preview.onclick();
 equal(h.requests.length,1,'first publication needs both amounts');ok(h.container.nodes.status.textContent.includes('Zero must be entered explicitly'));
 h.field('us_direct_payment_fee.fixed_cents').value='0.00';await h.container.nodes.preview.onclick();
 equal(h.requests.at(-1).options.body,{expected_revision:3,changes:{us_direct_payment_fee:{basis_points:160,fixed_cents:0}}});
 ok(h.container.nodes.review.innerHTML.includes('$0.00'),'review retains zero audit value');ok(h.container.nodes.review.innerHTML.includes('US Ownlybiz percentage'));
 await h.container.nodes.publish.onclick();equal(h.requests.filter(r=>r.path.endsWith('/publish')).length,1);
 equal(h.catalog().us_direct_payment_fee.basis_points,160);equal(h.catalog().us_direct_payment_fee.fixed_cents,0);
 equal(h.catalog().international_direct_payment_fee.basis_points,225);equal(h.catalog().payment_fee,{basis_points:450,fixed_cents:30});
 equal(h.field('us_direct_payment_fee.fixed_cents').value,'0.00','saved admin zero remains editable');
}
{
 const h=await adminHarness(fee('US'));h.container.nodes.reason.value='Adjust US only';
 for(const value of ['-1','1.001','100.01','NaN']){h.field('us_direct_payment_fee.basis_points').value=value;await h.container.nodes.preview.onclick();equal(h.requests.length,1,'invalid UI input never reaches backend');}
 h.field('us_direct_payment_fee.basis_points').value='2.25';h.field('us_direct_payment_fee.fixed_cents').value='0.17';await h.container.nodes.preview.onclick();
 equal(h.requests.at(-1).options.body.changes,{us_direct_payment_fee:{basis_points:225,fixed_cents:17}});
 ok(h.container.nodes.review.innerHTML.includes('2.25%'));ok(h.container.nodes.review.innerHTML.includes('$0.17'));
}
console.log(JSON.stringify({status:'PASS',checks,hostedCalls:0,hostedWrites:0,scope:'US/international independent direct policy; dynamic public/signup/legal/articles; legacy accepted terms; zero display; native admin US-only publication simulation'}));
