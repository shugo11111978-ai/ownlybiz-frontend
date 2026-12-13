import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url);
const terms=require('../assets/international-direct-payment-terms.js');
const country=require('../assets/payment-country-policy.js');
const offerUi=require('../assets/subscription-offer.js');
const content=require('../assets/commercial-content.js');
let checks=0;
function check(value,message){assert(value,message);checks++;}
function equal(actual,expected,message){assert.deepEqual(actual,expected,message);checks++;}
const directFee={version:'ownly-international-direct-fees-v1-r2',catalog_revision:2,basis_points:160,fixed_cents:0,currency:'usd',processing_included:false,rounding:'nearest_cent_half_up'};
const usFee={currency:'usd',processing_included:true,quoted_scope:'standard_us_domestic_card',basis_points:450,fixed_cents:30};
function disclosure(code,fee=directFee){return {country:code,country_label:{CA:'Canada',AU:'Australia',GB:'United Kingdom'}[code],status:'available',currency:'usd',fee_policy:null,charging_enabled:true,scope:'international_direct_card_usd',headline:'Server-provided international terms.',details:['Client prices are in USD.'],international_direct_disclosure:{schema:'ownly-international-direct-disclosure-v1',model:'processor_actual_plus_ownlybiz',country:code,status:'available',charging_enabled:true,charge_currency:'usd',route:{charge_type:'direct',processor_fee_payer:'connected_account'},ownlybiz_fee:fee,processor_costs:{amount:'actual',payer:'expert',collected_by:'stripe'}}};}
function offer(fee=directFee){return {available:true,signup_available:true,offer_version:'subscription_v2',stripe_mode:'live',catalog_revision:2,country_policy_revision:1,payout_scope:{business_countries:['US','CA','AU','GB']},payment_fee_policy:usFee,software_trial:{calendar_months:2,payment_method_required:true,repeat_trial:false},country_disclosures:{US:{country:'US',country_label:'United States',status:'available',currency:'usd',fee_policy:usFee,charging_enabled:true,scope:'standard_us_domestic_card',headline:'4.5% + $0.30 per successful client payment',details:['Includes ordinary processing.']},...Object.fromEntries(['CA','AU','GB'].map(code=>[code,disclosure(code,fee)]))},plans:['starter','pro','scale'].map((id,i)=>({id,name:id,offer_version:'subscription_v2',currency:'usd',monthly_price:[39,99,159][i],annual_price:[390,990,1590][i]}))};}
const browser={window:{}};
for(const name of ['international-direct-payment-terms','payment-country-policy','subscription-offer','commercial-content'])vm.runInNewContext(fs.readFileSync(new URL('../assets/'+name+'.js',import.meta.url),'utf8'),browser);
for(const [basis_points,fixed_cents,formula] of [[160,0,'1.6%'],[123,17,'1.23% + $0.17 USD'],[0,0,'0%'],[0,30,'0% + $0.30 USD']]){
  const fee={...directFee,basis_points,fixed_cents};
  const data=offer(fee),before=JSON.stringify(data);
  for(const code of ['CA','AU','GB']){
    const value=data.country_disclosures[code];
    equal(terms.presentation(value.international_direct_disclosure,code).headline,'Ownlybiz service fee: '+formula+' per successful client payment.');
    const selected={country:code,revision:1,catalogRevision:2,ready:true};
    for(const kind of ['home','pricing','signup','review']){
      const rendered=offerUi.render(data,kind,'monthly','starter',false,selected);
      check(rendered.includes(formula+' per successful client payment.'),kind+' shows configured fee');
      check(kind==='signup'||kind==='review'?rendered.includes('processing is not included'):rendered.includes('separate from Stripe’s actual processing'),kind+' retains Stripe disclosure');
      if(fixed_cents===0)check(!/% \+ \$0(?:\.00)?(?: USD)?(?: |<|$)/.test(rendered),kind+' omits zero fixed component');
      equal(browser.window.OB_SUBSCRIPTION_OFFER.render(data,kind,'monthly','starter',false,selected),rendered,'Browser and server rendering agree');
    }
    const expert=country.expertText({country_policy:{code},fee_disclosure:value});
    check(expert.includes(formula+' per successful client payment.'));
    check(expert.includes('expert bears Stripe processing, currency-conversion'));
    check(offerUi.terms(data).some(row=>row[1].includes(formula+' per successful client payment.')));
    const quote=terms.quote(value.international_direct_disclosure,10000);
    equal(quote.ownlybizFeeCents,basis_points+fixed_cents,'Display changes do not alter calculations');
    equal(quote.beforeStripeCostsCents,10000-basis_points-fixed_cents);
  }
  equal(JSON.stringify(data),before,'Presentation does not mutate published fee terms');
}
equal(offerUi.feeText(offer()),'4.5% + $0.30 per successful payment','Current US fee unchanged');
for(const [fixed_cents,text] of [[0,'4.5% per successful payment'],[30,'4.5% + $0.30 per successful payment']]){
  const data=offer();data.payment_fee_policy={...usFee,fixed_cents};data.country_disclosures.US={...data.country_disclosures.US,fee_policy:data.payment_fee_policy};
  equal(offerUi.feeText(data),text);
  equal(content.resolvePosts({$commercial:'usFee'},data),text+' for supported US domestic-card payments in USD','Article bindings use shared presentation');
}
for(const fixed_cents of [undefined,null,'0',-1,NaN]){
  const data=disclosure('CA',{...directFee,fixed_cents});
  check(!terms.presentation(data.international_direct_disclosure,'CA').termsAvailable,'Invalid values cannot masquerade as zero');
}

