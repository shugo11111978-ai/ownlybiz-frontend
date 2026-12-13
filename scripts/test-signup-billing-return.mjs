import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// Execute the native controllers with an isolated browser clock and intercepted
// account lookup. No application copy, HTTP request or provider action is used.
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
function nativeBetween(startMarker, endMarker) {
  const start = html.indexOf(startMarker), end = html.indexOf(endMarker, start);
  assert(start >= 0 && end > start, `Native controller missing: ${startMarker}`);
  return html.slice(start, end);
}
const aliasSource = nativeBetween('  async function applyBillingAliasRoute(', '  function renderMarketingLoginContext(');
const noticeSource = nativeBetween('  function handleBillingReturnNotice(){', '  function dashboardRouteActive(){');

function harness(path = '/dashboard/billing', { owner = { role: 'expert', token: 'isolated-test-credential' }, explicitSetting } = {}) {
  let url = new URL(path, 'https://staging.example.invalid'), clock = 0, timerId = 0, current = true, reply;
  const timers = new Map(), saved = new Map();
  const seen = { requests: [], routes: [], panels: [], toasts: [], refreshes: 0, canonical: 0, marketing: [], admin: [] };
  const location = {};
  for (const key of ['origin', 'pathname', 'search', 'hash', 'href']) Object.defineProperty(location, key, { get: () => url[key] });
  const h = {
    URL, URLSearchParams, AbortController, location,
    history: { state: null, replaceState(state, _title, next) { this.state = state; url = new URL(next, url); seen.routes.push(url.pathname + url.search + url.hash); } },
    document: { querySelector: () => ({ name: 'existing-payments-navigation' }) },
    sessionStorage: { getItem: key => saved.get(key) || null, setItem: (key, value) => saved.set(key, String(value)) },
    routeApplicationGeneration: 7,
    parseRoute: () => ({ type: url.pathname === '/dashboard/billing' ? 'billing-alias' : 'other' }),
    cleanSlug: value => String(value || '').trim(), enc: encodeURIComponent,
    applyRoute: () => { seen.canonical++; },
    applyMarketingRoute: route => seen.marketing.push(route.page),
    applyAdminRoute: route => seen.admin.push(route.panel),
    dbNav: (_node, panel) => seen.panels.push(panel),
    toastOk: message => seen.toasts.push({ kind: 'ok', message }),
    toastErr: message => seen.toasts.push({ kind: 'error', message }),
    toast: (message, kind) => seen.toasts.push({ kind, message }),
    refreshBillingUi: () => { seen.refreshes++; },
    _markRouteReady() {}, OWNLYBIZ_API_URL: 'https://staging-api.example.invalid',
    OB_CLIENT_CONTEXT: { capture: () => owner, isCurrent: captured => current && captured === owner },
    obDashboardRouteSetting: () => explicitSetting === undefined ? (/\/settings\/billing$/.test(url.pathname) ? 'billing' : '') : explicitSetting,
    setTimeout(fn, delay) { const id = ++timerId; timers.set(id, { fn, at: clock + delay }); return id; },
    clearTimeout: id => timers.delete(id),
    fetch(endpoint, options = {}) {
      assert.equal(endpoint, 'https://staging-api.example.invalid/api/auth/me', 'Only the isolated account read is permitted');
      assert.equal(options.method || 'GET', 'GET', 'A return route cannot mutate billing');
      assert.equal(options.headers.Authorization, 'Bearer ' + owner.token);
      seen.requests.push({ endpoint, method: options.method || 'GET' });
      return new Promise(resolve => { reply = (body, status = 200) => resolve({ ok: status >= 200 && status < 300, status, json: async () => body }); });
    },
  };
  h.window = h;
  vm.createContext(h);
  vm.runInContext(aliasSource + '\n' + noticeSource, h);
  return {
    h, seen, saved, location,
    startAlias: () => h.applyBillingAliasRoute(7),
    reply: (body, status) => { assert(reply, 'No account read is pending'); reply(body, status); },
    notice: () => h.handleBillingReturnNotice(),
    leave(next) { url = new URL(next, url); },
    changeAccount() { current = false; },
    advance(milliseconds) {
      const until = clock + milliseconds;
      for (let count = 0; ; count++) {
        const next = [...timers].filter(([, item]) => item.at <= until).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        assert(count < 30, 'Unexpected timer loop');
        timers.delete(next[0]); clock = next[1].at; next[1].fn();
      }
      clock = until;
    },
  };
}
const expert = (published = false) => ({ user: { id: 'fixture-owner', role: 'expert', slug: 'fixture-expert' }, profile: { website_published: published ? 1 : 0 } });
const results = [];
async function test(name, fn) {
  try { await fn(); results.push({ name, status: 'PASS' }); }
  catch (error) { results.push({ name, status: 'FAIL', message: error.message }); }
}
async function resolve(h, body) { const pending = h.startAlias(); h.reply(body); await pending; }

