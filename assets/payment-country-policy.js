/* One presentation boundary for country-specific payment disclosures. */
(function(root,factory){
  var api=factory(typeof module==='object'&&module.exports?require('./international-direct-payment-terms.js'):root.OB_INTERNATIONAL_DIRECT_PAYMENT_TERMS);
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.OB_PAYMENT_COUNTRY_POLICY=api;
})(typeof window!=='undefined'?window:globalThis,function(directTerms){
  'use strict';
  function esc(value){return String(value==null?'':value).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function code(value){return typeof value==='string'&&/^[A-Z]{2}$/.test(value)?value:'';}
  function valid(disclosure,country){
    if(!code(country)||!disclosure||disclosure.country!==country||!['available','unavailable'].includes(disclosure.status)
      ||typeof disclosure.country_label!=='string'||!disclosure.country_label.trim()
      ||typeof disclosure.headline!=='string'||!disclosure.headline.trim()||disclosure.headline.length>1500
      ||!Array.isArray(disclosure.details)||disclosure.details.length>12||disclosure.details.some(function(text){return typeof text!=='string'||text.length>2000;})
      ||typeof disclosure.scope!=='string'||typeof disclosure.charging_enabled!=='boolean')return false;
    if(Object.prototype.hasOwnProperty.call(disclosure,'international_direct_disclosure')){
      var direct=disclosure.international_direct_disclosure;
      return disclosure.fee_policy===null&&!!directTerms&&directTerms.valid(direct,country)
        &&direct.status===disclosure.status&&direct.charging_enabled===disclosure.charging_enabled
        &&(disclosure.status==='available'?disclosure.currency==='usd':disclosure.currency===null);
    }
    if(disclosure.status==='unavailable')return disclosure.fee_policy===null&&disclosure.charging_enabled===false;
    var fee=disclosure.fee_policy;
    return disclosure.charging_enabled===true&&disclosure.currency==='usd'&&country==='US'&&fee
      &&fee.currency==='usd'&&fee.quoted_scope==='standard_us_domestic_card'&&fee.processing_included===true
      &&Number.isSafeInteger(fee.basis_points)&&fee.basis_points>=0&&fee.basis_points<=10000
      &&Number.isSafeInteger(fee.fixed_cents)&&fee.fixed_cents>=0&&fee.fixed_cents<=100000;
  }
  function message(disclosure,country){
    if(!code(country))return {headline:'Choose your business country to see the applicable payment terms.',details:['Your business location is separate from where your clients or their cards are based.'],confirmed:false};
    if(!valid(disclosure,country))return {headline:'Payment terms for your business country could not be confirmed.',details:['Reload country availability before continuing. No payment rate is assumed from another country.'],confirmed:false};
    if(disclosure.international_direct_disclosure){
      var item=directTerms.presentation(disclosure.international_direct_disclosure,country);
      return {headline:item.headline,details:item.details.concat(disclosure.details.filter(function(detail){return !item.details.includes(detail);})),confirmed:true,termsAvailable:item.termsAvailable,chargingEnabled:item.chargingEnabled};
    }
    return {headline:disclosure.headline,details:disclosure.details.slice(),confirmed:true};
  }
  function text(disclosure,country){var item=message(disclosure,country);return [item.headline].concat(item.details).join(' ');}
  function html(disclosure,country){var item=message(disclosure,country);return '<div class="ob-country-disclosure"'+(item.confirmed?'':' role="status"')+'><p><strong>'+esc(item.headline)+'</strong></p>'+item.details.map(function(detail){return '<p>'+esc(detail)+'</p>';}).join('')+'</div>';}
  function dialogHtml(disclosure,country){
    // Keep warnings and legacy processing-inclusive terms fully visible. Only
    // verified, enabled direct-fee terms use the compact onboarding treatment.
    if(!valid(disclosure,country)||!disclosure.international_direct_disclosure
      ||disclosure.status!=='available'||!disclosure.charging_enabled)return html(disclosure,country);
    var item=message(disclosure,country);
    return '<div class="ob-country-disclosure ob-country-disclosure-compact">'
      +'<p class="ob-country-fee-headline"><strong>'+esc(item.headline)+'</strong></p>'
      +'<p>You also pay Stripe’s actual processing, currency-conversion and other applicable charges separately.</p>'
      +'<p>Client payments are in USD. Your subscription is billed separately.</p>'
      +'<details class="ob-country-fee-details"><summary>Fee and payout details</summary>'
      +item.details.map(function(detail){return '<p>'+esc(detail)+'</p>';}).join('')
      +'<p><a href="/terms" target="_blank" rel="noopener">Ownlybiz terms</a> · <a href="https://stripe.com/pricing" target="_blank" rel="noopener">Stripe pricing</a></p>'
      +'</details></div>';
  }
  function forOffer(offer,selection){
    var country=code(selection&&selection.country),revision=selection&&selection.revision;
    var catalogMatches=selection&&(!Object.prototype.hasOwnProperty.call(selection,'catalogRevision')||Number.isSafeInteger(selection.catalogRevision)&&offer&&offer.catalog_revision===selection.catalogRevision);
    var disclosure=catalogMatches&&selection&&selection.ready===true&&Number.isSafeInteger(revision)&&revision>=0&&offer&&offer.country_policy_revision===revision&&offer.country_disclosures&&offer.country_disclosures[country];
    return {country:country,disclosure:disclosure||null};
  }
  function signupHtml(offer,selection){var item=forOffer(offer,selection);return html(item.disclosure,item.country);}
  function expertText(data){
    var row=data&&data.country_policy,country=code(row&&row.code);
    if(!country)return 'Your saved business country could not be confirmed. Contact Ownlybiz support to confirm your payment terms; no country rate is assumed.';
    return text(data&&data.fee_disclosure,country);
  }
  return {valid:valid,message:message,text:text,html:html,dialogHtml:dialogHtml,forOffer:forOffer,signupHtml:signupHtml,expertText:expertText};
});
