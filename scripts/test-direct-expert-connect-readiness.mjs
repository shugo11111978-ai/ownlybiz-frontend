import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

function functionDeclaration(name) {
  const start = html.indexOf(`function ${name}(`);
  assert(start >= 0, `${name} is present`);
  const open = html.indexOf('{', start);
  assert(open >= 0, `${name} has a body`);
  let depth = 0;
  for (let index = open; index < html.length; index += 1) {
    if (html[index] === '{') depth += 1;
    else if (html[index] === '}') {
      depth -= 1;
      if (depth === 0) return html.slice(start, index + 1);
    }
  }
  assert.fail(`${name} has a complete body`);
}

const connectTrustStart = html.indexOf('\t  function safeStripeDashboardUrl(value){');
const connectTrustEnd = html.indexOf('\t  function setExpertStripeAction(state,data){', connectTrustStart);
assert(connectTrustStart >= 0 && connectTrustEnd > connectTrustStart,
  'expert Connect trust helpers have a bounded runtime section');
const stripeInfoSandbox = {
  Object,
  URL,
  window: null,
  location: { origin: 'https://staging.example.test' },
  __OB_TEST_HOOKS__: {},
};
stripeInfoSandbox.window = stripeInfoSandbox;
vm.createContext(stripeInfoSandbox);
new vm.Script(html.slice(connectTrustStart, connectTrustEnd), {
  filename: 'expert-connect-trust.js',
}).runInContext(stripeInfoSandbox);
new vm.Script(functionDeclaration('billingConnectReady'), {
  filename: 'billing-connect-trust.js',
}).runInContext(stripeInfoSandbox);

const connectTrust = stripeInfoSandbox.__OB_TEST_HOOKS__.expertConnectTrust;
assert(connectTrust, 'expert Connect trust hooks are exposed');
const canonicalV2Ready = {
  connected: true,
  charges_enabled: false,
  payouts_enabled: false,
  details_submitted: false,
  paid_sessions_ready: true,
  expert_share_transfer_ready: true,
  account_namespace: 'v2',
  recipient_transfers_status: 'active',
  connect_balance_status: 'not_included',
  connect_bank_payouts_status: 'not_included',
};
assert.equal(connectTrust.isReady(canonicalV2Ready), true,
  'Accounts v2 recipient-transfer readiness wins over unrelated legacy booleans');
assert.equal(stripeInfoSandbox.billingConnectReady(canonicalV2Ready), true,
  'billing surfaces use the same canonical v2 readiness decision');

const directReady={...canonicalV2Ready,charge_type:'direct',processor_fee_payer:'connected_account',
  expert_share_transfer_ready:false,recipient_transfers_status:null,merchant_card_payments_status:'active'};
assert.equal(connectTrust.isReady(directReady),true,'direct merchant readiness does not require a platform transfer');
assert.equal(stripeInfoSandbox.billingConnectReady(directReady),true,'billing recognizes the same direct merchant contract');
assert.equal(connectTrust.state(directReady),'connected');
for(const update of [{merchant_card_payments_status:'pending'},{merchant_card_payments_status:null},
  {merchant_card_payments_status:undefined},{processor_fee_payer:'platform'},
  {expert_share_transfer_ready:true},{recipient_transfers_status:'active'},{account_namespace:'v1'},
  {charge_type:'unknown'},{charge_type:undefined},{connected:false},{paid_sessions_ready:false},
  {pending:true},{error:'provider_unavailable'},{connect_bank_payouts_status:'available'}]){
  assert.equal(connectTrust.isReady({...directReady,...update}),false,'invalid direct contract fails closed: '+JSON.stringify(update));
  assert.equal(stripeInfoSandbox.billingConnectReady({...directReady,...update}),false);
}
for(const fn of ['noSubscriptionPlan','currentLaunchPlan','acceptedLaunchTerms','stripeState','setPaymentBanner','syncDashboardPaymentBannerFromBilling','renderDashboardPlanCard'])
  new vm.Script(functionDeclaration(fn),{filename:fn+'.js'}).runInContext(stripeInfoSandbox);
