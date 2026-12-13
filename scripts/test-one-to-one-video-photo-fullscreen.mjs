import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source = readFileSync(new URL('../assets/session-conversation.js', import.meta.url), 'utf8');

function harness(role = 'expert', fullscreen = true) {
  let valid = true;
  const listeners = {}, actions = [], fetches = [];
  const doc = {readyState: 'loading', addEventListener(type, fn) { listeners[type] = fn; }, activeElement: null};
  class Element {
    constructor(tag) { this.tagName = tag.toUpperCase(); this.children = []; this.parentNode = null; this.inert = false; this.hidden = false; this.attrs = {}; this.style = {}; this.events = {}; }
    get isConnected() { return this === doc.body || !!this.parentNode?.isConnected; }
    appendChild(node) { if (node.parentNode) node.remove(); this.children.push(node); node.parentNode = this; return node; }
    remove() { if (this.parentNode) this.parentNode.children.splice(this.parentNode.children.indexOf(this), 1); this.parentNode = null; if (this.contains(doc.activeElement)) doc.activeElement = doc.body; }
    setAttribute(key, value) { this.attrs[key] = String(value); }
    getAttribute(key) { return this.attrs[key] || null; }
    removeAttribute(key) { delete this.attrs[key]; }
    addEventListener(type, fn) { this.events[type] = fn; }
    contains(node) { return this === node || this.children.some(child => child.contains(node)); }
    focus() { doc.activeElement = this; }
    getClientRects() { return this.isConnected && !this.hidden ? [{}] : []; }
  }
  doc.createElement = tag => new Element(tag); doc.body = new Element('body');
  const page = doc.body.appendChild(new Element('main')), unrelated = doc.body.appendChild(new Element('aside')), script = doc.body.appendChild(new Element('script'));
  const host = page.appendChild(new Element('section')); host.id = role === 'expert' ? 'expert-rtc-area' : 'screen-VID';
  const controls = host.appendChild(new Element('div')), preInert = host.appendChild(new Element('div')); preInert.inert = true;
  const tile = controls.appendChild(new Element('button')); tile.focus(); doc.fullscreenElement = fullscreen ? host : null;
  const owner = {principal: role + '-a', token: 'synthetic-token', role, identityGeneration: 1, credentialGeneration: 1};
  const root = {window: null, document: doc, __OB_TEST_HOOKS__: {}, Map, Set, WeakSet, Date, Math, Number, String, Object, Array, Promise, AbortController, URL, console,
    innerWidth: 1280, innerHeight: 720, OWNLYBIZ_API_URL: 'https://test.invalid', location: {href: 'https://test.invalid/session'},
    history: {state: {route: 'call'}, pushState(state) { actions.push('history-push'); this.state = state; }, back() { actions.push('history-back'); }, replaceState(state) { this.state = state; }},
    getComputedStyle: () => ({display: 'block'}), setTimeout() { return 1; }, clearTimeout() {},
    OB_CLIENT_CONTEXT: {capture: () => owner, isCurrent: context => valid && context === owner},
    fetch(url, options) { actions.push('private-fetch'); let resolve; const promise = new Promise(done => resolve = done); fetches.push({url, options, resolve}); return promise; }
  }; root.window = root; vm.runInNewContext(source, root);
  const hooks = root.__OB_TEST_HOOKS__.sessionConversation;
  const file = {id: 'photo-a', mime: 'image/png', name: 'Private fixture photo', expires_at: Math.floor(Date.now() / 1000) + 3600, content_path: '/api/sessions/video-a/attachments/photo-a/content'};
  const store = {key: 'owner|video-a', owner, sid: 'video-a', attachments: [file]}; hooks.stores.set(store.key, store);
  const view = {store, key: store.key, host, media: true};
  function open() { hooks.openPhoto(view, store, file, tile); return hooks.photoViewer; }
  return {root, doc, page, host, controls, preInert, unrelated, script, tile, store, view, file, hooks, actions, fetches, open, invalidate() { valid = false; }};
}
for (const role of ['expert', 'client']) {
  test(role + ': fullscreen photo stays in top-layer host without making its ancestors inert', () => {
    const h = harness(role), viewer = h.open();
    assert.equal(viewer.overlay.parentNode, h.host); assert.equal(h.host.inert, false); assert.equal(h.page.inert, false); assert.equal(h.unrelated.inert, false);
    assert.equal(h.controls.inert, true); assert.equal(h.preInert.inert, true); assert.equal(viewer.overlay.inert, false); assert.equal(h.doc.activeElement, viewer.close);
    assert.deepEqual(h.actions, ['history-push', 'private-fetch'], 'private photo history stays synchronous before its fetch');
    assert.equal(h.fetches.length, 1); assert.match(h.fetches[0].url, /\/sessions\/video-a\/attachments\/photo-a\/content$/);
    h.hooks.closePhoto(true); assert.equal(viewer.overlay.isConnected, false); assert.equal(h.controls.inert, false); assert.equal(h.preInert.inert, true); assert.equal(h.doc.activeElement, h.tile);
    assert.equal(h.actions.filter(action => action === 'history-back').length, 1);
  });
  test(role + ': exiting fullscreen rehomes open photo and restores both backgrounds correctly', () => {
    const h = harness(role), viewer = h.open(); h.doc.fullscreenElement = null; h.hooks.photoFullscreenChanged();
    assert.equal(viewer.overlay.parentNode, h.doc.body); assert.equal(h.controls.inert, false); assert.equal(h.preInert.inert, true);
    assert.equal(h.page.inert, true); assert.equal(h.unrelated.inert, true); assert.equal(h.script.inert, false); assert.equal(h.doc.activeElement, viewer.close);
    h.hooks.closePhoto(true); assert.equal(h.page.inert, false); assert.equal(h.unrelated.inert, false); assert.equal(h.preInert.inert, true); assert.equal(h.doc.activeElement, h.tile);
    assert.equal(h.actions.filter(action => action === 'history-push').length, 1, 'fullscreen transitions do not add navigation entries');
  });
  test(role + ': account/session invalidation during fullscreen transition closes private photo', () => {
    const h = harness(role), viewer = h.open(); h.invalidate(); h.doc.fullscreenElement = null; h.hooks.photoFullscreenChanged();
    assert.equal(h.hooks.photoViewer, null); assert.equal(viewer.overlay.isConnected, false); assert.equal(h.controls.inert, false); assert.equal(h.unrelated.inert, false);
  });
}
test('ordinary body photo keeps existing inert/restore behavior and modal keyboard ownership', () => {
  const h = harness('client', false); h.unrelated.inert = true; const viewer = h.open();
  assert.equal(viewer.overlay.parentNode, h.doc.body); assert.equal(h.page.inert, true); assert.equal(h.unrelated.inert, true); assert.equal(h.script.inert, false);
  const event = {key: 'Tab', preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; }};
  viewer.overlay.events.keydown(event); assert.equal(event.prevented, true); assert.equal(event.stopped, true); assert.equal(h.doc.activeElement, viewer.close);
  h.hooks.closePhoto(true); assert.equal(h.page.inert, false); assert.equal(h.unrelated.inert, true); assert.equal(h.doc.activeElement, h.tile);
});
