import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const route = html.slice(html.indexOf('  function verifyEmailRoute(){'), html.indexOf('  function resetPasswordRoute(){'));
const tick = () => new Promise(resolve => setImmediate(resolve));

async function verify(query, { authenticated = false, slug, failure } = {}) {
  const card = {}, button = {}, requests = [], writes = [], destinations = [];
  const location = { pathname: '/verify-email', search: query, assign: url => destinations.push(url) };
  const document = { body: {}, getElementById(id) {
    if (id === 'ob-email-verify-card') return card;
    return card.innerHTML.includes('id="ob-verify-login-btn"') ? button : null;
  }};
  const sandbox = {
    window: {}, document, location, URLSearchParams, esc: String,
    api: path => path, token: () => authenticated, auth: () => ({}),
    localStorage: { setItem: (...item) => writes.push(item) },
    nativeFetch: async (path, options) => {
      requests.push([path, options]);
      if (path === '/api/auth/me') return { ok: true, json: async () => ({ profile: { slug } }) };
      assert.equal(path, '/api/auth/verify-email');
      return { ok: !failure, json: async () => failure ? { error: 'Expired link' } : { success: true } };
    }
  };
  vm.runInNewContext(route + '\nverifyEmailRoute();', sandbox);
  await tick();
  return { card, button, requests, writes, destinations };
}

test('reader email success directs the invitee to the consent flow in their original tab or invitation email', async () => {
  const f = await verify('?token=verify-fixture&flow=reader-invitation&next=https://untrusted.invalid', { authenticated: true, slug: 'existing-owner' });
  assert.match(f.card.innerHTML, /Email verified/);
  assert.match(f.card.innerHTML, /Return to the reader invitation tab/);
  assert.match(f.card.innerHTML, /reopen the original invitation email/);
  assert.doesNotMatch(f.card.innerHTML, /dashboard|publish|untrusted|verify-fixture/);
  assert.equal(f.button.onclick, undefined);
  assert.deepEqual(f.writes, []);
  assert.deepEqual(f.destinations, []);
  assert.equal(f.requests.length, 1);
  assert.deepEqual(JSON.parse(f.requests[0][1].body), { token: 'verify-fixture' });
});

test('reader links with a missing or rejected token offer invitation recovery', async () => {
  for (const query of ['?flow=reader-invitation', '?flow=reader-invitation&token=expired']) {
    const f = await verify(query, { failure: true });
    assert.match(f.card.innerHTML, /Return to your reader invitation/);
    assert.doesNotMatch(f.card.innerHTML, /Continue to dashboard|Go to login/);
    assert.equal(f.requests.length, Number(query.includes('token=')));
    assert.deepEqual(f.writes, []);
  }
});

test('ordinary verification keeps expert dashboard and signed-out publishing destinations', async () => {
  for (const [authenticated, slug, target] of [
    [true, 'expert-name', '/dash/expert-name/overview?setup=publish&verified=email'],
    [false, '', '/login?verified=email&setup=publish'],
    [true, '', '/login?verified=email&setup=publish']
  ]) {
    const f = await verify('?token=verify-fixture&flow=unknown', { authenticated, slug });
    assert.match(f.card.innerHTML, /Continue to dashboard/);
    assert.deepEqual(f.writes, [['ownlybiz_resume_onboarding_after_verify', 'publish']]);
    f.button.onclick();
    await tick();
    assert.deepEqual(f.destinations, [target]);
    assert.equal(f.requests.length, authenticated ? 2 : 1);
  }
});

test('a returning tab rechecks the original invitation once and stops at the consent screen', async () => {
  const source = readFileSync(new URL('../assets/reader-workspaces.js', import.meta.url), 'utf8');
  class Element {
    children = [];
    dataset = {};
    append(...children) { this.children.push(...children); }
    appendChild(child) { this.append(child); }
    replaceChildren() { this.children = []; }
    setAttribute() {}
    removeAttribute() {}
    find(id) { return this.id === id ? this : this.children.map(child => child.find(id)).find(Boolean); }
  }
  const listeners = {}, calls = [], summaries = [], body = new Element();
  const document = {
    body, hidden: false, querySelectorAll: () => [], createElement: () => new Element(), getElementById: id => body.find(id),
    addEventListener: (name, fn) => { listeners[name] = fn; }
  };
  let verified = false;
  const sandbox = {
    document, location: { pathname:'/workspaces', search:'', hash:'' }, URLSearchParams,
    __OB_READER_INVITATION: 'synthetic-invitation', OWNLYBIZ_API_URL: 'https://app.invalid',
    obResolveAuthToken: () => 'synthetic-account', sessionStorage: { getItem: () => null },
    addEventListener: (name, fn) => { listeners[name] = fn; },
    OB_READER_ONBOARDING: { summary: (...args) => summaries.push(args) },
    fetch: async (url, options) => {
      const path = new URL(url).pathname;
      assert.equal(options.headers.Authorization, 'Bearer synthetic-account');
      calls.push(path);
      const payload = {
        '/api/auth/me': { user: { role: 'client' } },
        '/api/reader-memberships/invitation': { account_matches: true, email_verified: verified },
        '/api/reader-memberships/invitation/preview': { invitation: { business_name: 'Synthetic business' } }
      }[path];
      assert.ok(payload, path);
      if (options.body) assert.deepEqual(JSON.parse(options.body), { token:'synthetic-invitation' });
      return { ok: true, json: async () => payload };
    }
  };
  sandbox.window = sandbox;
  vm.runInNewContext(source, sandbox);
  await tick();
  assert.ok(body.find('rw-recheck-verification'));
  verified = true;
  document.hidden = true;
  listeners.visibilitychange();
  assert.equal(calls.length, 2);
  document.hidden = false;
  listeners.visibilitychange();
  listeners.focus();
  await tick();
  assert.deepEqual(calls.slice(2), ['/api/auth/me', '/api/reader-memberships/invitation', '/api/reader-memberships/invitation/preview']);
  assert.equal(summaries.length, 1);
  assert.equal(summaries[0][1].business_name, 'Synthetic business');
  listeners.focus();
  await tick();
  assert.equal(calls.length, 5);
});
