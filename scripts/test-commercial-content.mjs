import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url);
const materializer=require('../assets/commercial-content.js');
const offerUi=require('../assets/subscription-offer.js');
const posts=JSON.parse(fs.readFileSync(new URL('../data/ownlybiz-blog-posts.json',import.meta.url),'utf8'));
const names=['Starter','Pro','Scale'];
const offer={available:true,signup_available:true,offer_version:'subscription_v2',catalog_revision:4,
  payment_fee_policy:{currency:'usd',processing_included:true,quoted_scope:'standard_us_domestic_card',basis_points:450,fixed_cents:30},
  software_trial:{calendar_months:2,payment_method_required:true,repeat_trial:false},
  usage_allowances:{max_session_minutes:120},
  plans:['starter','pro','scale'].map((id,i)=>({id,name:names[i],offer_version:'subscription_v2',currency:'usd',monthly_price:[39,99,159][i],annual_price:[390,990,1590][i],
    features:['Expert website','Connect owned domain','Additional website pages','Bookings','Client chats','Voice sessions','Video sessions','Prepaid client credit',...(i>0?['Website and email creation AI','Email campaigns and journeys','Promotions','Fixed-session packages']:[]),...(i===2?['Group sessions']:[])],
    quantities:{extra_pages:[20,'unlimited','unlimited'][i],creation_ai_credits:[0,100,300][i],chat_concurrency:[1,5,20][i],free_intro_minutes:[0,5,10][i],one_to_one_call_minutes:'unlimited',group_capacity:i===2?50:0,group_participant_minutes:i===2?20000:0},
    trial_quantities:{one_to_one_call_minutes:'unlimited',group_participant_minutes:i===2?6000:0,creation_ai_credits:0}}))};
