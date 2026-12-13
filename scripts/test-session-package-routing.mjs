import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// Actual source, synthetic DOM/history only: no browser, server, or provider.
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const client = fs.readFileSync(new URL('../assets/session-packages-client.js', import.meta.url), 'utf8');
const routerStart = html.indexOf('/* URL routing infrastructure 2026-04-26 */');
assert(routerStart >= 0);
function range(source, start, end, from = 0) {
  const a = source.indexOf(start, from), b = source.indexOf(end, a + start.length);
  assert(a >= 0 && b > a, `exact source block: ${start}`);
  return source.slice(a, b);
}
const publicUrlSource = range(html, 'function obExpertPublicUrl(', '// ===== SIGNUP FUNNEL =====');
const routerSource = [
  range(html, '  var EXPERT_PAGES =', '  var MKT_TO_PATH =', routerStart),
  range(html, '  var RESERVED_ROOTS =', '  var applyingRoute =', routerStart),
  range(html, '  function clean(value)', '\t  function expertPageFromSegment(', routerStart),
  range(html, '  function currentExpertSlug()', '  function dashboardSlug()', routerStart),
  range(html, '  function writeUrl(', '\t  function dashboardUrl(', routerStart),
  range(html, "\t    if(typeof window.showExpertPage === 'function' && !window.showExpertPage._obUrlRoutingWrapped)", "    if(typeof window.dbNav === 'function'", routerStart)
].join('\n');
const linkedSelectorSource = range(client, '  function linkedOfferId()', '  function offerValid(');
const offerA = '11111111-1111-4111-8111-111111111111';
const offerB = '22222222-2222-4222-8222-222222222222';
let checks = 0;
const failures = [];
function check(label, run) {
  try { run(); checks++; } catch (error) { failures.push(`${label}: ${error.message}`); }
}
function harness(href, options = {}) {
  const writes = [], location = {};
  function navigate(value) {
    const url = new URL(value, location.origin || href);
    Object.assign(location, { href: url.href, origin: url.origin, hostname: url.hostname, pathname: url.pathname, search: url.search, hash: url.hash });
  }
  navigate(href);
  let active = options.active || 'book';
  const pages = new Set(['home', 'book', 'services', 'about', 'account']);
  const context = {
    location, URL, URLSearchParams, Date, console,
    applyingRoute: !!options.applyingRoute,
    _currentExpert: { id: 'synthetic-expert', slug: options.slug || 'alpha' },
    OWNLYBIZ_IS_STAGING: !!options.staging,
    document: { getElementById(id) { return pages.has(id.replace(/^ep-/, '')) ? { classList: { contains: name => name === 'active' && id === 'ep-' + active } } : null; } },
    history: {
      pushState(_state, _title, url) { writes.push({ type: 'push', url }); navigate(url); },
      replaceState(_state, _title, url) { writes.push({ type: 'replace', url }); navigate(url); }
    },
    showExpertPage(page) { if (options.activate !== false) active = page; return 'original-result'; },
    supportSessionActive: () => false,
    suppressDashboardPublicWrite: () => false,
    track() {}, syncNavHrefs() {}
  };
  context.window = context; context.root = context;
  vm.createContext(context);
  vm.runInContext(publicUrlSource + '\n' + routerSource + '\n' + linkedSelectorSource, context);
  return { context, location, writes, navigate, show: page => context.showExpertPage(page) };
}

const hosts = [
  ['custom', 'https://practice.example/book', false],
  ['www custom', 'https://www.practice.example/book', false],
  ['subdomain', 'https://alpha.ownlybiz.com/book', false],
  ['apex legacy', 'https://ownlybiz.com/alpha/book', false],
  ['www apex legacy', 'https://www.ownlybiz.com/alpha/book', false],
  ['staging', 'https://preview.vercel.app/alpha/book', true],
  ['localhost', 'http://127.0.0.1:8918/alpha/book', true]
];
for (const [label, base, staging] of hosts) {
  check(`${label}: same Book retries preserve exactly the selected offer`, () => {
    const h = harness(base + '?session_package=' + offerA, { staging });
    for (let n = 0; n < 5; n++) assert.equal(h.show('book'), 'original-result');
    assert.equal(h.location.href, base + '?session_package=' + offerA);
    assert.equal(h.context.linkedOfferId(), offerA);
    assert.equal(h.writes.length, 0, 'identical rerenders do not add history');
  });
  check(`${label}: trailing slash and unrelated query normalize safely`, () => {
    const h = harness(base + '/?session_package=' + offerA + '&return_url=https%3A%2F%2Fevil.example&mode=live', { staging });
    h.show('book');
    assert.equal(h.location.href, base + '?session_package=' + offerA);
    assert.equal(h.writes.length, 1);
  });
  for (const page of ['home', 'services', 'about', 'account']) check(`${label}: leaving Book for ${page} drops selector`, () => {
    const h = harness(base + '?session_package=' + offerA, { staging });
    h.show(page);
    assert.equal(h.location.search, '');
    assert.equal(h.location.pathname, new URL(base).pathname.replace(/\/book$/, page === 'home' ? '' : '/' + page) || '/');
    assert.equal(h.context.linkedOfferId(), '');
  });
}

