import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
function range(start, end) {
  const a = html.indexOf(start), b = html.indexOf(end, a);
  assert(a >= 0 && b > a, start);
  return html.slice(a, b);
}
const lifecycle = range('var obPublicRenderLifecycle = { generation:0, current:null };', 'function obPublicLoaderApiBase()');
const gate = range('<script id="ownlybiz-expert-funnel-high-risk-20260610">', '</script>').replace(/^<script[^>]*>/, '');
const forwardAdmin = range('// Guard loadExpertWebsite: skip if admin panel active', '// Safety net: always reveal body');
const forwardSlug = range('  var _origLEWStaging = window.loadExpertWebsite;', '  window.submitContactForm = function(){');
const flush = async () => { for (let i = 0; i < 40; i++) await Promise.resolve(); };
function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return {promise, resolve, reject}; }
function profile(slug = 'alpha', label = 'original', paused = false) {
  return {slug, name:'Fixture ' + label, user_id:'fixture-' + slug, rate_chat:3.5, rate_voice:3.5, rate_video:3.5,
    chat_enabled:1, voice_enabled:1, video_enabled:1, packages:[], reviews:[], service_pause:{blocked:paused}};
}

function harness(options = {}) {
  const timers = [], listeners = {}, observers = [], renders = [], calls = [], requests = [], registrations = [];
  let principal = 'public', identity = 0, delegate = null, fetchDelegate = null, mode = 'fresh';
  const profiles = {alpha:profile(), beta:profile('beta')};
  const classList = {toggle(){}, add(){}, remove(){}, contains(){ return true; }};
  const view = {id:'view-4', dataset:{}, classList, innerHTML:'', querySelectorAll(){ return []; }, querySelector(){ return null; }};
  const document = {
    readyState:'complete', body:options.noBody ? null : {}, documentElement:{classList}, title:'Fixture',
    getElementById(id){ return id === 'view-4' ? view : null; },
    querySelector(selector){ return selector === '#view-4.active' ? view : null; },
    querySelectorAll(selector){ return selector === '.view' ? [view] : []; },
    addEventListener(name, callback){ (listeners[name] ||= []).push(callback); },
    dispatchEvent(event){ if(event.type === 'ownlybiz:expert-profile-rendered') renders.push({slug:window._currentExpert.slug, name:window._currentExpert.name, principal}); },
  };
  const location = {hostname:'localhost', pathname:'/alpha/book', search:''};
  const window = {
    location, document, URLSearchParams, Promise, console,
    CustomEvent:class { constructor(type, options){ this.type = type; this.detail = options?.detail; } },
    setTimeout(callback, delay){ timers.push({callback, delay}); return timers.length; }, clearTimeout(){},
    MutationObserver:class { constructor(callback){ this.callback = callback; } observe(target, config){ observers.push({target, config}); } },
    obIsPlatformRouteRoot:slug => ['admin','dash','pricing','terms','privacy'].includes(slug),
    OB_CLIENT_CONTEXT:{principal:() => principal, identityGeneration:() => identity, credentialGeneration:() => identity,
      register(name, hooks){ registrations.push({name, hooks}); }},
    OB_RATE_POLICY:{ownerRate:(expert, channel) => expert['rate_' + channel] || 0, hasStartableMinuteChannel:expert => Number(expert.rate_chat) > 0},
    _markRouteReady(){}, _markRouteLoading(){}, obRenderPublicBookUnavailable(){ return true; },
    showExpertPage(){ calls.push('show'); }, handleExpertCTA(){ calls.push('cta'); }, installDashboardV3(){ calls.push('dashboard'); },
    fetch:async url => {
      requests.push(String(url));
      if(fetchDelegate) return fetchDelegate(String(url));
      const slug = String(url).split('/').pop();
      if(String(url).includes('/public-status/')) return {ok:true, json:async () => ({public_available:!options.blocked, code:options.blocked ? 'site_unpublished' : 'public'})};
      return {ok:true, json:async () => ({expert:profiles[slug]})};
    },
  };
  window.window = window;
  const apply = expert => expert;
  const loader = slug => {
    calls.push('load:' + slug + ':' + principal);
    if(delegate) return delegate(slug);
    if(mode === 'dedup') return Promise.resolve(window._currentExpert);
    return Promise.resolve().then(() => window.obApplyPublicExpertPayload(profiles[slug], slug, {}));
  };
  if(!options.noLoad) window.loadExpertWebsite = loader;
  if(!options.noApply) window._applyExpertWebsite = apply;
  if(options.noDashboard) delete window.installDashboardV3;
  vm.runInNewContext(lifecycle + '\n' + gate, window, {timeout:1000, filename:'public-startup-source.js'});
  const boots = () => timers.filter(t => t.callback.name === 'boot');
  return {window, document, location, view, profiles, renders, calls, requests, observers, timers,
    async boot(index = 0){ const timer = boots()[index]; assert(timer); timer.callback(); await flush(); },
    async allBoots(){ for(const timer of boots()) { timer.callback(); await flush(); } },
    setPrincipal(value){ principal = value; identity++; for(const row of registrations) { row.hooks.teardown?.(); row.hooks.changed?.(); } },
    setDelegate(value){ delegate = value; }, setFetch(value){ fetchDelegate = value; }, setMode(value){ mode = value; },
    installMissing(){ window.loadExpertWebsite ||= loader; window._applyExpertWebsite ||= apply; window.installDashboardV3 ||= () => calls.push('late-dashboard'); },
  };
}

