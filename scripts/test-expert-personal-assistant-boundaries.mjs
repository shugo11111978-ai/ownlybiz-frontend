import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const match = html.match(/<script id="ownlybiz-expert-phase1-ux-20260913">([\s\S]*?)<\/script>/);
assert(match, 'Personal Assistant runtime must exist');

function storage() {
  const values = new Map();
  return {
    getItem: (key) => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
}

function element(id = '') {
  const attributes = new Map();
  const children = [];
  const classes = new Set();
  return {
    id,
    tagName: 'DIV',
    parentElement: null,
    hidden: false,
    disabled: false,
    textContent: '',
    value: '',
    firstChild: null,
    scrollHeight: 0,
    scrollTop: 0,
    style: {},
    classList: { add(...names) { names.forEach((name)=>classes.add(name)); }, remove(...names) { names.forEach((name)=>classes.delete(name)); }, contains(name) { return classes.has(name); } },
    setAttribute(name, value) { attributes.set(name, String(value)); },
    getAttribute(name) { return attributes.has(name) ? attributes.get(name) : null; },
    removeAttribute(name) { attributes.delete(name); },
    appendChild(child) { children.push(child);child.parentElement=this;this.firstChild=children[0] || null;return child; },
    append(...items) { items.forEach((child)=>this.appendChild(child)); },
    replaceChildren(...items) { children.forEach((child)=>child.parentElement=null);children.length=0;this.firstChild=null;this.append(...items); },
    removeChild(child) { const index=children.indexOf(child);if(index >= 0) children.splice(index,1);this.firstChild=children[0] || null;return child; },
    contains() { return false; },
    matches(selector) { return selector.startsWith('.') ? classes.has(selector.slice(1)) : selector.startsWith('#') ? this.id===selector.slice(1) : this.tagName.toLowerCase()===selector.toLowerCase(); },
    closest(selector) { for(let node=this;node;node=node.parentElement)if(node.matches(selector))return node;return null; },
    querySelector(selector) { for(const child of children){if(child.matches(selector))return child;const nested=child.querySelector(selector);if(nested)return nested;}return null; },
    querySelectorAll() { return []; },
    addEventListener() {},
    focus() {},
  };
}

function response(status, data) {
  return { ok: status >= 200 && status < 300, status, json: async () => data };
}

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve=done; });
  return { promise, resolve };
}

async function settle() {
  for(let index=0;index<8;index+=1) await new Promise((resolve) => setTimeout(resolve,0));
}