let checks=0;function check(actual,expected,message){assert.deepEqual(actual,expected,message);checks++;}
const bind=($commercial,args={})=>({$commercial,...args});
const resolve=(binding,source=offer)=>materializer.resolvePosts(binding,source);
const feeExample=(metric,amountCents=5000,count=20)=>bind('paymentExample',{amountCents,count,metric});
check(resolve(bind('planPrice',{plan:'starter',interval:'monthly'})),'$39');
check(resolve(bind('planPrice',{plan:'scale',interval:'annual'})),'$1,590');
check(resolve(feeExample('fees')),'$51');
check(resolve(feeExample('perPayment')),'$2.55');
check(resolve(feeExample('net',10000,1)),'$95.20');
check(resolve(bind('monthlySubtotal',{plan:'starter',amountCents:5000,count:20})),'$90');
check(resolve(bind('monthlySubtotal',{plan:'pro',amountCents:5000,count:20})),'$150');
check(resolve(bind('monthlySubtotal',{plan:'scale',amountCents:5000,count:20})),'$210');
const changed=structuredClone(offer);
changed.plans.forEach((p,i)=>{p.monthly_price=[49.99,88.88,177.77][i];p.annual_price=[567.89,999.99,1888.88][i];});
changed.payment_fee_policy.basis_points=333;changed.payment_fee_policy.fixed_cents=7;
check(resolve(bind('planPrice',{plan:'starter',interval:'annual'}),changed),'$567.89');
check(resolve(feeExample('fees'),changed),'$34.80','Round the 166.5-cent percentage to 167 per payment, add 7, then multiply by 20. Do not round the aggregate.');
check(resolve(bind('monthlySubtotal',{plan:'starter',amountCents:5000,count:20}),changed),'$84.79');
const zero=structuredClone(offer);zero.payment_fee_policy.basis_points=0;zero.payment_fee_policy.fixed_cents=0;
check(resolve(feeExample('fees'),zero),'$0');check(resolve(feeExample('net',10000,1),zero),'$100');
const max=structuredClone(offer);max.payment_fee_policy.basis_points=10000;max.payment_fee_policy.fixed_cents=100000;
check(resolve(feeExample('fees'),max),'$1,000','Cap each fee to its payment amount.');check(resolve(feeExample('net',10000,1),max),'$0');
for(const source of [null,{}, {...offer,available:false,signup_available:false,reason:'closed'}, {...offer,signup_available:false}, {...offer,payment_fee_policy:{...offer.payment_fee_policy,basis_points:'450'}}]){
  const result=resolve(bind('text',{parts:['The price is ',bind('planPrice',{plan:'starter',interval:'monthly'}),'.']}),source);
  check(result,materializer.unavailableText);check(result.includes('$39'),false);
}
for(const binding of [bind('unknown'),bind('planPrice',{plan:'enterprise',interval:'monthly'}),bind('planPrice',{plan:'starter',interval:'weekly'}),bind('planPrice',{plan:'starter',interval:'monthly',fallback:'$39'}),bind('text',{parts:[42]}),bind('text',{parts:[]}),feeExample('fees',1.5,2),feeExample('fees',5000,0),feeExample('fees',5000,1000001),bind('paymentExample',{amountCents:5000,count:20,metric:'toString'})])check(resolve(binding),materializer.unavailableText);
check(resolve(bind('text',{parts:['Monthly ',bind('planPrice',{plan:'starter',interval:'monthly'})]})),'Monthly $39');
check(resolve(bind('quantitySummary',{quantity:'extra_pages',period:'paid'})).includes('Starter: 20; Pro: unlimited; Scale: unlimited'),true);
changed.plans[1].quantities.creation_ai_credits=175;changed.plans[1].quantities.extra_pages=8;changed.plans[1].features=changed.plans[1].features.filter(f=>f!=='Promotions');
check(resolve(bind('quantitySummary',{quantity:'creation_ai_credits',period:'paid'}),changed).includes('Pro: 175'),true);
check(resolve(bind('quantitySummary',{quantity:'extra_pages',period:'paid'}),changed).includes('Pro: 8'),true);
check(resolve(bind('featureAvailability',{feature:'Promotions'}),changed).includes('published Scale plan'),true);
check(resolve(bind('featureAvailability',{feature:'Written answers'})).includes('not included'),true);
const missingQuantity=structuredClone(offer);delete missingQuantity.plans[1].quantities.creation_ai_credits;
check(resolve(bind('quantitySummary',{quantity:'creation_ai_credits',period:'paid'}),missingQuantity),materializer.unavailableText);
const noTrial=structuredClone(offer);noTrial.software_trial.calendar_months=0;
check(resolve(bind('trialSummary'),noTrial).includes('no free software trial'),true);
check(resolve(bind('trialDuration'),noTrial),'no free software trial');
for(const quantity of ['creation_ai_credits','group_participant_minutes','one_to_one_call_minutes'])check(resolve(bind('quantitySummary',{quantity,period:'trial'}),noTrial),'There is no trial period in the current published offer; trial allowances are not available.');
check(resolve(bind('quantitySummary',{quantity:'creation_ai_credits',period:'trial'}),{...offer,software_trial:undefined}),materializer.unavailableText);
check(resolve(bind('quantitySummary',{quantity:'creation_ai_credits',period:'paid'}),noTrial).includes('Pro: 100'),true,'Paid quantities remain independent of trial availability.');
check(resolve(bind('planFeatureSummary',{plan:'pro'}),noTrial).includes('after trial'),false,'Plan summaries use the offer-level zero trial even when individual plans omit software_trial.');
check(resolve(bind('planFeatureSummary',{plan:'scale'}),noTrial).includes('per month during trial'),false);
changed.software_trial.calendar_months=5;
check(resolve(bind('trialSummary'),changed).includes('5-calendar-month'),true);
check(resolve(bind('trialSummary'),{...offer,software_trial:undefined}),materializer.unavailableText);
check(resolve(bind('sessionLimit')).includes('120 minutes'),true);
const original=JSON.stringify(posts),originalOffer=JSON.stringify(offer);
const resolved=materializer.resolvePosts(posts,offer);
check(JSON.stringify(posts),original,'Source editorial data is immutable.');check(JSON.stringify(offer),originalOffer,'Published offer is immutable.');
check(resolved===posts,false);check(resolved[0]===posts[0],false);
check(JSON.stringify(resolved).includes('$commercial'),false,'Resolve descriptors in every nested field, including metadata, FAQ and tables.');
check(resolved[0].seoDescription.includes('$39'),true);check(resolved[0].faqs[0].question.includes('4.5%'),true);
check(resolved[1].sections[3].visualSummary.rows,[['Starter','$39','$51','$90'],['Pro','$99','$51','$150'],['Scale','$159','$51','$210']]);
const repriced=materializer.resolvePosts(posts,changed);
check(repriced[0].seoDescription.includes('$49.99'),true);check(repriced[0].faqs[0].question.includes('3.33%'),true);
check(repriced[1].sections[3].visualSummary.rows[0],['Starter','$49.99','$34.80','$84.79']);
check(resolved[1].sections[4].body,posts[1].sections[4].body,'Invented competitor arithmetic and explanatory disclaimers remain unchanged.');
check(resolved[1].sections[8].body,posts[1].sections[8].body,'Hypothetical administration-time arithmetic remains unchanged.');
for(const post of materializer.resolvePosts(posts,null))check(JSON.stringify(post).includes('$commercial'),false);
check(/fixed.price packages are retired/i.test(JSON.stringify(posts)),false);
check(/100 credits for \$19|300 for \$49|800 for \$99/.test(JSON.stringify(posts)),false);
// The materializer is not an HTML sanitizer. Existing renderers must escape
// every resolved value for their context; retaining text avoids double escaping.
const hostile=structuredClone(offer);hostile.plans[0].name='<img src=x onerror=alert(1)>';
const raw=resolve(bind('planPrices'),hostile);check(raw.includes('<img src=x onerror=alert(1)>'),true);
check(offerUi.render(hostile,'pricing').includes('&lt;img src=x onerror=alert(1)&gt;'),true);
check(resolve(bind('text',{parts:['<script>editorial text</script>']})),'<script>editorial text</script>');
const browser={OB_SUBSCRIPTION_OFFER:offerUi};browser.window=browser;vm.createContext(browser);
vm.runInContext(fs.readFileSync(new URL('../assets/commercial-content.js',import.meta.url),'utf8'),browser);
check(vm.runInContext('OB_COMMERCIAL_CONTENT.resolvePosts({$commercial:"planPrice",plan:"starter",interval:"monthly"},'+JSON.stringify(offer)+')',browser),'$39','Browser UMD uses the shared subscription offer validator.');
// Cover whole articles and their native renderers, not only the fee formatter:
// captions, related titles, feature pills and table headings can contradict it.
function directOffer(basis_points=160,fixed_cents=0){
  const data=structuredClone(offer),fee={version:'ownly-us-direct-fees-v1-r4',catalog_revision:4,basis_points,fixed_cents,currency:'usd',processing_included:false,rounding:'nearest_cent_half_up'};
  data.payment_fee_model='processor_actual_plus_ownlybiz';data.us_direct_payment_fee=fee;
  data.country_disclosures={US:{country:'US',country_label:'United States',status:'available',currency:'usd',fee_policy:null,charging_enabled:true,scope:'international_direct_card_usd',headline:'Published direct terms',details:[],international_direct_disclosure:{schema:'ownly-international-direct-disclosure-v1',model:'processor_actual_plus_ownlybiz',country:'US',status:'available',charging_enabled:true,charge_currency:'usd',route:{charge_type:'direct',processor_fee_payer:'connected_account'},ownlybiz_fee:fee,processor_costs:{amount:'actual',payer:'expert',collected_by:'stripe'}}}};
  return data;
}
const contradictory=/(?:ordinary\s+(?:card[- ]processing|processing)\s+(?:is\s+)?(?:already\s+)?included|includes?\s+ordinary\s+processing|do not add (?:another|a second) ordinary (?:card[- ]processing|processing)|combined payment fee)/i;
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const browserRenderers={URL,window:{location:{origin:'https://ownlybiz.com'}}};
vm.runInNewContext(html.slice(html.indexOf('function obBlogEsc(value){'),html.indexOf('window.obRenderBlogRoute = function(slug){')),browserRenderers);
function api(name,data){
  const file=new URL('../api/'+name+'.js',import.meta.url),nativeRequire=createRequire(file),context={module:{exports:{}},URL,process:{env:{},cwd:()=>fileURLToPath(new URL('../',import.meta.url))},fetch(){throw Error('Hosted requests forbidden');},require(id){return id==='../lib/public-subscription-offer'?{readPublicSubscriptionOffer:async()=>data}:nativeRequire(id);}};
  vm.runInNewContext(fs.readFileSync(file,'utf8')+(name==='seo-shell'?'\nmodule.exports.renderers={renderBlogArticle,renderBlogHub,blogJsonLd};':''),context);
  return context.module.exports;
}
for(const data of [directOffer(),directOffer(333,7),directOffer(0,0),offer]){
  const isDirect=offerUi.paymentTerms(data).direct,materialized=materializer.resolvePosts(posts,data),unchanged=JSON.stringify(data);
  const amount=offerUi.money(offerUi.paymentExample(data,5000).fee*20),table=materialized[1].sections[3].visualSummary;
  check(table.columns[2],isDirect?'Ownlybiz service fees':'Combined payment fees');
  check(table.columns[3],isDirect?'Subtotal before Stripe and other costs':'Subtotal before other costs');
  check(table.note.includes((isDirect?'Ownlybiz service fees':'Combined payment fees')+' total '+amount),true);
  check(table.note.includes(isDirect?'Stripe deducts its actual processing':'includes ordinary processing'),true);
  check(materialized[1].sections[3].body[2].includes(isDirect?'expert’s connected account separately':'do not add a second ordinary processing charge'),true);
  check(materialized[0].relatedFeatures.includes(isDirect?'Ownlybiz service fee':'Combined payment fee'),true);
  check(materialized[1].relatedFeatures.includes(isDirect?'Ownlybiz service fee':'Combined payment fee'),true);
  check(materialized[0].title,'Ownlybiz Pricing Explained: Subscriptions and Payment Costs');
  check(materialized.slice(0,2).every(post=>post.dateModified==='2026-10-04'),true);
  const server=api('seo-shell',data).renderers;
  for(const post of materialized.slice(0,2)){
    const surfaces=[JSON.stringify(post),server.renderBlogArticle(post,materialized),browserRenderers.obBlogArticle(post,materialized),JSON.stringify(server.blogJsonLd(post,materialized))];
    for(const rendered of surfaces){
      check(rendered.includes('$commercial'),false);
      if(isDirect){check(contradictory.test(rendered),false,'Direct article must not make an inclusive-processing claim on any surface');check(/% \+ \$0(?:\.00)?(?: USD)?(?: |<|$)/.test(rendered),false);}
    }
  }
  for(const hub of [server.renderBlogHub(materialized),browserRenderers.obBlogHub(materialized)])check(hub.includes('Subscriptions and the Combined Payment Fee'),false);
  const browserResolved=vm.runInContext('OB_COMMERCIAL_CONTENT.resolvePosts('+JSON.stringify(posts)+','+JSON.stringify(data)+')',browser);
  check(JSON.stringify(browserResolved),JSON.stringify(materialized),'Whole-article browser/server materialization parity');
  for(const name of ['blog-index','llms']){
    let body;const response={setHeader(){},status(code){check(code,200);return this;},json(value){body=JSON.stringify(value);},send(value){body=value;}};
    await api(name,data)({headers:{host:'ownlybiz.com'},url:name==='llms'?'/llms.txt':'/blog/index.json',method:'GET'},response);
    check(body.includes('Subscriptions and Payment Costs'),true);check(body.includes('Subscriptions and the Combined Payment Fee'),false);
    if(isDirect)check(contradictory.test(body),false,'Index and LLM metadata must not leak legacy inclusive labels');
  }
  check(JSON.stringify(data),unchanged,'No published-term mutation');
}
for(const binding of [bind('paymentFeeLabel',{plural:'true'}),bind('paymentFeeLabel',{extra:true}),bind('paymentSubtotalLabel',{extra:true})])check(resolve(binding),materializer.unavailableText);
for(const kind of ['paymentFeeLabel','paymentSubtotalLabel'])check(resolve(bind(kind),null),materializer.unavailableText);
check(html.includes('current combined payment fee'),false,'Admin descriptive copy is model-neutral');
check(html.includes('Current subscription prices and the combined payment fee'),false);
check(html.includes("combined payment fee ('+policy.percentage"),true,'Existing inclusive-only group presentation remains intact');
console.log(JSON.stringify({status:'PASS',checks,scope:'Whole article body/caption/table/feature/related-title disclosure in browser and SSR; JSON-LD, blog index and LLM metadata; direct zero/nonzero and legacy inclusive parity; no hosted calls or writes.'}));
