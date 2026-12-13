import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const asset = fs.readFileSync(new URL('../assets/session-package-drafts.js', import.meta.url), 'utf8');
const index = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
assert.match(index, /window\.OWNLYBIZ_SESSION_PACKAGE_DRAFTS_ENABLED = true;/, 'draft UI is enabled while server capabilities remain authoritative');
assert.equal(index.split('src="/assets/session-package-drafts.js"').length - 1, 1);
assert.equal(index.split('href="/assets/session-package-drafts.css"').length - 1, 1);
assert.doesNotMatch(asset, /MutationObserver|setInterval|window\.dbNav\s*=|root\.dbNav\s*=/, 'source-owned lifecycle does not add a dashboard wrapper');
assert.doesNotMatch(asset, /\/api\/(?:payments|sessions|bookings|credits)|confirmCard|Stripe\(|openAddPackageModal|saveExpertPackages/, 'no retired catalog or payment/session entrypoint');
assert.match(asset, /capabilities\.purchasing_enabled !== false \|\| capabilities\.publication_enabled !== false/, 'fail closed outside the draft-only capability contract');
const root = { __OB_TEST_HOOKS__: {}, location: { pathname: '/dash/synthetic-expert/pricing' } };
const sandbox = { window: root, document: { readyState: 'loading', addEventListener() {} }, URL, Set, AbortController };
vm.runInNewContext(asset, sandbox);
const hooks = root.__OB_TEST_HOOKS__.sessionPackageDrafts;
assert.equal(hooks.validDistribution({ visibility: 'listed', placements: ['book'], revision: 1 }, true), true);
assert.equal(hooks.validDistribution({ visibility: 'unlisted', placements: [], revision: 1 }, true), true);
assert.equal(hooks.validDistribution({ visibility: 'unlisted', placements: ['home', 'services'], revision: 3 }, true), true, 'hiding preserves selected pages');
for (const distribution of [null, { visibility: 'private', placements: ['book'], revision: 1 }, { visibility: 'listed', placements: [], revision: 1 },
  { visibility: 'listed', placements: ['home', 'home'], revision: 1 }, { visibility: 'listed', placements: ['checkout'], revision: 1 },
  { visibility: 'listed', placements: ['book'], revision: 0 }, { visibility: 'listed', placements: ['book'], revision: '1' }, { visibility: 'listed', placements: ['book'] }]) assert.equal(hooks.validDistribution(distribution, true), false);
assert.equal(hooks.distributionKey({ visibility: 'listed', placements: ['services', 'home'] }), hooks.distributionKey({ visibility: 'listed', placements: ['home', 'services'] }));
const refund = { id: 'refund-synthetic-1', amount_cents: 7501, status: 'requested' };
const now = 1790800000;
const quote = { refund_id: refund.id, quote_token: 'opaque-synthetic-quote', expires_at: now + 300, currency: 'usd', customer_refund_cents: 7501, allocated_application_fee_cents: 345, processing_fee_retained_cents: 220, ownlybiz_fee_return_cents: 125, expert_net_debit_cents: 7376, fee_return_status: 'waiting_customer' };
assert.equal(hooks.validRefundQuote(quote, refund, now), true);
assert.equal(hooks.validRefundQuote(quote, refund, now + 300), false, 'expired quote cannot authorize approval');
assert.equal(hooks.validRefundQuote({ ...quote, expires_at: Number.MAX_SAFE_INTEGER }, refund, now), false, 'malformed far-future expiry cannot create an immediate timer loop');
assert.equal(hooks.validRefundQuote(quote, { ...refund, customer_issue: 'bank_refund_requires_review' }, now), false, 'bank issue prevents approval regardless of old status');
assert.equal(hooks.validRefundQuote(quote, { ...refund, customer_status: 'succeeded' }, now), false, 'inconsistent status cannot authorize approval');
for (const status of ['processing', 'pending', 'succeeded', 'declined', 'manual_review']) assert.equal(hooks.validRefundQuote(quote, { ...refund, status }, now), false, 'only new requested refund can be approved');
for (const values of [{ refund_id: 'another-refund' }, { quote_token: '' }, { quote_token: 'x'.repeat(257) }, { quote_token: 42 }, { expires_at: null }, { expires_at: now }, { expires_at: now + 0.1 }, { currency: 'eur' }, { customer_refund_cents: 7500 }, { processing_fee_retained_cents: 221 }, { expert_net_debit_cents: 7596 }, { allocated_application_fee_cents: 500 }, { ownlybiz_fee_return_cents: 7502 }, { fee_return_status: 'unverified' }]) assert.equal(hooks.validRefundQuote({ ...quote, ...values }, refund, now), false, JSON.stringify(values));
for (const field of ['customer_refund_cents', 'allocated_application_fee_cents', 'processing_fee_retained_cents', 'ownlybiz_fee_return_cents', 'expert_net_debit_cents']) for (const value of [-1, '125', 1.1, Number.MAX_SAFE_INTEGER + 1]) assert.equal(hooks.validRefundQuote({ ...quote, [field]: value }, refund, now), false, field + ' ' + value);
assert.equal(hooks.validRefundQuote({ ...quote, allocated_application_fee_cents: 220, ownlybiz_fee_return_cents: 0, expert_net_debit_cents: 7501, fee_return_status: 'not_required' }, refund, now), true, 'zero Ownlybiz margin still refunds the full client allocation');
assert.match(asset, /quote_token=quote\.quote_token/, 'approval sends opaque server quote token');
assert.doesNotMatch(asset, /Check approved refund|Platform fee <strong>/, 'no repeat approval control or misleading payment fee label');
for (const [input, expected] of [['0.50', 50], ['0.5', 50], ['99.99', 9999], ['10000', 1000000], ['300.10', 30010], ['0001.01', 101]]) assert.equal(hooks.cents(input), expected);
for (const input of ['', '0', '-1', '.50', '0.49', '1.001', '1e2', '10,00', '$10', '10000.01', 'Infinity', '9007199254740992']) assert.equal(hooks.cents(input), null, input);
const payload = { title: 'Four focused sessions', description: '', session_count: 4, duration_minutes: 45, channel: 'video', price_cents: 30001, currency: 'usd' };
assert.equal(hooks.validPayload(payload), true);
for (const overrides of [{ title: ' ' }, { title: 'x' }, { title: 'a'.repeat(121) }, { description: 'x'.repeat(2001) }, { session_count: 0 }, { session_count: 21 }, { session_count: 1.5 }, { duration_minutes: 10 }, { duration_minutes: 25 }, { duration_minutes: 135 }, { channel: 'written' }, { currency: 'eur' }, { price_cents: 49 }, { price_cents: 50.5 }, { price_cents: 1000001 }]) assert.equal(hooks.validPayload({ ...payload, ...overrides }), false, JSON.stringify(overrides));
assert.equal(hooks.capture(), null, 'absent flags cannot unlock a draft surface');
root.OWNLYBIZ_IS_STAGING = true;
root.OWNLYBIZ_SESSION_PACKAGE_DRAFTS_ENABLED = true;
root.OWNLYBIZ_API_URL = 'https://victorious-wisdom-production-a6b0.up.railway.app';
assert.equal(hooks.capture(), null, 'explicit production API remains blocked even with staging flags');
root.OWNLYBIZ_API_URL = 'http://127.0.0.1:8998';
assert.equal(hooks.capture(), null, 'missing authoritative identity fails closed');
const operation = { token: 'synthetic-token', principal: 'synthetic-expert', role: 'expert' };
root.OB_CLIENT_CONTEXT = { capture: () => operation, isCurrent: () => true };
assert.equal(hooks.capture(), operation);
for (const url of ['https://example.test', 'ftp://localhost', 'https://user:pass@victorious-wisdom-production-a6b0.up.railway.app', 'https://victorious-wisdom-production-a6b0.up.railway.app.evil.test', 'https://victorious-wisdom-production-a6b0.up.railway.app/path', 'https://victorious-wisdom-production-a6b0.up.railway.app?api=prod', 'https://victorious-wisdom-production-a6b0.up.railway.app:444']) {
  root.OWNLYBIZ_API_URL = url;
  assert.equal(hooks.capture(), null, 'unapproved origin ' + url);
}
root.OWNLYBIZ_API_URL = 'https://victorious-wisdom-production-a6b0.up.railway.app';
assert.equal(hooks.capture(), operation);
root.OWNLYBIZ_IS_STAGING = false;
assert.equal(hooks.capture(), null, 'production cannot send credentials to staging');
root.OWNLYBIZ_API_URL = 'https://victorious-wisdom-production-a6b0.up.railway.app';
assert.equal(hooks.capture(), operation, 'production uses its exact API with the same principal fence');
for (const url of ['http://127.0.0.1:8998', 'http://ownlybiz-backend-production.up.railway.app', 'https://victorious-wisdom-production-a6b0.up.railway.app:444', 'https://victorious-wisdom-production-a6b0.up.railway.app.evil.test']) {
  root.OWNLYBIZ_API_URL = url;
  assert.equal(hooks.capture(), null, 'production API boundary: ' + url);
}
root.OWNLYBIZ_IS_STAGING = true;
root.OWNLYBIZ_API_URL = 'http://127.0.0.1:8998';
root.location.origin = 'http://127.0.0.1:8998'; root.location.hostname = '127.0.0.1';
let requestedSlug = '';
root.obExpertPublicUrl = slug => { requestedSlug = slug; return root.location.origin + '/' + slug; };
assert.equal(hooks.offerLink({ id: 'offer-synthetic-1', expert_slug: 'synthetic-expert' }), 'http://127.0.0.1:8998/synthetic-expert/book?session_package=offer-synthetic-1');
assert.equal(requestedSlug, 'synthetic-expert', 'canonical helper receives the dashboard-owned slug');
assert.equal(hooks.offerLink({ id: 'offer-synthetic-1', expert_slug: 'other-expert' }), '', 'another expert cannot supply the share destination');
assert.equal(hooks.offerLink({ id: 'offer&checkout=1' }), '', 'untrusted offer ID rejected');
root.obExpertPublicUrl = () => 'https://synthetic-expert.ownlybiz.com';
assert.equal(hooks.offerLink({ id: 'offer-synthetic-1' }), '', 'staging does not copy production links');
root.OWNLYBIZ_IS_STAGING = false; root.OWNLYBIZ_API_URL = 'https://victorious-wisdom-production-a6b0.up.railway.app';
root.obExpertPublicUrl = () => 'https://verified-example.test';
assert.equal(hooks.offerLink({ id: 'offer-synthetic-1' }), 'https://verified-example.test/book?session_package=offer-synthetic-1', 'canonical verified custom-domain result is retained');
for (const invalid of ['javascript:alert(1)', 'https://user:pass@example.test', 'https://example.test/?other=1', 'http://example.test']) { root.obExpertPublicUrl = () => invalid; assert.equal(hooks.offerLink({ id: 'offer-synthetic-1' }), ''); }
root.OWNLYBIZ_IS_STAGING = true; root.OWNLYBIZ_API_URL = 'http://127.0.0.1:8998';
root._adminViewingExpertId = 'synthetic-other';
assert.equal(hooks.capture(), null, 'support/admin impersonation cannot author drafts');
root._adminViewingExpertId = '';
operation.role = 'client';
assert.equal(hooks.capture(), null, 'clients cannot author');
console.log('PASS session-package draft validation, quote economics/expiry/identity fail-closed checks, exact environment API/identity fences, module boundary, capability-gated production flag.');
