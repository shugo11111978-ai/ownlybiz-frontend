import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const asset = readFileSync(new URL('../assets/one-to-one-video.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
function section(source, start, end) {
  const from = source.indexOf(start), to = source.indexOf(end, from + start.length);
  assert(from >= 0 && to > from, 'native section is present');
  return source.slice(from, to);
}
const createCaption = section(asset, '    room.selfLabel=', '    room.exit=');
const decoratePlaceholders = section(html, "    var vidPlaceholder = document.getElementById('vid-placeholder');", "\t    document.querySelectorAll('#view-5 .voice-avatar')");
const sync = section(asset, '  function sync(){', '  function schedule(){');

class Element {
  constructor(tag = 'div', className = '') { this.tagName = tag.toUpperCase(); this.className = className; this.attributes = {}; this.dataset = {}; this.children = []; this.hidden = false; this.disabled = false; this.textContent = ''; this.style = {}; }
  get classList() {
    const node = this;
    return {
      contains(value) { return node.className.split(/\s+/).includes(value); },
      add(...values) { node.className = [...new Set(node.className.split(/\s+/).filter(Boolean).concat(values))].join(' '); },
      remove(...values) { node.className = node.className.split(/\s+/).filter(value => !values.includes(value)).join(' '); },
      toggle(value, force) { const next = force === undefined ? !this.contains(value) : !!force; if (next) this.add(value); else this.remove(value); return next; }
    };
  }
  appendChild(node) { this.children.push(node); node.parentNode = this; return node; }
  setAttribute(key, value) { this.attributes[key] = String(value); }
  getAttribute(key) { return this.attributes[key] ?? null; }
  querySelectorAll() { return []; }
}
function harness() {
  const stage = new Element('div', 'video-remote'), placeholder = stage.appendChild(new Element('span')); placeholder.id = 'vid-placeholder';
  const legacy = stage.appendChild(new Element('span')); legacy.textContent = 'Legacy expert placeholder';
  const room = {stage};
  const doc = {
    fullscreenElement: null,
    getElementById: id => id === placeholder.id ? placeholder : null,
    querySelectorAll(selector) {
      // Native decoration targets direct span children of the public video stage.
      // Match its tag and :not exclusions rather than hardcoding the caption's result.
      assert.match(selector, /^#view-5 \.video-remote > /);
      const tag = selector.match(/>\s*([a-z]+)/)[1].toUpperCase();
      const excluded = [...selector.matchAll(/:not\(([#.])([\w-]+)\)/g)];
      return stage.children.filter(node => node.tagName === tag && !excluded.some(([, kind, value]) => kind === '#' ? node.id === value : node.classList.contains(value)));
    }
  };
  const context = {
    room, doc, document: doc, rooms: [room], scheduled: false, expanded: null,
    el(tag, className, text) { const node = new Element(tag, className); if (text != null) node.textContent = text; return node; },
    initials: () => 'LP',
    setAttrIfChanged(node, key, value) { if (node.getAttribute(key) !== value) node.setAttribute(key, value); },
    setTextIfChanged(node, text) { if (node.textContent !== text) node.textContent = text; }
  };
  vm.createContext(context); vm.runInContext(createCaption, context);
  return {context, room, stage, placeholder, legacy, decorate: () => vm.runInContext(decoratePlaceholders, context)};
}

test('client self caption survives native expert-avatar decoration without covering the camera preview', () => {
  const h = harness();
  for (let i = 0; i < 20; i++) h.decorate();
  assert.equal(h.room.selfLabel.textContent, 'You');
  assert.equal(h.room.selfLabel.classList.contains('ob-video-placeholder'), false);
  assert.equal(h.room.selfLabel.getAttribute('data-ob-line-icon'), null, 'expert initials never belong to the local caption');
  assert.equal(h.room.selfLabel.parentNode, h.stage);
  assert.equal(h.placeholder.getAttribute('data-ob-line-icon'), 'LP', 'real remote placeholder still receives the expert identity');
  assert.equal(h.legacy.classList.contains('ob-video-placeholder'), true, 'legacy preview decoration remains intact');
});

test('native room synchronization keeps the local camera label and clears ended video controls', () => {
  const h = harness(), room = h.room;
  Object.assign(room, {host: new Element('section', 'ob-video-active'), toolbar: new Element(), role: 'client', sid: 'video-a', deviceSequence: 0, pending: false});
  for (const key of ['settings', 'more', 'self', 'layout', 'share', 'chat', 'banner', 'microphone', 'camera', 'fullscreen', 'supportNote', 'feedback']) room[key] = new Element();
  room.host.classList.add('ob-video-grid', 'ob-video-hide-self');
  const state = {active: true, sid: 'video-a', role: 'client', channel: 'video', supported: true, ready: true, canShareScreen: true, canSelectDevices: true, cameraEnabled: false};
  Object.assign(h.context, {
    state: () => state,
    owned: (room, value) => value.active && value.role === room.role && value.channel === 'video' && !!value.sid,
    setText: (node, value) => { node.textContent = value; },
    label: (node, value) => { node.setAttribute('aria-label', value); },
    closeSettings: room => { room.settings.hidden = true; },
    tell: (room, value) => { room.feedback.textContent = value; },
    fitPanels() {},
  });
  vm.runInContext(sync, h.context); h.context.sync(); h.decorate();
  assert.equal(room.selfLabel.textContent, 'You · camera off');
  state.cameraEnabled = true; h.context.sync(); h.decorate();
  assert.equal(room.selfLabel.textContent, 'You');
  state.active = false; state.sid = ''; h.context.sync();
  assert.equal(room.host.classList.contains('ob-video-active'), false);
  assert.equal(room.host.classList.contains('ob-video-grid'), false);
  assert.equal(room.host.classList.contains('ob-video-hide-self'), false);
  assert.equal(room.settings.hidden, true);
  assert.equal(room.banner.hidden, true);
  assert.equal(room.chat.disabled, true);
  assert.equal(room.share.disabled, true);
  assert.equal(room.microphone.disabled, true);
  assert.equal(room.camera.disabled, true);
  assert.equal(room.sid, '');
});
