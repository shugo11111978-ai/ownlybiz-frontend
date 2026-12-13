import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const source = readFileSync(new URL('../assets/platform-tracking.js',import.meta.url),'utf8');
const CONSENT_KEY = 'ob_privacy_consent_v1';
const ATTRIBUTION_KEY = 'ob_tracking_attribution_v1';
const ANALYTICS_CLIENT_KEY = 'ob_tracking_analytics_client_id_v1';
const ANALYTICS_SESSION_KEY = 'ob_tracking_analytics_session_id_v1';
const ANALYTICS_SESSION_ACTIVITY_KEY = 'ob_tracking_analytics_session_activity_v1';
class Store {
  constructor(initial = {}) { this.values = new Map(Object.entries(initial)); }
  getItem(key) { return this.values.has(key) ? this.values.get(key) : null; }
  setItem(key, value) { this.values.set(String(key), String(value)); }
  removeItem(key) { this.values.delete(String(key)); }
  clear() { this.values.clear(); }
}

function response(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get() { return ''; } },
    async json() { return body; }
  };
}

function providers() {
  return {
    ga4: { enabled: true, status: 'connected', config: { measurement_id: 'G-TEST12345' }, mappings: { page_view: 'page_view', plan_selected: 'select_item' } },
    google_ads: { enabled: true, status: 'connected', config: { conversion_id: 'AW-123456789', plan_custom_variable_tag: 'selected_plan', interval_custom_variable_tag: 'billing_interval' }, mappings: { page_view: { label: 'PAGEVIEW' }, plan_selected: { label: 'PLANSELECT' } } },
    meta: { enabled: true, status: 'connected', config: { pixel_id: '123456789012345' }, mappings: {
      page_view: 'PageView', view_pricing: 'ViewContent', primary_cta_clicked: 'PrimaryCTAClicked',
      signup_started: 'SignupStarted', plan_selected: 'PlanSelected', lead_generated: 'Lead',
      signup_completed: 'CompleteRegistration', email_verified: 'EmailVerified',
      checkout_started: 'InitiateCheckout', purchase: 'Purchase', subscription_renewed: 'SubscriptionRenewed',
      subscription_cancelled: 'SubscriptionCancelled', refund_issued: 'Refund', website_published: 'WebsitePublished'
    } },
    gtm: { enabled: true, status: 'connected', config: { container_id: 'GTM-TEST123' } },
    tiktok: { enabled: true, status: 'connected', config: { pixel_code: 'TIKTOK123' }, mappings: { page_view: 'PageView', plan_selected: 'ViewContent' } },
    linkedin: { enabled: true, status: 'connected', config: { partner_id: '123456' }, mappings: { page_view: '987654' } },
    custom_webhook: { enabled: true, status: 'connected', config: {} }
  };
}

