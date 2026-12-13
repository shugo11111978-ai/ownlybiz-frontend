import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { buildFeaturesShell } from '../lib/build-features-shell.mjs';
import { buildDiscoveryShells } from '../lib/build-discovery-shells.mjs';
import { calculateConsultation, calculatePackage, formatMoney, formatDuration } from '../assets/consultation-math.mjs';
import { campaignLink } from '../assets/marketing-campaign-links.mjs';

const read = path => fs.readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const source = read('index.html'), calculator = read('data/consultation-pricing-calculator.html');
const features = buildFeaturesShell(source), discovery = buildDiscoveryShells(source, features);
const home = discovery.homeHtml;
assert.equal((home.match(/<h1\b/g) || []).length, 1);
assert(!/id="(?:view-[2-7]|mkt-page-(?:pricing|how|features|experts|login))"/.test(home));
assert(home.includes('id="ob-home-trial-email"') && home.includes('id="ob-demo-video"'));
assert(home.includes('href="/tools/consultation-pricing-calculator"'));
assert(!home.includes('href="#"') && !home.includes('onclick='));
assert(home.includes('<!--OB_HOME_OFFER_START-->') && home.includes('<!--OB_WEBSITE_ALLOWANCES_START-->'));
for (const [name, body] of features.files) if (name.endsWith('.js')) new vm.Script(body, {filename:name});
for (const body of home.matchAll(/<script\b(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g)) new vm.Script(body[1]);
assert.equal(campaignLink('/pricing', 'https://ownlybiz.com/?utm_source=Search&utm_campaign=real_campaign'), '/pricing?utm_source=search&utm_campaign=real_campaign');
assert.equal(campaignLink('/signup', 'https://ownlybiz.com/?utm_source=person@example.com'), '/signup');

function homeRuntime({available=true, applying=false, storageFails=false, valid=true, publishedOffer=null}={}) {
  const handlers={}, storage=[], navigations=[], events=[];
  const button={}, note={}, nav={}, cookies={addEventListener:(type,fn)=>handlers.cookie=fn};
  const input={value:'  example@example.test  ',reportValidity:()=>valid};
  const nodes={
    'ob-home-trial-form':{addEventListener:(type,fn)=>handlers[type]=fn,querySelector:selector=>selector==='button'?button:note},
    'ob-home-trial-email':input,'ob-home-marketing':{checked:true},'ob-marketing-home-offer':{innerHTML:''}
  };
  const document={documentElement:{getAttribute:()=> '1'},getElementById:id=>nodes[id],querySelector:selector=>selector.includes('cookie')?cookies:nav,dispatchEvent:event=>events.push(event.type)};
  const window={__OB_PUBLIC_OFFER__:{signup_available:available,signup_requires_approval:applying},OB_SUBSCRIPTION_OFFER:{valid:()=>available,unavailable:()=>!available,trialDescription:()=> 'Current verified trial terms.',render:(_offer,_kind,interval)=>`<p>${interval}</p>`},obOpenConsentManager:()=>events.push('consent')};
  const context={window,document,URL,Event:class{constructor(type){this.type=type;}},location:{origin:'https://ownlybiz.com',href:'https://ownlybiz.com/?utm_source=search&email=secret@example.test',assign:value=>navigations.push(value)},sessionStorage:{setItem:(key,value)=>{if(storageFails)throw new Error('denied');storage.push([key,JSON.parse(value)]);}}};
  if(publishedOffer){
    window.__OB_PUBLIC_OFFER__=publishedOffer;
    delete window.OB_SUBSCRIPTION_OFFER;
    // Load the real dependencies in the generated browser document's order,
    // rather than require() resolving dependencies invisibly on the server.
    const offerModules=['/assets/international-direct-payment-terms.js','/assets/payment-country-policy.js','/assets/subscription-offer.js','/assets/home-public.js'];
    const scripts=[...home.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map(match=>match[1]).filter(src=>offerModules.includes(src));
    assert.deepEqual(scripts,offerModules,'generated home carries the complete ordered offer dependency chain');
    for(const src of scripts)vm.runInNewContext(read(src.slice(1)),context,{filename:src});
  }else vm.runInNewContext(read('assets/home-public.js'),context);
  return {handlers,storage,navigations,events,button,note,nav,nodes,window};
}
const entered=homeRuntime();entered.handlers.submit({preventDefault(){}});
assert.deepEqual(entered.storage,[['ob_signup_entry_v1',{email:'example@example.test',marketing:true}]]);
assert.deepEqual(entered.navigations,['/signup?utm_source=search']);
entered.window.obSetPublicOfferInterval('annual');
assert.match(entered.nodes['ob-marketing-home-offer'].innerHTML,/annual/);
assert(entered.events.includes('ob:marketing-links-ready'));
entered.handlers.cookie({preventDefault(){}});assert(entered.events.includes('consent'));
const invalid=homeRuntime({valid:false});invalid.handlers.submit({preventDefault(){}});assert.equal(invalid.navigations.length,0);
const unavailable=homeRuntime({available:false});assert.equal(unavailable.button.disabled,true);assert.equal(unavailable.nav.href,'/pricing');
assert.equal(homeRuntime({applying:true}).button.textContent,'Apply to join');
const storageDenied=homeRuntime({storageFails:true});storageDenied.handlers.submit({preventDefault(){}});assert.equal(storageDenied.navigations[0],'/signup?utm_source=search');

// Synthetic current-model catalog: US direct processing is deliberately used,
// because a legacy inclusive-fee fixture would miss the browser dependency bug.
const directFee={version:'ownly-us-direct-fees-v1-r2',catalog_revision:2,basis_points:160,fixed_cents:0,currency:'usd',processing_included:false,rounding:'nearest_cent_half_up'};
const directOffer={available:true,signup_available:true,offer_version:'subscription_v2',catalog_revision:2,currency:'usd',payment_fee_model:'processor_actual_plus_ownlybiz',
  software_trial:{calendar_months:2,payment_method_required:true,repeat_trial:false},payout_scope:{business_countries:['US']},
  payment_fee_policy:{currency:'usd',processing_included:true,quoted_scope:'standard_us_domestic_card',basis_points:450,fixed_cents:30},
  country_disclosures:{US:{country:'US',country_label:'United States',status:'available',currency:'usd',fee_policy:null,charging_enabled:true,scope:'international_direct_card_usd',headline:'Published direct-payment terms.',details:['Stripe actual processing is separate.'],
    international_direct_disclosure:{schema:'ownly-international-direct-disclosure-v1',model:'processor_actual_plus_ownlybiz',country:'US',status:'available',charging_enabled:true,charge_currency:'usd',route:{charge_type:'direct',processor_fee_payer:'connected_account'},ownlybiz_fee:directFee,processor_costs:{amount:'actual',payer:'expert',collected_by:'stripe'}}}},
  plans:['starter','pro','scale'].map((id,i)=>({id,name:id,offer_version:'subscription_v2',currency:'usd',monthly_price:[39,99,159][i],annual_price:[390,990,1590][i],features:['Expert website'],quantities:{extra_pages:20},trial_quantities:{}})),comparison_rows:[]};
const realHome=homeRuntime({publishedOffer:directOffer});
assert.equal(realHome.window.OB_SUBSCRIPTION_OFFER.valid(directOffer),true);
assert.equal(realHome.button.disabled,false,'real direct-fee offer enables trial entry');
assert.equal(realHome.nav.textContent,'Start Free Trial');
realHome.handlers.submit({preventDefault(){}});assert.equal(realHome.navigations[0],'/signup?utm_source=search');
realHome.window.obSetPublicOfferInterval('annual');
assert.match(realHome.nodes['ob-marketing-home-offer'].innerHTML,/interval=annual/,'annual plan links render from the actual offer module');
assert.match(realHome.nodes['ob-marketing-home-offer'].innerHTML,/\$390<sub>/);
assert.doesNotMatch(realHome.nodes['ob-marketing-home-offer'].innerHTML,/Current plans are (?:loading|unavailable)/);
assert(realHome.events.includes('ob:marketing-links-ready'));
const invalidDirectOffer=structuredClone(directOffer);invalidDirectOffer.country_disclosures.US.international_direct_disclosure.processor_costs.amount='guessed';
const invalidDirectHome=homeRuntime({publishedOffer:invalidDirectOffer});
assert.equal(invalidDirectHome.button.disabled,true,'real malformed direct terms still fail closed');
invalidDirectHome.handlers.submit({preventDefault(){}});assert.equal(invalidDirectHome.navigations.length,0);

const inputs={rate:'100',rateUnit:'hour',minutes:'30',seconds:'0',intro:'0',balance:'0'};
assert.equal(calculateConsultation(inputs).chargeCents,5000);
assert.equal(calculateConsultation({...inputs,minutes:'1'}).chargeCents,167,'hourly rate rounds only the final charge');
assert.equal(calculateConsultation({...inputs,minutes:'60'}).chargeCents,10000,'no 1.67/min intermediate-rounding drift');
assert.equal(calculateConsultation({...inputs,rateUnit:'minute',rate:'4',minutes:'8',seconds:'30'}).chargeCents,3400);
assert.equal(calculateConsultation({...inputs,intro:'40'}).chargeCents,0);
assert.equal(calculateConsultation({...inputs,balance:'20'}).unfundedCents,3000);
assert.equal(calculatePackage({packagePrice:'100',packageSessions:'3'}).averageCents,3333);
assert.throws(()=>calculateConsultation({...inputs,rateUnit:'day'}),RangeError);
assert.throws(()=>calculateConsultation({...inputs,rate:'1.999'}),RangeError);

// Exercise actual calculator DOM rendering, invalid-input handling and presets.
const nodes=new Map([...calculator.matchAll(/\bid="([^"]+)"/g)].map(match=>[match[1],{id:match[1],textContent:'',hidden:false,style:{},attrs:{},setAttribute(k,v){this.attrs[k]=v;}}]));
const defaults={rate:'4',rateUnit:'minute',balance:'0',minutes:'12',seconds:'0',intro:'0',packagePrice:'360',packageSessions:'4'};
for(const [id,value] of Object.entries(defaults))Object.assign(nodes.get(id),{value,validity:{},min:'0',max:'1000000',step:'1'});
for(const [id,fields] of [['session-form',['rate','balance','minutes','seconds','intro']],['package-form',['packagePrice','packageSessions']]]){
  Object.assign(nodes.get(id),{fields,handlers:{},querySelectorAll:()=>fields.map(key=>nodes.get(key)),addEventListener(type,fn){this.handlers[type]=fn;}});
}
const presets=['consulting','followup','hourly'].map(preset=>({dataset:{preset},addEventListener(_type,fn){this.click=fn;}}));
vm.runInNewContext(read('assets/consultation-calculator.mjs').replace(/^import[^\n]+\n/,''),{
  calculateConsultation,calculatePackage,formatMoney,formatDuration,
  document:{getElementById:id=>nodes.get(id),querySelectorAll:()=>presets},
  FormData:class {constructor(form){this.form=form;}entries(){return [...this.form.fields,...(this.form.fields.includes('rate')?['rateUnit']:[])].map(id=>[id,nodes.get(id).value]);}}
});
assert.equal(nodes.get('charge').textContent,'$48.00');
assert.equal(nodes.get('unfunded-balance').textContent,'$48.00');
presets[2].click();assert.equal(nodes.get('charge').textContent,'$50.00');assert.match(nodes.get('equation').textContent,/\$100.00\/hour/);
nodes.get('rate').value='';nodes.get('session-form').handlers.input();assert.equal(nodes.get('session-result').hidden,true);
presets[1].click();assert.equal(nodes.get('charge').textContent,'$18.00');assert.equal(nodes.get('session-result').hidden,false);
assert(!/platform-tracking|gtag|fbq|dataLayer/.test(calculator),'unsupported calculator collector stays absent');
console.log(JSON.stringify({status:'PASS',scope:'public document isolation, shared-script syntax, signup handoff, consent controls, current-offer controls, attribution preservation, hourly arithmetic and calculator DOM',homeHtmlBytes:Buffer.byteLength(home),networkRequests:0}));
