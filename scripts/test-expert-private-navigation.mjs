import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { buildExpertShell, elementRange, htmlTokens } from '../lib/build-expert-shell.mjs';

const source = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');

function range(text, start, end, from = 0) {
  const a = text.indexOf(start, from);
  const b = text.indexOf(end, a + start.length);
  assert(a >= 0 && b > a, `source boundary ${start}`);
  return text.slice(a, b);
}

function classList() {
  const values = new Set();
  return {
    add: value => values.add(value),
    remove: value => values.delete(value),
    contains: value => values.has(value),
  };
}

// The public delivery build intentionally carries inert private scaffolds. Its
// navigation must therefore leave this document instead of activating view-3.
const delivery = buildExpertShell(source).html;
const view3Range = elementRange(delivery, 'view-3');
const view3 = delivery.slice(view3Range.start, view3Range.end);
assert.equal(
  htmlTokens(view3).filter(token => token.type === 'text').map(token => token.value).join('').trim(),
  '',
  'public delivery has no private dashboard content to activate',
);
assert.match(view3, /data-ob-platform-scaffold="view-3"[^>]*\bhidden/);

const switchSource = range(source, 'function obExpertDeliveryViewPath(n){', '// ===== SIGNUP FUNNEL =====');
assert.doesNotMatch(source, /\/\/ ===== EXTENDED switchView =====|var origSwitchView/);
for (const removedSideEffect of ['buildChart(', 'initCalendar(', 'initPhoneTimers(', 'scrollTo(']) {
  assert.equal(switchSource.includes(removedSideEffect), false, `canonical switchView does not restore ${removedSideEffect}`);
}

const buttons = Array.from({ length: 7 }, () => ({ classList: classList() }));
const panels = Array.from({ length: 7 }, (_, index) => ({ id: `view-${index + 1}`, classList: classList() }));
let assigned = [];
let adminCharts = 0;
const switchContext = {
  URL,
  location: {
    origin: 'https://coach.example',
    hostname: 'coach.example',
    pathname: '/dash/my-practice/website-editor',
    search: '?surface=design',
    hash: '#colors',
    assign: value => assigned.push(value),
  },
  document: {
    querySelectorAll: selector => selector === '.view-btn' || selector === '#view-switcher .view-btn' ? buttons : selector === '.view-panel' ? panels : [],
    getElementById: id => panels.find(panel => panel.id === id) || null,
  },
  setTimeout: callback => callback(),
  buildAdminChart: () => { adminCharts += 1; },
  buildChart: () => assert.fail('legacy dashboard chart side effect must stay disabled'),
  initCalendar: () => assert.fail('legacy calendar side effect must stay disabled'),
  initPhoneTimers: () => assert.fail('legacy phone side effect must stay disabled'),
};
switchContext.window = switchContext;
switchContext.__OB_EXPERT_DELIVERY__ = true;
vm.createContext(switchContext);
vm.runInContext(switchSource, switchContext);
switchContext.switchView(3);
assert.deepEqual(assigned, ['/dash/my-practice/website-editor?surface=design#colors']);
assert.equal(panels[2].classList.contains('active'), false, 'delivery shell never activates the blank dashboard scaffold');

switchContext.__OB_EXPERT_DELIVERY__ = false;
assigned = [];
switchContext.switchView(3);
assert.equal(panels[2].classList.contains('active'), true, 'complete app still activates its guarded dashboard DOM');
assert.equal(buttons[2].classList.contains('active'), true);
switchContext.switchView(6);
assert.equal(panels[5].classList.contains('active'), true);
assert.equal(adminCharts, 1, 'the currently effective admin-chart behavior remains');

