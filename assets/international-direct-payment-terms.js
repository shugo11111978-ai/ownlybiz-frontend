/* Pure presentation of direct-payment terms. This module does not enable
 * countries, create payments, or select a Stripe account. Historical US
 * inclusive-fee snapshots remain a separate contract. */
(function(root,factory){
  var api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.OB_INTERNATIONAL_DIRECT_PAYMENT_TERMS=api;
})(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  // ISO catalog membership validates shape, not rollout eligibility. Actual
  // country admission and verified account readiness remain server-owned.
  var COUNTRIES=('AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW').split(' ');
  var names=null;try{names=new Intl.DisplayNames(['en'],{type:'region'});}catch(_){}
  var SCHEMA='ownly-international-direct-disclosure-v1';
  var FEE_KEYS=['version','catalog_revision','basis_points','fixed_cents','currency','processing_included','rounding'];
  var KEYS=['schema','model','country','status','charging_enabled','charge_currency','route','ownlybiz_fee','processor_costs'];
  function record(value){return !!value&&typeof value==='object'&&!Array.isArray(value);}
  function exactKeys(value,keys){return record(value)&&Object.keys(value).length===keys.length&&keys.every(function(key){return Object.prototype.hasOwnProperty.call(value,key);});}
  function country(value){return typeof value==='string'&&COUNTRIES.includes(value)?value:'';}
  function countryLabel(value){try{return names&&names.of(value)||value;}catch(_){return value;}}
  function integer(value,max){return Number.isSafeInteger(value)&&value>=0&&value<=max;}
  function validFee(value,expectedCountry){
    var prefix=expectedCountry==='US'?'ownly-us-direct-fees-v1-r':'ownly-international-direct-fees-v1-r';
    return !!(exactKeys(value,FEE_KEYS)&&integer(value.catalog_revision,Number.MAX_SAFE_INTEGER)&&value.catalog_revision>0
      &&(value.version===prefix+value.catalog_revision||expectedCountry==null&&value.version==='ownly-us-direct-fees-v1-r'+value.catalog_revision)
      &&integer(value.basis_points,10000)&&integer(value.fixed_cents,100000)
      &&value.currency==='usd'&&value.processing_included===false&&value.rounding==='nearest_cent_half_up');
  }
  function valid(value,expectedCountry){
    if(!country(expectedCountry)||!exactKeys(value,KEYS)||value.schema!==SCHEMA
      ||value.model!=='processor_actual_plus_ownlybiz'||value.country!==expectedCountry
      ||!['available','unavailable'].includes(value.status)||typeof value.charging_enabled!=='boolean'
      ||value.charge_currency!=='usd'||!exactKeys(value.route,['charge_type','processor_fee_payer'])
      ||value.route.charge_type!=='direct'||value.route.processor_fee_payer!=='connected_account'
      ||!exactKeys(value.processor_costs,['amount','payer','collected_by'])
      ||value.processor_costs.amount!=='actual'||value.processor_costs.payer!=='expert'
      ||value.processor_costs.collected_by!=='stripe')return false;
    return value.status==='unavailable'?value.ownlybiz_fee===null&&value.charging_enabled===false:validFee(value.ownlybiz_fee,expectedCountry);
  }
  function money(cents){return '$'+(cents/100).toFixed(2)+' USD';}
  function quote(value,amountCents){
    var raw=value;try{if(typeof value==='string')value=JSON.parse(value);}catch(_){value=null;}
    var direct=!!(value&&(/^ownly-(international|launch)-direct/.test(String(value.schema||value.version||''))||value.charge_type==='direct'||value.model==='processor_actual_plus_ownlybiz'))||typeof raw==='string'&&/ownly-(international|launch)-direct|processor_actual_plus_ownlybiz/.test(raw);
    if(!direct)return null;
    // Launch is a monthly marginal policy; only the captured ledger allocation
    // establishes its actual fee. A flat-rate or current-band quote is misleading.
    if(value&&value.schema==='ownly-launch-direct-payment-v1')return {direct:true,available:false,marginal:true};
    var available=valid(value,value&&value.country)&&value.status==='available';
    if(value&&value.schema==='ownly-international-direct-payment-v1')available=exactKeys(value,['schema','mode','expert_id','connected_account_id','account_namespace','business_country','charge_currency','charge_type','processor_fee_payer','ownlybiz_fee'])
      &&['test','live'].includes(value.mode)&&/^[A-Za-z0-9_-]{1,200}$/.test(value.expert_id)&&/^acct_[A-Za-z0-9]+$/.test(value.connected_account_id)
      &&value.account_namespace==='v2'&&!!country(value.business_country)&&value.charge_currency==='usd'&&value.charge_type==='direct'&&value.processor_fee_payer==='connected_account'&&validFee(value.ownlybiz_fee,value.business_country);
    if(!available||!integer(amountCents,Number.MAX_SAFE_INTEGER))return {direct:true,available:false};
    var fee=amountCents===0?0:Number((BigInt(amountCents)*BigInt(value.ownlybiz_fee.basis_points)+5000n)/10000n)+value.ownlybiz_fee.fixed_cents;
    if(!Number.isSafeInteger(fee)||(amountCents>0&&fee>=amountCents))return {direct:true,available:false};
    return {direct:true,available:true,currency:'usd',ownlybizFeeCents:fee,beforeStripeCostsCents:amountCents-fee};
  }
  function presentation(value,expectedCountry){
    if(!valid(value,expectedCountry))return {
      confirmed:false,termsAvailable:false,chargingEnabled:false,country:country(expectedCountry)||null,
      headline:'Payment terms could not be confirmed.',
      details:['Reload the current terms before continuing. No Ownlybiz fee or Stripe processing rate is assumed.']
    };
    if(value.status==='unavailable')return {
      confirmed:true,termsAvailable:false,chargingEnabled:false,country:expectedCountry,
      headline:'Payment terms for businesses in '+countryLabel(expectedCountry)+' are not available yet.',
      details:['No Ownlybiz service fee has been published for this business country. No fee amount is assumed; payment collection is not enabled by this disclosure.']
    };
    var fee=value.ownlybiz_fee;
    var details=[
      'For businesses in '+countryLabel(expectedCountry)+'. Client payments under these terms are charged in USD; subscription billing is separate.',
      'This is the Ownlybiz service fee only. Stripe deducts its actual payment-processing charges from the expert’s connected account separately; processing is not included in this fee.',
      'The expert bears Stripe processing, currency-conversion and other applicable Stripe charges under the connected account’s terms. Those costs depend on the payment and account; no fixed Stripe cost is promised here.',
      'The amount remaining before Stripe charges is not final expert proceeds. Bank-payout timing, payout currency and any exchange rate are determined separately by Stripe.'
    ];
    if(!value.charging_enabled)details.push('These terms are configured, but payment collection is not enabled. Published fees alone do not establish country or account readiness.');
    return {confirmed:true,termsAvailable:true,chargingEnabled:value.charging_enabled,country:expectedCountry,
      headline:'Ownlybiz service fee: '+(fee.basis_points/100)+'%'+(fee.fixed_cents>0?' + '+money(fee.fixed_cents):'')+' per successful client payment.',
      details:details};
  }
  function text(value,expectedCountry){var item=presentation(value,expectedCountry);return [item.headline].concat(item.details).join(' ');}
  function escape(value){return String(value).replace(/[&<>"']/g,function(ch){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch];});}
  function html(value,expectedCountry){
    var item=presentation(value,expectedCountry);
    return '<div class="ob-country-disclosure"'+(!item.termsAvailable?' role="status"':'')+'><p><strong>'+escape(item.headline)+'</strong></p>'
      +item.details.map(function(detail){return '<p>'+escape(detail)+'</p>';}).join('')+'</div>';
  }
  return Object.freeze({validFee:validFee,valid:valid,quote:quote,presentation:presentation,text:text,html:html});
});
