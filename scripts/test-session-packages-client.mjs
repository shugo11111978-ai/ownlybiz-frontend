import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const source=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const asset=fs.readFileSync(new URL('../assets/session-packages-client.js',import.meta.url),'utf8');
const root={__OB_TEST_HOOKS__:{}};
vm.runInNewContext(asset,{window:root,document:{readyState:'loading',addEventListener(){}},URL,Set,AbortController});
const hooks=root.__OB_TEST_HOOKS__.sessionPackagesClient;
const terms={title:'Four consultation appointments',description:'Focused support for your next decisions.',session_count:4,duration_minutes:45,channel:'video',price_cents:30001,currency:'usd',expires:false,cancellation_policy:'credit_returned_before_start',overtime:false};
const purchase={id:'purchase-synthetic-1',status:'paid',terms,counts:{available:4,reserved:0,consumed:0,refund_pending:0,refunded:0,frozen:0}};
assert(hooks.termsValid(terms));assert(hooks.purchaseValid(purchase));
for(const patch of [{session_count:21},{duration_minutes:25},{channel:'email'},{currency:'eur'},{expires:true},{price_cents:1}])assert.equal(hooks.termsValid({...terms,...patch}),false);
for(const patch of [{counts:{...purchase.counts,available:5}},{status:'succeeded'},{terms:{...terms,overtime:true}},{counts:{...purchase.counts,reserved:-1}}])assert.equal(hooks.purchaseValid({...purchase,...patch}),false);
assert(hooks.checkoutUrl('https://checkout.stripe.com/c/pay/cs_test_synthetic'));
for(const url of ['https://checkout.stripe.com.evil.test/pay','https://evil.test','http://checkout.stripe.com/pay','https://user:pass@checkout.stripe.com','https://checkout.stripe.com:444/pay','javascript:alert(1)'])assert.equal(hooks.checkoutUrl(url),'');
assert.match(source,/window\.OWNLYBIZ_SESSION_PACKAGES_ENABLED = true;/);
assert.equal(hooks.paymentMode(), '', 'unclassified runtime cannot select live mode');
for (const staging of [true, false]) {
  root.OWNLYBIZ_IS_STAGING = staging;
  assert.equal(hooks.paymentMode(), staging ? 'test' : 'live');
  for (const [api, expected] of [
    ['https://victorious-wisdom-production-a6b0.up.railway.app', staging],
    ['https://victorious-wisdom-production-a6b0.up.railway.app', !staging],
    ['http://127.0.0.1:8998', staging],
    ['https://evil.test', false],
    ['https://victorious-wisdom-production-a6b0.up.railway.app.evil.test', false],
    ['https://user:pass@ownlybiz-backend-production.up.railway.app', false],
    ['https://victorious-wisdom-production-a6b0.up.railway.app/path', false],
    ['https://victorious-wisdom-production-a6b0.up.railway.app?mode=test', false],
    ['https://victorious-wisdom-production-a6b0.up.railway.app:444', false]
  ]) { root.OWNLYBIZ_API_URL = api; assert.equal(hooks.base(), expected ? api : '', 'API environment match: ' + staging + ' ' + api); }
}
assert.match(source,/mode!=='prepaid'&&mode!=='session_package'/);
assert.match(source,/Package credits cannot start an on-demand session/);
const presentation=require('../assets/session-package-presentation.js');
const session={id:'session-synthetic',credit_mode:'session_package',session_package_purchase_id:purchase.id,session_package_unit_id:'unit-synthetic',session_package_duration_minutes:45,session_package_deadline:3700,started_at:1000,status:'active'};
assert.equal(presentation.build({credit_mode:'minute'}),null);
assert.equal(presentation.build(session,1000).time,'45:00');assert.equal(presentation.build(session,3699).time,'0:01');assert.equal(presentation.build(session,3701).time,'0:00');
assert.equal(presentation.build({...session,session_package_deadline:4000},1000).verified,false);
assert.equal(presentation.build({...session,started_at:null,session_package_deadline:null},1000).label,'Waiting to start');
assert.equal(presentation.build({...session,status:'ended'},4000).label,'Package appointment closed');
const receipt=require('../assets/session-receipt-presentation.js');
assert.equal(receipt.build({...session,total_charged:0,credit_applied:0,card_charged:0,payment_status:'paid'}).statusLabel,'Covered by package');
assert.equal(receipt.build({...session,total_charged:0,started_at:null,status:'cancelled',payment_status:'not_charged'}).statusLabel,'Session credit returned');
assert.equal(receipt.build({...session,total_charged:0,payment_status:'paid',rate_per_min:0}).rateLabel,'');
assert.equal(receipt.build({...session,total_charged:0,payment_status:'paid'}).total.label,'Additional payment');
console.log('PASS package terms, count/checkout safety, environment/endpoint mode binding, booking classification, fixed deadline, used/returned receipts.');