function runtime(fetchImpl) {
  const nodes = new Map();
  const node = (id) => {
    if(!nodes.has(id)) nodes.set(id,element(id));
    return nodes.get(id);
  };
  const submitButton=element('assistant-submit');
  const drawer=node('ob-guidance-drawer'),scroller=element('assistant-scroller');
  drawer.tagName='ASIDE';scroller.classList.add('ob-guidance-scroll');drawer.append(scroller);
  scroller.append(node('ob-guidance-ai-log'),node('ob-guidance-ai-input'));
  const adapters=[];
  let current={principal:'expert-a',role:'expert',token:'token-a',identityGeneration:1,credentialGeneration:1,controller:new AbortController()};
  function snapshot(scope) {
    return Object.freeze({
      scope,
      principal:current.principal,
      role:current.role,
      token:current.token,
      identityGeneration:current.identityGeneration,
      credentialGeneration:current.credentialGeneration,
      signal:current.controller.signal,
    });
  }
  const contextAuthority={
    capture: snapshot,
    token: () => current.token,
    isCurrent(candidate, options = {}) {
      return Boolean(candidate && !candidate.signal.aborted && candidate.principal === current.principal &&
        candidate.identityGeneration === current.identityGeneration &&
        (!options.exactCredential || candidate.token === current.token && candidate.credentialGeneration === current.credentialGeneration));
    },
    register(name,adapter) { adapters.push(adapter); },
  };
  const opened=[];
  const document={
    readyState:'loading',
    visibilityState:'visible',
    activeElement:null,
    body:element('body'),
    getElementById: node,
    createElement: () => element(),
    querySelector(selector) { return selector === '#ob-guidance-ai-form button[type="submit"]' ? submitButton : null; },
    querySelectorAll() { return []; },
    addEventListener() {},
  };
  const window={
    __OB_TEST_HOOKS__:{},
    OWNLYBIZ_API_URL:'https://staging.example',
    OB_CLIENT_CONTEXT:contextAuthority,
    obExpertDashboardAdmitted:()=>true,
    obDashboardWorkspaceQuery:()=> 'workspace=practice',
    AbortController,
    Promise,
    crypto:{randomUUID:() => 'request-id'},
    document,
    location:{origin:'https://staging.example',pathname:'/dash/expert-a/overview',search:''},
    navigator:{},
    sessionStorage:storage(),
    localStorage:storage(),
    fetch:fetchImpl,
    open:(...args) => { opened.push(args); },
    addEventListener() {},
    setTimeout,
    clearTimeout,
  };
  const sandbox={window,document,sessionStorage:window.sessionStorage,localStorage:window.localStorage,console,AbortController,Promise,setTimeout,clearTimeout,URLSearchParams};
  const publicUrlSource=html.slice(html.indexOf('function obExpertPublicUrl('),html.indexOf('// ===== SIGNUP FUNNEL ====='));
  window.obExpertPublicUrl=vm.runInNewContext(publicUrlSource+';obExpertPublicUrl;',sandbox);
  vm.runInNewContext(match[1],sandbox,{filename:'personal-assistant-runtime.js'});
  return {
    window,
    hooks:window.__OB_TEST_HOOKS__.expertPhase1Ux,
    node,
    opened,
    submitButton,
    switchIdentity(next){
      const previous=snapshot('identity-transition');
      current.controller.abort();
      adapters.forEach((adapter) => adapter.teardown && adapter.teardown(previous,{kind:'identity_changed'}));
      current={...next,role:'expert',controller:new AbortController()};
      const changed=snapshot('identity-transition');
      adapters.forEach((adapter) => adapter.changed && adapter.changed(changed,{kind:'identity_changed'}));
    },
  };
}

{
  const calls=[];
  const app=runtime(async (url,init={}) => {
    calls.push({url,method:init.method || 'GET'});
    if(url.endsWith('/expert-assistant/status')) return response(200,{success:true,enabled:true,configured:true,mode:'ai'});
    if(url.includes('/bootstrap?')) return response(200,{schema_version:'personal-assistant.bootstrap.v1',profile:{history_enabled:true},onboarding:{status:'active'}});
    if(url.includes('/conversations/conv-existing?')) return response(200,{messages:[{role:'user',content:'Existing question'},{role:'assistant',content:'Existing answer'}]});
    if(url.endsWith('/conversations') && init.method === 'POST') return response(409,{success:false,error:'Delete a saved conversation before starting another one.',code:'personal_assistant_conversation_limit_reached'});
    if(url.includes('/conversations?limit=20')) return response(200,{conversations:Array.from({length:20},(_,index) => ({id:`conv-${index}`}))});
    if(url.includes('/conversations/conv-existing/messages')) return response(409,{success:false,error:'This conversation reached its saved-turn limit.',code:'personal_assistant_turn_limit_reached'});
    throw new Error(`Unexpected request: ${init.method || 'GET'} ${url}`);
  });

  await app.hooks.loadAssistantBootstrap(true,false);
  app.hooks.openConversation('conv-existing');
  await settle();
  const before=app.hooks.assistantState();
  assert.equal(before.conversationId,'conv-existing');
  assert.deepEqual(before.messages.map(({role,content}) => ({role,content})),[
    {role:'user',content:'Existing question'},
    {role:'assistant',content:'Existing answer'},
  ]);

  app.hooks.newConversation();
  await settle();
  const afterConversationLimit=app.hooks.assistantState();
  assert.equal(afterConversationLimit.conversationId,'conv-existing','the 100-conversation rejection preserves the current conversation');
  assert.deepEqual(afterConversationLimit.messages,before.messages,'the 100-conversation rejection preserves every visible message');
  assert.match(app.node('ob-guidance-ai-status').textContent,/100 saved conversations/i);
  assert.match(app.node('ob-guidance-ai-status').textContent,/current conversation is still here/i);
  assert.equal(app.node('ob-guidance-history').hidden,false,'the recovery path reveals deletable history');

  app.node('ob-guidance-ai-input').value='Please continue';
  app.hooks.submitAiQuestion();
  await settle();
  const afterTurnLimit=app.hooks.assistantState();
  assert.equal(afterTurnLimit.conversationId,'conv-existing');
  assert.deepEqual(afterTurnLimit.messages,before.messages,'the rejected 200th-turn request does not strand an unsaved user bubble');
  assert.equal(app.node('ob-guidance-ai-input').value,'Please continue','the rejected question returns to the composer');
  assert.match(app.node('ob-guidance-ai-status').textContent,/200 saved turns/i);
  assert(calls.some((call) => call.url.includes('/conversations?limit=20')),'conversation-cap recovery loads History');
}

