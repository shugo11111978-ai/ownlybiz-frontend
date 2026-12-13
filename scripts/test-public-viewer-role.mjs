import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
function range(start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a);
  assert(a >= 0 && b > a, `source boundary ${start}`);
  return source.slice(a, b);
}
const auth = range('var _clientUser = null;', '\nfunction clientLogout()');
const nodes = new Map(['expert-view-nav', 'expert-view-label', 'client-nav-login-btn', 'client-nav-user', 'client-nav-dropdown', 'client-nav-name', 'client-nav-initial', 'client-account-email'].map(id => [id, {style:{}, textContent:''}]));
let credential = {token:'expert-token', role:'expert'}, storedUser = {id:'expert-1', role:'expert', slug:'my-practice'}, requests = 0;
const notices = [];
const context = {
  document:{getElementById:id => nodes.get(id) || null},
  sessionStorage:{getItem:() => JSON.stringify(storedUser)},
  localStorage:{getItem:() => null},
  _bflClientToken:null,
  _currentExpert:{user_id:'expert-1', slug:'my-practice'},
  OB_CLIENT_CONTEXT:{capture:() => ({...credential}), isCurrent:snapshot => snapshot.token === credential.token},
  fetch:async () => {requests++;return {ok:true,status:200,json:async () => ({user:{...storedUser}})};},
  toast:message => notices.push(message),
};
context.window=context;
vm.createContext(context);
vm.runInContext(auth, context);

context.checkClientAuth();
assert.equal(context.getClientToken(), null, 'expert credential is never returned as a client token');
assert.equal(requests, 0, 'expert viewer does not hydrate client profile or client menu');
assert.equal(nodes.get('client-nav-user').style.display, 'none');
assert.equal(nodes.get('client-nav-login-btn').style.display, 'none');
assert.equal(nodes.get('expert-view-label').textContent, 'Your website preview');
assert.equal(nodes.get('expert-view-nav').href, '/dash/my-practice/overview');
assert.equal(context.obRequireClientViewer(), false);
assert.match(notices.at(-1), /previewing your website/);
assert.equal(credential.token, 'expert-token', 'previewing does not sign out or replace expert identity');

context._currentExpert={user_id:'expert-2',slug:'other-practice'};
assert.equal(context.obPublicViewer().own, false, 'another expert website does not offer owner editing');
context.obRenderPublicViewer();
assert.equal(nodes.get('expert-view-label').textContent, 'Expert view');
assert.equal(nodes.get('expert-view-nav').href, '/dash/my-practice/overview');

credential={token:'client-token',role:'client'};
storedUser={id:'client-1',role:'client',name:'Client One',email:'client@example.test'};
context.checkClientAuth();
for(let i=0;i<8;i++) await Promise.resolve();
assert.equal(context.getClientToken(), 'client-token');
assert.equal(context.obRequireClientViewer(), true);
assert.equal(nodes.get('expert-view-nav').style.display, 'none');
assert.equal(nodes.get('client-nav-user').style.display, 'block');
assert.equal(nodes.get('client-nav-name').textContent, 'Client One');

credential={token:'',role:''};
storedUser={};
context.checkClientAuth();
assert.equal(context.obRequireClientViewer(), true, 'logged-out visitor can start normal client sign-in');
assert.equal(nodes.get('client-nav-login-btn').style.display, 'block');
assert.equal(nodes.get('client-nav-user').style.display, 'none');

const repaint = range('  function repaintCurrentExpert(slug){', '  function loadExpertOnce(slug){');
let applies = 0, metadata = 0;
context._currentExpert={slug:'other-practice',name:'Other Practice'};
context.__obPublicExpertPayloadAppliedSlug='other-practice';
context.cleanSlug=value => String(value || '');
context.obApplyPublicExpertPayload=() => {applies++;return true;};
context.obSyncPublicPageMetadata=() => {metadata++;};
context._markRouteReady=() => {};
vm.runInContext(repaint, context);
assert.equal(context.repaintCurrentExpert('other-practice'), true);
assert.equal(context.repaintCurrentExpert('other-practice'), true);
assert.equal(applies, 0, 'page navigation reuses the rendered website without resetting content');
assert.equal(metadata, 2, 'page metadata still follows every navigation');
assert.equal(context.repaintCurrentExpert('different-site'), false);

for(const [start,end] of [
  ['function openBookingOverlay(channelId) {','function closeBookingOverlay(e)'],
  ['function startLiveNow(channel) {','// handleExpertCTA'],
  ['window.openBookLaterModal = function() {','window.closeBookLaterModal'],
]) assert.match(range(start,end), /obRequireClientViewer/, 'native booking entry checks viewer before starting');
assert(!range('  function init(){\n    installSaveHandlers();','/* Legal pages + privacy/GDPR manager').includes('setTimeout(init'), 'public CTA boot is not retried after first render');
console.log('public viewer role and stable navigation: PASS');
