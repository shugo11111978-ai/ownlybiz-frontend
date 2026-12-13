import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');

function section(pattern, label) {
  const match = html.match(pattern);
  assert(match, `${label} must exist`);
  return match[0];
}

const phase1 = section(
  /<script id="ownlybiz-expert-phase1-ux-20260913">([\s\S]*?)<\/script>/,
  'Phase 1 Personal Assistant runtime',
);
const launch = section(
  /<script id="ownlybiz-launch-center-v1">([\s\S]*?)<\/script>/,
  'Launch Status runtime',
);
const drawer = section(
  /<aside class="ob-guidance-drawer"[\s\S]*?<\/aside>/,
  'Personal Assistant drawer',
);
const phase1Styles = section(
  /<style id="ownlybiz-expert-phase1-ux-20260913-style">([\s\S]*?)<\/style>/,
  'Phase 1 Personal Assistant styles',
);
const assistantActions = section(
  /var ASSISTANT_ACTIONS=\{[\s\S]*?\n  \};/,
  'closed Personal Assistant action catalog',
);
const fallbackRequest = section(
  /function fallbackAssistantQuestion\([\s\S]*?\n  \}/,
  'compatibility request',
);

assert.equal((html.match(/id="ob-guidance-drawer"/g) || []).length, 1, 'one existing drawer remains the only dashboard assistant');
assert.doesNotMatch(html, /\bco[- ]?founder\b/i, 'the product never exposes the disallowed persona name');
assert.match(drawer, /Personal Assistant/);
assert.match(drawer, /I’m your personal assistant/);
assert.match(drawer, /id="ob-assistant-greeting">Hi there,/,'the empty state has a neutral greeting before verified personalization');
assert.match(drawer, /id="ob-assistant-invitation">How can I help today\?/,'the empty state invites a request rather than inserting a synthetic chat turn');
assert.doesNotMatch(drawer, /I know Ownlybiz, recognize your saved setup/,'the retired bootstrap sales pitch stays removed');
assert.match(drawer, /id="ob-assistant-practice-card" hidden/,'reviewed setup actions have a dedicated initially hidden card');
assert.match(drawer, /Only practice details you confirm are remembered/);
assert.match(drawer, /id="ob-assistant-memory-save">Confirm and save memory/);
assert.match(phase1, /changeHybridMemory\(\{operation:memoryEditId \? 'edit' : 'save',[^\n]+consent:true/,'memory submission remains an explicit confirmation');
assert.match(drawer, /role="log"[^>]*aria-label="Conversation with your Personal Assistant"/);
assert.match(drawer, /data-ob-assistant-conversation="new"/);
assert.match(drawer, /data-ob-assistant-conversation="history"/);
assert.match(drawer, /data-ob-assistant-profile-action="edit"/);
assert.match(drawer, /data-ob-assistant-profile-action="confirm-forget"/);
assert.match(drawer, /data-ob-assistant-onboarding|id="ob-guidance-onboarding-controls"/);
assert.match(drawer, /data-ob-assistant-goal="take_bookings"/);
assert.match(drawer, /id="ob-guidance-missing-context"/);
assert.match(drawer, /Add only the missing details/);
assert.match(drawer, /Shift|rows="2"|<textarea id="ob-guidance-ai-input"/, 'the composer supports a multiline accessible input');

for (const surface of [
  'website.overview',
  'website.design',
  'website.pages',
  'website.navigation',
  'website.domains',
  'website.seo',
  'website.media',
]) {
  assert(phase1.includes(surface) || phase1.includes(surface.replace('website.', '')), `surface catalog covers ${surface}`);
}
assert.match(phase1, /function surfaceId\(panel\)/);
assert.match(phase1, /var currentSurface=surfaceId\(\)/, 'every turn captures the live surface immediately before its request');
assert.match(phase1, /bootstrap\?surface_id='\+encodeURIComponent\(currentSurface\)/);
assert.match(fallbackRequest, /message:question/);
assert.match(fallbackRequest, /body\.conversation_id=null/,'stateless fallback must not attach a saved conversation ID');
assert.match(fallbackRequest, /request_id:currentRequestId/);
assert.match(fallbackRequest, /surface_id:currentSurface/);
assert.match(fallbackRequest, /body\.catalog_version=ASSISTANT_CATALOG_VERSION/);
{
  const requests=[];
  const fallback=vm.runInNewContext('('+fallbackRequest+')',{previousBusinessTopic:()=>null,aiMessages:[],ASSISTANT_CATALOG_VERSION:'fixture-catalog',request:(path,options,owner)=>requests.push({path,options,owner})});
  const owner={principal:'fixture-owner'},signal={};
  fallback('Question','dashboard.overview','request-1',owner,signal);
  assert.equal(requests[0].options.body.conversation_id,null);
  assert.equal(requests[0].options.body.catalog_version,'fixture-catalog');
  assert.equal(requests[0].owner,owner,'fallback preserves the captured identity fence');
  assert.equal(requests[0].options.signal,signal,'fallback preserves cancellation');
  fallback('Question','marketplace.today','request-2',owner,signal);
  assert.equal(Object.hasOwn(requests[1].options.body,'conversation_id'),false,'Marketplace cannot inherit private practice conversation history');
  assert.equal(Object.hasOwn(requests[1].options.body,'catalog_version'),false,'Marketplace stays in its separate guide scope');
}
assert.match(phase1, /conversations\/'\+encodeURIComponent\(id\)\+'\/messages/, 'history-backed turn endpoint is present');
assert.match(phase1, /\/api\/ai\/expert-assistant\/conversations\?limit=20/);
assert.match(phase1, /\/api\/ai\/expert-assistant\/messages\/'\+encodeURIComponent\(messageId\)\+'\/feedback/);

assert.doesNotMatch(assistantActions, /\b(?:href|url|selector|onclick)\s*:/i, 'the client catalog cannot contain arbitrary navigation material');
const backendActionIds = [
  'open-overview', 'open-growth-checklist', 'open-booking-timezone', 'open-live-session', 'open-bookings', 'open-sessions', 'open-pricing',
  'open-written-answers', 'open-group-sessions', 'open-group-usage', 'open-group-recordings', 'open-group-approvals', 'open-messages', 'open-client-inquiries',
  'open-clients', 'open-reviews', 'open-payments', 'open-payouts', 'open-plan-settings',
  'open-session-packages', 'open-prepaid-credit', 'open-promotions', 'open-free-minutes', 'open-website-editor', 'open-website-design',
  'open-website-pages', 'open-website-navigation', 'open-website-media', 'open-website-publish',
  'open-website-view', 'open-domain-settings', 'open-seo-settings', 'open-email-center',
  'open-email-contacts', 'open-email-templates', 'open-email-campaigns', 'open-email-journeys',
  'open-email-reports', 'open-analytics', 'open-marketplace', 'open-settings',
  'open-profile-settings', 'open-availability', 'open-website-settings', 'open-billing-settings',
  'open-email-settings', 'open-ai-settings', 'open-privacy-settings', 'open-security-settings',
  'open-marketplace-overview', 'open-marketplace-work', 'open-marketplace-clients', 'open-marketplace-readers',
  'open-marketplace-services', 'open-marketplace-finances', 'open-marketplace-website',
  'setup-custom-domain', 'create-support-request', 'setup-website-tracking',
];
const clientActionIds = [...assistantActions.matchAll(/^\s*'([^']+)'\s*:/gm)].map((match) => match[1]);
assert.deepEqual(clientActionIds.sort(), backendActionIds.sort(), 'the closed client allowlist exactly covers the backend actionIds contract');
const evaluatedActionCatalog = vm.runInNewContext(
  `(${assistantActions.replace(/^var ASSISTANT_ACTIONS=/, '').replace(/;$/, '')})`,
  Object.create(null),
);
for (const id of backendActionIds) {
  const action = evaluatedActionCatalog[id];
  assert(action, `${id} is recognized`);
  if(action.groupTab){assert.equal(action.panel,'group-sessions');assert(['credits','recordings','upcoming'].includes(action.groupTab),'Group destinations are closed client-owned tabs');}
  if(action.pricingTab){assert.equal(action.panel,'pricing');assert(['rates','packages','prepaid'].includes(action.pricingTab),'Pricing destinations are closed client-owned tabs');}
  const reviewedLocalFlow=['setup-custom-domain','create-support-request'].includes(id);
  assert.equal(Number(Boolean(action.panel))+Number(Boolean(action.setting)),reviewedLocalFlow?0:1,`${id} owns one internal destination or a known reviewed local flow`);
  if(action.marketplaceView){assert.equal(action.panel,'marketplace');assert(['today','work','clients','readers','settings','money','website'].includes(action.marketplaceView),'Marketplace destinations stay within known workspace views');}
  assert.deepEqual(
    Object.keys(action).filter((key) => !['label', 'panel', 'setting', 'focus', 'websiteSurface', 'emailTab', 'groupTab', 'pricingTab','marketplaceView'].includes(key)),
    [],
    `${id} contains only closed client-owned navigation metadata`,
  );
}
assert.equal(evaluatedActionCatalog['open-model-invented-url'], undefined, 'an unknown model-invented action has no destination');
assert.equal(evaluatedActionCatalog['open-pricing'].pricingTab,'rates');
assert.equal(evaluatedActionCatalog['open-session-packages'].pricingTab,'packages');
assert.equal(evaluatedActionCatalog['open-prepaid-credit'].pricingTab,'prepaid');
const openActionSource=section(/function openAssistantAction\(actionId\)\{[\s\S]*?\n  \}/,'assistant action execution');
{
  const calls=[];
  const root={dbNav(){calls.push('navigate');return false;},OBServicesRatesTabs:{select(key){calls.push(key);}}};
  const openAction=vm.runInNewContext('('+openActionSource+')',{root,cancelAssistantDestinationFocus:()=>{},assistantScrollPosition:()=>0,validatedAssistantAction:()=>({panel:'pricing',pricingTab:'packages'}),findDashboardNav:()=>({})});
  assert.equal(openAction('open-session-packages'),false);
  assert.deepEqual(calls,['navigate'],'a cancelled dashboard navigation cannot switch the underlying pricing tab');
}
assert.match(phase1, /if\(!Object\.hasOwn\(ASSISTANT_ACTIONS,id\)\)return null/);
assert.match(phase1, /if\(Object\.hasOwn\(LEGACY_ASSISTANT_ACTION_ALIASES,id\)\)id=LEGACY_ASSISTANT_ACTION_ALIASES\[id\]/, 'old action aliases normalize into the closed current catalog');
assert.match(phase1, /if\(known\.panel[\s\S]*?!findDashboardNav\(known\.panel\)\) return null/);
assert.match(phase1, /if\(known\.setting && !findSettingsNav\(known\.setting\)\) return null/);
assert.match(phase1, /data-ob-assistant-action/);
assert.match(phase1, /validatedAssistantAction\(next\.action_id\)/, 'the authoritative assistant next step owns its CTA');
assert.doesNotMatch(phase1, /next\.action_id\s*\|\|\s*launchNext\.action_id/, 'a welcome step without an action cannot inherit an unrelated Launch CTA');
assert.match(phase1, /onboardingStatus === 'not_started'\)\{ control\('Start guided setup'/, 'first-run onboarding keeps its dedicated guided-setup control');
assert.match(
  phase1,
  /if\(action\.panel === 'website-view'\)\{\s*return openAssistantWebsite\(\);/,
  'assistant View Website uses its exact-account fenced live-site opener',
);
assert.doesNotMatch(phase1, /root\._openMyWebsite\(\)/, 'assistant navigation never delegates to legacy mutable slug state');
assert.match(phase1, /function assistantWebsiteCacheKey\(operation\)[\s\S]*?operation\.principal[\s\S]*?operation\.identityGeneration[\s\S]*?operation\.credentialGeneration/);
assert.match(phase1, /assistantWebsiteSlugCache=Object\.create\(null\)/, 'identity teardown clears the account-scoped website slug cache');
assert.match(phase1, /assistantWebsiteRequestController\.abort\(\)/, 'identity teardown aborts an in-flight website lookup');
assert.match(phase1, /if\(generation !== guidanceGeneration \|\| !identityCurrent\(operation\)[\s\S]*?assistantWebsiteSlugCache\[cacheKey\]=\{slug:slug,primary_domain:[^;]+;[\s\S]*?if\(generation !== guidanceGeneration \|\| !identityCurrent\(operation\)\) return;[\s\S]*?root\.open/, 'a stale account response is rejected before cache writes and window opening');
assert.doesNotMatch(phase1, /raw\.(?:href|url)|action\.(?:href|url)|location\.href\s*=\s*(?:raw|action)/, 'server-returned locations are never followed');
assert.match(phase1, /That destination is not available for this account\. No action was taken\./, 'unknown or unavailable IDs fail closed');

assert.match(phase1, /\/api\/ai\/expert-assistant\/profile'\s*,\s*\{method:'PATCH'/);
assert.match(phase1, /expected_revision:profileRevision/);
assert.match(phase1, /primary_goal:null,practice_focus:null,ideal_client:null,launch_horizon:null/);
assert.match(phase1, /\/api\/ai\/expert-assistant\/onboarding'\s*,\s*\{method:'PATCH'/);
assert.match(phase1, /\['active','paused','dismissed'\]\.includes\(status\)/);
assert.doesNotMatch(phase1, /completed_step_id|mark_complete|website_published\s*:/, 'the Personal Assistant cannot forge setup completion or publish');

assert.match(phase1, /status === 'not_started'/, 'server onboarding state controls the first-run invitation');
assert.match(phase1, /liveWorkActive\(\) \|\| otherDialogOpen\(\)/, 'live work and other dialogs suppress automatic opening');
assert.match(phase1, /ob_personal_assistant_auto_open_v2_/, 'automatic opening is presentation-scoped and one-time per session/principal');
assert.doesNotMatch(phase1, /setBackgroundInert|\.inert\s*=|setAttribute\(['"]inert/, 'the complementary side rail never disables the dashboard');
assert.match(phase1, /document\.body\.classList\.add\('ob-guidance-open'\)/, 'opening the assistant uses only the non-blocking rail layout state');
assert.match(phase1, /document\.body\.classList\.remove\('ob-guidance-open'\)/, 'closing the assistant removes only its rail layout state');
assert.match(phase1, /Personal Assistant said:/, 'messages receive explicit accessible speaker labels');
assert.match(phase1, /assistantRequestController\.abort\(\)/, 'new conversations and identity teardown cancel in-flight assistant work');
assert.match(phase1, /exactCredential:true/, 'current credential fencing remains exact');
assert.match(phase1, /changed:resumeGuidanceForIdentity/);
assert.match(phase1, /credentialRotated:resumeGuidanceForIdentity/);
assert.doesNotMatch(phase1, /installDashboardBootstrapResume|PersonalAssistantResumeWrapped|previousDbNav=root\.dbNav|previousSettingsNav=root\.settingsNav|previousWebsiteTab=root\.weTabSwitch/, 'Personal Assistant uses direct lifecycle observation rather than wrapping dashboard functions');
assert.match(phase1, /function synchronizeNavigationState\(source\)[\s\S]*?scheduleAssistantBootstrap\(identity,true\)/, 'authoritative dashboard state resumes a post-login bootstrap without load-order hooks');
assert.match(phase1, /ownlybiz:surface-changed/, 'Personal Assistant follows the single canonical surface lifecycle event');
assert.match(phase1, /loadAssistantBootstrap\(true,allowAutoOpen !== false\)/, 'the resumed bootstrap may auto-open from authoritative onboarding state');

const resumeDecisionSource = section(
  /function identityResumeDecision\(current\)\{[\s\S]*?\n  \}/,
  'post-login identity decision',
);
const identityResumeDecision = vm.runInNewContext(
  `(${resumeDecisionSource})`,
  {
    clean: (value) => String(value == null ? '' : value).replace(/\s+/g, ' ').trim(),
    supportSessionActive: () => false,
    miniSuiteActive: () => false,
  },
);
assert.equal(identityResumeDecision({ role: 'expert', token: '' }), false, 'initial tokenless boot cannot schedule private guidance');
assert.equal(identityResumeDecision({ role: 'expert', token: 'new-expert-token' }), true, 'a later full-expert credential transition schedules guidance');
assert.equal(identityResumeDecision({ role: 'client', token: 'client-token' }), false, 'client credentials cannot bootstrap expert guidance');

const mergeBootstrapSource = section(
  /function mergeAssistantBootstrap\(current,data\)\{[\s\S]*?\n  \}/,
  'assistant bootstrap merge',
);
const mergeAssistantBootstrap = vm.runInNewContext(`(${mergeBootstrapSource})`, Object.create(null));
const mergedOnboarding = mergeAssistantBootstrap(
  { profile: { revision: 4, primary_goal: null }, onboarding: { revision: 4, status: 'not_started' } },
  { profile: { revision: 5, primary_goal: null }, onboarding: { revision: 5, status: 'active' } },
);
assert.equal(mergedOnboarding.profile.revision, 5, 'onboarding updates refresh the shared profile CAS revision');
assert.equal(mergedOnboarding.onboarding.status, 'active');
assert.match(phase1, /assistantBootstrap=mergeAssistantBootstrap\(assistantBootstrap,data\);\s*renderProfile\(assistantBootstrap,false\);\s*renderPracticeStatus\(assistantBootstrap\);/, 'onboarding success renders the full returned bootstrap before goal selection');

const historyTimestampSource = section(
  /function assistantHistoryTimestamp\(value\)\{[\s\S]*?\n  \}/,
  'assistant history timestamp formatter',
);
const assistantHistoryTimestamp = vm.runInNewContext(
  `(() => { const clean=(value)=>String(value==null?'':value).replace(/\\s+/g,' ').trim(); ${historyTimestampSource}; return assistantHistoryTimestamp; })()`,
  { Date, Number },
);
const readableHistoryTimestamp = assistantHistoryTimestamp('1789317433');
assert(readableHistoryTimestamp.length > 10, 'Unix seconds are expanded into a local date and time');
assert.notEqual(readableHistoryTimestamp, '1789317433', 'raw Unix seconds are never rendered to the user');
assert.equal(assistantHistoryTimestamp('not-a-date'), '', 'invalid history dates fail closed instead of exposing raw values');
assert.match(phase1, /date\.textContent=assistantHistoryTimestamp\(item\.updated_at \|\| item\.created_at\)/);
assert.match(
  phase1Styles,
  /\.ob-guidance-history-list small\{color:rgba\(250,247,242,\.52\);font-size:10px\}/,
  'history timestamps remain readable at normal-text contrast and size on the dark drawer',
);
assert.match(phase1, /function refreshConversationHistoryIfOpen\(\)[\s\S]*?history && !history\.hidden \? loadConversationHistory\(true\)/, 'only an open History panel refreshes immediately');
assert.match(phase1, /createConversation\(operation,null\)\.then\(function\(id\)[\s\S]*?startConversationView\(id\);[\s\S]*?refreshConversationHistoryIfOpen\(\)/, 'the current conversation changes only after the new saved conversation succeeds');
assert.match(phase1, /personal_assistant_conversation_limit_reached[\s\S]*?Delete one from History[\s\S]*?current conversation is still here/i, 'the 100-conversation boundary preserves the current chat and explains recovery');
assert.match(phase1, /personal_assistant_turn_limit_reached[\s\S]*?input\.value=question[\s\S]*?200 saved turns/, 'the 200-turn boundary restores the unsent question and explains recovery');
assert.match(section(/function submitAiQuestion\([\s\S]*?\n  \}/,'assistant turn handler'), /if\(data && Array\.isArray\(data\.suggestions\)\) renderStarters\(starterPrompts\(data\)\);[\s\S]*?refreshConversationHistoryIfOpen\(\);/, 'a completed turn refreshes an already-open History panel after rendering suggestions and memory');

assert.match(launch, /window\.ownlybizLaunchStatusSnapshot/);
assert.match(launch, /next_step:next\?\{title:next\.label,reason:'Continue your launch wizard\.',action_id:'open-overview'\}/);
assert.doesNotMatch(section(/function snapshot\(\)[\s\S]*?\n  function emit/, 'Launch navigation projection'), /action_id:'(?:publish|email)'/, 'Launch projection exposes navigation only, never publish or resend mutations');
assert.match(phase1, /readLaunchSnapshot\(\)/, 'the assistant can truthfully degrade to existing Launch Status state');

assert.doesNotMatch(phase1, /https?:\/\//, 'the Personal Assistant runtime has no hard-coded backend or production URL');
assert.doesNotMatch(phase1, /setInterval\s*\(/, 'the Personal Assistant adds no recurring installer or polling loop');
{
  const responseStatusSource=section(/function assistantResponseStatus\(data\)\{[\s\S]*?\n  \}/,'assistant response provenance');
  const responseStatus=vm.runInNewContext('('+responseStatusSource+')',{clean:value=>String(value||'').trim()});
  assert.match(responseStatus({mode:'guide'}),/Platform guidance.*no AI generation used/,'guide answers disclose their source');
  assert.match(responseStatus({mode:'degraded'}),/could not complete.*Navigation shortcuts remain available/,'unavailable AI never claims a completed answer');
  assert.match(responseStatus({fallback_reason:'request_replay'}),/not sent again/,'retry receipts do not imply another provider request');
}
assert.match(phase1, /support is contacted only when you submit the form|submitSupport/, 'support remains an explicit separate submission');

console.log('Expert Personal Assistant v2 contract and safety smoke passed.');
console.log('Persona, first-login state, surfaces, closed navigation, memory consent, history fallback, accessibility, and identity fencing verified.');