function createHarness({ path = '/pricing', search = '?gclid=GCLID_123&fbclid=FBCLID_456&utm_source=google&utm_medium=cpc&utm_campaign=summer_launch&reset_token=never-store-me', consent = null, mode = 'managed', authToken = '', activeView = 1, configPolicy = 'tracking-consent-2026-07', consentDelays = [], consentResults = [], policy = null, locationAvailable = true, regionalDelay = 0, regionalRejected = false, gpc = false, host = 'ownlybiz.com', tiktokScriptDelay = 0 } = {}) {
  const origin = 'https://' + host;
  const requests = [];
  const scriptRequests = [];
  const elementsById = new Map();
  const localStorage = new Store(consent ? { [CONSENT_KEY]: JSON.stringify(consent) } : {});
  const sessionStorage = new Store();
  if(authToken) sessionStorage.setItem('ob_t', authToken);
  const documentListeners = {};
  const windowListeners = {};
  let cookieValue = '_fbp=fb.1.1700000000.123456789';
  let currentActiveView = Number(activeView) || 1;
  let consentOpenCount = 0;
  let consentRequestCount = 0;
  let consentRequestsInFlight = 0;
  let maxConsentRequestsInFlight = 0;

  const config = {
    success: true,
      tracking: {
        environment: 'production',
        enabled: true,
        browser_mode: mode,
        schema_version: '2026-07-12.v1',
      policy_version: configPolicy,
      providers: providers()
    }
  };

  async function fetchMock(url, init = {}) {
    const record = { url: String(url), init: { ...init } };
    requests.push(record);
    const pathname = new URL(String(url), origin).pathname;
    if(pathname === '/api/tracking-location') return response(locationAvailable ? {location_token:'signed-test-token'} : {},locationAvailable ? 200 : 503);
    if(pathname === '/api/tracking/policy') return response({success:true,decision:policy || {mode:'opt_in',revision:'revision-1',rule:'worldwide',country:'DE',state:'',location_verified:true,regional_defaults:{analytics:false,marketing:false},expires_at:Math.floor(Date.now()/1000)+1800}});
    if(pathname === '/api/tracking/config') return response(config);
    if(pathname === '/api/tracking/consent') {
      const body = JSON.parse(init.body || '{}');
      const sequence = ++consentRequestCount;
      if(body.permission_basis === 'regional') {
        if(regionalDelay) await new Promise(resolve => setTimeout(resolve,regionalDelay));
        return response({success:true,accepted:!regionalRejected,receipt:{receipt_id:'region-receipt',permission_basis:'regional',policy_revision:policy.revision,policy_version:'tracking-consent-2026-07',updated_at:new Date().toISOString(),necessary:true,analytics:policy.regional_defaults.analytics,marketing:policy.regional_defaults.marketing && !gpc,expires_at:policy.expires_at}});
      }
      consentRequestsInFlight += 1;
      maxConsentRequestsInFlight = Math.max(maxConsentRequestsInFlight, consentRequestsInFlight);
      const delay = Number(consentDelays[sequence - 1] || 0);
      if(delay > 0) await new Promise(resolve => setTimeout(resolve, delay));
      consentRequestsInFlight -= 1;
      const configuredResult = consentResults[sequence - 1];
      return response(configuredResult || { success: true, receipt: { receipt_id: `receipt-${sequence}-${body.consent_id}` }, policy_version: body.policy_version });
    }
    if(pathname === '/api/tracking/event') return response({ success: true, accepted: true });
    return response({ success: true, url: 'https://checkout.test/session' });
  }

  const location = {
    hostname: host,
    origin,
    pathname: path,
    search,
    hash: '#sentinel-fragment',
    href: origin + path + search + '#sentinel-fragment'
  };
  const document = {
    documentElement: { getAttribute() { return null; } },
    readyState: 'complete',
    title: 'Ownlybiz',
    referrer: 'https://search.example/results?verify_token=secret#private',
    head: {
      appendChild(node) {
        if(node.id) elementsById.set(node.id, node);
        if(node.src) scriptRequests.push(node.src);
        setTimeout(() => node.onload && node.onload(), /tiktok/.test(node.src || '') ? tiktokScriptDelay : 0);
        return node;
      }
    },
    createElement(tag) { return { tagName: String(tag).toUpperCase(), id: '', src: '', async: false, setAttribute(name, value) { this[name] = value; } }; },
    getElementById(id) { return elementsById.get(id) || null; },
    querySelector(selector) {
      return String(selector || '').includes(`#view-${currentActiveView}.active`) ? { id: `view-${currentActiveView}` } : null;
    },
    querySelectorAll() { return []; },
    addEventListener(type, fn) { (documentListeners[type] ||= []).push(fn); },
    dispatchEvent(event) { (documentListeners[event.type] || []).forEach(fn => fn(event)); }
  };
  Object.defineProperty(document, 'cookie', {
    get() { return cookieValue; },
    set(value) {
      const name = String(value).split('=')[0];
      if(/Max-Age=0/i.test(value)) cookieValue = cookieValue.split(';').filter(part => part.trim().split('=')[0] !== name).join(';');
      else cookieValue = value;
    }
  });

  const history = {
    pushState() {},
    replaceState() {}
  };
  const window = {
    window: null,
    document,
    location,
    history,
    localStorage,
    sessionStorage,
    fetch: fetchMock,
    crypto: { randomUUID },
    dataLayer: [],
    navigator:{globalPrivacyControl:gpc},
    setTimeout: (fn,ms) => { const timer = setTimeout(fn,ms); timer.unref?.(); return timer; },
    clearTimeout,
    URL,
    URLSearchParams,
    console,
    addEventListener(type, fn) { (windowListeners[type] ||= []).push(fn); },
    dispatchEvent(event) { (windowListeners[event.type] || []).forEach(fn => fn(event)); },
    CustomEvent: class CustomEvent { constructor(type, options = {}) { this.type = type; this.detail = options.detail; } },
    OWNLYBIZ_IS_STAGING: true,
    OWNLYBIZ_API_URL: 'https://victorious-wisdom-production-a6b0.up.railway.app',
    obPlatformRouteRoots: { 'index.html': 1, pricing: 1, signup: 1, admin: 1, dash: 1, blog: 1, experts: 1, contact: 1, features: 1, how: 1 },
    switchView(n) { currentActiveView = Number(n) || currentActiveView; },
    obOpenConsentManager() { consentOpenCount += 1; }
  };
  window.window = window;
  const context = vm.createContext({
    window,
    document,
    location,
    history,
    localStorage,
    sessionStorage,
    fetch: fetchMock,
    crypto: window.crypto,
    CustomEvent: window.CustomEvent,
    URL,
    URLSearchParams,
    setTimeout: (fn,ms) => { const timer = setTimeout(fn,ms); timer.unref?.(); return timer; },
    clearTimeout,
    console,
    Date,
    Math,
    JSON,
    Object,
    Array,
    String,
    Number,
    Boolean,
    RegExp,
    Promise,
    Error,
    encodeURIComponent,
    decodeURIComponent
  });
  vm.runInContext(source, context, { filename: 'platform-tracking.js' });

  return {
    window, document, localStorage, sessionStorage, requests, scriptRequests, config, location,
    get consentOpenCount() { return consentOpenCount; },
    get maxConsentRequestsInFlight() { return maxConsentRequestsInFlight; }
  };
}