for (const value of ['', 'short', '../offer-test', '<script>', 'offer%2Fbad', 'x'.repeat(129), '%ZZ']) check(`malformed selector: ${value.slice(0, 30)}`, () => {
  const h = harness('https://alpha.ownlybiz.com/book?session_package=' + value);
  h.show('book'); assert.equal(h.location.search, ''); assert.equal(h.context.linkedOfferId(), '');
});
for (const query of [
  `session_package=${offerA}&session_package=${offerB}`,
  `session_package=${offerA}&session_package=${offerA}`,
  `session_package=&session_package=${offerA}`,
  `session_package=${offerA}&session_package=bad`,
  `session_package=${offerA}&%73ession_package=${offerB}`
]) {
  check(`duplicate selector rejected by client: ${query}`, () => {
    const h = harness('https://alpha.ownlybiz.com/book?' + query);
    assert.equal(/^[A-Za-z0-9][A-Za-z0-9_-]{7,127}$/.test(h.context.linkedOfferId()), false, 'client must reject ambiguity; an invalid sentinel may render unavailable');
  });
  check(`duplicate selector discarded by router: ${query}`, () => {
    const h = harness('https://alpha.ownlybiz.com/book?' + query);
    h.show('book'); assert.equal(h.location.search, '', 'router must not normalize ambiguity into an apparently valid offer');
  });
}
check('explicit different expert route drops former selector', () => {
  const h = harness('https://ownlybiz.com/alpha/book?expert=bravo&session_package=' + offerA);
  h.show('book'); assert.equal(h.location.pathname, '/bravo/book'); assert.equal(h.location.search, '');
});
check('moving from Services to Book does not carry a stray selector', () => {
  const h = harness('https://alpha.ownlybiz.com/services?session_package=' + offerA, { active: 'services' });
  h.show('book'); assert.equal(h.location.pathname, '/book'); assert.equal(h.location.search, '');
});
check('application-owned initial route does not rewrite location', () => {
  const h = harness('https://alpha.ownlybiz.com/book?session_package=' + offerA, { applyingRoute: true });
  h.show('book'); assert.equal(h.writes.length, 0); assert.equal(h.location.search, '?session_package=' + offerA);
});
check('inactive target and live group guards preserve existing route', () => {
  const h = harness('https://alpha.ownlybiz.com/book?session_package=' + offerA, { activate: false });
  h.show('services'); assert.equal(h.writes.length, 0);
  h.context.obIsGroupRoute = () => true; assert.equal(h.show('book'), false); assert.equal(h.writes.length, 0);
});
check('marketplace profile guard does not rewrite profile route', () => {
  const h = harness('https://alpha.ownlybiz.com/experts/mini-expert?session_package=' + offerA);
  h.show('book'); assert.equal(h.writes.length, 0);
});

const share = harness('https://ownlybiz.com/dash/alpha/pricing');
const urls = share.context.obExpertPublicUrl;
const prod = { hostname: 'ownlybiz.com', origin: 'https://ownlybiz.com' };
const stage = { hostname: 'preview.vercel.app', origin: 'https://preview.vercel.app' };
for (const [label, profile, config, location, expected] of [
  ['production subdomain', { slug: 'alpha' }, {}, prod, 'https://alpha.ownlybiz.com'],
  ['verified custom domain', { slug: 'alpha', domain_custom: 'practice.example', domain_ssl: 1 }, {}, prod, 'https://practice.example'],
  ['verified primary domain', { slug: 'alpha', primary_domain: { custom_domain: 'practice.example', verified: true } }, {}, prod, 'https://practice.example'],
  ['unverified custom ignored', { slug: 'alpha', domain_custom: 'practice.example', domain_ssl: 0 }, {}, prod, 'https://alpha.ownlybiz.com'],
  ['staging never points live', { slug: 'alpha', domain_custom: 'practice.example', domain_ssl: 1 }, { OWNLYBIZ_IS_STAGING: true }, stage, 'https://preview.vercel.app/alpha'],
  ['current matching expert domain', 'alpha', { _currentExpert: { slug: 'alpha', domain_custom: 'practice.example', domain_ssl: 1 } }, prod, 'https://practice.example'],
  ['foreign saved expert domain ignored', 'alpha', { _currentExpert: { slug: 'bravo', domain_custom: 'foreign.example', domain_ssl: 1 } }, prod, 'https://alpha.ownlybiz.com'],
  ['existing short slug', 'a', {}, prod, 'https://a.ownlybiz.com'],
  ['hostile custom ignored', { slug: 'alpha', domain_custom: 'https://evil.example/path', domain_ssl: 1 }, {}, prod, 'https://alpha.ownlybiz.com'],
  ['invalid slug rejected', { slug: '../alpha' }, {}, prod, '']
]) check(`canonical share: ${label}`, () => {
  const base = urls(profile, config, location); assert.equal(base, expected);
  if (base) assert.equal(new URL(base.replace(/\/$/, '') + '/book?session_package=' + encodeURIComponent(offerA)).href, expected + '/book?session_package=' + offerA);
});

if (failures.length) {
  console.error(`FAIL session-package routing: ${checks} passed, ${failures.length} failed\n` + failures.join('\n'));
  process.exitCode = 1;
} else console.log(`PASS ${checks} actual-source package route/share checks; no browser or provider calls.`);