let cases = 0;
{
  const h = harness(); await flush(); await h.allBoots();
  assert.equal(h.calls.filter(x => x.startsWith('load:')).length, 1, 'five boots perform one authoritative startup load');
  assert.equal(h.observers.length, 1, 'one body observer');
  assert.equal(h.timers.filter(t => t.callback.name === 'syncPracticeCommandCard').length, 5, 'one set of repair timers');
  const count = h.renders.length;
  h.location.pathname = '/alpha/services'; h.window.showExpertPage('services');
  h.location.pathname = '/alpha/book'; h.window.showExpertPage('book');
  h.setMode('dedup'); const reused = await h.window.loadExpertWebsite('alpha');
  assert.equal(reused, h.window._currentExpert, 'coalesced/recent loader result reaches caller');
  assert.equal(h.renders.length, count, 'same-slug navigation and accepted cached reload do not repaint');
  h.setMode('fresh'); h.profiles.alpha = profile('alpha', 'fresh');
  await h.window.loadExpertWebsite('alpha');
  assert.equal(h.renders.length, count + 1); assert.equal(h.window._currentExpert.name, 'Fixture fresh');
  cases++;
}
{
  const h = harness({noLoad:true, noApply:true, noDashboard:true, noBody:true}); await flush();
  assert.equal(h.requests.length, 0); assert.equal(h.observers.length, 0);
  h.installMissing(); h.document.body = {}; await h.boot(); await h.allBoots();
  assert.equal(h.calls.filter(x => x.startsWith('load:')).length, 1);
  assert.equal(h.observers.length, 1); h.window.installDashboardV3();
  assert(h.calls.includes('late-dashboard')); assert(h.timers.some(t => t.delay === 80));
  cases++;
}
{
  const h = harness(); const wait = deferred();
  h.setDelegate(() => wait.promise); await flush(); await h.allBoots();
  assert.equal(h.calls.filter(x => x.startsWith('load:')).length, 1, 'pending startup coalesces all boot retries');
  const expert = h.window.obApplyPublicExpertPayload(h.profiles.alpha, 'alpha', {});
  wait.resolve(expert); await flush(); await h.boot();
  assert.equal(h.calls.filter(x => x.startsWith('load:')).length, 1);
  cases++;
}
for(const failedResult of ['reject', 'undefined']) {
  const h = harness(); let attempt = 0;
  h.setDelegate(slug => { if(++attempt === 1) return failedResult === 'reject' ? Promise.reject(Error('fixture failure')) : undefined;
    return Promise.resolve(h.window.obApplyPublicExpertPayload(h.profiles[slug], slug, {})); });
  await flush(); assert.equal(attempt, 1); await h.boot(); assert.equal(attempt, 2, 'failed load does not mark startup complete');
  await h.allBoots(); assert.equal(attempt, 2); cases++;
}
{
  const h = harness(); await flush(); h.location.pathname = '/beta/book'; await h.boot();
  assert.equal(h.window._currentExpert.slug, 'beta');
  h.profiles.beta = profile('beta', 'paused', true); await h.window.loadExpertWebsite('beta');
  assert.equal(h.view.dataset.obBookingBlocked, '1');
  const calls = h.calls.filter(x => x === 'cta').length; h.window.handleExpertCTA();
  assert.equal(h.calls.filter(x => x === 'cta').length, calls, 'paused expert cannot start checkout');
  h.profiles.beta = profile('beta', 'resumed', false); await h.window.loadExpertWebsite('beta');
  assert.equal(h.view.dataset.obBookingBlocked, undefined); h.window.handleExpertCTA();
  assert.equal(h.calls.filter(x => x === 'cta').length, calls + 1, 'fresh unpaused payload restores original CTA');
  cases++;
}
{
  const h = harness({blocked:true}); await flush(); await h.allBoots();
  assert.equal(h.renders.length, 0); assert.equal(h.calls.filter(x => x.startsWith('load:')).length, 0);
  assert(h.view.innerHTML.includes('not available yet')); cases++;
}
{
  const h = harness(); const status = deferred();
  h.setFetch(async url => url.includes('/public-status/') ? status.promise : {ok:true, json:async () => ({expert:h.profiles.alpha})});
  await flush(); h.setPrincipal('client-fixture'); await h.boot();
  status.resolve({ok:true, json:async () => ({public_available:true})}); await flush();
  assert.deepEqual(h.calls.filter(x => x.startsWith('load:')), ['load:alpha:client-fixture'], 'old-principal verification cannot invoke a late loader');
  h.setPrincipal('public'); await h.boot();
  assert.deepEqual(h.calls.filter(x => x.startsWith('load:')), ['load:alpha:client-fixture','load:alpha:public']);
  assert(h.renders.every(row => row.principal === 'client-fixture' || row.principal === 'public'));
  cases++;
}
{
  const h = harness(); const first = deferred(); let loads = 0;
  h.setDelegate(slug => ++loads === 1 ? first.promise : Promise.resolve(h.window.obApplyPublicExpertPayload(h.profiles[slug], slug, {})));
  await flush(); h.setPrincipal('client-new'); await h.boot();
  assert.equal(loads, 2); first.resolve(null); await flush(); await h.allBoots();
  assert.equal(loads, 2, 'stale completion cannot reset the new principal startup'); cases++;
}
{
  const h = harness(); const first = deferred(); let loads = 0;
  h.setDelegate(slug => ++loads === 1 ? first.promise : Promise.resolve(h.window.obApplyPublicExpertPayload(h.profiles[slug], slug, {})));
  await flush(); h.location.pathname = '/pricing'; first.resolve(null); await flush();
  h.location.pathname = '/alpha/book'; await h.boot();
  assert.equal(loads, 2, 'leaving while pending and returning cannot leave startup stuck'); cases++;
}
{
  const wait = deferred(), value = {accepted:true};
  const window = {loadExpertWebsite:() => wait.promise, document:{getElementById:() => null},
    resolveExpertSlug:() => 'alpha', routeReady(){}}; window.window = window;
  vm.runInNewContext(forwardAdmin + '\n' + forwardSlug, window, {timeout:1000});
  const result = window.loadExpertWebsite('alpha'); assert.equal(result, wait.promise);
  wait.resolve(value); assert.equal(await result, value, 'both legacy wrappers forward exact asynchronous result'); cases++;
}
console.log(JSON.stringify({status:'PASS', cases, networkCalls:0, scope:'Startup retry, pending/coalesced completion, late wrappers, observer/timer counts, route and principal fences, fresh pause/resume and promise forwarding'}));
