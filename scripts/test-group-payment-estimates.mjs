import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const directTerms=require('../assets/international-direct-payment-terms.js');
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const start=html.indexOf('  function updateDraftEstimate(){');
const end=html.indexOf('  function draftField(',start);
assert(start>=0&&end>start);
let checks=0;
function check(value,message){assert(value,message);checks++;}
function estimate(policy,{payment_type='paid',ticket_price=50}={}){
  const nodes=Object.fromEntries(['ob-group-credit-estimate','ob-group-credit-shortfall','ob-group-ticket-estimate','ob-group-payment-timing-field','ob-group-payment-order','ob-group-room-ticket_price'].map(id=>[id,{}]));
  const sandbox={state:{draft:{capacity_limit:2,duration_minutes:30,payment_type,ticket_price,registration_mode:'approval'},status:{payment_policy:policy,usage:{group:{remaining_minutes:100}}}},
    document:{getElementById:id=>nodes[id]||null},window:{OB_INTERNATIONAL_DIRECT_PAYMENT_TERMS:directTerms},money:amount=>'$'+Number(amount).toFixed(2),paymentOrderText:()=> 'Payment timing unchanged.'};
  vm.runInNewContext(html.slice(start,end),sandbox);
  sandbox.updateDraftEstimate();
  return {text:nodes['ob-group-ticket-estimate'].textContent,nodes};
}
const fee={version:'ownly-international-direct-fees-v1-r7',catalog_revision:7,basis_points:160,fixed_cents:0,currency:'usd',processing_included:false,rounding:'nearest_cent_half_up'};
const direct={schema:'ownly-international-direct-payment-v1',mode:'test',expert_id:'qa-group-expert',connected_account_id:'acct_TestGroup',account_namespace:'v2',business_country:'CA',charge_currency:'usd',charge_type:'direct',processor_fee_payer:'connected_account',ownlybiz_fee:fee};
const us=estimate({percentage:4.5,fixed:0.3,currency:'usd'});
check(us.text==='Per ticket: $50.00 client pays · $2.55 combined payment fee (4.5% + $0.30) · $47.45 estimated proceeds. Applicable tax and refunds may change the final amount.','US preview remains byte-for-byte unchanged.');
check(us.nodes['ob-group-credit-estimate'].textContent.includes('90 group credits'));
check(us.nodes['ob-group-credit-shortfall'].hidden===true);
for(const country of ['US','CA','BE','DE','GB','NZ']){
  const text=estimate({...direct,business_country:country,ownlybiz_fee:{...fee,version:(country==='US'?'ownly-us-direct-fees-v1-r':'ownly-international-direct-fees-v1-r')+'7'}}).text;
  check(text.includes('$0.80 USD Ownlybiz application fee'));
  check(text.includes('$49.20 USD before Stripe processing/FX costs'));
  check(text.includes('not final net proceeds or a bank payout'));
  check(!text.includes('combined payment fee'));
}
const zero=estimate({...direct,ownlybiz_fee:{...fee,basis_points:0}}).text;
check(zero.includes('$0.00 USD Ownlybiz application fee'));
check(zero.includes('$50.00 USD before Stripe'));
for(const policy of [null,{}, {percentage:null,fixed:null,currency:'usd'}, {percentage:NaN,fixed:0,currency:'usd'}, {percentage:4.5,fixed:'0.30',currency:'usd'}, {percentage:4.5,fixed:0.3,currency:'cad'}, {percentage:-1,fixed:0,currency:'usd'}, {percentage:4.5,fixed:Infinity,currency:'usd'}]){
  check(estimate(policy).text==='Your effective payment fee will be checked before publication.','Missing or malformed projection never assumes a free fee or displays NaN.');
}
for(const policy of [{...direct,ownlybiz_fee:null},{...direct,ownlybiz_fee:{...fee,basis_points:10000}},{...direct,connected_account_id:'cus_Wrong'}]){
  check(estimate(policy).text==='Payment fee estimate unavailable. Published terms must be confirmed before payment collection.');
}
check(estimate({percentage:8,fixed:0,currency:'usd',legacy:true}).text.includes('$4.00 combined payment fee'));
const free=estimate(direct,{payment_type:'free'});
check(free.text==='Free registration. No ticket payment fee; live participation uses group credits.');
check(free.nodes['ob-group-room-ticket_price'].disabled===true);
console.log(JSON.stringify({status:'PASS',checks,providerCalls:0,browser:false,scope:'Actual group workspace fee rendering; US unchanged, direct fees exclude actual Stripe costs'}));
