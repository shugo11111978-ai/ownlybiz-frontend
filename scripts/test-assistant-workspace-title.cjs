'use strict';
// Native function bodies in a deterministic VM. No DOM engine, browser, network or private input.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
function native(name) {
  const start = source.indexOf('  function '+name+'(');
  assert.ok(start >= 0, name);
  const end = source.indexOf('\n  function ', start + 1);
  assert.ok(end > start, name);
  return source.slice(start, end);
}
function fixture(workspace = 'marketplace') {
  const title = {textContent: ''}, requests = [], pending = [];
  const state = {workspace, view: 'money'};
  const noop = () => {};
  const c = {
    root: {OB_MARKETPLACE_WORKSPACE: {context: () => state}, obExpertDashboardAdmitted: () => true, clearTimeout: noop},
    document: {querySelector: () => null},
    byId: id => id === 'ob-guidance-title' ? title : null,
    clean: value => String(value || '').trim(), activeNavPanel: () => 'live-session',
    SURFACE_BY_PANEL: {'live-session': 'practice.live_sessions'},
    guidanceGeneration: 0, bootstrapRequestSeq: 0, bootstrapPromise: null, bootstrapOwner: null,
    assistantBootstrap: null, bootstrapSurface: '', bootstrapRetryAt: 0, bootstrapRetryTimer: null,
    bootstrapFailures: 0, aiUnavailable: false, identityBootstrapSchedule: 0,
    assistantRequestController: null, assistantWebsiteRequestController: null,
    aiMessages: [{role:'user',content:'synthetic prior personal message'}],
    assistantMemory: {synthetic:true}, conversationId: 'synthetic-personal-conversation',
    captureIdentity: () => ({principal:'synthetic-owner'}), identityCurrent: () => true,
    request: (url, options) => { requests.push({url, options}); return new Promise(resolve => pending.push(resolve)); },
  };
  for (const name of ['applyAssistantAvailability','renderStarters','setAiStatus','renderPracticeStatus',
    'renderProfile','renderHybridMemory','welcomeFromBootstrap','maybeAutoOpen','scheduleBootstrapRetry',
    'cancelAssistantDestinationFocus','closeGuidance','setProfileStatus']) c[name] = noop;
  c.starterPrompts = () => [];
  vm.createContext(c);
  for (const name of ['surfaceId','firstNameFromBootstrap','renderAssistantTitle','validBootstrap',
    'clearBootstrapRetry','loadAssistantBootstrap','scrubHybridMemory','scrubGuidance',
    'historyEnabled','fallbackAssistantQuestion']) vm.runInContext(native(name), c);
  return {c,title,requests,pending,state};
}
test('native scrub and successful bootstrap keep the current workspace in the visible title', async () => {
  for (const workspace of ['marketplace','my_practice']) {
    const f = fixture(workspace), label = workspace === 'marketplace' ? 'Marketplace' : 'My Practice';
    f.c.scrubGuidance();
    assert.equal(f.title.textContent, label+' Personal Assistant');
    const ready = f.c.loadAssistantBootstrap(true,false);
    assert.equal(new URL(f.requests[0].url,'https://synthetic.invalid').searchParams.get('surface_id'),
      workspace === 'marketplace' ? 'marketplace.money' : 'practice.live_sessions');
    f.pending.shift()({profile:{first_name:'Synthetic'},mode:{kind:'guide'}});
    await ready;
    assert.equal(f.title.textContent, workspace === 'marketplace' ? 'Marketplace Personal Assistant' : 'Hi Synthetic — your My Practice Personal Assistant');
    f.c.renderAssistantTitle({profile:{}});
    assert.equal(f.title.textContent, label+' Personal Assistant');
  }
});
test('native workspace scrub clears personal state and rejects an old bootstrap after new workspace success', async () => {
  for (const initial of ['marketplace','my_practice']) {
    const f = fixture(initial), old = f.c.loadAssistantBootstrap(true,false), resolveOld = f.pending.shift();
    f.state.workspace = initial === 'marketplace' ? 'my_practice' : 'marketplace';
    f.c.scrubGuidance();
    assert.equal(f.c.conversationId, '');
    assert.equal(f.c.aiMessages.length, 0);
    assert.equal(f.c.assistantMemory, null);
    const label = f.state.workspace === 'marketplace' ? 'Marketplace' : 'My Practice';
    const current = f.c.loadAssistantBootstrap(true,false);
    f.pending.shift()({profile:{first_name:'Current'},mode:{kind:'guide'}});
    await current;
    resolveOld({profile:{first_name:'Stale'},mode:{kind:'guide'}});
    await old;
    assert.equal(f.title.textContent, f.state.workspace === 'marketplace' ? 'Marketplace Personal Assistant' : 'Hi Current — your My Practice Personal Assistant');
    assert.equal(f.c.assistantBootstrap.profile.first_name, 'Current');
  }
});
test('surface change during a bootstrap rejects old title and requests the new surface once', async () => {
  const f = fixture(), first = f.c.loadAssistantBootstrap(true,false);
  f.title.textContent = 'Marketplace Personal Assistant';
  f.state.view = 'readers';
  f.pending.shift()({profile:{first_name:'Stale'},mode:{kind:'guide'}});
  await first;
  assert.equal(f.title.textContent, 'Marketplace Personal Assistant');
  assert.equal(f.requests.length,2);
  assert.equal(new URL(f.requests[1].url,'https://synthetic.invalid').searchParams.get('surface_id'),'marketplace.readers');
  const current = f.c.bootstrapPromise;
  f.pending.shift()({profile:{first_name:'Current'},mode:{kind:'guide'}});
  await current;
  assert.equal(f.title.textContent,'Marketplace Personal Assistant');
});
test('native Marketplace question path excludes retained personal history while My Practice keeps its legacy context', async () => {
  const f = fixture();
  f.c.assistantBootstrap = {profile:{history_enabled:true}};
  assert.equal(f.c.historyEnabled(),false);
  const request = f.c.fallbackAssistantQuestion('Synthetic question','marketplace.finances','synthetic-request',{},null);
  assert.deepEqual(Object.keys(f.requests[0].options.body).sort(),['message','request_id','surface_id']);
  f.pending.shift()({}); await request;
  f.state.workspace = 'my_practice';
  f.c.ASSISTANT_CATALOG_VERSION = 'synthetic-catalog';
  assert.equal(f.c.historyEnabled(),true);
  const personal = f.c.fallbackAssistantQuestion('Synthetic question','practice.live_sessions','synthetic-request',{},null);
  assert.equal(f.requests[1].options.body.messages.length,1);
  f.pending.shift()({}); await personal;
});