const routeFunctions = [
  range(source, '  function host(){', '  function expertHost(){', source.indexOf('  var SETTINGS_TO_SEG = {')),
  range(source, '  function routeForHref(href){', '  function expertDeliveryNeedsDocument(route){'),
  range(source, '  function expertDeliveryNeedsDocument(route){', '  function parseRouteFromPath(path){'),
  range(source, '  function pushAndApply(path){', '  function installWrappers(){'),
].join('\n');
let pushed = [];
let tracked = [];
let applied = 0;
assigned = [];
const routerContext = {
  URL,
  location: { hostname: 'coach.example', origin: 'https://coach.example', pathname: '/my-practice', search: '', assign: value => assigned.push(value) },
  history: { pushState: (_state, _title, value) => pushed.push(value) },
  parseRouteFromPath: value => {
    if (value.startsWith('/dash/')) return { type: 'dash' };
    if (value.startsWith('/admin')) return { type: 'admin' };
    if (value.startsWith('/pricing')) return { type: 'marketing' };
    if (value.startsWith('/my-practice')) return { type: 'expert' };
    return null;
  },
  track: value => tracked.push(value),
  applyRoute: () => { applied += 1; },
};
routerContext.window = routerContext;
routerContext.__OB_EXPERT_DELIVERY__ = true;
vm.createContext(routerContext);
vm.runInContext(routeFunctions, routerContext);
assert.equal(routerContext.platformHost(), false, 'custom expert hostname uses the native non-platform classification');
const exactPrivatePath = '/dash/my-practice/website-editor?surface=design#colors';
assert.equal(routerContext.pushAndApply(exactPrivatePath), true);
assert.deepEqual(assigned, [exactPrivatePath]);
assert.deepEqual(pushed, []);
assert.equal(applied, 0);

assert.equal(routerContext.pushAndApply('/my-practice/about?from=preview#bio'), true);
assert.deepEqual(pushed, ['/my-practice/about?from=preview#bio'], 'public expert pages remain SPA routes in the public shell');
assert.equal(applied, 1);

routerContext.__OB_EXPERT_DELIVERY__ = false;
assert.equal(routerContext.pushAndApply(exactPrivatePath), true);
assert.equal(pushed.at(-1), exactPrivatePath, 'the complete application retains its native SPA routing');
assert.equal(applied, 2);

// Exercise the capture listener as a browser event fixture. Private links in
// the public shell remain real anchors; the router does not consume the click.
const routerStart = source.indexOf('  function routeForHref(href){');
const clickSource = range(
  source,
  "  document.addEventListener('click', function(event){",
  "  if(document.readyState === 'loading')",
  routerStart,
);
let clickHandler;
routerContext.document = {
  addEventListener: (type, handler, capture) => {
    assert.equal(type, 'click');
    assert.equal(capture, true);
    clickHandler = handler;
  },
};
vm.runInContext(clickSource, routerContext);
assert.equal(typeof clickHandler, 'function');

function anchor(href) {
  let value = href;
  return {
    target: '',
    hasAttribute: () => false,
    getAttribute: name => name === 'href' ? value : '',
    setAttribute: (name, next) => { if (name === 'href') value = next; },
    href: () => value,
  };
}
function clickEvent(element, overrides = {}) {
  const counts = { prevented: 0, stopped: 0 };
  return {
    counts,
    defaultPrevented: false,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    target: { closest: selector => selector === 'a[href]' ? element : null },
    preventDefault: () => { counts.prevented += 1; },
    stopImmediatePropagation: () => { counts.stopped += 1; },
    ...overrides,
  };
}

routerContext.__OB_EXPERT_DELIVERY__ = true;
const privateAnchor = anchor(exactPrivatePath);
const privateClick = clickEvent(privateAnchor);
clickHandler(privateClick);
assert.equal(privateAnchor.href(), exactPrivatePath);
assert.deepEqual(privateClick.counts, { prevented: 0, stopped: 0 }, 'native click and browser tab behavior are preserved');

const modifiedAnchor = anchor(exactPrivatePath);
const modifiedClick = clickEvent(modifiedAnchor, { metaKey: true });
clickHandler(modifiedClick);
assert.equal(modifiedAnchor.href(), exactPrivatePath, 'capture router never consumes a modified click');
assert.deepEqual(modifiedClick.counts, { prevented: 0, stopped: 0 });