{
  const firstLookup=deferred();
  let dashboardLookups=0;
  const app=runtime(async (url) => {
    if(new URL(url).pathname!=='/api/experts/me/dashboard') throw new Error(`Unexpected request: ${url}`);
    assert.equal(new URL(url).searchParams.get('workspace'),'practice','website lookups retain their practice workspace');
    dashboardLookups+=1;
    if(dashboardLookups === 1) return firstLookup.promise;
    if(dashboardLookups === 2) return response(200,{profile:{slug:'expert-b'}});
    return response(200,{profile:{slug:'expert-c'}});
  });

  assert.equal(app.hooks.openAssistantAction('open-website-view'),true);
  app.switchIdentity({principal:'expert-b',token:'token-b',identityGeneration:2,credentialGeneration:2});
  firstLookup.resolve(response(200,{profile:{slug:'expert-a'}}));
  await settle();
  assert.equal(app.opened.length,0,'an A-account response cannot open a website after switching to B');

  assert.equal(app.hooks.openAssistantAction('open-website-view'),true);
  await settle();
  assert.deepEqual(app.opened[0],["https://staging.example/expert-b",'_blank','noopener,noreferrer']);
  assert.equal(dashboardLookups,2);
  app.hooks.openAssistantAction('open-website-view');
  assert.equal(dashboardLookups,2,'the current exact-credential cache avoids a duplicate lookup');
  assert.equal(app.opened.length,2);

  app.switchIdentity({principal:'expert-c',token:'token-c',identityGeneration:3,credentialGeneration:3});
  app.hooks.openAssistantAction('open-website-view');
  await settle();
  assert.equal(dashboardLookups,3,'identity teardown clears the previous account slug cache');
  assert.deepEqual(app.opened[2],["https://staging.example/expert-c",'_blank','noopener,noreferrer']);
}

{
  const calls=[],lateBootstrap=deferred();
  let paid=false;
  const app=runtime(async (url,init={})=>{
    calls.push({url,method:init.method||'GET'});
    if(url.endsWith('/expert-assistant/status'))return response(200,paid
      ? {success:true,enabled:true,configured:true,mode:'ai'}
      : {success:true,enabled:false,configured:false,mode:'unavailable',source:'launch_plan',reason_code:'launch_feature_not_included'});
    if(url.includes('/bootstrap?'))return lateBootstrap.promise;
    throw new Error(`Unexpected assistant request: ${url}`);
  });
  const bootstrap=app.hooks.loadAssistantBootstrap(true,false);
  await app.hooks.loadAiStatus();
  assert.equal(app.node('ob-guidance-ai-input').disabled,true);
  assert.equal(app.submitButton.disabled,true);
  assert.equal(app.node('ob-guidance-new-conversation').disabled,true);
  assert.equal(app.node('ob-guidance-practice').hidden,true,'excluded AI must not retain an indefinite setup-loading panel');
  assert.equal(app.hooks.assistantState().aiUnavailable,true,'Launch exclusion is reflected in the actual assistant state');
  assert.match(app.node('ob-guidance-ai-status').textContent,/not included in Launch.*Navigation shortcuts remain available/);
  lateBootstrap.resolve(response(200,{schema_version:'personal-assistant.bootstrap.v1',mode:{kind:'ai'},profile:{history_enabled:true}}));
  await bootstrap;
  assert.equal(app.hooks.assistantState().aiState,'unavailable','a delayed older bootstrap cannot restore AI ready state');
  assert.equal(app.submitButton.disabled,true);
  app.node('ob-guidance-ai-input').value='This must not be submitted';
  assert.equal(app.hooks.submitAiQuestion(),false);
  assert.equal(app.hooks.newConversation(),false);
  assert.equal(app.node('ob-guidance-ai-input').value,'This must not be submitted');
  assert.equal(calls.filter(call=>call.method!=='GET').length,0,'Launch submits no conversation or answer request');
  assert.doesNotMatch(app.node('ob-guidance-ai-status').textContent,/ready and remains read-only|Guide mode is active/);
  paid=true;
  await app.hooks.loadAiStatus();
  assert.equal(app.hooks.assistantState().aiState,'ready','an authoritative enabled status after upgrade restores paid availability');
  assert.equal(app.submitButton.disabled,false);
  assert.equal(app.node('ob-guidance-practice').hidden,false);
  app.hooks.scrubGuidance();
}

