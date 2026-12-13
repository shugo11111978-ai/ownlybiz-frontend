import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const asset = readFileSync(new URL('../assets/session-packages-client.js', import.meta.url), 'utf8');
const purchase = {
  id: 'purchase-synthetic-1', status: 'paid',
  terms: { title:'Four consultation appointments', description:'Sessions', session_count:4, duration_minutes:45, channel:'video', price_cents:30001,
    currency:'usd', expires:false, cancellation_policy:'credit_returned_before_start', overtime:false },
  counts: { available:4, reserved:0, consumed:0, refund_pending:0, refunded:0, frozen:0 }
};
function account() {
  let markup = '', status;
  const clocks = new Map(), requests = [], attrs = new Map(), operation = { token:'synthetic', principal:'client-1', role:'client' };
  const host = {
    dataset: {}, addEventListener() {}, contains: () => false,
    setAttribute: (k,v) => attrs.set(k,v), removeAttribute: k => attrs.delete(k),
    get innerHTML() { return markup; },
    set innerHTML(value) { markup = value; status = markup.includes('id="ob-pc-account-status"') ? { textContent:'' } : null; },
    querySelector(selector) {
      if (selector === '#ob-pc-account-status') return status;
      if (selector === '[data-ob-pc-reload]') return markup.includes('data-ob-pc-reload') ? {} : null;
      return null;
    },
    replaceChildren() { this.innerHTML = ''; }
  };
  const document = {
    readyState:'loading', addEventListener() {}, getElementById(id) {
      return ({ 'client-packages-list':host, 'client-packages-tab':{}, 'ob-pc-account-status':status })[id];
    }
  };
  const results = { '/api/session-packages/purchases/me': { purchases:[] }, '/api/bookings/client': { bookings:[] }, '/api/session-packages/refunds/me': { refunds:[] } };
  const f = { mode:'success', host, clocks, requests, results, attrs };
  const root = {
    __OB_TEST_HOOKS__:{}, OWNLYBIZ_IS_STAGING:true, OWNLYBIZ_SESSION_PACKAGES_ENABLED:true, OWNLYBIZ_API_URL:'http://127.0.0.1',
    location:{ search:'' }, OB_CLIENT_CONTEXT: { capture:() => operation, isCurrent:() => true },
    fetch: async (url, options) => {
      const path = new URL(url).pathname;
      assert.equal(options.method, 'GET');
      assert.ok(Object.hasOwn(results, path));
      requests.push(path);
      if (f.mode === 'stall') return new Promise((resolve, reject) => options.signal.addEventListener('abort', () => reject(Error('aborted')), { once:true }));
      return { ok:f.mode === 'success', json: async () => f.mode === 'fail' ? { error:'Service unavailable' } : results[path] };
    }
  };
  let nextId = 1;
  vm.runInNewContext(asset, {
    window:root, document, URL, URLSearchParams, AbortController,
    setTimeout(fn, ms) { const key=nextId++; clocks.set(key,{ fn, ms }); return key; },
    clearTimeout(key) { clocks.delete(key); }
  });
  return Object.assign(f, { load:root.OBSessionPackagesClient.load, scrub: root.__OB_TEST_HOOKS__.sessionPackagesClient.scrub, status:() => status });
}

test('empty and populated snapshots survive unchanged polls, show failures, and clear the message after recovery', async () => {
  const f = account();
  await f.load();
  assert.match(f.host.innerHTML, /No session packages yet/);
  let status = f.status();
  await f.load(true);
  assert.equal(f.status(), status);
  f.mode='fail';
  await f.load(true);
  assert.equal(f.status(), status);
  assert.match(status.textContent, /last confirmed details/);
  f.mode='success';
  await f.load(true);
  assert.equal(status.textContent, '');
  f.results['/api/session-packages/purchases/me'].purchases = [purchase];
  await f.load(true);
  assert.match(f.host.innerHTML, /Four consultation appointments/);
  status = f.status();
  status.textContent = 'Payment verified.';
  await f.load(true);
  assert.equal(f.status(), status);
  assert.equal(status.textContent, 'Payment verified.');
  assert.equal(f.clocks.size, 0);
});

test('initial timeout releases loading, exposes a working retry, and the next poll can recover an empty result', async () => {
  const f = account();
  f.mode='stall';
  const pending = f.load();
  assert.match(f.host.innerHTML, /Loading your session packages/);
  await f.load(true);
  assert.equal(f.requests.length, 3);
  assert.equal(f.clocks.size, 3);
  for (const clock of f.clocks.values()) {
    assert.ok(clock.ms > 0 && clock.ms < 15000);
    clock.fn();
  }
  await pending;
  assert.equal(f.clocks.size, 0);
  assert.equal(f.attrs.has('aria-busy'), false);
  assert.match(f.host.innerHTML, /too long to load/);
  assert.match(f.host.innerHTML, /data-ob-pc-reload/);
  f.mode='fail';
  const poll = f.load(true);
  assert.match(f.host.innerHTML, /Try again/);
  await poll;
  assert.match(f.host.innerHTML, /Service unavailable/);
  f.mode='success';
  await f.load(true);
  assert.match(f.host.innerHTML, /No session packages yet/);
  assert.equal(f.requests.length, 9);
});

test('account teardown aborts outstanding reads and prevents late data from replacing the next account view', async () => {
  const f = account();
  f.mode='stall';
  const pending = f.load();
  f.scrub();
  assert.equal(f.attrs.has('aria-busy'), false);
  assert.equal(f.host.innerHTML, '');
  f.mode='success';
  await f.load();
  await pending;
  assert.match(f.host.innerHTML, /No session packages yet/);
  assert.equal(f.clocks.size, 0);
  assert.equal(f.attrs.has('aria-busy'), false);
});