const wait = (ms = 35) => new Promise(resolve => setTimeout(resolve, ms));
const requestBodies = (harness, suffix) => harness.requests.filter(item => new URL(item.url,"https://ownlybiz.com").pathname.endsWith(suffix)).map(item => JSON.parse(item.init.body || '{}'));

const optOut = (extra={}) => ({mode:'opt_out',revision:'revision-1',rule:'us_default',country:'US',state:'TX',location_verified:true,regional_defaults:{analytics:true,marketing:true},expires_at:Math.floor(Date.now()/1000)+1800,...extra});
const explicit = (analytics,marketing) => ({necessary:true,analytics,marketing,updated_at:'2026-10-09T10:00:00.000Z',policy_version:'tracking-consent-2026-07',consent_id:'visitor-1'});
const scripts = h => h.scriptRequests.join(' ');
async function settle(h,ms=60){ await wait(ms); await h.window.OBPlatformTracking.refreshConsentPolicy(); await wait(25); }

// Fresh opt-in visitors do not send tags, events, or a regional receipt.
{
  const h=createHarness(); await settle(h);
  assert.equal(h.scriptRequests.length,0);
  assert.equal(requestBodies(h,'/api/tracking/event').length,0);
  assert.equal(requestBodies(h,'/api/tracking/consent').length,0);
  assert.equal(h.window.OBPlatformTracking.getConsentPolicy().mode,'opt_in');
  assert.equal(JSON.parse(h.localStorage.getItem(CONSENT_KEY)).updated_at,undefined);
}
// A verified opt-out policy starts tracking only after a matching server receipt.
{
  const h=createHarness({policy:optOut(),regionalDelay:80});
  await wait(25); assert.equal(h.scriptRequests.length,0);
  await wait(110);
  assert.match(scripts(h),/googletagmanager/); assert.match(scripts(h),/facebook/);
  const ctx=h.window.OBPlatformTracking.context();
  assert.equal(h.window.OBPlatformTracking._state.regionalConsent.permission_basis,'regional'); assert.equal(ctx.consent_receipt_id,'region-receipt');
  const saved=JSON.parse(h.localStorage.getItem(CONSENT_KEY));
  assert.equal(saved.updated_at,undefined); assert.equal(saved.analytics,undefined); assert.equal(saved.marketing,undefined);
  await h.window.fetch('https://ownlybiz-backend-production.up.railway.app/api/auth/signup',{method:'POST',body:JSON.stringify({role:'expert'})});
  const signup=requestBodies(h,'/api/auth/signup').at(-1);
  assert.equal(signup.tracking_context.consent_receipt_id,'region-receipt');
  assert(!('permission_basis' in signup.tracking_context),'permission basis is derived from authoritative receipt');
}
// An existing refusal wins, including when location/policy would allow defaults.
{
  const h=createHarness({consent:explicit(false,false),policy:optOut()}); await settle(h);
  assert.equal(h.scriptRequests.length,0);
  assert(requestBodies(h,'/api/tracking/consent').every(body=>body.permission_basis==='explicit'));
  assert.equal(JSON.parse(h.localStorage.getItem(CONSENT_KEY)).marketing,false);
}
// Refusal while a default receipt is in flight cannot activate tracking.
{
  const h=createHarness({policy:optOut(),regionalDelay:80}); await wait(20);
  const denied=explicit(false,false); denied.updated_at=new Date().toISOString();
  h.localStorage.setItem(CONSENT_KEY,JSON.stringify(denied));
  h.window.dispatchEvent(new h.window.CustomEvent('ob:privacy-consent-changed',{detail:denied}));
  await wait(120); assert.equal(h.scriptRequests.length,0); assert.equal(h.window.OBPlatformTracking._state.regionalConsent,null);
}
// Invalid/expired geo, denied receipt, and unavailable service all fail closed.
for(const config of [
  {policy:optOut({location_verified:false})},
  {policy:optOut({expires_at:Math.floor(Date.now()/1000)-1})},
  {policy:optOut(),locationAvailable:false},
  {policy:optOut(),regionalRejected:true}
]) {
  const h=createHarness(config); await settle(h);
  assert.equal(h.scriptRequests.length,0); assert.equal(requestBodies(h,'/api/tracking/event').length,0);
}
// Regional GPC still permits analytics but never marketing tags or attribution.
{
  const h=createHarness({policy:optOut(),gpc:true}); await settle(h);
  assert.match(scripts(h),/googletagmanager/); assert.doesNotMatch(scripts(h),/facebook|tiktok|linkedin/);
  assert.equal(h.localStorage.getItem(ATTRIBUTION_KEY),null);
  assert.equal(h.window.OBPlatformTracking.context().global_privacy_control,true);
}
// GPC refreshes an earlier explicit receipt with denial authority; disappearing GPC cannot regrant it.
{
  const consent=explicit(true,true); consent.consent_receipt_id='old-granted-receipt';
  const h=createHarness({consent,gpc:true}); await settle(h);
  const bodies=requestBodies(h,'/api/tracking/consent');
  assert(bodies.some(body=>body.permission_basis==='explicit' && body.global_privacy_control===true && body.marketing===false));
  assert.doesNotMatch(scripts(h),/facebook|tiktok|linkedin/);
  const saved=JSON.parse(h.localStorage.getItem(CONSENT_KEY));
  assert.equal(saved.marketing,true,'original selection retained separately');
  assert.equal(saved.marketing_denied_by_gpc,true);
  h.window.navigator.globalPrivacyControl=false;
  h.window.OBPlatformTracking.consentChanged(); await wait(20);
  assert.equal(h.window.OBPlatformTracking.context().global_privacy_control,true);
  assert.doesNotMatch(scripts(h),/facebook|tiktok|linkedin/);
}
// Explicit approval still works if the optional geolocation service is down.
{
  const h=createHarness({consent:explicit(true,true),locationAvailable:false}); await settle(h);
  assert.match(scripts(h),/googletagmanager/); assert.match(scripts(h),/facebook/);
}
// Expert domains, expert slug paths and authenticated dashboards do not request regional policy.
for(const config of [{host:'expert.example',path:'/'},{path:'/expert-name'},{path:'/dash',authToken:'test-token',activeView:3}]) {
  const h=createHarness(config); await wait(50);
  assert.equal(h.requests.filter(r=>r.url.includes('tracking-location')||r.url.includes('/tracking/policy')).length,0);
  assert.equal(h.window.OBPlatformTracking.getConsentPolicy(),null);
}
// Regional permission expiry is enforced synchronously before every event/context access.
{
  const h=createHarness({policy:optOut()}); await settle(h);
  const count=requestBodies(h,'/api/tracking/event').length;
  h.window.OBPlatformTracking._state.regionalConsent.expires_at=Math.floor(Date.now()/1000)-1;
  await h.window.OBPlatformTracking.track('page_view',{page_type:'pricing'});
  assert.equal(requestBodies(h,'/api/tracking/event').length,count);
  assert.equal(h.window.OBPlatformTracking.context().consent_receipt_id,'');
}
// Admin policy controls expose regional selections and individual US states.
{
  const h=createHarness({path:'/admin',authToken:'test-token',activeView:7}); await wait(20);
  const api=h.window.OBPlatformTracking;
  const html=api._regionalPolicyControls();
  assert.equal((html.match(/data-consent-us-state=/g)||[]).length,56);
  for(const territory of ['AS','GU','MP','PR','VI']) assert(html.includes('data-consent-us-state="'+territory+'"'));
  assert.match(html,/District of Columbia/); assert.match(html,/EU \/ EEA/); assert.match(html,/United Kingdom/);
  assert.match(html,/does not determine which laws apply/);
  assert(!html.match(/data-consent-us-state="[A-Z]+" checked/));
  assert(!html.includes('<option value="DE">')); assert(!html.includes('<option value="US">'));
  assert(html.includes('<option value="IL">'));
}