{
  const calls=[];
  const app=runtime(async (url,init={})=>{
    calls.push({url,method:init.method||'GET'});
    if(url.includes('/bootstrap?'))return response(200,{success:true,schema_version:'personal-assistant.bootstrap.v1',enabled:false,configured:false,mode:{kind:'unavailable'},source:'launch_plan',reason_code:'launch_feature_not_included'});
    if(new URL(url).pathname==='/api/experts/me/dashboard')return response(200,{profile:{slug:'expert-a'}});
    throw new Error(`Unexpected assistant request: ${url}`);
  });
  await app.hooks.loadAssistantBootstrap(true,false);
  assert.equal(app.node('ob-guidance-ai-input').disabled,true,'bootstrap alone must enforce Launch exclusion');
  assert.equal(app.submitButton.disabled,true);
  assert.equal(app.hooks.assistantState().messages.length,0,'unavailable bootstrap must not invite the expert to ask AI questions');
  assert.equal(app.hooks.openAssistantAction('open-website-view'),true,'static navigation remains available');
  await settle();
  assert.equal(app.opened.length,1);
  assert.equal(calls.filter(call=>call.method!=='GET').length,0);
  app.hooks.scrubGuidance();
}

{
  const olderStatus=deferred();let statusReads=0,paid=false;
  const app=runtime(async url=>{
    if(url.endsWith('/expert-assistant/status')){
      statusReads+=1;
      return statusReads===1 ? olderStatus.promise : response(200,{success:true,enabled:true,configured:true,mode:'ai'});
    }
    if(url.includes('/bootstrap?'))return response(200,paid
      ? {schema_version:'personal-assistant.bootstrap.v1',mode:{kind:'ai'}}
      : {schema_version:'personal-assistant.bootstrap.v1',enabled:false,configured:false,mode:{kind:'unavailable'},source:'launch_plan'});
    throw new Error(`Unexpected assistant request: ${url}`);
  });
  const pendingStatus=app.hooks.loadAiStatus();
  await app.hooks.loadAssistantBootstrap(true,false);
  assert.equal(app.submitButton.disabled,true);
  olderStatus.resolve(response(200,{success:true,enabled:true,configured:true,mode:'ai'}));
  await pendingStatus;
  assert.equal(app.hooks.assistantState().aiState,'unavailable','an enabled response begun before a newer Launch exclusion cannot clear it');
  assert.equal(app.submitButton.disabled,true);
  assert.match(app.node('ob-guidance-ai-status').textContent,/not included in Launch/,'the current status region explains the exclusion');
  paid=true;
  await app.hooks.loadAiStatus();
  await settle();
  assert.equal(statusReads,2,'restoring paid access requires a new status read after the exclusion');
  assert.equal(app.hooks.assistantState().aiState,'ready');
  assert.equal(app.submitButton.disabled,false);
  app.hooks.scrubGuidance();
}