const classes=new Set(),banner={style:{},dataset:{},classList:{add:v=>classes.add(v),remove:v=>classes.delete(v)}};
const card={innerHTML:''},content={},panel={querySelector:()=>content};
stripeInfoSandbox.document={getElementById:id=>id==='payment-setup-banner'?banner:id==='ob-dashboard-plan-card'?card:id==='db-panel-overview'?panel:null};
stripeInfoSandbox.planState={current:{name:'Scale'}};
stripeInfoSandbox.planDefaults=[{name:'Starter'}];
stripeInfoSandbox.esc=value=>String(value);
stripeInfoSandbox.isNewSubscriptionOffer=()=>true;
for(const value of [directReady,canonicalV2Ready,{...canonicalV2Ready,account_namespace:'v1'}]){
  assert.equal(stripeInfoSandbox.stripeState(value).key,'connected','sidebar shares canonical readiness');
  stripeInfoSandbox.setPaymentBanner(value);
  assert.equal(classes.has('ob-pay-needs-setup'),false,'payment status banner stays hidden for ready accounts');
  stripeInfoSandbox.syncDashboardPaymentBannerFromBilling({stripe_connect:value});
  assert.equal(classes.has('ob-pay-needs-setup'),false,'billing refresh cannot overwrite ready status');
  stripeInfoSandbox.renderDashboardPlanCard({stripe_connect:value,current_plan:{name:'Scale'},subscription:{status:'trialing'}});
  assert.match(card.innerHTML,/Stripe Connect: ready for client payments/);
  assert.doesNotMatch(card.innerHTML,/setup pending|not connected/);
}
const incompleteDirect={...directReady,merchant_card_payments_status:'pending',paid_sessions_ready:false,connected:false,pending:true};
assert.equal(stripeInfoSandbox.stripeState(incompleteDirect).key,'pending');
stripeInfoSandbox.setPaymentBanner(incompleteDirect);assert.equal(classes.has('ob-pay-needs-setup'),true);
stripeInfoSandbox.syncDashboardPaymentBannerFromBilling({stripe_connect:incompleteDirect});assert.equal(classes.has('ob-pay-needs-setup'),true);
assert.equal(stripeInfoSandbox.stripeState({connected:true}).key,'unknown','sidebar cannot infer capabilities from a legacy connected boolean');
assert.equal(stripeInfoSandbox.stripeState({...directReady,error:'provider_unavailable'}).key,'unknown');

for (const [label, value] of [
  ['legacy connected-only response', { connected: true, charges_enabled: true, payouts_enabled: true }],
  ['partial canonical response', { ...canonicalV2Ready, connect_bank_payouts_status: undefined }],
  ['disconnected canonical response', { ...canonicalV2Ready, connected: false }],
  ['contradictory paid-session response', { ...canonicalV2Ready, paid_sessions_ready: false }],
  ['contradictory transfer response', { ...canonicalV2Ready, expert_share_transfer_ready: false }],
  ['pending response', { ...canonicalV2Ready, pending: true }],
  ['restricted recipient transfers', { ...canonicalV2Ready, recipient_transfers_status: 'restricted' }],
  ['provider error response', { ...canonicalV2Ready, error: 'provider_unavailable' }],
  ['invalid namespace', { ...canonicalV2Ready, account_namespace: 'v3' }],
  ['invalid recipient-transfer state', { ...canonicalV2Ready, recipient_transfers_status: 'ready' }],
  ['invented balance state', { ...canonicalV2Ready, connect_balance_status: 'available' }],
]) {
  assert.equal(connectTrust.isReady(value), false, `${label} fails closed`);
  assert.equal(stripeInfoSandbox.billingConnectReady(value), false,
    `${label} also fails closed in billing surfaces`);
}
assert.equal(connectTrust.state({ ...canonicalV2Ready, recipient_transfers_status: 'restricted' }), 'pending',
  'restricted recipient transfers render as incomplete setup, never Ready');
assert.equal(connectTrust.state({ ...canonicalV2Ready, error: 'provider_unavailable' }), 'unknown',
  'provider failures render as unavailable, never disconnected or Ready');
assert.equal(connectTrust.safeDashboardUrl('https://dashboard.stripe.com/test/connect/accounts'),
  'https://dashboard.stripe.com/test/connect/accounts');
for (const unsafeUrl of [
  'http://dashboard.stripe.com/test/connect/accounts',
  'https://dashboard.stripe.com.evil.example/test/connect/accounts',
  'javascript:alert(1)',
  '/admin/fake-stripe-dashboard',
]) {
  assert.equal(connectTrust.safeDashboardUrl(unsafeUrl), '', `unsafe Stripe Dashboard URL is rejected: ${unsafeUrl}`);
}

console.log(JSON.stringify({status:'PASS',scope:'CA direct / US destination canonical readiness across sidebar, billing plan, and setup banners; malformed and pending fail closed',providerCalls:0}));
