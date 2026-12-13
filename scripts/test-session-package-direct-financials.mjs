import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync(new URL('../assets/session-package-drafts.js',import.meta.url),'utf8');
function load(intl=Intl){
  const window={__OB_TEST_HOOKS__:{}};
  vm.runInNewContext(source,{window,document:{readyState:'loading',addEventListener(){}},Intl:intl,URL,Set,AbortController});
  return window.__OB_TEST_HOOKS__.sessionPackageDrafts;
}
const ui=load();let checks=0;
function check(actual,expected,label){checks++;assert.deepEqual(actual,expected,label);}
function match(actual,expected,label){checks++;assert.match(actual,expected,label);}
function absent(actual,expected,label){checks++;assert.doesNotMatch(actual,expected,label);}
const refund={id:'refund_native_1',amount_cents:7501,status:'requested'};
const now=1790800000;
function fixture(currency='cad',amount=173){
  return {version:'direct_fee_only_v1',refund_id:refund.id,currency:'usd',customer_refund:{amount_minor:7501,currency:'usd'},nominal_application_fee:{amount_minor:125,currency:'usd'},actual_fee_return:{amount_minor:amount,currency},processor_costs_paid_directly:true,
    settlement_evidence:{id:'txn_native',source_id:'ch_native',currency,amount_minor:currency==='usd'?10000:13800,fee_minor:400,net_minor:currency==='usd'?9600:13400,exchange_rate:currency==='usd'?null:1.38,fee_details:[{type:'stripe_fee',amount_minor:400,currency}]},
    fee_return_status:'waiting_customer',quote_token:'opaque-native-cost-quote',expires_at:now+300};
}
const cases=[['usd',125,'1.25 USD'],['cad',173,'1.73 CAD'],['eur',119,'1.19 EUR'],['gbp',101,'1.01 GBP'],['nzd',207,'2.07 NZD'],['jpy',175,'175 JPY'],['kwd',381,'0.381 KWD'],['isk',500,'5 ISK'],['ugx',500,'5 UGX'],['huf',1045,'10.45 HUF'],['twd',80045,'800.45 TWD'],['mga',123,'123 MGA']];
for(const [currency,amount,formatted] of cases){
  const quote=fixture(currency,amount),original=JSON.stringify(quote);
  check(ui.validRefundFinancial(quote,refund),true,currency+' financial');
  check(ui.validRefundQuote(quote,refund,now),true,currency+' current quote');
  check(ui.nativeMoney(quote.actual_fee_return),formatted,currency+' native units');
  const markup=ui.refundFinancialMarkup(quote,refund,true);
  check(markup.includes(formatted),true,currency+' native amount in review');
  match(markup,/75\.01 USD/,'client is still refunded USD');
  absent(markup,/net refund debit after fee return|processing cost borne by you|\$NaN|undefined/,'no invented all-in debit');
  check(ui.refundApprovalAmount(quote),'75.01 USD','approve amount is USD client amount');
  const confirmation=ui.refundConfirmation(quote);
  check(confirmation.includes(formatted),true,'confirmation preserves '+currency);
  match(confirmation,/Stripe bills processing/);absent(confirmation,/Expected net refund debit|Processing is included/);
  const confirmed={...quote,fee_return_status:'succeeded',actual_fee_returned:{amount_minor:amount,currency},fee_return_currency:currency};
  check(ui.validRefundFinancial(confirmed,refund),true,'confirmed '+currency);
  match(ui.refundFinancialMarkup(confirmed,refund,false),/Ownlybiz fee return confirmed/);
  check(JSON.stringify(quote),original,'readers do not mutate projections');
}
const quote=fixture();
for(const change of [
  {version:'direct_fee_only_v2'}, {version:undefined}, {refund_id:'other'}, {currency:'cad'}, {processor_costs_paid_directly:false},
  {customer_refund:{amount_minor:7500,currency:'usd'}}, {customer_refund:{amount_minor:7501,currency:'cad'}},
  {nominal_application_fee:{amount_minor:7502,currency:'usd'}}, {nominal_application_fee:{amount_minor:125,currency:'cad'}},
  {actual_fee_return:{amount_minor:-1,currency:'cad'}}, {actual_fee_return:{amount_minor:1.2,currency:'cad'}},
  {actual_fee_return:{amount_minor:'173',currency:'cad'}}, {actual_fee_return:{amount_minor:Number.MAX_SAFE_INTEGER+1,currency:'cad'}},
  {actual_fee_return:{amount_minor:173,currency:'CAD'}}, {actual_fee_return:{amount_minor:173,currency:'zzz'}},
  {actual_fee_return:{amount_minor:501,currency:'isk'}}, {actual_fee_return:{amount_minor:501,currency:'ugx'}},
  {actual_fee_return:{amount_minor:126,currency:'usd'}}, {fee_return_status:'unverified'},
  {actual_fee_returned:{amount_minor:173,currency:'cad'}}, {fee_return_currency:'cad'},
  {actual_fee_returned:{amount_minor:173,currency:'cad'},fee_return_currency:'usd'},
  {actual_fee_returned:{amount_minor:174,currency:'cad'},fee_return_currency:'cad'},
  {actual_fee_returned:{amount_minor:173,currency:'eur'},fee_return_currency:'eur'},
  {customer_refund_cents:7501}, {processing_fee_retained_cents:0}, {expert_net_debit_cents:7328}, {fee_returned_cents:173},
  {settlement_evidence:null}, {settlement_evidence:{...quote.settlement_evidence,net_minor:13399}},
  {settlement_evidence:{...quote.settlement_evidence,exchange_rate:null}},
  {settlement_evidence:{...quote.settlement_evidence,fee_details:[{type:'stripe_fee',amount_minor:400,currency:'usd'}]}},
  {settlement_evidence:{...quote.settlement_evidence,fee_details:[]}}
]){
  const invalid={...quote,...change};check(ui.validRefundFinancial(invalid,refund),false,JSON.stringify(change));
  check(ui.validRefundQuote(invalid,refund,now),false,'invalid cannot approve');
  check(ui.refundFinancialMarkup(invalid,refund,true),'','invalid quote not presented');
  match(ui.refundFinancialMarkup(invalid,refund,false),/not available/,'invalid projection unavailable');
}
check(ui.validRefundQuote(quote,refund,now+300),false,'expired direct quote');
check(ui.validRefundQuote(quote,{...refund,status:'succeeded'},now),false,'already refunded cannot approve');
check(ui.validRefundFinancial({...quote,actual_fee_returned:{amount_minor:0,currency:'cad'},fee_return_currency:'cad'},refund),true,'pending native fee does not default to USD');