{
  const app=runtime(async ()=>response(503,{success:false,enabled:false,configured:false,mode:'unavailable',source:'authority_unavailable',error:'Assistant availability could not be verified.'}));
  await app.hooks.loadAiStatus();
  await settle();
  assert.equal(app.submitButton.disabled,true,'unverified entitlement cannot enable the composer');
  assert.match(app.node('ob-guidance-ai-status').textContent,/availability could not be verified/);
  assert.doesNotMatch(app.node('ob-guidance-ai-status').textContent,/Launch|Guide mode is active|ready and remains read-only/,'an authority failure is not mislabeled as a Launch contract');
  app.hooks.scrubGuidance();
}

{
  const calls=[],navigations=[],tabs=[];
  let savedActions=[],cancelNavigation=false;
  const app=runtime(async (url,init={})=>{
    calls.push({url,method:init.method || 'GET'});
    if(url.endsWith('/expert-assistant/status'))return response(200,{success:true,enabled:true,configured:true,mode:'ai'});
    if(url.includes('/bootstrap?'))return response(200,{schema_version:'personal-assistant.bootstrap.v1',profile:{history_enabled:false}});
    if(url.includes('/conversations/nav-history?'))return response(200,{messages:[{role:'assistant',content:'Review the matching records.',actions:savedActions}]});
    throw Error('Unexpected navigation request');
  });
  const panels=['pricing','sessions','contact-inbox','promotions','bookings'];
  const nav=panels.map(id=>{const n=app.node('nav-'+id);n.setAttribute('data-ob-panel',id);return n;});
  app.window.document.querySelectorAll=selector=>selector==='#view-3 .db-nav-item'?nav:[];
  app.window.dbNav=(_,id)=>{if(cancelNavigation)return false;navigations.push(id);return true;};
  app.window.OBServicesRatesTabs={select:id=>tabs.push(id)};
  app.window.OBPracticeSetup={active:()=>true,isBusy:()=>false,handle:()=>{throw Error('A navigation request started a setup action');},clear(){}};
  await app.hooks.loadAiStatus();await settle();
  function say(text){
    app.node('ob-guidance-ai-input').value=text;
    assert.equal(app.hooks.submitAiQuestion(),true);
    return app.hooks.assistantState().messages.at(-1);
  }
  assert.equal(say('Take me to rates').content,'Opened Services & Rates.');
  assert.equal(say('Take me there').content,'Opened Services & Rates.');
  assert.deepEqual(tabs,['rates','rates']);
  assert.deepEqual(navigations,['pricing','pricing']);
  app.window.obAssistantShowSetupTurn('assistant','Setup closed.','open-sessions');
  assert.equal(say('open it').content,'Opened Session History.');
  assert.equal(navigations.at(-1),'sessions');
  app.window.obAssistantShowSetupTurn('assistant','An unrelated answer.');
  assert.equal(say('take me there').choosingPage,true);
  assert.equal(say('Client inquiries').content,'Opened Client Inquiries.');
  app.hooks.newConversation();await settle();
  assert.equal(say('take me there').choosingPage,true,'a new conversation cannot borrow the last destination');
  cancelNavigation=true;
  assert.equal(say('go to the promotions page').content,'You’re still on the current page.');
  cancelNavigation=false;
  nav.find(n=>n.getAttribute('data-ob-panel')==='promotions').hidden=true;
  assert.match(say('open promotion codes').content,/unavailable/);
  nav.find(n=>n.getAttribute('data-ob-panel')==='promotions').hidden=false;
  savedActions=['open-session-history','open-bookings','create-support-request','bad-id'];
  app.hooks.openConversation('nav-history');await settle();
  const choice=say('Take me there');
  assert.equal(choice.choosingPage,true);
  assert.deepEqual(Array.from(choice.actions,a=>a.id),['open-sessions','open-bookings']);
  assert.equal(say('Session history').content,'Opened Session History.');
  savedActions=['open-pricing'];
  app.hooks.openConversation('nav-history');await settle();
  assert.equal(say('Take me there').content,'Opened Services & Rates.');
  assert.equal(calls.filter(c=>c.method!=='GET').length,0);
  app.hooks.scrubGuidance();
}

console.log('Personal Assistant boundaries, Launch exclusion, availability races, and static navigation tests passed.');