// Saving controls validates the whole policy and preserves deliberate values.
{
  const h=createHarness({path:'/admin',authToken:'test-token',activeView:7}); await wait(20);
  const elements={
    'ob-consent-policy-mode':{value:'regional'},'ob-consent-worldwide-mode':{value:'opt_in'},
    'ob-consent-us-mode':{value:'opt_out'},'ob-consent-other-mode':{value:'opt_in'},
    'ob-consent-eea-mode':{value:'opt_in'},'ob-consent-uk-mode':{value:'opt_out'}
  };
  let country='IL'; let selected='opt_out';
  elements['ob-admin-tracking-root']={querySelectorAll(selector){
    if(selector==='[data-consent-us-state]') return ['CA','TX'].map(code=>({checked:code==='CA',getAttribute:()=>code}));
    if(selector==='[data-consent-country]') return [{getAttribute:()=>country,querySelector:()=>({value:selected})}];
    return [];
  }};
  h.document.getElementById=id=>elements[id]||null;
  const result=h.window.OBPlatformTracking._collectRegionalPolicy();
  assert.equal(result.us_default,'opt_out'); assert.equal(result.eu_eea,'opt_in'); assert.equal(result.uk,'opt_out');
  assert.deepEqual(Array.from(result.us_opt_in_states),['CA']); assert.equal(result.country_overrides.IL,'opt_out');
  country='DE'; assert.throws(()=>h.window.OBPlatformTracking._collectRegionalPolicy(),/country override/);
  country='IL'; selected='allow_anything'; assert.throws(()=>h.window.OBPlatformTracking._collectRegionalPolicy(),/country override/);
}