test('Marketplace follow-up carries only the fixed topic of the immediate visible answer', async () => {
  const f = fixture();
  const send = async () => {
    const request = f.c.fallbackAssistantQuestion('need more detailed','marketplace.money','synthetic-request',{},null);
    const body = f.requests.at(-1).options.body;
    f.pending.shift()({}); await request;
    return body;
  };
  f.c.aiMessages = [{role:'assistant',content:'synthetic prior answer',guideTopic:'reader_payout'}, {role:'user',content:'need more detailed'}];
  const body = await send();
  assert.deepEqual(Object.keys(body).sort(), ['guide_topic','message','request_id','surface_id']);
  assert.equal(body.guide_topic, 'reader_payout');
  f.c.aiMessages.splice(1,0,{role:'assistant',content:'synthetic new topic'});
  assert.equal((await send()).guide_topic, undefined);
  f.c.scrubGuidance();
  assert.equal((await send()).guide_topic, undefined);
});

test('the owner Money shortcut selects the visible tab and respects rejected navigation', () => {
  const f = fixture(), destinations = [];
  const begin = source.indexOf('  var ASSISTANT_ACTIONS={');
  const end = source.indexOf('\n  };',begin) + '\n  };'.length;
  vm.runInContext(source.slice(begin,end),f.c);
  Object.assign(f.c, {
    LEGACY_ASSISTANT_ACTION_ALIASES:{}, findDashboardNav:()=>true, assistantScrollPosition:()=>0,
    cancelAssistantDestinationFocus:()=>{}, mobileGuidanceClose:()=>{}, scheduleNavSync:()=>{},
  });
  for (const name of ['actionIdFrom','validatedAssistantAction','openAssistantAction']) vm.runInContext(native(name),f.c);
  const workspace = f.c.root.OB_MARKETPLACE_WORKSPACE;
  workspace.select = id => id === 'marketplace';
  workspace.show = view => { destinations.push(view); return true; };
  assert.equal(f.c.validatedAssistantAction('open-marketplace-finances').label,'Open Marketplace Money');
  assert.equal(f.c.openAssistantAction('open-marketplace-finances'),true);
  workspace.select = () => false;
  assert.equal(f.c.openAssistantAction('open-marketplace-finances'),false);
  assert.deepEqual(destinations,['money']);
});
