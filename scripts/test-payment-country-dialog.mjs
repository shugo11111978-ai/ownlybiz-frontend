import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import http from 'node:http';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url), policy=require('../assets/payment-country-policy.js');
const source=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const start=source.indexOf('\t  function closeStripeCountryModal('), end=source.indexOf('  function supportFieldValue(',start);
assert(start>=0&&end>start);
const native=source.slice(start,end);
function direct(country,basis=160,fixed=0){
  return {country,country_label:country==='US'?'United States':'Canada',status:'available',currency:'usd',fee_policy:null,charging_enabled:true,scope:'international_direct_card_usd',headline:'Published direct fees',details:['Stripe verifies your account before payments can start. Existing purchases retain their recorded terms.'],international_direct_disclosure:{schema:'ownly-international-direct-disclosure-v1',model:'processor_actual_plus_ownlybiz',country,status:'available',charging_enabled:true,charge_currency:'usd',route:{charge_type:'direct',processor_fee_payer:'connected_account'},ownlybiz_fee:{version:(country==='US'?'ownly-us-direct-fees-v1-r':'ownly-international-direct-fees-v1-r')+'8',catalog_revision:8,basis_points:basis,fixed_cents:fixed,currency:'usd',processing_included:false,rounding:'nearest_cent_half_up'},processor_costs:{amount:'actual',payer:'expert',collected_by:'stripe'}}};
}
const legacy={country:'US',country_label:'United States',status:'available',currency:'usd',fee_policy:{currency:'usd',quoted_scope:'standard_us_domestic_card',processing_included:true,basis_points:450,fixed_cents:30},charging_enabled:true,scope:'standard_us_domestic_card',headline:'4.5% + $0.30 per successful client payment',details:['Ordinary processing included.','Standard US-issued cards in USD.']};
const unavailable={country:'CA',country_label:'Canada',status:'unavailable',currency:null,fee_policy:null,charging_enabled:false,scope:'not_ready',headline:'Payments for Canada are not enabled yet.',details:['No payment rate is assumed.']};
const disabled=direct('US');disabled.charging_enabled=false;disabled.international_direct_disclosure.charging_enabled=false;
let checks=0;
function check(value,label){assert(value,label);checks++;}
for(const [country,basis,fixed] of [['US',160,0],['CA',235,45],['US',0,0],['CA',10000,100000]]){
  const d=direct(country,basis,fixed), markup=policy.dialogHtml(d,country), visible=markup.split('<details')[0];
  check(visible.includes(`${basis/100}%`),'dynamic percentage visible');
  check(visible.includes('actual processing, currency-conversion and other applicable charges separately'),'Stripe costs visible');
  check(visible.includes('Client payments are in USD'),'currency visible');
  check(visible.includes('subscription is billed separately'),'subscription distinction visible');
  check(fixed?visible.includes(`$${(fixed/100).toFixed(2)} USD`):!visible.includes(' + $0'),'dynamic fixed amount and zero omission');
  check(markup.includes('<summary>Fee and payout details</summary>')&&!/<details[^>]*\bopen/.test(markup),'native details collapsed initially');
  for(const detail of policy.message(d,country).details)check(markup.includes(detail),'full disclosure preserved');
  check(markup.includes('href="/terms"')&&markup.includes('https://stripe.com/pricing'),'terms links');
}
for(const [d,country] of [[legacy,'US'],[unavailable,'CA'],[disabled,'US'],[direct('CA'),'US'],[null,'US'],[null,'']]){
  check(policy.dialogHtml(d,country)===policy.html(d,country),'legacy and warning path unchanged');
  check(!policy.dialogHtml(d,country).includes('<details'),'warnings not hidden');
}
const escaped=direct('US');escaped.details=['<img src=x onerror=alert(1)>'];
check(policy.dialogHtml(escaped,'US').includes('&lt;img'),'server copy escaped');
check(!policy.dialogHtml(escaped,'US').includes('<img'),'no markup injection');
check(native.includes('OB_PAYMENT_COUNTRY_POLICY.dialogHtml('),'native modal uses compact renderer');
check(native.includes('OB_PAYMENT_COUNTRY_POLICY.valid(country.fee_disclosure,country.code)'),'validation retained');
check(native.includes('direct_fee_version:direct.ownlybiz_fee.version'),'version-bound consent retained');
check(native.includes("+ '</div>'\n\t        + '<div class=\"ob-modal-actions\""),'actions outside scroll body');
check(source.includes('max-height:calc(100dvh - 32px)'),'viewport height cap');
check(source.includes('.ob-country-modal-body{min-height:0;overflow-y:auto;'),'body scrolls');
check(source.includes('#ob-stripe-country-modal .ob-modal-actions{flex-shrink:0;'),'footer cannot shrink away');
for(const script of source.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){
  if(!/\bsrc\s*=|application\/ld\+json|type=["']module/.test(script[1])&&script[2].trim())new vm.Script(script[2]);
}
console.log(JSON.stringify({status:'PASS',checks,providerCalls:0,hostedWrites:0,scope:'Compact country fee modal only; dynamic direct rates, legacy inclusive and unavailable terms, escaped content, preserved consent and inline syntax'}));

// Isolated local visual fixture: real modal function and styles, no account,
// network backend, Stripe connection, or payment/acceptance persistence.
if(process.argv.includes('--serve')){
  const fixtures={us:direct('US'),canada:direct('CA',235,45),legacy,unavailable,disabled};
  const styles=[...source.matchAll(/<style\b[^>]*>[\s\S]*?<\/style>/gi)].map(x=>x[0]).join('\n');
  const modules=['international-direct-payment-terms.js','payment-country-policy.js'].map(file=>'<script>'+fs.readFileSync(new URL('../assets/'+file,import.meta.url),'utf8')+'</script>').join('\n');
  const html='<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">'+styles+'</head><body><main style="padding:24px"><h1>Fee dialog — isolated QA</h1><label for="fixture">Scenario</label><select id="fixture"><option value="us">US direct 1.6%</option><option value="canada">Canada 2.35% + $0.45</option><option value="legacy">Legacy US inclusive</option><option value="unavailable">Unavailable country</option><option value="disabled">Configured, disabled</option></select><button id="open" type="button">Open fee dialog</button><p id="result">No account or payment changes.</p></main>'+modules+'<script>function esc(s){return String(s??"").replace(/[&<>"\']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",\'"\':"&quot;","\'":"&#39;"}[c]));}\n'+native+'\nconst fixtures='+JSON.stringify(fixtures)+';document.getElementById("open").onclick=async()=>{const d=fixtures[document.getElementById("fixture").value];const result=await chooseStripeConnectCountry({countries:[{code:d.country,label:d.country_label,fee_disclosure:d}],saved_country:d.country});document.getElementById("result").textContent=JSON.stringify(result);};</script></body></html>';
  http.createServer((req,res)=>{if(req.url!=='/'){res.writeHead(404);return res.end();}res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"connect-src 'none'; img-src 'none'; font-src 'none'"});res.end(html.replace('<body>','<body class="ownly-ready ob-ui-light">'));}).listen(8926,'127.0.0.1',()=>console.log('Fixture: http://127.0.0.1:8926/'));
}
