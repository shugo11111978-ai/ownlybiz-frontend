import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require=createRequire(import.meta.url);
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const presentation=require(path.join(root,'assets/session-receipt-presentation.js'));
// This native serializer is pure: no DB initialization, provider or network IO.
const backend=process.env.OB_RECEIPT_BACKEND_ROOT;
assert(backend && path.isAbsolute(backend), 'OB_RECEIPT_BACKEND_ROOT must identify an absolute reviewed backend checkout path');
const native=require(path.join(backend,'lib/externalPayloads.js'));
let checks=0;
function ok(value,message){assert.ok(value,message);checks++;}
function equal(actual,expected,message){assert.deepEqual(actual,expected,message);checks++;}
const build=value=>presentation.build(value,{timeZone:'UTC'});
const cancelled=()=>({id:'5bbbccc2-38a1-4d5f-824e-713bd7316f84',status:'cancelled',started_at:null,
  ended_at:1791011096,duration_secs:0,channel:'voice',credit_mode:'minute',payment_status:'not_charged',
  total_charged:0,card_charged:0,credit_applied:0,credit_cash_applied:0,billing_outstanding_amount:0,
  refunded_card_amount:0,authorized_amount:5});
const clone=value=>structuredClone(value);
function noCharge(value){
  const view=build(value);
  equal(view.statusLabel,'No charge');equal(view.title,'Session receipt');equal(view.statusTone,'success');
  equal(view.total,{label:'Nothing charged',value:'$0.00'});
  ok(/cancelled before it started/.test(view.explanation));
  ok(!/released|release completed|refund issued/i.test(JSON.stringify(view)));
  return view;
}
const actual=native.sessionForParticipant(cancelled());
equal(actual.terminal,true);equal(actual.settlement_pending,false);equal(actual.started_at,null);
ok(!Object.hasOwn(actual,'authorization_status'));
noCharge(actual);
for(const channel of ['chat','voice','video'])for(const credit_mode of ['minute','prepaid'])noCharge({...actual,channel,credit_mode});
const held=noCharge(cancelled());ok(held.notes.some(note=>/temporary card authorization is not a charge/.test(note)));
const strings=cancelled();for(const key of ['total_charged','card_charged','credit_applied','billing_outstanding_amount'])strings[key]='0';noCharge(strings);
for(const key of ['total_charged','card_charged','credit_applied','billing_outstanding_amount']){
  const omitted=cancelled();delete omitted[key];ok(build(omitted).statusLabel!=='No charge','missing '+key);
  for(const value of [null,undefined,'',NaN,'unknown',' ',false,[],{},-1,0.01]){
    const bad={...cancelled(),[key]:value};const view=build(bad);
    ok(view.statusLabel!=='No charge','unknown/nonzero '+key);equal(view.title,'Session payment update');
  }
}
for(const patch of [{status:'pending'},{status:'active'},{status:'settling'},{status:'ended'},{status:'declined'},
  {started_at:1791011006},{started_at:0},{started_at:undefined},{startedAt:1791011006},
  {terminal:false},{terminal:'true'},{terminal:null},{settlement_pending:true},{settlement_pending:'false'},
  {settlement_pending:null},{payment_status:'pending'},{payment_status:''},
  {payment_status:'failed'},{paymentStatus:'paid'},{totalCharged:1},{billing_paid_amount:1},
  {charged:1},{cardCharged:1},{creditApplied:1},{billingOutstandingAmount:1},
  {credit_cash_applied:1},{refunded_card_amount:1},{duration_secs:1},{settlement_duration_secs:1}]){
  const view=build({...cancelled(),...patch});ok(view.statusLabel!=='No charge',JSON.stringify(patch));equal(view.title,'Session payment update');
}
const returned=build({...cancelled(),credit_mode:'session_package'});
equal(returned.statusLabel,'Session credit returned');equal(returned.title,'Session receipt');
ok(/not a cash refund/.test(returned.explanation));equal(returned.rows[0],{label:'Package sessions used',value:'0'});
const used=build({...cancelled(),status:'ended',started_at:1791011006,duration_secs:60,credit_mode:'session_package',payment_status:'paid'});
equal(used.statusLabel,'Covered by package');equal(used.rows[0],{label:'Package sessions used',value:'1'});
const paid=build({...cancelled(),status:'ended',started_at:1791011006,duration_secs:41,payment_status:'paid',total_charged:.68,card_charged:.68});
equal(paid.statusLabel,'Paid');equal(paid.total,{label:'Total paid',value:'$0.68'});
const prepaid=build({...cancelled(),status:'ended',started_at:1791011006,duration_secs:60,payment_status:'paid',credit_mode:'prepaid',total_charged:1,credit_applied:1,credit_cash_applied:1});
equal(prepaid.statusLabel,'Paid');ok(prepaid.rows.some(row=>row.label==='Prepaid credit used'&&row.value==='$1.00'));
const waived=build({...cancelled(),status:'ended',started_at:1791011006,payment_status:'paid',payout_status:'below_minimum_waived',billing_attempted_amount:.2});
equal(waived.statusLabel,'No charge');ok(/waived/.test(waived.explanation));
const original=cancelled(),before=clone(original);build(Object.freeze(original));equal(original,before,'presentation is pure');
console.log(JSON.stringify({status:'PASS',checks,providerCalls:0,browserActions:0,financialCalculationsChanged:false}));
