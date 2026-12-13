import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const pricingSource = readFileSync(new URL('../assets/human-reply-pricing.js', import.meta.url), 'utf8');
const source = readFileSync(new URL('../assets/human-reply-settings.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const settle = async () => { for (let n = 0; n < 5; n++) await new Promise(resolve => setImmediate(resolve)); };
const response = (data, status = 200) => ({ok: status < 300, status, json: async () => data});
function deferred() { let resolve; const promise = new Promise(r => resolve = r); return {promise, resolve}; }
function harness() {
  const nodes = {}, calls = [], listeners = [];
  for (const id of ['sblock-ai','ob-expert-ai-human-tab','ob-ra-auto-suggestions','ob-ra-style-history','ob-ra-reply-length','ob-ra-reply-tone','ob-ra-suggestions-status','ob-ra-suggestions-save','ob-ra-suggestions-reload','ob-ra-style-preview','ob-ra-style-consent-version','ob-ra-suggestions-credits','ob-ra-suggestions-packs','ob-ra-suggestions-price','ob-ra-suggestions-balance','ob-ra-suggestions-balance-details','ob-ra-price-confirmation','ob-ra-accept-price','ob-ra-price-confirmation-copy']) nodes[id] = {style: {}, dataset: {}, hidden: false, checked: false, disabled: false, value: '', textContent: '', innerHTML: '', events: {}, addEventListener(type, fn) { this.events[type] = fn; }};
  let identity = {token: 'token-a', principal: 'expert:a', role: 'expert', identityGeneration: 1, credentialGeneration: 1};
  const db = {pricing: {revision:1,credits_per_bundle:1,suggestions_per_bundle:1}, pricingRequired:false, balance:{available_suggestions:0,reserved_suggestions:0,included_suggestions:0,purchased_suggestions:0,next_expiry_at:null}, settings: {enabled: false, learn_from_history: false, reply_length: 'balanced', tone: 'match_expert', revision: 1}, controls: {reply_assistant_enabled: false, training_consent: false, training_consent_version: null, current_training_consent_version: 'knowledge-v1', revision: 1}};
  const behavior = {failNative: false, failSettings: false, pendingNative: null};
  const root = {console, Promise, Object, String, Number, Array, __OB_TEST_HOOKS__: {}, OWNLYBIZ_API_URL: 'https://local.test',
    document: {readyState: 'complete', getElementById: id => nodes[id], addEventListener() {}},
    OB_CLIENT_CONTEXT: {capture: () => ({...identity}), isCurrent: value => value.token === identity.token && value.principal === identity.principal, register: (id, hooks) => listeners.push(hooks)},
    OB_REPLY_ASSISTANT: {authorityChanged() {}}, obReplyKnowledgeLoad() {},
    fetch(url, options) {
      const body = options.body && JSON.parse(options.body); calls.push({url, options, body});
      if (url.endsWith('/suggestions/settings')) {
        if (options.method === 'PUT') { if (behavior.failSettings) return Promise.resolve(response({success: false, code: 'revision_conflict'}, 409)); assert.equal(body.expected_revision, db.settings.revision); db.settings = {...db.settings, ...body, revision: db.settings.revision + 1}; }
        return Promise.resolve(response({success: true, settings: {...db.settings}, effective: db.settings.enabled, eligible: true, credit_cost: 1, pricing:{...db.pricing}, pricing_confirmation_required:db.pricingRequired, bundle_balance:{...db.balance}}));
      }
      if (url.endsWith('/controls')) {
        if (options.method === 'PUT') { if (behavior.failNative) return Promise.resolve(response({success: false, code: 'revision_conflict'}, 409)); assert.equal(body.expected_revision, db.controls.revision); db.controls = {...db.controls, ...body, revision: db.controls.revision + 1}; if (behavior.pendingNative) return behavior.pendingNative.promise; }
        return Promise.resolve(response({success: true, controls: {...db.controls}}));
      }
      if (url.endsWith('/history-style')) return Promise.resolve(response({success: true, enabled: db.settings.learn_from_history, available: true, sample_count: 20, session_count: 5, summary: ['Usually short replies.'], basis: 'previous_human_replies', credit_cost: 0}));
      if (url.endsWith('/website-editor/status')) return Promise.resolve(response({success: true, credits: {available: 18}}));
      throw new Error('Unexpected route ' + url);
    }};
  root.window = root; vm.runInNewContext(pricingSource, root); vm.runInNewContext(source, root);
  function edit(id, value) { const item = nodes[id]; if (typeof value === 'boolean') item.checked = value; else item.value = value; item.events.change(); }
  return {root, nodes, db, calls, behavior, edit, save: () => root.OB_HUMAN_REPLY_SETTINGS.save(), writes: () => calls.filter(call => call.options.method === 'PUT'), rotate() { identity = {...identity, token: 'token-b', credentialGeneration: 2}; listeners.forEach(h => h.credentialRotated?.()); }};
}
test('explicit opt-in defaults off and displays real balance/style state', async () => {
  const h = harness(); await settle(); assert.equal(h.nodes['ob-ra-auto-suggestions'].checked, false); assert.equal(h.writes().length, 0); assert.match(h.nodes['ob-ra-suggestions-credits'].textContent, /18 AI credits/); assert.match(h.nodes['ob-ra-style-preview'].textContent, /Style matching is off/);
});
test('one save grants native draft permission and versioned history consent before enabling paid work', async () => {
  const h = harness(); await settle(); h.edit('ob-ra-auto-suggestions', true); h.edit('ob-ra-accept-price', true); h.edit('ob-ra-style-history', true); h.edit('ob-ra-reply-tone', 'warm'); assert.equal(await h.save(), true); await settle();
  const writes = h.writes(); assert.equal(writes.length, 2); assert(writes[0].url.endsWith('/controls')); assert.deepEqual(writes[0].body, {expected_revision: 1, reply_assistant_enabled: true, training_consent: true, training_consent_version: 'knowledge-v1'}); assert(writes[1].url.endsWith('/suggestions/settings')); assert.equal(writes[1].body.enabled, true); assert.equal(writes[1].body.tone, 'warm'); assert.match(h.nodes['ob-ra-style-preview'].textContent, /20.*5/);
});
test('history preference while suggestions are off saves versioned consent first without enabling draft authority', async () => {
  const h = harness(); await settle(); h.edit('ob-ra-style-history', true); assert.equal(await h.save(), true); await settle();
  const writes = h.writes(); assert.equal(writes.length, 2); assert(writes[0].url.endsWith('/controls')); assert.deepEqual(writes[0].body, {expected_revision: 1, training_consent: true, training_consent_version: 'knowledge-v1'}); assert(writes[1].url.endsWith('/suggestions/settings')); assert.equal(writes[1].body.enabled, false); assert.equal(writes[1].body.learn_from_history, true); assert.equal(h.db.controls.reply_assistant_enabled, false); assert.equal(h.db.settings.enabled, false);
});
test('failed history consent while suggestions are off prevents saving dependent history preference', async () => {
  const h = harness(); await settle(); h.behavior.failNative = true; h.edit('ob-ra-style-history', true); assert.equal(await h.save(), false); assert.equal(h.writes().length, 1); assert(h.writes()[0].url.endsWith('/controls')); assert.equal(h.db.settings.learn_from_history, false); assert.equal(h.db.settings.enabled, false); assert.equal(h.nodes['ob-ra-style-history'].checked, true);
});
test('native authority failure never submits an enabled automatic setting', async () => {
  const h = harness(); await settle(); h.behavior.failNative = true; h.edit('ob-ra-auto-suggestions', true); h.edit('ob-ra-accept-price', true); assert.equal(await h.save(), false); assert.equal(h.writes().length, 1); assert.equal(h.db.settings.enabled, false); assert.equal(h.nodes['ob-ra-auto-suggestions'].checked, true); assert.match(h.nodes['ob-ra-suggestions-status'].textContent, /not confirmed/);
});
test('second save failure reloads actual state and keeps the explicit unsaved choices', async () => {
  const h = harness(); await settle(); h.behavior.failSettings = true; h.edit('ob-ra-auto-suggestions', true); h.edit('ob-ra-accept-price', true); assert.equal(await h.save(), false); assert.equal(h.db.controls.reply_assistant_enabled, true); assert.equal(h.db.settings.enabled, false); assert.equal(h.nodes['ob-ra-auto-suggestions'].checked, true); assert.equal(h.nodes['ob-ra-suggestions-save'].disabled, true); assert.equal(h.nodes['ob-ra-accept-price'].checked, false); h.edit('ob-ra-accept-price', true); assert.equal(h.nodes['ob-ra-suggestions-save'].disabled, false);
});
test('disable only changes automatic suggestions, preserving approved knowledge consent', async () => {
  const h = harness(); await settle(); h.db.settings.enabled = true; h.db.controls.reply_assistant_enabled = true; h.db.controls.training_consent = true; h.db.controls.training_consent_version = 'knowledge-v1'; await h.root.OB_HUMAN_REPLY_SETTINGS.load(true); h.edit('ob-ra-auto-suggestions', false); assert.equal(await h.save(), true); assert.equal(h.writes().length, 1); assert(h.writes()[0].url.endsWith('/suggestions/settings')); assert.equal(h.db.controls.training_consent, true);
});
test('session identity loss between saves prevents enabling the new owner', async () => {
  const h = harness(); await settle(); h.behavior.pendingNative = deferred(); h.edit('ob-ra-auto-suggestions', true); h.edit('ob-ra-accept-price', true); const save = h.save(); await settle(); h.rotate(); h.behavior.pendingNative.resolve(response({success: true, controls: {...h.db.controls}})); assert.equal(await save, false); assert.equal(h.writes().length, 1); assert.equal(h.db.settings.enabled, false);
});
test('leaving AI Settings between saves stops the dependent mutation', async () => {
  const h = harness(); await settle(); h.behavior.pendingNative = deferred(); h.edit('ob-ra-auto-suggestions', true); h.edit('ob-ra-accept-price', true); const save = h.save(); await settle(); h.nodes['ob-expert-ai-human-tab'].hidden = true; h.behavior.pendingNative.resolve(response({success: true, controls: {...h.db.controls}})); assert.equal(await save, false); assert.equal(h.writes().length, 1); assert.equal(h.db.settings.enabled, false);
});
test('style metrics render as text, never HTML or unbounded model content', async () => {
  const h = harness(); await settle(); h.root.__OB_TEST_HOOKS__.humanReplySettings.stylePreview({basis: 'previous_human_replies', enabled: true, available: true, sample_count: 1, session_count: 1, summary: ['<img src=x onerror=alert(1)>']}); assert.equal(h.nodes['ob-ra-style-preview'].innerHTML, ''); assert.match(h.nodes['ob-ra-style-preview'].textContent, /<img/);
});
test('settings expose one paid automatic toggle and no raw session ID training form', () => {
  assert.match(html, /id="ob-ra-auto-suggestions"[\s\S]*?displayed bundle price/); assert.match(html, /id="ob-ra-enabled"[^>]*hidden/); assert.doesNotMatch(html, /<form id="ob-ra-summary-form"/); assert.match(html, /Match my writing style/); assert.match(html, /does not train an AI model/); assert.match(html, /<details class="ob-ra-settings-disclosure ob-ra-style-details">[\s\S]*?id="ob-ra-style-history"/);
});

test('first opt-in requires the displayed price and sends acceptance only after deliberate confirmation', async () => { const h=harness(); await settle(); h.edit('ob-ra-auto-suggestions', true); assert.equal(await h.save(),false); assert.equal(h.writes().length,0); h.edit('ob-ra-accept-price',true); assert.equal(await h.save(),true); assert.equal(h.writes().at(-1).body.accepted_pricing_revision,1); });
test('higher future price is displayed for explicit acceptance without changing unrelated preferences', async () => { const h=harness(); await settle(); h.db.settings.enabled=true; h.db.controls.reply_assistant_enabled=true; h.db.pricing={revision:5,credits_per_bundle:1,suggestions_per_bundle:3}; h.db.pricingRequired=true; await h.root.OB_HUMAN_REPLY_SETTINGS.load(true); assert.equal(h.nodes['ob-ra-price-confirmation'].hidden,false); assert.equal(h.nodes['ob-ra-accept-price'].checked,false); assert.match(h.nodes['ob-ra-price-confirmation-copy'].textContent,/1 AI credit for 3 suggestions/); h.edit('ob-ra-reply-tone','direct'); assert.equal(await h.save(),true); assert.equal(h.writes().length,1); assert.equal(h.writes()[0].body.accepted_pricing_revision,undefined); h.edit('ob-ra-accept-price',true); assert.equal(await h.save(),true); assert.equal(h.writes().at(-1).body.accepted_pricing_revision,5); assert.equal(h.writes().at(-1).body.tone,'direct'); });
test('new price read clears prior acceptance while preserving unsaved preferences; Off needs no price acceptance', async () => { const h=harness(); await settle(); h.edit('ob-ra-auto-suggestions',true); h.edit('ob-ra-accept-price',true); h.edit('ob-ra-reply-tone','direct'); h.db.pricing={revision:2,credits_per_bundle:1,suggestions_per_bundle:10}; await h.root.OB_HUMAN_REPLY_SETTINGS.load(true,true); assert.equal(h.nodes['ob-ra-auto-suggestions'].checked,true); assert.equal(h.nodes['ob-ra-reply-tone'].value,'direct'); assert.equal(h.nodes['ob-ra-accept-price'].checked,false); h.edit('ob-ra-auto-suggestions',false); assert.equal(await h.save(),true); assert.equal(h.writes().at(-1).body.accepted_pricing_revision,undefined); });

test('prepaid balance distinguishes available and reserved slots and formats Unix-second included expiry',async()=>{const h=harness();await settle();h.db.balance={available_suggestions:12,reserved_suggestions:1,included_suggestions:8,purchased_suggestions:4,next_expiry_at:1791417600};h.db.pricingRequired=true;await h.root.OB_HUMAN_REPLY_SETTINGS.load(true);const copy=h.nodes['ob-ra-suggestions-balance'].textContent, details=h.nodes['ob-ra-suggestions-balance-details'].textContent;assert.match(copy,/12 prepaid suggestions available · 1 preparing/);assert.match(details,/8 from included credits; 4 from purchased credits/);assert.match(details,/2026/);assert.doesNotMatch(details,/1970/);assert.match(copy,/These keep their price/);});

test('Off with preserved history and revoked consent does not grant or clear consent',async()=>{const h=harness();await settle();h.db.settings.enabled=true;h.db.settings.learn_from_history=true;h.db.controls.reply_assistant_enabled=true;h.db.controls.training_consent=false;h.db.controls.training_consent_version='old';h.db.pricingRequired=true;await h.root.OB_HUMAN_REPLY_SETTINGS.load(true);h.edit('ob-ra-auto-suggestions',false);assert.equal(await h.save(),true);assert.equal(h.writes().length,1);assert(h.writes()[0].url.endsWith('/suggestions/settings'));assert.equal(h.writes()[0].body.learn_from_history,true);assert.equal(h.writes()[0].body.accepted_pricing_revision,undefined);assert.equal(h.db.controls.training_consent,false);});

test('settings Off to On can use prepaid slots without accepting a higher next-bundle price',async()=>{const h=harness();await settle();h.db.controls.reply_assistant_enabled=true;h.db.balance={available_suggestions:7,reserved_suggestions:0,included_suggestions:7,purchased_suggestions:0,next_expiry_at:1791417600};h.db.pricing={revision:2,credits_per_bundle:1,suggestions_per_bundle:2};h.db.pricingRequired=true;await h.root.OB_HUMAN_REPLY_SETTINGS.load(true);h.edit('ob-ra-auto-suggestions',true);assert.equal(h.nodes['ob-ra-accept-price'].checked,false);assert.equal(h.nodes['ob-ra-suggestions-save'].disabled,false);assert.equal(await h.save(),true);assert.equal(h.writes().length,1);assert.equal(h.writes()[0].body.accepted_pricing_revision,undefined);assert.equal(h.db.settings.enabled,true);assert.equal(h.db.pricingRequired,true);});
