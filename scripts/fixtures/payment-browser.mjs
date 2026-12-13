import vm from 'node:vm';

class FakeClassList {
  constructor() { this.values = new Set(); }
  add(...values) { values.forEach((value) => this.values.add(value)); }
  remove(...values) { values.forEach((value) => this.values.delete(value)); }
  contains(value) { return this.values.has(value); }
  toggle(value, force) {
    const next = force === undefined ? !this.values.has(value) : !!force;
    if (next) this.values.add(value); else this.values.delete(value);
    return next;
  }
}

class FakeStyle {
  setProperty(name, value) { this[name] = value; }
}

class FakeText {
  constructor(text) { this.nodeType = 3; this.textContent = String(text); this.parentNode = null; }
  get nodeValue() { return this.textContent; }
  set nodeValue(value) { this.textContent = String(value ?? ''); }
}

class FakeElement {
  constructor(tagName = 'div') {
    this.nodeType = 1;
    this.tagName = String(tagName).toUpperCase();
    this.children = [];
    this.parentNode = null;
    this.style = new FakeStyle();
    this.dataset = {};
    this.attributes = {};
    this.classList = new FakeClassList();
    this.listeners = {};
    this.hidden = false;
    this.disabled = false;
    this._text = '';
    this.focusCount = 0;
  }
  set id(value) { this.attributes.id = String(value); }
  get id() { return this.attributes.id || ''; }
  set className(value) {
    this.attributes.class = String(value);
    this.classList = new FakeClassList();
    String(value).split(/\s+/).filter(Boolean).forEach((part) => this.classList.add(part));
  }
  get className() { return this.attributes.class || ''; }
  set textContent(value) { this._text = String(value ?? ''); this.children = []; }
  get textContent() { return this.children.length ? this.children.map((child) => child.textContent).join('') : this._text; }
  get childNodes() { return this.children; }
  appendChild(child) { child.parentNode = this; this.children.push(child); return child; }
  append(...children) { children.forEach((child) => this.appendChild(typeof child === 'string' ? new FakeText(child) : child)); }
  replaceChildren(...children) { this.children.forEach((child) => { child.parentNode = null; }); this.children = []; this._text = ''; this.append(...children); }
  insertBefore(child, before) {
    child.parentNode = this;
    const index = before ? this.children.indexOf(before) : -1;
    if (index >= 0) this.children.splice(index, 0, child); else this.children.push(child);
    return child;
  }
  remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter((child) => child !== this); this.parentNode = null; }
  setAttribute(name, value) { this.attributes[name] = String(value); if (name === 'id') this.id = value; }
  getAttribute(name) { return this.attributes[name] ?? null; }
  removeAttribute(name) { delete this.attributes[name]; }
  addEventListener(name, handler) { this.listeners[name] = handler; }
  click() { if (this.listeners.click) return this.listeners.click({ target: this }); }
  focus() { this.focusCount += 1; }
  get firstElementChild() { return this.children.find((child) => child.nodeType === 1) || null; }
  get lastElementChild() { return [...this.children].reverse().find((child) => child.nodeType === 1) || null; }
  _matches(selector) {
    if (selector.startsWith('#')) return this.id === selector.slice(1);
    if (selector.startsWith('.')) return this.classList.contains(selector.slice(1));
    return this.tagName.toLowerCase() === selector.toLowerCase();
  }
  querySelector(selector) {
    for (const child of this.children) {
      if (child.nodeType !== 1) continue;
      if (child._matches(selector)) return child;
      const nested = child.querySelector(selector);
      if (nested) return nested;
    }
    return null;
  }
  closest(selector) {
    let current = this;
    while (current) { if (current._matches && current._matches(selector)) return current; current = current.parentNode; }
    return null;
  }
}

function storage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key) => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
    values,
  };
}

