import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const pricingSource = readFileSync(new URL('../assets/human-reply-pricing.js', import.meta.url), 'utf8');
const source = readFileSync(new URL('../assets/human-reply-assistant.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
class Element {
  constructor(tag = 'div') { this.tagName = tag; this.children = []; this.parentNode = null; this.style = {}; this.dataset = {}; this.attrs = {}; this.listeners = {}; this.value = ''; this.selectionStart = 0; this.selectionEnd = 0; this.textContent = ''; this.hidden = false; this.disabled = false; this.isConnected = true; this.classList = {add() {}}; }
  appendChild(value) { return this.insertBefore(value, null); }
  insertBefore(value, next) { if (value.parentNode) value.parentNode.children.splice(value.parentNode.children.indexOf(value), 1); const index = this.children.indexOf(next); this.children.splice(index < 0 ? this.children.length : index, 0, value); value.parentNode = this; return value; }
  setAttribute(key, value) { this.attrs[key] = String(value); }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  dispatchEvent(event) { for (const fn of this.listeners[event.type] || []) fn(event); }
  focus() { this.focused = true; }
}
const settle = async () => { for (let n = 0; n < 5; n++) await new Promise(resolve => setImmediate(resolve)); };
function deferred() { let resolve; const promise = new Promise(r => resolve = r); return {promise, resolve}; }
function response(data, status = 200) { return {ok: status >= 200 && status < 300, status, json: async () => data}; }
function harness() {
  const elements = new Map(), calls = [], timers = new Map(), registrations = [], pending = [], revisions = new Map();
  const outer = new Element(), bar = new Element(), field = new Element(), input = new Element('textarea'); outer.appendChild(bar); bar.appendChild(field); field.appendChild(input); field.className = 'ob-reply-composer-field'; input.dataset.obComposerSessionId = 'a'; elements.set('expert-chat-input', input);
  let tick = 0, identity = {token: 'token-a', principal: 'expert:a', role: 'expert', identityGeneration: 1, credentialGeneration: 1};
  const runtime = {focusedRoomId: 'a', roomsById: {}};
  const r = {console, Promise, Map, Set, String, Number, Object, Array, AbortController, __OB_TEST_HOOKS__: {}, OWNLYBIZ_API_URL: 'https://local.test', _obExpertRealtime: runtime,
    document: {readyState: 'complete', createElement: tag => new Element(tag), getElementById: id => elements.get(id) || (function find(node) { return node.id === id ? node : node.children.map(find).find(Boolean); })(outer) || null, querySelector() { return null; }, addEventListener() {}},
    setTimeout(fn) { const id = ++tick; timers.set(id, fn); return id; }, clearTimeout(id) { timers.delete(id); },
    Event: class { constructor(type) { this.type = type; } },
    OB_CLIENT_CONTEXT: {capture: () => ({...identity}), isCurrent: value => value.token === identity.token && value.principal === identity.principal, register: (id, hooks) => registrations.push(hooks)},
    obExpertAiLoadFeatureAuthority: async () => true, obExpertAiFeatureAuthorityResolved: () => true, obExpertAiFeatureVisible: () => true,
    obExpertWorkspaceCaptureOperation: sid => ({sid, composerRevision: revisions.get(sid) || 0, principal: identity.principal}),
    obExpertWorkspaceOperationCurrent: op => op.sid === runtime.focusedRoomId,
    obExpertWorkspacePrincipalOperationCurrent: op => op.principal === identity.principal,
    obExpertWorkspaceSetComposerDraft(sid, value, op) { assert.equal(op.composerRevision, revisions.get(sid) || 0); assert.equal(input.value, '', 'Apply cannot overwrite a typed draft'); revisions.set(sid, op.composerRevision + 1); input.value = value; return true; },
    fetch(url, options) { calls.push({url, options}); if (url.endsWith('/suggestions/settings')) return Promise.resolve(response({success: true, eligible: true, effective: r.enabled, credit_enabled: true, pricing:{revision:1,credits_per_bundle:1,suggestions_per_bundle:1},pricing_confirmation_required:false,draft_ready:true, settings: {enabled: r.enabled, learn_from_history: false, revision: 1, reply_length: 'balanced', tone: 'match_expert'}})); if (url.endsWith('/controls')) return Promise.resolve(response({success: true, effective: {draft_available: true}})); const next = deferred(); pending.push(next); return next.promise; }, enabled: true,
  }; r.window = r;
  vm.runInNewContext(pricingSource, r); vm.runInNewContext(source, r);
  const api = r.OB_REPLY_ASSISTANT, hooks = r.__OB_TEST_HOOKS__.humanReplySuggestions;
  function addRoom(sid, channel = 'chat') { return runtime.roomsById[sid] = {id: sid, status: 'active', terminal: false, session: {id: sid, channel, status: 'active', started_at: 1, client_id: 'client-' + sid, expert_id: 'expert-a', capacity_pool: 'human', capacity_service_actor: 'human'}, messages: []}; }
  addRoom('a'); addRoom('b');
  function message(sid, id, overrides = {}) { const value = {id, session_id: sid, sender_id: 'client-' + sid, content: 'A client question', room_sequence: runtime.roomsById[sid].messages.length + 1, ...overrides}; runtime.roomsById[sid].messages.push(value); api.incoming(runtime.roomsById[sid], value); return value; }
  async function runTimers() { const work = [...timers.values()]; timers.clear(); work.forEach(fn => fn()); await settle(); }
  function complete(index, trigger, suggestion = 'Suggested response') { pending[index].resolve(response({success: true, suggestion, trigger_message_id: trigger, mode: 'human_draft', human_review_required: true, credits: {cost: 1, charged: 1}})); }
  function switchTo(sid) { runtime.focusedRoomId = sid; input.value = ''; input.dataset.obComposerSessionId = sid; api.changed('focus_changed', runtime.roomsById[sid]); }
  return {r, api, hooks, calls, pending, input, outer, runtime, timers, message, runTimers, complete, switchTo, state: sid => hooks.rooms.get(sid), rotate() { identity = {...identity, token: 'token-b', credentialGeneration: 2}; registrations.forEach(h => h.credentialRotated?.()); }};
}
test('new bursts prepare only the newest client message and do not insert or send', async () => {
  const h = harness(); h.message('a', 'm1'); h.message('a', 'm2'); await h.runTimers();
  assert.equal(h.pending.length, 1); assert.deepEqual(JSON.parse(h.calls.at(-1).options.body), {session_id: 'a', trigger_message_id: 'm2'});
  h.complete(0, 'm2'); await settle(); assert.equal(h.state('a').status, 'ready'); assert.equal(h.input.value, '');
  assert.doesNotMatch(source, /OB_CHAT_OUTBOX|sendExpertMsg|\/messages|localStorage|sessionStorage/);
});
test('Apply is explicit, current-session owned and preserves all typed work', async () => {
  const h = harness(); h.message('a', 'm1'); await h.runTimers(); h.complete(0, 'm1'); await settle(); h.input.value = 'My own reply';
  assert.equal(h.api.apply(), false); assert.equal(h.input.value, 'My own reply'); h.input.value = ''; assert.equal(h.api.apply(), true); assert.equal(h.input.value, 'Suggested response'); assert.equal(h.state('a').status, 'applied');
});
test('responses stay with background rooms, then apply only to their own composer', async () => {
  const h = harness(); h.message('a', 'm1'); await h.runTimers(); h.switchTo('b'); h.complete(0, 'm1'); await settle();
  assert.equal(h.api.apply(), false); assert.equal(h.input.value, ''); h.switchTo('a'); assert.equal(h.api.apply(), true);
});
test('a superseded request never replaces the newer suggestion', async () => {
  const h = harness(); h.message('a', 'm1'); await h.runTimers(); h.message('a', 'm2'); await h.runTimers();
  h.complete(1, 'm2', 'Newest'); await settle(); h.complete(0, 'm1', 'Old'); await settle(); assert.equal(h.state('a').suggestion, 'Newest');
});
test('out-of-order messages and duplicates do not discard the current preview or spend again', async () => {
  const h = harness(); const first = h.message('a', 'm1'); h.message('a', 'm2'); await h.runTimers(); h.complete(0, 'm2', 'Newest'); await settle();
  h.api.incoming(h.runtime.roomsById.a, first); h.api.incoming(h.runtime.roomsById.a, h.runtime.roomsById.a.messages.at(-1)); await h.runTimers(); assert.equal(h.state('a').suggestion, 'Newest'); assert.equal(h.pending.length, 1);
});
test('each parallel room owns its own in-flight generation and suggestion', async () => {
  const h = harness(); h.message('a', 'a1'); h.message('b', 'b1'); await h.runTimers(); assert.equal(h.pending.length, 2);
  h.complete(0, 'a1', 'For A'); h.complete(1, 'b1', 'For B'); await settle(); assert.equal(h.state('a').suggestion, 'For A'); assert.equal(h.state('b').suggestion, 'For B');
});
test('pause and dismiss cancel late work, resume waits for the next client message', async () => {
  const h = harness(); h.message('a', 'm1'); await h.runTimers(); h.api.pause(); h.complete(0, 'm1'); await settle(); assert.equal(h.state('a').status, 'paused');
  h.message('a', 'm2'); await h.runTimers(); assert.equal(h.pending.length, 1); h.api.pause(); await h.runTimers(); assert.equal(h.pending.length, 1);
  h.message('a', 'm3'); await h.runTimers(); h.api.dismiss(); h.complete(1, 'm3'); await settle(); assert.equal(h.state('a').status, 'dismissed');
});
test('ending a session and credential rotation discard late results', async () => {
  for (const kind of ['end', 'rotate']) { const h = harness(); h.message('a', 'm1'); await h.runTimers(); if (kind === 'end') { h.runtime.roomsById.a.terminal = true; h.api.changed('session_ended', h.runtime.roomsById.a); } else h.rotate(); h.complete(0, 'm1'); await settle(); assert.equal(h.state('a'), undefined); assert.equal(h.input.value, ''); }
});
test('manual legacy permission alone does not authorize paid automatic generation', async () => {
  const h = harness(); h.r.enabled = false; h.message('a', 'm1'); await h.runTimers(); assert.equal(h.pending.length, 0); assert.equal(h.state('a').status, 'unavailable');
});
test('video, automated sessions, attachments and Starter feature denial do not generate', async () => {
  for (const kind of ['video', 'ai', 'attachment', 'starter']) { const h = harness(); if (kind === 'video') h.runtime.roomsById.a.session.channel = 'video'; if (kind === 'ai') h.runtime.roomsById.a.session.capacity_pool = 'ai'; if (kind === 'starter') h.r.obExpertAiFeatureVisible = () => false; h.message('a', 'm1', kind === 'attachment' ? {attachment_id: 'file-a'} : {}); await h.runTimers(); assert.equal(h.pending.length, 0, kind); }
});
test('credit exhaustion is a calm inline state and never loops requests', async () => {
  const h = harness(); const message = h.message('a', 'm1'); await h.runTimers(); h.pending[0].resolve(response({success: false, code: 'ai_credits_required'}, 402)); await settle();
  assert.match(h.state('a').error, /No AI credits/); assert.equal(h.state('a').retryable, false); h.api.incoming(h.runtime.roomsById.a, message); await h.runTimers(); assert.equal(h.pending.length, 1);
});
test('uncertain retries use the same trigger, never a new paid request identity', async () => {
  const h = harness(); h.message('a', 'm1'); await h.runTimers(); h.pending[0].resolve(response({success: false, code: 'reply_assistant_suggestion_pending'}, 409)); await settle(); assert.equal(h.state('a').retryable, true);
  h.api.retry(); await settle(); assert.equal(h.pending.length, 2); assert.equal(JSON.parse(h.calls.at(-1).options.body).trigger_message_id, 'm1');
});
test('sending a human message invalidates the suggestion without generating an answer', async () => {
  const h = harness(); h.message('a', 'm1'); await h.runTimers(); h.api.messageQueued('a'); h.complete(0, 'm1'); await settle(); assert.equal(h.state('a').status, 'idle'); assert.equal(h.state('a').suggestion, '');
});
test('native hook runs after deduplication and before focus filtering, without intercepting history', () => {
  const route = html.slice(html.indexOf('  function routeWsMessage('), html.indexOf('    if(d.type === \'session_connection_waiting\'', html.indexOf('  function routeWsMessage(')));
  assert(route.indexOf('decision.duplicate || decision.transport') < route.indexOf('OB_REPLY_ASSISTANT.incoming'));
  assert(route.indexOf('OB_REPLY_ASSISTANT.incoming') < route.indexOf('if(decision.handled && sid && !decision.focused)'));
  assert.match(route, /d\.type==='message'&&decision\.room/);
  assert.match(html, /OB_REPLY_ASSISTANT\.messageQueued\(sid\)/);
});

test('a new trigger clears the preceding receipt during both waiting and preparation', async () => {
  const h=harness();h.message('a','m1');await h.runTimers();h.pending[0].resolve(response({success:true,suggestion:'Paid first suggestion',trigger_message_id:'m1',mode:'human_draft',human_review_required:true,credits:{charged:1,pricing:{revision:2,credits_per_bundle:1,suggestions_per_bundle:10}}}));await settle();
  const badge=h.r.document.getElementById('ob-session-reply-cost');assert.match(badge.title,/1 AI credit charged.*10 suggestions/);assert.match(badge.textContent,/1 AI credit for 1 suggestion/);
  h.message('a','m2');assert.equal(h.state('a').credits,null);assert.equal(badge.title,'');await h.runTimers();assert.equal(h.state('a').status,'loading');assert.equal(badge.title,'');assert.equal(h.pending.length,2);
});


test('confirmed terminal failure has no retry and zero-credit copy only when server confirms release', async () => {
  for (const released of [true, false]) {
    const h = harness(); h.message('a', 'm1'); await h.runTimers();
    h.pending[0].resolve(response({success: false, code: 'reply_assistant_revision_conflict', suggestion_status: 'failed', retryable: false, ...(released ? {credits_charged: 0} : {})}, 409)); await settle();
    assert.equal(h.state('a').retryable, false); assert.match(h.state('a').error, /next client message/);
    if (released) assert.match(h.state('a').error, /No AI credit was charged/); else assert.doesNotMatch(h.state('a').error, /No AI credit was charged/);
    await h.api.retry(); await settle(); assert.equal(h.pending.length, 1); assert.equal(h.input.value, '');
    h.message('a', 'm2'); await h.runTimers(); assert.equal(h.pending.length, 2); h.complete(1, 'm2'); await settle(); assert.equal(h.state('a').status, 'ready');
  }
});

test('unconfirmed failure retains same-request recovery and reconciliation never claims a refund', async () => {
  for (const code of ['reply_assistant_authority_unavailable', 'reply_assistant_credit_reconciliation_required']) {
    const h = harness(); h.message('a', 'm1'); await h.runTimers();
    h.pending[0].resolve(response({success: false, code}, 503)); await settle(); assert.doesNotMatch(h.state('a').error, /No AI credit was charged/);
    if (code.includes('reconciliation')) assert.match(h.state('a').error, /reserved AI credit is being checked/);
    else { assert.equal(h.state('a').retryable, true); h.api.retry(); await settle(); assert.equal(h.pending.length, 2); assert.equal(JSON.parse(h.calls.at(-1).options.body).trigger_message_id, 'm1'); }
  }
});

function key(h, key, extra = {}) { const event = {type:'keydown',key,defaultPrevented:false,preventDefault(){this.defaultPrevented=true;},...extra}; h.input.dispatchEvent(event); return event; }
async function readySuggestion(suggestion = 'Suggested response') { const h=harness();h.message('a','m1');await h.runTimers();h.complete(0,'m1',suggestion);await settle();return h; }
test('ghost is inert text until unmodified Tab inserts once, without sending or generating again',async()=>{
  const h=await readySuggestion('First line\nSecond line');const ghost=h.r.document.getElementById('ob-reply-ghost');
  assert.equal(ghost.textContent,'First line\nSecond line');assert.equal(ghost.attrs['aria-hidden'],'true');assert.equal(h.input.value,'');
  assert.equal(key(h,'Tab').defaultPrevented,true);assert.equal(h.input.value,'First line\nSecond line');assert.equal(ghost.hidden,true);assert.equal(key(h,'Tab').defaultPrevented,false);assert.equal(h.pending.length,1);
});
test('Escape dismisses only the visible suggestion and keeps a typed draft untouched',async()=>{
  const h=await readySuggestion();assert.equal(key(h,'Escape').defaultPrevented,true);assert.equal(h.state('a').status,'dismissed');assert.equal(h.input.value,'');assert.equal(key(h,'Escape').defaultPrevented,false);
  const typed=await readySuggestion();typed.input.value='My reply';typed.input.dispatchEvent({type:'input'});assert.equal(key(typed,'Escape').defaultPrevented,false);assert.equal(typed.input.value,'My reply');assert.equal(typed.pending.length,1);
});
test('composition, modifier navigation, selection, readonly and mismatched composer never accept',async()=>{
  for(const extra of [{shiftKey:true},{ctrlKey:true},{altKey:true},{metaKey:true},{isComposing:true},{keyCode:229}]){const h=await readySuggestion();assert.equal(key(h,'Tab',extra).defaultPrevented,false);assert.equal(h.input.value,'');}
  const h=await readySuggestion();h.input.dispatchEvent({type:'compositionstart'});assert.equal(h.input.dataset.obReplyComposing,'true');assert.equal(key(h,'Tab').defaultPrevented,false);assert.equal(h.api.apply(),false);h.input.dispatchEvent({type:'compositionend'});assert.equal(h.input.dataset.obReplyComposing,'false');
  h.input.selectionEnd=1;assert.equal(h.api.apply(),false);h.input.selectionEnd=0;h.input.readOnly=true;assert.equal(h.api.apply(),false);h.input.readOnly=false;h.input.dataset.obComposerSessionId='b';assert.equal(h.api.apply(),false);assert.equal(h.input.value,'');
});
test('normal editing and Enter are not intercepted by the assistant, typing never requests suggestions',async()=>{
  const h=await readySuggestion();h.input.value='Custom draft';h.input.dispatchEvent({type:'input'});assert.equal(h.r.document.getElementById('ob-reply-ghost').hidden,true);assert.equal(key(h,'Tab').defaultPrevented,false);assert.equal(key(h,'Enter').defaultPrevented,false);assert.equal(key(h,'Enter',{shiftKey:true}).defaultPrevented,false);assert.equal(h.input.value,'Custom draft');assert.equal(h.pending.length,1);
});
test('touch Insert uses the same draft acceptance and has no configuration controls',async()=>{
  const h=await readySuggestion();const note=h.r.document.getElementById('ob-reply-note');const insert=note.children.find(n=>n.tagName==='button');assert.equal(insert.textContent,'Insert');insert.dispatchEvent({type:'click'});assert.equal(h.input.value,'Suggested response');assert.equal(h.pending.length,1);assert.equal(note.children.filter(n=>n.tagName==='button').length,1);assert.equal(h.r.document.getElementById('ob-session-reply-enabled'),null);
});

test('long preview retains the complete draft through Tab acceptance',async()=>{const draft='Full sentence with details and line breaks.\n'.repeat(70).trim();const h=await readySuggestion(draft);assert.equal(h.r.document.getElementById('ob-reply-ghost').textContent,draft);assert.equal(h.input.dataset.obReplyPreview,'true');assert.equal(key(h,'Tab').defaultPrevented,true);assert.equal(h.input.value,draft);assert.equal(h.input.dataset.obReplyPreview,'false');assert.equal(h.pending.length,1);});