for (const published of [false, true]) {
  await test(`ordinary billing entry, published=${published}`, async () => {
    const h = harness('/dashboard/billing?from=reminder'); await resolve(h, expert(published));
    assert.equal(h.location.pathname, '/dash/fixture-expert/settings/billing');
    assert.equal(h.location.search, '?from=reminder'); assert.equal(h.seen.canonical, 1);
    h.notice(); h.advance(6000); assert.equal(h.seen.refreshes, 0); assert.deepEqual(h.seen.panels, []);
  });
}
await test('ordinary successful plan change keeps billing settings', async () => {
  const h = harness('/dashboard/billing?billing=success&checkout_session_id=cs_fixture&from=plan');
  await resolve(h, expert(true)); h.notice(); h.advance(6000);
  assert.equal(h.location.pathname, '/dash/fixture-expert/settings/billing');
  assert.equal(h.location.search, '?from=plan'); assert.equal(h.seen.refreshes, 3);
  assert.deepEqual(h.seen.panels, [], 'An explicit billing setting remains selected');
  assert.match(h.seen.toasts[0].message, /checkout complete/i);
});
for (const published of [false, true]) {
  await test(`explicit signup success opens launch, published=${published}`, async () => {
    const h = harness('/dashboard/billing?billing=success&checkout_source=signup&checkout_session_id=cs_fixture&keep=a%2Bb');
    await resolve(h, expert(published));
    assert.equal(h.location.pathname, '/dash/fixture-expert/overview');
    assert.equal(new URLSearchParams(h.location.search).get('checkout_session_id'), 'cs_fixture');
    h.notice(); h.advance(6000);
    assert.deepEqual(h.seen.panels, [], 'Signup return must not be redirected to payments');
    assert.equal(new URLSearchParams(h.location.search).get('keep'), 'a+b');
    assert.equal(h.location.search.includes('checkout_'), false); assert.equal(h.seen.refreshes, 3);
    assert.match(h.seen.toasts[0].message, /set up your website/i);
  });
}
await test('legacy unpublished success is normalized into signup launch', async () => {
  const h = harness('/dashboard/billing?billing=success&checkout_session_id=cs_legacy');
  await resolve(h, expert(false));
  assert.equal(h.location.pathname, '/dash/fixture-expert/overview');
  assert.equal(new URLSearchParams(h.location.search).get('checkout_source'), 'signup');
  h.notice(); h.advance(6000); assert.deepEqual(h.seen.panels, []); assert.equal(h.location.search, '');
});
await test('boot race: legacy signup notice precedes async alias resolution', async () => {
  const h = harness('/dashboard/billing?billing=success&checkout_session_id=cs_legacy');
  const pending = h.startAlias();
  h.notice(); // Native page boot can see the original query while /auth/me is pending.
  h.reply(expert(false)); await pending;
  assert.equal(h.location.pathname, '/dash/fixture-expert/overview');
  h.advance(250);
  assert.deepEqual(h.seen.panels, [], 'The delayed billing notice must respect the normalized signup destination');
});
for (const status of ['portal', 'cancelled']) {
  await test(`${status} keeps ordinary billing behavior`, async () => {
    const h = harness('/dashboard/billing?billing=' + status + '&from=plan'); await resolve(h, expert(false));
    assert.equal(h.location.pathname, '/dash/fixture-expert/settings/billing');
    h.notice(); h.advance(6000); assert.equal(h.location.search, '?from=plan');
    assert.equal(h.seen.refreshes, 3); assert.deepEqual(h.seen.panels, []);
    assert.equal(h.seen.toasts[0].kind, status === 'cancelled' ? 'error' : 'ok');
  });
}
await test('cancelled signup is retained for the signup controller', () => {
  const h = harness('/signup?resume=1&billing=cancelled&checkout_source=signup');
  h.notice(); h.advance(6000); assert.equal(h.h._obBillingReturnHandled, undefined);
  assert.equal(h.location.search, '?resume=1&billing=cancelled&checkout_source=signup');
  assert.equal(h.seen.toasts.length + h.seen.refreshes + h.seen.panels.length, 0);
});
await test('return cleanup preserves unrelated query values and fragment', () => {
  const h = harness('/dash/fixture-expert/overview?keep=one&keep=two&billing=success&checkout_source=signup&checkout_session_id=cs_fixture#launch');
  h.notice(); h.notice(); h.advance(6000);
  assert.deepEqual(new URLSearchParams(h.location.search).getAll('keep'), ['one', 'two']);
  assert.equal(h.location.hash, '#launch'); assert.equal(h.seen.toasts.length, 1);
  assert.equal(h.seen.refreshes, 3); assert.deepEqual(h.seen.panels, []);
});
await test('anonymous signup return retains its full sign-in destination', async () => {
  const path = '/dashboard/billing?billing=success&checkout_source=signup&checkout_session_id=cs_fixture';
  const h = harness(path, { owner: null }); await h.startAlias();
  assert.equal(h.saved.get('ob_next'), path); assert.equal(h.location.pathname, '/login');
  assert.deepEqual(h.seen.marketing, ['login']); assert.equal(h.seen.requests.length, 0);
});
for (const action of ['changeAccount', 'leave']) {
  await test(`stale alias response cannot navigate after ${action}`, async () => {
    const h = harness('/dashboard/billing?billing=success&checkout_source=signup'), pending = h.startAlias();
    h[action]('/contact'); h.reply(expert(false)); await pending;
    assert.equal(h.seen.routes.length, 0); assert.equal(h.seen.canonical, 0);
    assert.equal(h.seen.toasts.length, 0);
  });
}
await test('admin billing alias preserves the admin destination', async () => {
  const h = harness('/dashboard/billing', { owner: { role: 'admin', token: 'isolated-admin-credential' } });
  await h.startAlias(); assert.equal(h.location.pathname, '/admin/fee-config');
  assert.deepEqual(h.seen.admin, ['fee-config']); assert.equal(h.seen.requests.length, 0);
});

const failed = results.filter(result => result.status === 'FAIL');
console.log(JSON.stringify({ status: failed.length ? 'FAIL' : 'PASS', test: 'native-signup-billing-return', passed: results.length - failed.length, failed: failed.length, externalRequests: 0, providerWrites: 0, results }, null, 2));
if (failed.length) process.exitCode = 1;