function createHarness({
  sources, search = '', session = {}, fetchImpl, beforeControllerSources = [],
  policyConfig = { client_payments: {
    session_authorization_amount_cents: 500,
    session_authorization_currency: 'usd',
    session_authorization_policy_revision: 'policy-default-500-v1',
  } },
} = {}) {
  const body = new FakeElement('body');
  const documentElement = new FakeElement('html');
  documentElement.appendChild(body);
  const eventHandlers = {};
  const document = {
    body,
    documentElement,
    readyState: 'complete',
    createElement: (tag) => new FakeElement(tag),
    createTextNode: (text) => new FakeText(text),
    getElementById(id) { return body.id === id ? body : body.querySelector(`#${id}`); },
    querySelector(selector) { return body.querySelector(selector); },
    querySelectorAll() { return []; },
    addEventListener(name, handler) { eventHandlers[`document:${name}`] = handler; },
  };
  let nextTimer = 1;
  const timers = new Map();
  const intervals = new Map();
  const sandbox = {
    __OB_TEST_HOOKS__: true,
    document,
    obClientBookingId(){return new URLSearchParams(this.location.search).get('booking')||'';},
    location: { search, pathname: '/', hostname: 'staging.example', origin: 'https://staging.example', href: `https://staging.example/${search}` },
    sessionStorage: storage(session),
    localStorage: storage(),
    URLSearchParams,
    URL,
    Headers,
    Request,
    Response,
    atob,
    Uint8Array,
    crypto: { getRandomValues(array) { for (let i = 0; i < array.length; i += 1) array[i] = (i * 29 + 7) & 255; return array; } },
    fetch: fetchImpl || (async () => { throw new Error('offline'); }),
    setTimeout(handler) { const id = nextTimer++; timers.set(id, handler); return id; },
    clearTimeout(id) { timers.delete(id); },
    setInterval(handler) { const id = nextTimer++; intervals.set(id, handler); return id; },
    clearInterval(id) { intervals.delete(id); },
    getComputedStyle: () => ({ display: 'block' }),
    alert() {},
    AbortController,
    CustomEvent: class CustomEvent { constructor(type, options = {}) { this.type = type; this.detail = options.detail; } },
    console,
  };
  sandbox.window = sandbox;
  sandbox.window.location = sandbox.location;
  sandbox.window.crypto = sandbox.crypto;
  sandbox.window.addEventListener = (name, handler) => { eventHandlers[`window:${name}`] = handler; };
  sandbox.window.dispatchEvent = (event) => { const handler = eventHandlers[`window:${event.type}`]; if (handler) handler(event); return true; };
  sandbox.obResolveAuthToken = () => sandbox.sessionStorage.getItem('ob_t') || sandbox.localStorage.getItem('ob_t') || sandbox.localStorage.getItem('ob_client_token') || '';
  vm.createContext(sandbox);
  new vm.Script(sources.policy, { filename: 'session-authorization-policy.js' }).runInContext(sandbox);
  if (policyConfig !== null) sandbox.OB_SESSION_AUTHORIZATION_POLICY.adoptConfig(policyConfig);
  new vm.Script(sources.auth, { filename: 'client-identity-context.js' }).runInContext(sandbox);
  beforeControllerSources.forEach((source, index) => {
    new vm.Script(source, { filename: `before-payment-controller-${index}.js` }).runInContext(sandbox);
  });
  new vm.Script(sources.controller, { filename: 'pay-per-minute-controller.js' }).runInContext(sandbox);
  return {
    sandbox,
    document,
    body,
    timers,
    intervals,
    runTimers() {
      let guard = 0;
      while (timers.size && guard++ < 50) {
        const pending = [...timers.entries()];
        timers.clear();
        for (const [, handler] of pending) handler();
      }
    },
    dispatchStorage(key, newValue) {
      const handler = eventHandlers['window:storage'];
      if (handler) handler({ key, newValue });
    },
  };
}


export {FakeClassList,FakeStyle,FakeText,FakeElement,storage,createHarness};