// An approved USD allocation may produce a CAD FeeRefund. Bind the linked
// provider evidence to the original-denomination debit, never compare 3 CAD
// cents numerically to 2 USD cents or invent an exchange-rate conversion.
const settledRefund={id:refund.id,purchase_id:'purchase_fixture',amount_cents:7501,status:'succeeded'};
const requested={amount_minor:2,currency:'usd'};
const feeEvidence={version:'direct_fee_return_evidence_v1',requested,
 refund:{id:'fr_fixture',object:'fee_refund',fee:'fee_fixture',amount:3,currency:'cad',balance_transaction:'txn_feereturn',
  metadata:{type:'session_package_fee_return',refund_request_id:refund.id,purchase_id:settledRefund.purchase_id,expert_id:'expert_fixture',client_id:'client_fixture',customer_refund_id:'re_fixture'}},
 balance:{id:'txn_feereturn',object:'balance_transaction',source:'fee_fixture',type:'application_fee_refund',amount:-2,currency:'usd',fee:0,net:-2,exchange_rate:.73,fee_details:[]}};
const converted={...fixture('usd',2),nominal_application_fee:{amount_minor:2,currency:'usd'},fee_return_status:'succeeded',
 fee_return_requested:requested,actual_fee_returned:{amount_minor:3,currency:'cad'},fee_return_currency:'cad',fee_return_evidence:feeEvidence};