routerContext.__OB_EXPERT_DELIVERY__ = false;
const appAnchor = anchor(exactPrivatePath);
const appClick = clickEvent(appAnchor);
clickHandler(appClick);
assert.deepEqual(appClick.counts, { prevented: 1, stopped: 1 }, 'complete app still owns its SPA click');

assert.doesNotMatch(source, /ob-owner-edit-site-btn|function ensureOwnerButton\s*\(/, 'floating Edit site feature is removed at source');
assert.match(source, /id="expert-view-nav"[^>]*>[\s\S]*?id="expert-view-label">Expert view<[\s\S]*?Dashboard →<\/span><\/a>/, 'public owner navigation retains its Dashboard link');
assert.match(source, /expertLabel\.textContent=viewer\.own \? 'Your website preview' : 'Expert view'/, 'owner label remains Your website preview');
assert.match(source, /expertNav\.href=viewer\.dashboard/, 'owner Dashboard link uses the authenticated viewer route');

// Marketplace must be reachable from Settings Home, where the directory design
// intentionally hides its nested navigation. Reuse the native source ranges and
// VM/DOM fixture approach above; no browser, credentials or network are required.
const homeRange = elementRange(source, 'sblock-home');
const entryRange = elementRange(source, 'ob-settings-marketplace-preparation');
assert(entryRange.start > homeRange.start && entryRange.end < homeRange.end, 'marketplace action belongs to the visible Settings Home directory');
const entrySource = source.slice(entryRange.start, entryRange.end);
assert.match(entrySource, /^<button\b[^>]*type="button"/);
assert.match(entrySource, /aria-controls="sblock-marketplace-preparation"/);
assert.doesNotMatch(entrySource.slice(0, entrySource.indexOf('>') + 1), /\shidden(?:\s|=|>)|display\s*:\s*none|\stabindex="-1"/);
assert.match(entrySource, /<strong>Marketplace preparation<\/strong>/);
const entryHandler = entrySource.match(/\bonclick="([^"]+)"/)[1];
assert.equal(entryHandler, "return obPhase1OpenSetting('sblock-marketplace-preparation')");
const workspaceCss = fs.readFileSync(new URL('../assets/expert-workspace.css', import.meta.url), 'utf8');
assert.match(workspaceCss, /\.settings-sections:has\(#sblock-home[^\n]+>\.settings-nav\{display:none\}/, 'nested nav remains hidden on Settings Home; entry cannot rely on it being visible');

const nativeSettingSources = [
  range(source, '  var SETTINGS_TO_SEG = {', '  var ADMIN_PANELS = {'),
  range(source, 'function settingsNav(el, blockId) {', '// ══════════════════════════════════════════'),
  range(source, 'function dashboardUrl(panel, blockId){', '  function adminUrl(panel){'),
  range(source, '  root.obPhase1OpenSetting=function(blockId){', '  function guideFor(panel){'),
].join('\n');
const preparationSource = fs.readFileSync(new URL('../assets/marketplace-preparation.js', import.meta.url), 'utf8');
const featureKeys = JSON.parse(preparationSource.match(/var keys = (\[[^\n]+\]);/)[1].replaceAll("'", '"'));
function ownerSettingFixture({ support = false, current = true } = {}) {
  const owner = 'synthetic-settings-owner', calls = [], urls = [], nav = { classList: classList() };
  const home = { id: 'sblock-home', style: { display: 'block' }, scrollIntoView() {} };
  const destination = { id: 'sblock-marketplace-preparation', style: { display: 'none' }, scrollIntoView() {} };
  const controls = Object.fromEntries(['status', 'reload', 'save', 'summary'].map(name => [name, { textContent: '', disabled: false, dataset: { mp: name }, setAttribute() {}, addEventListener() {} }]));
  const host = { hidden: true, isConnected: true, innerHTML: '', attributes: {}, setAttribute(name, value) { this.attributes[name] = value; }, querySelector(selector) { return controls[selector.match(/data-mp="([^"]+)"/)?.[1]] || null; }, querySelectorAll() { return []; }, replaceChildren() { this.innerHTML = ''; } };
  const limits = { reader_seats: 1, human_concurrency: 1, media_concurrency: 1, chat_concurrency: 1 };
  const data = { version: 'marketplace-preparation.v5', expert_id: owner, revision: 1, readiness: { ready: true }, state: { catalog_version: 5, enabled: true, admin_features: {}, owner_features: {}, admin_limits: limits, owner_limits: limits }, catalog: {}, features: {}, effective_limits: limits };
  for (const key of featureKeys) { data.state.admin_features[key] = false; data.state.owner_features[key] = false; data.catalog[key] = { label: key, group: 'Test' }; data.features[key] = { ready: true, allowed: false, selected: false, effective: false }; }
  const context = {
    URL, Set, Object, Number, Error, Math, Array, Promise,
    applyingRoute: false, openingSetting: false, DASH_PANELS: { settings: 1 },
    clean: value => String(value || ''), enc: encodeURIComponent, dashboardSlug: () => 'synthetic-practice',
    findSettingsNav: block => block === destination.id ? nav : null, findDashboardNav: () => ({}),
    activeNavPanel: () => 'settings', synchronizeNavigationState() {}, mobileGuidanceClose() {}, byId: id => id === destination.id ? destination : null,
    writeUrl: value => urls.push(value), dbNav() {}, addEventListener() {},
    OWNLYBIZ_API_URL: 'https://synthetic.invalid', obSupportSessionActive: () => support,
    OB_CLIENT_CONTEXT: { capture: () => ({ role: 'expert', token: 'synthetic-token', principal: JSON.stringify([owner, 'expert', '']), signal: {} }), isCurrent: (_captured, options) => current && options.exactCredential === true, register() {} },
    fetch: async (url, options) => { calls.push({ url, options }); return { ok: true, json: async () => data }; },
    document: { querySelectorAll: selector => selector === '.settings-nav-item' ? [nav] : selector === '#settings-form-area .settings-block' ? [home, destination] : [], getElementById: id => id === 'ob-marketplace-preparation-owner' ? host : id === destination.id ? destination : null },
  };
  context.window = context; context.root = context;
  vm.createContext(context);
  vm.runInContext(nativeSettingSources, context);
  vm.runInContext(preparationSource, context);
  return { context, calls, urls, host, home, destination, controls, click: () => vm.runInContext('(function(){' + entryHandler + '})()', context) };
}
const ownerSettings = ownerSettingFixture();
assert.equal(ownerSettings.click(), true);
await new Promise(resolve => setImmediate(resolve));
assert.equal(ownerSettings.home.style.display, 'none');
assert.equal(ownerSettings.destination.style.display, 'block');
assert.deepEqual(ownerSettings.urls, ['/dash/synthetic-practice/settings/marketplace-preparation']);
assert.equal(ownerSettings.context.dashboardRoute('synthetic-practice', 'settings', 'marketplace-preparation').settings, 'sblock-marketplace-preparation', 'canonical route resolves the same native destination');
assert.equal(ownerSettings.calls.length, 1, 'visible native entry triggers one normal owner choices request');
assert.equal(ownerSettings.calls[0].url, 'https://synthetic.invalid/api/marketplace-access/me');
assert.equal(ownerSettings.calls[0].options.method, 'GET');
assert.equal(ownerSettings.calls[0].options.body, undefined);
assert.equal(ownerSettings.host.hidden, false);
assert.equal(ownerSettings.host.attributes['aria-busy'], 'false');
assert.match(ownerSettings.host.innerHTML, /Your marketplace/);
assert.equal(ownerSettings.controls.status.textContent, 'Saved choices loaded. Review each feature’s availability below.');
for (const guard of [{ support: true }, { current: false }]) {
  const denied = ownerSettingFixture(guard); denied.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(denied.calls.length, 0, 'normal entry preserves support and exact-credential guards');
}

console.log('expert public-shell private navigation and owner settings entry: PASS');