// Execute the existing live-session tooltip handler with local DOM doubles.
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const cutStart=html.indexOf('function applySessionCut(sess){'),cutEnd=html.indexOf('window.obApplySessionCutImmediate',cutStart);
check(cutStart>=0&&cutEnd>cutStart);
for(const fixed_cents of [0,30]){
  const earnRate={};
  const context={window:{OB_RATE_POLICY:{first:()=>10},obExpertEstimateRateText:()=>'$9.55/min',obExpertFeeSnapshot:()=>({...usFee,fixed_cents})},feePctFromSession:()=>4.5,document:{getElementById:id=>id==='live-earn-rate'?earnRate:null}};
  vm.runInNewContext(html.slice(cutStart,cutEnd),context);context.applySessionCut({id:'local-fixture'});
  equal(earnRate.title,'Estimated rate after the percentage component.'+(fixed_cents?' $0.30 is deducted once per successful payment.':''));
}

// Execute the calculator's native renderer without starting its network lifecycle.
const calculator=fs.readFileSync(new URL('../assets/international-payment-fees.js',import.meta.url),'utf8');
const renderStart=calculator.indexOf('function render() {'),renderEnd=calculator.indexOf('async function calculate(',renderStart);
check(renderStart>=0&&renderEnd>renderStart);
for(const fixed_cents of [0,30]){
  const fields={base:{},adjustments:{},form:{addEventListener(){}}},host={};
  const context={state:{config:{base_policy:{...usFee,fixed_cents},international_policy:{international_card_basis_points:150,payment_conversion_basis_points:100,version:'fixture'}}},COUNTRIES:['US'],host:()=>host,field:key=>fields[key],escape:x=>x,money:cents=>'$'+(cents/100).toFixed(2)+' USD',calculate(){},cancelQuote(){}};
  vm.runInNewContext(calculator.slice(renderStart,renderEnd),context);context.render();
  equal(fields.base.textContent,'4.50%'+(fixed_cents?' + $0.30 USD':''));
}
// Admin descriptive reference prose omits zero; input/audit rendering is covered
// separately by the native admin-controller test and still retains explicit zero.
const admin=fs.readFileSync(new URL('../assets/admin-commercial-catalog.js',import.meta.url),'utf8');
const defaultsStart=admin.indexOf('function directDefaultsText(data) {'),defaultsEnd=admin.indexOf('function directFeeValid(',defaultsStart);
check(defaultsStart>=0&&defaultsEnd>defaultsStart);
const defaults={};vm.runInNewContext(admin.slice(defaultsStart,defaultsEnd),defaults);
for(const [fixed_cents,text] of [[0,'1.60%.'],[17,'1.60% + $0.17 USD.']]){
  equal(defaults.directDefaultsText({direct_fee_defaults:{basis_points:160,fixed_cents,currency:'usd',processing_included:false}}),'Suggested initial setting: '+text+' These reference values are not published fees. ');
}
equal(defaults.directDefaultsText({direct_fee_defaults:{basis_points:0,fixed_cents:0,currency:'usd',processing_included:false}}),'Suggested initial setting: 0.00%. These reference values are not published fees. ');
for(const fixed_cents of [undefined,null,'0',-1,NaN])equal(defaults.directDefaultsText({direct_fee_defaults:{basis_points:160,fixed_cents,currency:'usd',processing_included:false}}),'');
console.log(JSON.stringify({status:'PASS',checks,scope:'Zero fixed-fee summaries across public, signup, legal, article, expert, calculator and admin reference rendering; browser/server parity; unchanged US and fee math',hostedCalls:0}));