check(ui.validRefundFinancial(converted,settledRefund),true,'actual CAD return can exceed USD minor number with exact requested USD debit');
const convertedMarkup=ui.refundFinancialMarkup(converted,settledRefund,false);
match(convertedMarkup,/Approved fee-return allocation<\/dt><dd>0\.02 USD/);
match(convertedMarkup,/Ownlybiz fee return confirmed<\/dt><dd>0\.03 CAD/);
match(convertedMarkup,/Confirmed platform fee-return debit<\/dt><dd>0\.02 USD/);
absent(convertedMarkup,/0\.03 USD|0\.02 CAD|net refund debit|95%|98\.4%/);
check(ui.validRefundQuote(converted,settledRefund,now),false,'completed evidence never re-enables approval');
for(const mutate of [
 value=>{delete value.fee_return_evidence;},value=>{value.fee_return_evidence=null;},
 value=>{value.fee_return_requested.amount_minor=3;},value=>{value.fee_return_requested.currency='cad';},
 value=>{value.actual_fee_returned.amount_minor=2;},value=>{value.actual_fee_returned.currency='usd';},
 value=>{value.fee_return_currency='usd';},value=>{value.fee_return_evidence.version='unknown';},
 value=>{value.fee_return_evidence.requested.amount_minor=3;},value=>{value.fee_return_evidence.requested.currency='cad';},
 value=>{value.fee_return_evidence.refund.id='re_wrong';},value=>{value.fee_return_evidence.refund.object='refund';},
 value=>{value.fee_return_evidence.refund.fee='fee_other';},value=>{value.fee_return_evidence.refund.balance_transaction='txn_other';},
 value=>{value.fee_return_evidence.refund.metadata.refund_request_id='other';},value=>{value.fee_return_evidence.refund.metadata.purchase_id='other';},
 value=>{value.fee_return_evidence.refund.metadata.type='other';},value=>{value.fee_return_evidence.refund.metadata.expert_id='';},
 value=>{value.fee_return_evidence.refund.metadata.client_id='';},value=>{value.fee_return_evidence.refund.metadata.customer_refund_id='fee_wrong';},
 value=>{value.fee_return_evidence.balance.source='fee_other';},value=>{value.fee_return_evidence.balance.type='refund';},
 value=>{value.fee_return_evidence.balance.object='refund';},value=>{value.fee_return_evidence.balance.amount=-3;value.fee_return_evidence.balance.net=-3;},
 value=>{value.fee_return_evidence.balance.amount=2;value.fee_return_evidence.balance.net=2;},
 value=>{value.fee_return_evidence.balance.currency='cad';},value=>{value.fee_return_evidence.balance.net=-1;},
 value=>{value.fee_return_evidence.balance.exchange_rate=null;},value=>{value.fee_return_evidence.balance.exchange_rate=0;},
 value=>{value.fee_return_evidence.balance.exchange_rate='0.73';},value=>{value.fee_return_evidence.balance.fee_details=[{type:'fee',currency:'cad',amount:0}];},
 value=>{value.fee_return_evidence.balance.fee_details=[{type:'fee',currency:'usd',amount:1}];}
]){
 const invalid=structuredClone(converted);mutate(invalid);
 check(ui.validRefundFinancial(invalid,settledRefund),false,'bad typed fee-return evidence fails closed');
 match(ui.refundFinancialMarkup(invalid,settledRefund,false),/not available/);
}
const sameCurrency=structuredClone(converted);
sameCurrency.actual_fee_returned={amount_minor:2,currency:'usd'};sameCurrency.fee_return_currency='usd';
sameCurrency.fee_return_evidence.refund.amount=2;sameCurrency.fee_return_evidence.refund.currency='usd';sameCurrency.fee_return_evidence.balance.exchange_rate=null;
check(ui.validRefundFinancial(sameCurrency,settledRefund),true,'exact same-currency typed evidence remains valid');
sameCurrency.fee_return_evidence.refund.amount=3;sameCurrency.actual_fee_returned.amount_minor=3;
check(ui.validRefundFinancial(sameCurrency,settledRefund),false,'same-currency amount must equal its approved allocation');
check(ui.validRefundFinancial(converted,{...settledRefund,purchase_id:undefined}),false,'typed evidence must bind the known original purchase');
check(ui.validRefundFinancial({...converted,fee_return_evidence:{...feeEvidence,balance:{...feeEvidence.balance,fee:-1,net:-1,fee_details:[{type:'adjustment',currency:'usd',amount:-1}]}}},settledRefund),true,'signed provider fee adjustment stays separately denominated');
const escaped=ui.refundFinancialMarkup({...quote,explanation:'<img src=x onerror=alert(1)>'},refund,true);
match(escaped,/&lt;img/);absent(escaped,/<img/);
check(ui.nativeMoney({amount_minor:9007199254740991,currency:'cad'}),'90071992547409.91 CAD','format safe integers without floating point rounding');
check(ui.nativeMoney({amount_minor:1,currency:'zzz'}),'Amount unavailable');