// A late-loading provider must not undo a refusal made after regional activation.
{
  const h=createHarness({policy:optOut(),tiktokScriptDelay:100}); await wait(25);
  assert(h.scriptRequests.some(url=>/tiktok/.test(url)));
  const grantsBeforeRefusal=h.window.ttq.filter(command=>command[0]==='grantConsent').length;
  const denied=explicit(false,false); denied.updated_at=new Date().toISOString();
  h.localStorage.setItem(CONSENT_KEY,JSON.stringify(denied));
  h.window.dispatchEvent(new h.window.CustomEvent('ob:privacy-consent-changed',{detail:denied}));
  await wait(125);
  assert.equal(h.window.ttq.filter(command=>command[0]==='grantConsent').length,grantsBeforeRefusal);
  assert(h.window.ttq.some(command=>command[0]==='revokeConsent'));
}

// Marketing-only regional defaults stop on a client-side transition into the dashboard.
{
  const h=createHarness({policy:optOut()}); await settle(h);
  assert.equal(h.window.OBPlatformTracking.context().consent_receipt_id,'region-receipt');
  h.location.pathname='/dash'; h.location.href='https://ownlybiz.com/dash';
  h.window.history.pushState({},'', '/dash'); await wait(20);
  assert.equal(h.window.OBPlatformTracking.context().consent_receipt_id,'');
  assert.equal(h.window.OBPlatformTracking.getConsentPolicy(),null);
  const consentUpdates=h.window.dataLayer.filter(command=>command[0]==='consent' && command[1]==='update');
  assert.equal(consentUpdates.at(-1)[2].ad_storage,'denied');
  assert.equal(consentUpdates.at(-1)[2].analytics_storage,'denied');
}
console.log('Regional consent runtime tests passed (permission lifecycle, GPC, signup handoff, isolation, admin controls).');
