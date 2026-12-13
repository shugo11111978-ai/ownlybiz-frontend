import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const ui=require('../assets/international-direct-payment-terms.js');
const usUi=require('../assets/payment-country-policy.js');
let checks=0;
function check(value,message){assert(value,message);checks++;}
function fee(basisPoints=123,fixedCents=17){return {version:'ownly-international-direct-fees-v1-r7',catalog_revision:7,basis_points:basisPoints,fixed_cents:fixedCents,currency:'usd',processing_included:false,rounding:'nearest_cent_half_up'};}
function disclosure(code='CA'){return {schema:'ownly-international-direct-disclosure-v1',model:'processor_actual_plus_ownlybiz',country:code,status:'available',charging_enabled:false,charge_currency:'usd',route:{charge_type:'direct',processor_fee_payer:'connected_account'},ownlybiz_fee:{...fee(),version:(code==='US'?'ownly-us-direct-fees-v1-r':'ownly-international-direct-fees-v1-r')+'7'},processor_costs:{amount:'actual',payer:'expert',collected_by:'stripe'}};}
function frozen(value){if(value&&typeof value==='object'){Object.values(value).forEach(frozen);Object.freeze(value);}return value;}
for(const code of ['US','BE','CA','DE','GB','NZ','AU','JP','ZA']){
  const data=frozen(disclosure(code)),before=JSON.stringify(data),result=ui.presentation(data,code);
  check(ui.valid(data,code));check(result.termsAvailable);check(!result.chargingEnabled);
  check(result.headline.includes('1.23% + $0.17 USD'));
  check(ui.text(data,code).includes('processing is not included'));
  check(ui.text(data,code).includes('expert bears Stripe'));
  check(ui.text(data,code).includes('not final expert proceeds'));
  check(ui.text(data,code).includes('payment collection is not enabled'));
  check(!ui.html(data,code).includes('<button'),'Presentation never enables a payment action');
  check(JSON.stringify(data)===before,'Presentation does not mutate input');
  const enabled={...data,charging_enabled:true};
  check(ui.valid(enabled,code));check(ui.presentation(enabled,code).chargingEnabled);
  check(!ui.text(enabled,code).includes('collection is not enabled'));
}
for(const [bp,cents] of [[0,0],[0,30],[200,0],[9999,99999],[10000,100000]]){
  const data={...disclosure(),ownlybiz_fee:fee(bp,cents)};
  check(ui.valid(data,'CA'));check(ui.text(data,'CA').includes((bp/100)+'%'));
  check(cents>0?ui.text(data,'CA').includes('$'+(cents/100).toFixed(2)+' USD'):!ui.text(data,'CA').includes('% + $0'));
}
for(const patch of [{catalog_revision:0},{catalog_revision:8},{catalog_revision:'7'},{basis_points:-1},{basis_points:10001},{basis_points:1.2},{basis_points:'123'},{fixed_cents:-1},{fixed_cents:100001},{fixed_cents:NaN},{currency:'cad'},{currency:'eur'},{processing_included:true},{rounding:'floor'},{version:'<script>alert(1)</script>'},{unknown:'do not render'}])check(!ui.validFee({...fee(),...patch}));
for(const missing of Object.keys(fee())){const value=fee();delete value[missing];check(!ui.validFee(value));}
for(const value of [null,undefined,[],{},''])check(!ui.validFee(value));
for(const patch of [{schema:'ownly-international-direct-payment-v1'},{model:'inclusive'},{country:'US'},{country:'ZZ'},{status:'pending'},{charging_enabled:'true'},{charge_currency:'cad'},{route:{charge_type:'destination',processor_fee_payer:'connected_account'}},{route:{charge_type:'direct',processor_fee_payer:'platform'}},{processor_costs:{amount:'estimated',payer:'expert',collected_by:'stripe'}},{processor_costs:{amount:'actual',payer:'ownlybiz',collected_by:'stripe'}},{processor_costs:{amount:'actual',payer:'expert',collected_by:'ownlybiz'}},{ownlybiz_fee:null},{connected_account_id:'acct_do_not_render'},{headline:'<img src=x onerror=alert(1)>'}]){
  const data={...disclosure(),...patch};
  check(!ui.valid(data,'CA'));check(!ui.presentation(data,'CA').termsAvailable);
  check(!ui.html(data,'CA').includes('1.23%'));check(!ui.html(data,'CA').includes('<img'));
}
for(const code of ['US','us','ZZ','EU','XK','',null,undefined,'<script>']){
  check(!ui.valid(disclosure(),code));check(!ui.text(disclosure(),code).includes('$'));
}
check(!ui.valid(disclosure('CA'),'GB'),'Cannot borrow another country’s disclosure');
check(ui.valid(disclosure('AU'),'AU'),'Shape validation does not permanently limit admin country rollout');
check(!ui.presentation(disclosure('AU'),'AU').chargingEnabled,'Recognized country does not activate payments');
const absent={...disclosure(),status:'unavailable',ownlybiz_fee:null};
check(ui.valid(absent,'CA'));check(!ui.presentation(absent,'CA').termsAvailable);
check(!ui.text(absent,'CA').includes('$'),'Unpublished does not imply a zero/default fee');
check(!ui.valid({...absent,charging_enabled:true},'CA'));
check(!ui.valid({...absent,ownlybiz_fee:fee(0,0)},'CA'),'Configured zero differs from unavailable');
const usFee={currency:'usd',quoted_scope:'standard_us_domestic_card',processing_included:true,basis_points:450,fixed_cents:30};
const us={country:'US',country_label:'United States',status:'available',currency:'usd',fee_policy:usFee,charging_enabled:true,scope:'standard_us_domestic_card',headline:'4.5% + $0.30 per successful client payment',details:['Ordinary processing included.']};
check(usUi.valid(us,'US'));check(usUi.text(us,'US').includes('4.5% + $0.30'));
check(!ui.valid(us,'US'),'New module never reinterprets US terms');
check(!usUi.valid(disclosure(),'CA'),'Existing runtime remains unactivated for new terms');
const source=fs.readFileSync(new URL('../assets/international-direct-payment-terms.js',import.meta.url),'utf8');
const sandbox={window:{},fetch(){throw Error('No networking allowed');},document:new Proxy({},{get(){throw Error('No DOM reads/writes allowed');}})};
vm.runInNewContext(source,sandbox);
check(!!sandbox.window.OB_INTERNATIONAL_DIRECT_PAYMENT_TERMS);
check(sandbox.window.OB_INTERNATIONAL_DIRECT_PAYMENT_TERMS.text(disclosure(),'CA')===ui.text(disclosure(),'CA'));
const noIntl={window:{},Intl:{}};vm.runInNewContext(source,noIntl);
check(noIntl.window.OB_INTERNATIONAL_DIRECT_PAYMENT_TERMS.text(disclosure('CA'),'CA').includes('businesses in CA'));
check(Object.isFrozen(ui));
const index=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
check(index.includes('/assets/international-direct-payment-terms.js'),'Shared presentation is available to local estimates without country activation');
check(!('expert_net_cents' in ui.presentation(disclosure(),'CA')),'Presentation does not invent Stripe costs or calculate final proceeds');
const snapshot={schema:'ownly-international-direct-payment-v1',mode:'test',expert_id:'expert_one',connected_account_id:'acct_One',account_namespace:'v2',business_country:'CA',charge_currency:'usd',charge_type:'direct',processor_fee_payer:'connected_account',ownlybiz_fee:fee()};
for(const value of [snapshot,JSON.stringify(snapshot),disclosure()]){const q=ui.quote(value,10000);check(q.available);check(q.ownlybizFeeCents===140);check(q.beforeStripeCostsCents===9860);check(!('expert_net_cents' in q)&&!('payout' in q));}
for(const patch of [{business_country:'US'},{mode:'other'},{charge_currency:'cad'},{processor_fee_payer:'platform'},{account_namespace:'legacy'},{ownlybiz_fee:null},{ownlybiz_fee:fee(10000,0)},{extra:true}]){const q=ui.quote({...snapshot,...patch},10000);check(q.direct&&!q.available,'Malformed direct snapshot cannot fall through to legacy cut');}
check(ui.quote('{"schema":"ownly-international-direct-payment-v1",broken',10000).available===false);
check(ui.quote(usFee,10000)===null);check(ui.quote(snapshot,0).ownlybizFeeCents===0);
check(ui.quote({...snapshot,ownlybiz_fee:fee(0,0)},10000).beforeStripeCostsCents===10000);
console.log(JSON.stringify({status:'PASS',checks,scope:'Pure international disclosure and Ownlybiz-only estimates; no country activation, network, provider or financial configuration writes.'}));
