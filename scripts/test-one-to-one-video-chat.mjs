import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const chat = readFileSync(new URL('../assets/one-to-one-video-chat.js', import.meta.url), 'utf8');
const files = readFileSync(new URL('../assets/session-conversation.js', import.meta.url), 'utf8');
function block(start, end) { const i = html.indexOf(start), j = html.indexOf(end, i); assert(i >= 0 && j > i); return html.slice(i, j); }
const outbox = html.match(/<script id="ownlybiz-chat-outbox-v2">([\s\S]*?)<\/script>/)[1];
const expertRuntime = html.match(/<script id="ownlybiz-expert-live-runtime-20260817">([\s\S]*?)<\/script>/)[1];
const transcript = block('  function clientMessageTime(message){', '  window._obShowNoActiveExpertLiveSession =');
const delivery = block('\tfunction applyPanelMessageDelivery(row, status, error){', '  function prepareExpertMessagePanel(');

class Element {
  constructor(tag = 'div') { this.tagName = tag.toUpperCase(); this.id = ''; this.children = []; this.parentNode = null; this.attrs = {}; this.style = {}; this.dataset = {}; this.listeners = {}; this.value = ''; this.textContent = ''; this.disabled = false; this.hidden = false; this.isConnected = true; this.clientHeight = 300; this.scrollTop = 0; }
  get scrollHeight() { return this.children.length * 100; }
  setAttribute(key, value) { this.attrs[key] = String(value); }
  getAttribute(key) { return this.attrs[key] ?? null; }
  appendChild(row) { return this.insertBefore(row, null); }
  insertBefore(row, before) { if (row === before) return row; row.remove(); const index = before ? this.children.indexOf(before) : -1; this.children.splice(index < 0 ? this.children.length : index, 0, row); row.parentNode = this; return row; }
  removeChild(row) { this.children.splice(this.children.indexOf(row), 1); row.parentNode = null; }
  remove() { this.parentNode?.removeChild(this); }
  replaceChildren() { this.children.forEach(row => row.parentNode = null); this.children = []; }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  event(type, props = {}) { const event = {preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; }, ...props}; (this.listeners[type] || []).forEach(fn => fn(event)); return event; }
  focus() { this.focused = true; }
  querySelector(selector) {
    const key = selector === '[data-ob-video-action="chat"]' ? 'data-ob-video-action' : selector.slice(1, -1);
    return this.children.find(row => row.getAttribute(key) != null) || this.children.map(row => row.querySelector(selector)).find(Boolean) || null;
  }
}
function storage() { const data = new Map(); return {getItem: key => data.get(key) || null, setItem: (key, value) => data.set(key, String(value)), removeItem: key => data.delete(key)}; }
function deferred() { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return {promise, resolve, reject}; }
const settle = async () => { for (let i = 0; i < 4; i++) await new Promise(resolve => setImmediate(resolve)); };
function harness(role = 'client', channel = 'video', marketplace = false) {
  let userId = role + '-a', generation = 1, credential;
  const elements = new Map(), events = [], calls = [], adapters = [];
  const host = new Element(); host.id = role === 'client' ? (channel === 'voice' ? 'screen-B3' : 'screen-VID') : 'expert-rtc-area';
  const panel = new Element(); panel.setAttribute('data-ob-video-chat-panel', ''); host.appendChild(panel);
  const button = new Element('button'); button.setAttribute('data-ob-video-action', 'chat'); host.appendChild(button); elements.set(host.id, host);
  for (const id of ['paid-chat-messages', 'expert-chat-messages']) { const el = new Element(); el.id = id; elements.set(id, el); }
  const sessionStorage = storage(), localStorage = storage();
  const state = {sid: 'video-a', channel, role};
  const r = {console, Map, Set, WeakSet, Object, String, Number, Math, Date, Array, Promise, URL, atob, AbortController,
    document: {readyState: 'loading', hidden: false, addEventListener() {}, getElementById: id => elements.get(id) || null, createElement: tag => new Element(tag)},
    __OB_TEST_HOOKS__: {}, sessionStorage, localStorage, navigator: {onLine: true}, location: {pathname: '/call'},
    setTimeout() { return 1; }, clearTimeout() {}, setInterval() {}, addEventListener() {}, dispatchEvent: event => events.push(event), CustomEvent: class { constructor(type, props) { this.type = type; this.detail = props.detail; } },
    fetch(url, options) { const response = deferred(); calls.push({url, options, ...response}); return response.promise; },
    OWNLYBIZ_API_URL: 'https://test.invalid', tok: () => credential, myId: () => userId, clientTokenCurrent: token => token === credential,
    OB_CLIENT_CONTEXT: {capture: () => ({token: credential, principal: JSON.stringify([userId, role, '']), role, identityGeneration: generation, credentialGeneration: generation}), isCurrent: context => context.token === credential && context.identityGeneration === generation, register: (name, adapter) => adapters.push(adapter)},
    OB_RTC: {getSid: () => state.sid, getChannel: () => state.channel, getRole: () => state.role},
    _obActiveSessId: 'video-a', _sessId: 'video-a', _obClientSessionSnapshot: {id: 'video-a', channel, status: 'active', started_at: 1, marketplace_expert_id: marketplace ? 'reader-a' : null},
    durablePanelMessageKey: message => String(message.client_message_id || message.id || message.message_id || ''),
    scheduleDedupe() {}, activeExpertSessionId: () => 'other-chat', prepareExpertMessagePanel() {}, toast() {},
  };
  function identity(nextId = userId) {
    userId = nextId; generation++;
    credential = 'header.' + Buffer.from(JSON.stringify({id: userId, role})).toString('base64url') + '.sig-' + generation;
    sessionStorage.setItem('ob_t', credential); sessionStorage.setItem('ob_u', JSON.stringify({id: userId, role}));
  }
  identity(); r.window = r; vm.createContext(r);
  r._obAppendMsg = (id, content) => { const row = new Element(); row.textContent = content; elements.get(id).appendChild(row); };
  vm.runInContext(delivery + transcript, r);
  if (role === 'expert') {
    vm.runInContext(expertRuntime, r);
    r._obExpertRealtime = r.OBExpertLiveRuntimeFactory.create({getIdentity: () => ({token: credential, accountId: userId, role}), wsUrl: 'wss://test.invalid', WebSocket: class { constructor() { this.readyState = 0; } close() {} send() {} }});
    r._obExpertRealtime.mergeSnapshot('video-a', {id: 'video-a', channel: 'video', status: 'active', started_at: 1}, []);
    r._obExpertRealtime.setRtcSession('video-a'); r._obExpertRealtime.focusRoom('other-chat');
  }
  vm.runInContext(outbox, r);
  // Exercise the real sendWithRetry, independent of index integration timing.
  r.OB_CHAT_OUTBOX ||= {send: r.__OB_TEST_HOOKS__.chatOutbox.sendWithRetry};
  if (marketplace) vm.runInContext(files, r);
  vm.runInContext(chat, r); r.OB_VIDEO_CHAT.refresh();
  const view = r.__OB_TEST_HOOKS__.videoChat.mount(host), sequences = new Map();
  function incoming(id, content = 'Incoming message', sid = 'video-a', sender = 'other-person') {
    if (!sequences.has(sid + id)) sequences.set(sid + id, 10 + sequences.size);
    const message = {type: 'message', id, content, sender_id: sender, session_id: sid, room_sequence: sequences.get(sid + id), sent_at: 1790800000};
    if (role === 'expert') r._obExpertRealtime.ingest(message); else r.obMergeClientChatMessages([message], sid, credential);
    r.OB_VIDEO_CHAT.refresh(); return message;
  }
  return {r, state, host, panel, button, view, events, calls, elements, identity, adapters, incoming, sender: () => userId, credential: () => credential};
}
function respond(call, status = 200, data = {}) { call.resolve({ok: status >= 200 && status < 300, status, json: async () => data}); }