const sale={terms:{price_cents:10000},financial:{financial_source:'package_purchase',gross_paid_cents:10000,platform_fee_cents:125,amount_after_ownlybiz_fee_cents:9875,processing_included:false,customer_refunded_cents:0}};
const markup=ui.saleFinancialMarkup(sale);
match(markup,/Ownlybiz application fee.*1\.25 USD/);match(markup,/Before Stripe processing\/FX costs.*98\.75 USD/);
absent(markup,/Original expert amount before refunds|undefined|NaN/);
match(markup,/not net earnings/);
for(const patch of [{amount_after_ownlybiz_fee_cents:9999},{platform_fee_cents:-1},{processing_included:true},{amount_after_ownlybiz_fee_cents:undefined,net_before_refunds_cents:9999},{amount_after_ownlybiz_fee_cents:'9875'}]){
  const invalid=ui.saleFinancialMarkup({...sale,financial:{...sale.financial,...patch}});
  match(invalid,/could not be verified/);absent(invalid,/Original expert amount before refunds|Before Stripe processing\/FX costs <strong>/,'malformed direct never falls back to net');
}
const legacy={refund_id:refund.id,currency:'usd',customer_refund_cents:7501,allocated_application_fee_cents:345,processing_fee_retained_cents:220,ownlybiz_fee_return_cents:125,expert_net_debit_cents:7376,fee_return_status:'waiting_customer'};
check(ui.validRefundFinancial(legacy,refund),true,'legacy preserved');
match(ui.refundFinancialMarkup(legacy,refund,false),/Expected net refund debit after fee return/);
match(ui.refundConfirmation(legacy),/Expected net refund debit after that return: \$73\.76 USD/);
check(ui.refundApprovalAmount(legacy),'$75.01 USD');
match(ui.saleFinancialMarkup({terms:{price_cents:10000},financial:{financial_source:'package_purchase',gross_paid_cents:10000,platform_fee_cents:480,net_before_refunds_cents:9520}}),/Original expert amount before refunds.*95\.20 USD/);
const unavailableIntl=load({});
check(unavailableIntl.validRefundFinancial(quote,refund),false,'missing native currency registry fails closed');
check(unavailableIntl.validRefundFinancial(legacy,refund),true,'missing native formatter does not alter US');
match(source,/Approve '\+refundApprovalAmount\(quote\)/,'real approval button uses typed amount');
match(source,/decision==='approve'\?refundConfirmation\(quote\)/,'real confirmation uses typed reader');
match(source,/var amounts=saleFinancialMarkup\(sale\)/,'real sales UI uses typed reader');
console.log('PASS '+checks+' package native-currency financial reader checks; USD legacy preserved; no provider calls.');