for (const role of ['client', 'expert']) {
  test(role + ': real native outbox targets RTC session and incoming/ACK replay converges', async () => {
    const h = harness(role); assert(h.r.OB_VIDEO_CHAT.open(h.host));
    h.view.input.value = '<img src=x onerror=alert(1)> a message';
    assert.equal(h.r.__OB_TEST_HOOKS__.videoChat.send(h.view), true);
    assert.equal(h.calls.length, 1); assert.match(h.calls[0].url, /\/api\/sessions\/video-a\/message$/);
    const payload = JSON.parse(h.calls[0].options.body); assert.match(payload.client_message_id, /^ob-msg-/);
    assert.equal(h.view.input.value, ''); assert.equal(h.view.log.children.length, 1); assert.equal(h.view.log.children[0].bubble.textContent, payload.content);
    h.incoming(payload.client_message_id, payload.content, 'video-a', h.sender());
    respond(h.calls[0], 200, {id: payload.client_message_id, room_sequence: 11}); await settle(); h.r.OB_VIDEO_CHAT.refresh();
    assert.equal(h.view.log.children.length, 1); assert.equal(h.view.log.children[0].delivery.textContent, 'Sent');
    h.incoming('other-chat-message', 'Private other session', 'other-chat'); assert.equal(h.view.log.children.length, 1);
    h.incoming('next', 'Other participant'); assert.equal(h.view.log.children.length, 2);
    h.incoming('next', 'Other participant'); assert.equal(h.view.log.children.length, 2);
    if (role === 'expert') assert.equal(h.r._obExpertRealtime.focusedRoomId, 'other-chat', 'chat never steals the workspace focus');
  });
  test(role + ': failed native delivery is visible; draft survives queue failure', async () => {
    const h = harness(role); h.r.OB_VIDEO_CHAT.open(h.host); h.view.input.value = 'Message'; h.r.__OB_TEST_HOOKS__.videoChat.send(h.view);
    respond(h.calls[0], 403, {error: 'not participant'}); await settle(); h.r.OB_VIDEO_CHAT.refresh();
    assert.equal(h.view.log.children[0].delivery.textContent, 'Not sent');
    h.r.OB_CHAT_OUTBOX = {send: () => false}; h.view.input.value = 'Keep this draft';
    assert.equal(h.r.__OB_TEST_HOOKS__.videoChat.send(h.view), false); assert.equal(h.view.input.value, 'Keep this draft'); assert.match(h.view.status.textContent, /not queued/);
  });
  test(role + ': stale draft cannot send into another call; late response cannot repopulate it', async () => {
    const h = harness(role); h.r.OB_VIDEO_CHAT.open(h.host); h.view.input.value = 'In flight'; h.r.__OB_TEST_HOOKS__.videoChat.send(h.view);
    h.view.input.value = 'Unsent old draft'; h.state.sid = 'video-b';
    if (role === 'client') { h.r._obActiveSessId = 'video-b'; h.r._sessId = 'video-b'; h.r._obClientSessionSnapshot = {id: 'video-b', channel: 'video', status: 'active', started_at: 1}; }
    else { h.r._obExpertRealtime.mergeSnapshot('video-b', {id: 'video-b', channel: 'video', status: 'active', started_at: 1}, []); h.r._obExpertRealtime.setRtcSession('video-b'); }
    assert.equal(h.r.__OB_TEST_HOOKS__.videoChat.send(h.view), false); assert.equal(h.calls.length, 1); assert.equal(h.view.input.value, '');
    respond(h.calls[0], 200, {id: JSON.parse(h.calls[0].options.body).client_message_id, room_sequence: 20}); await settle();
    h.r.OB_VIDEO_CHAT.open(h.host); assert.equal(h.view.log.children.length, 0);
    h.view.input.value = 'New session'; assert(h.r.__OB_TEST_HOOKS__.videoChat.send(h.view)); assert.match(h.calls[1].url, /video-b\/message$/);
  });
  test(role + ': credential and account changes scrub messages and reject existing draft', async () => {
    const h = harness(role); h.r.OB_VIDEO_CHAT.open(h.host); h.incoming('private'); h.view.input.value = 'Private draft';
    h.identity(); assert.equal(h.r.__OB_TEST_HOOKS__.videoChat.send(h.view), false); assert.equal(h.calls.length, 0); assert.equal(h.view.log.children.length, 0); assert.equal(h.view.input.value, '');
    h.identity(role + '-b'); h.adapters.forEach(adapter => adapter.teardown?.()); assert.equal(h.panel.hidden, true); assert.equal(h.button.getAttribute('aria-expanded'), 'false');
  });
  test(role + ': response from an old account cannot restore private text after reset', async () => {
    const h = harness(role); h.r.OB_VIDEO_CHAT.open(h.host); h.view.input.value = 'Old account text'; h.r.__OB_TEST_HOOKS__.videoChat.send(h.view);
    h.identity(role + '-b'); h.adapters.forEach(adapter => adapter.teardown?.());
    respond(h.calls[0], 200, {id: JSON.parse(h.calls[0].options.body).client_message_id, room_sequence: 31}); await settle(); h.r.OB_VIDEO_CHAT.refresh();
    assert.equal(h.view.log.children.length, 0); assert.equal(h.view.input.value, ''); assert.equal(h.panel.hidden, true);
  });
  test(role + ': offline send and retry use the same native message identity', async () => {
    const h = harness(role); h.r.OB_VIDEO_CHAT.open(h.host); h.r.navigator.onLine = false; h.view.input.value = 'Queued offline';
    assert(h.r.__OB_TEST_HOOKS__.videoChat.send(h.view)); assert.equal(h.calls.length, 0); assert.equal(h.view.log.children.length, 1);
    const queued = h.r.__OB_TEST_HOOKS__.chatOutbox.read(); assert.equal(queued.length, 1);
    h.r.navigator.onLine = true; const flush = h.r.__OB_TEST_HOOKS__.chatOutbox.flush();
    assert.equal(JSON.parse(h.calls[0].options.body).client_message_id, queued[0].id);
    respond(h.calls[0], 200, {id: queued[0].id, room_sequence: 32}); await flush; h.r.OB_VIDEO_CHAT.refresh();
    assert.equal(h.view.log.children.length, 1); assert.equal(h.view.log.children[0].delivery.textContent, 'Sent'); assert.equal(h.r.__OB_TEST_HOOKS__.chatOutbox.read().length, 0);
  });
  test(role + ': IME and Shift+Enter retain the draft; Enter queues exactly once', () => {
    const h = harness(role); h.r.OB_VIDEO_CHAT.open(h.host); h.view.input.value = 'こんにちは';
    h.view.input.event('compositionstart'); h.view.input.event('keydown', {key: 'Enter', isComposing: true}); h.view.input.event('keydown', {key: 'Enter', keyCode: 229});
    assert.equal(h.calls.length, 0); h.view.input.event('compositionend');
    const shift = h.view.input.event('keydown', {key: 'Enter', shiftKey: true}); assert.equal(shift.prevented, undefined); assert.equal(h.calls.length, 0);
    const enter = h.view.input.event('keydown', {key: 'Enter'}); assert.equal(enter.prevented, true); assert.equal(h.calls.length, 1);
    h.view.input.event('keydown', {key: 'Enter'}); assert.equal(h.calls.length, 1, 'cleared draft prevents duplicate send');
  });
  test(role + ': unread messages count once and opening marks them viewed', () => {
    const h = harness(role); h.incoming('first'); assert.equal(h.button.getAttribute('data-ob-unread'), '1');
    h.incoming('first'); assert.equal(h.button.getAttribute('data-ob-unread'), '1');
    h.r.OB_VIDEO_CHAT.open(h.host); assert.equal(h.button.getAttribute('data-ob-unread'), '0');
    h.r.OB_VIDEO_CHAT.close(h.host); h.incoming('second'); assert.equal(h.events.at(-1).detail.unread, 1);
    h.r.OB_VIDEO_CHAT.open(h.host); assert.equal(h.events.at(-1).detail.open, true); assert.equal(h.events.at(-1).detail.unread, 0);
    h.view.input.event('keydown', {key: 'Escape'}); // Panel keyboard behavior is independently bound.
    h.panel.event('keydown', {key: 'Escape'}); assert.equal(h.panel.hidden, true); assert.equal(h.button.focused, true);
  });
  test(role + ': inactive, not-started, non-video, mini and mismatched RTC role cannot send', () => {
    const h = harness(role); const session = role === 'expert' ? h.r._obExpertRealtime.roomsById['video-a'].session : h.r._obClientSessionSnapshot;
    session.started_at = null; h.r.OB_VIDEO_CHAT.open(h.host); h.view.input.value = 'Wait'; assert.equal(h.r.__OB_TEST_HOOKS__.videoChat.send(h.view), false);
    session.started_at = 1; h.r.OB_VIDEO_CHAT.refresh(); session.status = 'ended'; assert.equal(h.r.__OB_TEST_HOOKS__.videoChat.send(h.view), false);
    session.status = 'active'; h.state.channel = 'voice'; assert.equal(h.r.OB_VIDEO_CHAT.open(h.host), false);
    h.state.channel = 'video'; h.state.role = 'other'; assert.equal(h.r.OB_VIDEO_CHAT.open(h.host), false);
    h.state.role = role; h.r.obIsMiniSuiteRoute = () => true; assert.equal(h.r.OB_VIDEO_CHAT.open(h.host), false); assert.equal(h.calls.length, 0);
  });
  test(role + ': overlong messages stay in the composer without a server call', () => {
    const h = harness(role); h.r.OB_VIDEO_CHAT.open(h.host); h.view.input.value = 'x'.repeat(4001);
    assert.equal(h.r.__OB_TEST_HOOKS__.videoChat.send(h.view), false); assert.equal(h.calls.length, 0); assert.equal(h.view.input.value.length, 4001); assert.match(h.view.status.textContent, /4,000/);
  });
}
test('expert file drawer follows active RTC room while text attachments keep workspace focus', () => {
  const h = harness('expert'); vm.runInContext(files, h.r);
  const hooks = h.r.__OB_TEST_HOOKS__.sessionConversation;
  h.r._obExpertRealtime.mergeSnapshot('other-chat', {id: 'other-chat', channel: 'chat', status: 'active'}, []);
  const owner = h.r.OB_CLIENT_CONTEXT.capture();
  assert.equal(hooks.active(owner).sid, 'other-chat'); assert.equal(hooks.active(owner, true).sid, 'video-a');
  h.r._obExpertRealtime.setRtcSession(''); assert.equal(hooks.active(owner, true), null, 'ended RTC cannot inherit another selected chat');
});
test('changing text-chat focus keeps the active video upload; ending the last live view aborts it', () => {
  const h = harness('expert'); vm.runInContext(files, h.r); const hooks = h.r.__OB_TEST_HOOKS__.sessionConversation;
  let aborted = 0, revoked = 0; h.r.URL = {revokeObjectURL() { revoked++; }};
  const video = {key: 'video', draft: {preview: 'blob:synthetic', xhr: {abort() { aborted++; }}}}, chat = {key: 'chat', draft: null};
  hooks.stores.set('video', video); hooks.stores.set('chat', chat);
  const textView = {store: video}, videoView = {store: video}; hooks.views.push(textView, videoView);
  hooks.discardUnprojectedDrafts(); assert(video.draft);
  textView.store = chat; hooks.discardUnprojectedDrafts(); assert(video.draft, 'video view retains its upload when text focus changes'); assert.equal(aborted, 0);
  hooks.views.push({store: video, readonly: true}); videoView.store = null; hooks.discardUnprojectedDrafts();
  assert.equal(video.draft, null); assert.equal(aborted, 1, 'readonly history cannot keep an abandoned live upload running'); assert.equal(revoked, 1);
  hooks.discardUnprojectedDrafts(); assert.equal(aborted, 1, 'cleanup is idempotent');
});
test('chat view has no alternate network, socket, persistence or billing authority', () => {
  assert.doesNotMatch(chat, /\bfetch\(|new WebSocket|sessionStorage|localStorage|rtc_connected|clientEndSession|expertEndSession/);
});


for (const channel of ['voice', 'video']) {
  test('Marketplace client ' + channel + ' chat follows reader permissions across socket and fetch', async () => {
    const h = harness('client', channel, true);
    const chat = h.r.OB_VIDEO_CHAT;
    assert.equal(chat.open(h.host), false);
    assert.equal(h.button.hidden, true);
    assert.equal(h.calls.length, 1);
    assert.match(h.calls[0].url, /video-a\/permissions$/);
    h.r.OBSessionConversation.handleEvent({type: 'session_permissions', session_id: 'other', side_chat_enabled: true, revision: 2});
    assert.equal(chat.open(h.host), false);
    h.r.OBSessionConversation.handleEvent({type: 'session_permissions', session_id: 'video-a', side_chat_enabled: true, revision: 2});
    assert.equal(chat.open(h.host), true);
    h.incoming('from-reader', 'Your appointment time is confirmed');
    assert.equal(h.view.log.children[0].bubble.textContent, 'Your appointment time is confirmed');
    h.view.input.value = 'Thanks';
    assert.equal(h.r.__OB_TEST_HOOKS__.videoChat.send(h.view), true);
    assert.match(h.calls[1].url, /video-a\/message$/);
    h.view.input.value = 'Unsent';
    h.r.OBSessionConversation.handleEvent({type: 'session_permissions', session_id: 'video-a', side_chat_enabled: false, revision: 3});
    assert.equal(h.panel.hidden, true);
    assert.equal(h.button.hidden, true);
    assert.equal(h.r.__OB_TEST_HOOKS__.videoChat.send(h.view), false);
    respond(h.calls[0], 200, {side_chat_enabled: true, revision: 1});
    await settle();
    assert.equal(chat.open(h.host), false);
    h.r.OBSessionConversation.handleEvent({type: 'session_permissions', session_id: 'video-a', side_chat_enabled: true, revision: 4});
    assert.equal(h.button.hidden, false);
    assert.equal(chat.open(h.host), true);
    assert.equal(h.view.input.value, '');
    assert.equal(h.view.log.children[0].bubble.textContent, 'Your appointment time is confirmed');
  });
}
test('ordinary voice call does not acquire Marketplace permissions or open a side chat', () => {
  const h = harness('client', 'voice');
  assert.equal(h.r.OB_VIDEO_CHAT.open(h.host), false);
  assert.equal(h.calls.length, 0);
});
