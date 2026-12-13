import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.OWNLYBIZ_PLAYWRIGHT_PATH || 'playwright');
const source = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');

function extract(startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start);
  assert(start >= 0 && end > start, `Missing source range: ${startMarker}`);
  return source.slice(start, end + (endMarker.startsWith('\n}') ? 2 : 0));
}

function scriptById(id) {
  const match = source.match(new RegExp(`<script id=["']${id}["'][^>]*>([\\s\\S]*?)<\\/script>`));
  assert(match, `Missing script: ${id}`);
  return match[1];
}

const viewHtml = extract('<div class="view-panel" id="view-4">', '\n</div><!-- end view-4 -->');
const ratePolicy = scriptById('ownlybiz-rate-and-session-status-policy-20260827');
const canonicalApply = extract('var obPublicRenderLifecycle = { generation:0, current:null };', '\n}\nfunction obPublicLoaderApiBase');
const bookingSelector = scriptById('ob-expert-booking-selector-20260608-js');
const publicGate = scriptById('ownlybiz-expert-funnel-high-risk-20260610');
const marketplace = scriptById('ob-marketplace-mode-20260618');
const nativePage = extract("var _currentEpPage = 'home';", '\n// ===== CALENDAR =====');
const nativeContent = scriptById('ob-ai-website-editor-20260517');
const nativeBase = extract('window.obPublicExpertBrokenMediaUrls =', '\n// === END v18 ===');
assert.doesNotMatch(marketplace,/publicPageObserver|observePendingPublicPage|window\.showExpertPage\s*=/,'Marketplace routing uses direct native lifecycle integration');
assert.match(nativeContent,/marketplaceContentLifecycle\.complete\(marketplaceContent\)/,'real content renderer owns completion');
const nativeCompletion=marketplace.slice(marketplace.indexOf('window.obCompleteMarketplacePublicPage ='),marketplace.indexOf('window.obMarketplacePublicContentLifecycle ='));
assert.doesNotMatch(nativeCompletion,/schedulePublicSync|setTimeout|MutationObserver/,'native completion never schedules route repair');
assert.match(nativeCompletion,/renderPublicPicker\(\{deferredSync:false\}\)/,'native book completion opts out of inherited delayed correction');
assert.match(marketplace,/if\(!options \|\| options\.deferredSync !== false\) schedulePublicSync\(\);/,'legacy picker callers retain their existing deferred policy');

assert.match(publicGate, /function applyAcceptedPublicPayload\(data, slug, source\)/, 'public gate owns one accepted-payload entry point');
assert.doesNotMatch(publicGate, /window\._applyExpertWebsite\(cached\)/, 'cached public payloads must not bypass the canonical render lifecycle');
assert.equal((publicGate.match(/applyAcceptedPublicPayload\(/g) || []).length, 4, 'refresh, guarded load, and initial preload all use the canonical helper');

const browser = await chromium.launch({
  headless: true,
  ...(process.env.OWNLYBIZ_CHROME_PATH ? { executablePath: process.env.OWNLYBIZ_CHROME_PATH } : {}),
});

try {
  const context = await browser.newContext();
  await context.route('**/*', route => {
    if (route.request().isNavigationRequest() && route.request().url() === 'http://localhost/') {
      return route.fulfill({ status: 200, contentType: 'text/html', body: `<!doctype html><html><head></head><body>${viewHtml}</body></html>` });
    }
    return route.abort();
  });
  const page = await context.newPage();
  await page.goto('http://localhost/', { waitUntil: 'domcontentloaded' });
  await page.addScriptTag({ content: ratePolicy });
  await page.evaluate(() => {
    document.getElementById('view-4').classList.add('active');
    window.__OB_TEST_HOOKS__ = {};
    window.OWNLYBIZ_API_URL='https://synthetic.invalid';
    window.__fixtureProfiles={};window.__unexpectedRequests=0;
    window.__refreshPayloads=[];window.__refreshCalls=0;
    // Only explicit native public API shapes are served. Authority reads never consume the presence queue.
    window.fetch=async(input,options={})=>{
      const url=new URL(typeof input==='string'?input:input.url,location.origin);
      const fail=()=>{window.__unexpectedRequests++;throw new Error('Unexpected synthetic public request');};
      if(url.origin!=='https://synthetic.invalid'||String(options.method||'GET').toUpperCase()!=='GET')return fail();
      const status=url.pathname.match(/^\/api\/experts\/public-status\/(alpha|beta)$/);
      const profile=url.pathname.match(/^\/api\/experts\/(alpha|beta)$/);
      const slug=status?.[1]||profile?.[1],stored=window.__fixtureProfiles[slug];
      if(!stored||(!status&&!profile))return fail();
      let payload;
      if(status&&!url.search)payload={public_available:true};
      else if(profile&&!url.search)payload={expert:structuredClone(stored)};
      else if(profile&&/^\?marketplace_ts=\d+$/.test(url.search)){
        window.__refreshCalls++;
        if(window.__refreshPayloads.length>1)return fail();
        payload=window.__refreshPayloads.length?window.__refreshPayloads.shift():{expert:structuredClone(stored)};
        if(!payload?.expert||payload.expert.slug!==slug)return fail();
        window.__fixtureProfiles[slug]={...stored,...structuredClone(payload.expert)};
      }else return fail();
      return {ok:true,status:200,json:async()=>structuredClone(payload)};
    };
    // The native gate wraps this base renderer adapter; verification is never stubbed.
    window.loadExpertWebsite=()=>null;
    window.obIsPlatformRouteRoot = value => ['dash', 'admin', 'terms', 'privacy'].includes(String(value || '').toLowerCase());
    window.obMinuteText = (value, suffix = '') => `${Number(value)} min${suffix ? ` ${suffix}` : ''}`;
    window.setExpertOnlineStatus = () => {};
    window._markRouteReady = () => {};
    window._refreshPublicPage = () => {};
    window.stypeSelected=false;
    window.loadExpertOnlineStatus=()=>{}; // Presence transport is separately served by the native public gate fixture.
    window._applyExpertWebsite = data => {
      const expert = data?.expert || data || {};
      const content = typeof expert.website_content === 'string' ? JSON.parse(expert.website_content || '{}') : (expert.website_content || {});
      const labels = content.nav_labels || {};
      const pages = content.pages || {};
      document.querySelectorAll('#expert-site-links [data-ai-page-link]').forEach(link => link.closest('li')?.remove());
      document.querySelectorAll('#expert-site-links a[data-ob-expert-page]').forEach(link => {
        const key = link.getAttribute('data-ob-expert-page');
        link.textContent = labels[key] || ({ home: 'Home', about: 'About', services: 'Services', reviews: 'Reviews', book: 'Book a Session', contact: 'Contact' }[key] || key);
        if (link.parentElement) link.parentElement.style.display = pages[key] === false ? 'none' : '';
      });
      for (const custom of content.ai_pages || []) {
        if (!custom?.slug || custom.show_in_nav === false || custom.published === false) continue;
        const li = document.createElement('li');
        li.innerHTML = `<a data-ai-page-link="1" data-ob-expert-page="ai-${custom.slug}" href="#">${custom.nav_label || custom.title || custom.slug}</a>`;
        document.getElementById('expert-site-links').appendChild(li);
      }
      const serviceTitle = document.querySelector('#ep-services h1');
      if (serviceTitle) serviceTitle.textContent = content.svc_title || 'Services & Rates';
      const serviceSub = document.querySelector('#ep-services .services-full-sub');
      if (serviceSub) serviceSub.textContent = content.svc_subtitle || '';
      const aboutTitle = document.getElementById('ew-about-title');
      if (aboutTitle) aboutTitle.textContent = content.about_title || `About ${expert.name || 'this Expert'}`;
      const aboutSubtitle = document.getElementById('ew-about-subtitle');
      if (aboutSubtitle) aboutSubtitle.textContent = content.about_subtitle || '';
      const contactTitle = document.querySelector('#ep-contact h1');
      if (contactTitle) contactTitle.textContent = content.contact_heading || 'Get In Touch';
      document.querySelectorAll('#ep-services .service-big-card .btn').forEach((button, index) => {
        button.textContent = ['Start Chat', 'Call Now', 'Start Video', 'Book a Session'][index] || 'Start';
      });
    };
    window.openBookingOverlay = () => { window.__overlayOpenCount = (window.__overlayOpenCount || 0) + 1; };
    window.startLiveNow = window.openBookingOverlay;
    window.openBookLaterModal = () => { window.__bookLaterOpenCount = (window.__bookLaterOpenCount || 0) + 1; };
    window.obOdOpenPublic = () => { window.__writtenOpenCount = (window.__writtenOpenCount || 0) + 1; };
    window.selectStype = () => {};
  });
  await page.addScriptTag({ content: `${nativePage}\n${canonicalApply}\n${bookingSelector}\n${publicGate}\n${marketplace}` });

  const marketplaceA = {
    slug: 'alpha', name: 'Alpha Practice', rate_chat: 3, rate_voice: 4, rate_video: 5,
    chat_enabled: true, voice_enabled: true, video_enabled: true,
    website_content: {
      nav_labels: { services: 'Ways to connect' },
      svc_title: 'Alpha offerings',
      svc_subtitle: 'Private support from Alpha.',
      about_title: 'About Alpha Practice',
      ai_pages: [{ slug: 'alpha-guide', title: 'Alpha guide', nav_label: 'Alpha guide', published: true, show_in_nav: true }],
    },
    marketplace_public: {
      enabled: true,
      settings: { public_label: 'Meet the team', intro_text: 'Choose the right guide.' },
      experts: [
        { id: 'a1', display_name: 'A One', status: 'active', is_online: true, chat_enabled: true, voice_enabled: true, video_enabled: true, chat_pm: 3 },
        { id: 'a2', display_name: 'A Two', status: 'active', is_online: true, chat_enabled: true, voice_enabled: true, video_enabled: true, chat_pm: 4 },
      ],
    },
  };
  const plainB = {
    slug: 'beta', name: 'Beta Expert', rate_chat: 2, rate_voice: 3, rate_video: 4,
    chat_enabled: true, voice_enabled: true, video_enabled: true,
    website_content: {
      nav_labels: { services: 'Beta services', book: 'Talk to Beta' },
      ai_pages: [{ slug: 'beta-method', title: 'Beta method', nav_label: 'Beta method', published: true, show_in_nav: true }],
    },
  };

  await page.evaluate(profiles=>{window.__fixtureProfiles=profiles;},{alpha:marketplaceA,beta:plainB});

  await page.evaluate(payload => {
    window._browseExpert = payload.slug;
    window.obBeginPublicMarketplaceLoad(payload.slug);
    window.__fixtureProfiles[payload.slug]=structuredClone(payload);
    window.obApplyPublicExpertPayload(payload, payload.slug, {});
  }, marketplaceA);
  assert.equal(await page.locator('#view-4').evaluate(node => node.classList.contains('ob-mp-site-mode')), true);
  assert.equal(await page.locator('#ob-marketplace-home').count(), 1);
  assert.match(await page.locator('#expert-site-links').innerHTML(), /obMarketplaceNav/);
  assert.equal(await page.locator('#ep-services .service-big-card .btn').first().textContent(), 'View experts');

  await page.evaluate(payload => {
    window._browseExpert = payload.slug;
    window.obBeginPublicMarketplaceLoad(payload.slug);
    window.__fixtureProfiles[payload.slug]=structuredClone(payload);
    window.obApplyPublicExpertPayload(payload, payload.slug, {});
  }, plainB);
  const plainNav = await page.locator('#expert-site-links').innerHTML();
  assert(!plainNav.includes('obMarketplaceNav'), 'plain owner must not retain marketplace navigation handlers');
  assert.match(plainNav, /Beta services/);
  assert.match(plainNav, /Talk to Beta/);
  assert.match(plainNav, /Beta method/);
  assert(!plainNav.includes('Alpha guide'));
  assert.equal(await page.locator('#view-4').evaluate(node => node.classList.contains('ob-mp-site-mode')), false);
  assert.equal(await page.locator('#ob-marketplace-home').count(), 0);
  assert.equal(await page.locator('#ob-marketplace-picker').count(), 0);
  assert.equal(await page.locator('#ep-services .service-big-card .btn').first().textContent(), 'Start Chat');
  assert.deepEqual(await page.evaluate(() => ({ selected: window._selectedMarketplaceExpertId, selectedExpert: window._selectedMarketplaceExpert })), { selected: '', selectedExpert: null });

  await page.evaluate(payload => {
    window._browseExpert = payload.slug;
    window.obBeginPublicMarketplaceLoad(payload.slug);
    window.__fixtureProfiles[payload.slug]=structuredClone(payload);
    window.obApplyPublicExpertPayload(payload, payload.slug, {});
    window.obMarketplaceStartMini('a1', 'chat');
  }, marketplaceA);
  await page.evaluate(payload => {
    window._browseExpert = payload.slug;
    window.obBeginPublicMarketplaceLoad(payload.slug);
    window.__fixtureProfiles[payload.slug]=structuredClone(payload);
    window.obApplyPublicExpertPayload(payload, payload.slug, {});
  }, plainB);
  await page.waitForTimeout(90);
  assert.equal(await page.evaluate(() => window.__overlayOpenCount || 0), 0, 'an A action timer must not open over B');

  const disabledA = structuredClone(marketplaceA);
  disabledA.marketplace_public = { enabled: false, settings: { public_label: 'Disabled' }, experts: marketplaceA.marketplace_public.experts };
  await page.evaluate(payload => {
    window._browseExpert = payload.slug;
    window.obBeginPublicMarketplaceLoad(payload.slug);
    window.__fixtureProfiles[payload.slug]=structuredClone(payload);
    window.obApplyPublicExpertPayload(payload, payload.slug, {});
  }, marketplaceA);
  await page.evaluate(payload => {window.__fixtureProfiles[payload.slug]=structuredClone(payload);return window.obApplyPublicExpertPayload(payload, payload.slug, {});}, disabledA);
  assert.equal(await page.locator('#ob-marketplace-home').count(), 0, 'same-owner enabled→disabled must remove marketplace home');
  assert(!await page.locator('#expert-site-links').innerHTML().then(html => html.includes('obMarketplaceNav')));
  assert.equal(await page.locator('#ep-services h1').textContent(), 'Alpha offerings');
  assert.equal(await page.locator('#ep-services .services-full-sub').textContent(), 'Private support from Alpha.');
  assert.equal(await page.locator('#ew-about-title').textContent(), 'About Alpha Practice');

  for (const count of [0,1]) {
    const payload=structuredClone(marketplaceA);payload.is_online=false;payload.marketplace_public.experts=payload.marketplace_public.experts.slice(0,count);
    await page.evaluate(payload=>{window._browseExpert=payload.slug;window.__fixtureProfiles[payload.slug]=structuredClone(payload);window.obApplyPublicExpertPayload(payload,payload.slug,{});},payload);
    assert.equal(await page.locator('#ob-marketplace-home').count(),1,'published directory remains the sole public type with zero/one reader');
    assert.equal(await page.locator('#ob-marketplace-home .ob-mp-card').count(),count);
    assert.equal(await page.locator('#view-4').evaluate(n=>n.classList.contains('ob-mp-site-mode')),true);
    if(count)assert.equal(await page.locator('#ob-marketplace-home .ob-mp-status-pill').textContent(),'Online','owner offline does not make reader offline');
  }
  await page.waitForFunction(()=>!__OB_TEST_HOOKS__.marketplacePublicTransitions.state.publicRefreshInFlight);
  await page.evaluate(()=>{
    const hooks=__OB_TEST_HOOKS__.marketplacePublicTransitions,home=document.getElementById('ob-marketplace-home'),search=home.querySelector('input');
    window.__preservedHome=home;window.__preservedSearch=search;search.focus();search.value='unsaved search';
    const next=structuredClone(hooks.state.publicMarketplace);next.experts[0].is_online=false;
    window.__presenceGeneration=hooks.state.publicGeneration;window.__presenceFetchCount=__refreshCalls;
    __refreshPayloads.push({expert:{slug:'alpha',name:'Alpha Practice',marketplace_public:next}});
    hooks.state.publicRefreshAt=0;hooks.refresh();
  });
  await page.waitForFunction(()=>!__OB_TEST_HOOKS__.marketplacePublicTransitions.state.publicRefreshInFlight);
  const presenceRetained=await page.evaluate(()=>({fetch:__refreshCalls===__presenceFetchCount+1,generation:__OB_TEST_HOOKS__.marketplacePublicTransitions.state.publicGeneration===__presenceGeneration,home:__preservedHome===document.getElementById('ob-marketplace-home'),search:__preservedSearch===__preservedHome.querySelector('input'),focus:document.activeElement===__preservedSearch,value:__preservedSearch.value==='unsaved search'}));
  for(const [key,value]of Object.entries(presenceRetained))assert.equal(value,true,'actual refresh preserves '+key);
  assert.equal(await page.locator('#ob-marketplace-home .ob-mp-status-pill').textContent(),'Offline');
  await page.evaluate(()=>{const hooks=__OB_TEST_HOOKS__.marketplacePublicTransitions;hooks.renderHome();hooks.renderHome();});
  assert.equal(await page.locator('#ob-marketplace-home').count(),1,'repeated current render has one container');
  await page.evaluate(()=>{
    window.__activeReaderCall={session_id:'paid-reader-session',marketplace_expert_id:'a1',started_at:1000,rate_per_minute:3};window._obClientSessionSnapshot=window.__activeReaderCall;
    window.__sessionSocket={close(){throw Error('publication must not close session transport');}};window._obClientWs=window.__sessionSocket;
    window.obResetClientSessionTransport=()=>{throw Error('publication must not reset paid session');};
    window.__liveMedia=document.createElement('video');window.__liveMedia.dataset.fixture='active-call';document.body.appendChild(window.__liveMedia);
  });
  await page.evaluate(payload=>{
    const hooks=__OB_TEST_HOOKS__.marketplacePublicTransitions;
    window.__publicationGeneration=hooks.state.publicGeneration;window.__publicationFetchCount=__refreshCalls;
    __refreshPayloads.push({expert:payload});hooks.state.publicRefreshAt=0;hooks.refresh();
  },disabledA);
  await page.waitForFunction(()=>!__OB_TEST_HOOKS__.marketplacePublicTransitions.state.publicRefreshInFlight);
  assert.equal(await page.evaluate(()=>__refreshCalls===__publicationFetchCount+1&&__OB_TEST_HOOKS__.marketplacePublicTransitions.state.publicGeneration===__publicationGeneration+1),true,'actual publication refresh advances generation once');
  assert.equal(await page.locator('#ob-marketplace-home').count(),0);
  assert.equal(await page.evaluate(()=>_obClientSessionSnapshot===__activeReaderCall&&_obClientWs===__sessionSocket&&__liveMedia.isConnected&&_obClientSessionSnapshot.marketplace_expert_id==='a1'),true,'publication preserves canonical active reader session, transport, media and billing snapshot');

  await page.evaluate(async payload=>{
    history.replaceState({},'', '/alpha');window._browseExpert=payload.slug;window.__fixtureProfiles[payload.slug]=structuredClone(payload);await window.loadExpertWebsite('alpha');window.obApplyPublicExpertPayload(payload,payload.slug,{});
    window.obMarketplaceOpenProfilePage('a1');
    window.obMarketplaceNav('ai-alpha-guide');
    window.obApplyPublicExpertPayload(payload,payload.slug,{}); // Native profile commit precedes lazy native content renderer readiness.
  },marketplaceA);
  assert.equal(await page.locator('#ep-ai-alpha-guide').count(),0,'shared route stays pending until its real renderer loads');
  await page.addScriptTag({content:nativeContent});
  await page.waitForFunction(()=>window._currentEpPage==='ai-alpha-guide');
  assert.equal(await page.locator('#ep-ai-alpha-guide.active').count(),1,'native content-render lifecycle activates the pending shared route');
  assert.equal(await page.locator('#expert-site-links a[data-nav-key="ai-alpha-guide"]').count(),1,'shared nav entry appears once');
  assert.equal(await page.evaluate(()=>showExpertPage('ai-alpha-guide')),true,'native page function activates the shared page directly');
  assert.equal(await page.locator('#view-4 .expert-page.active').count(),1,'native lifecycle leaves exactly one active public page');
  assert.equal(await page.evaluate(()=>{const old=obPublicRenderLifecycle.current;obApplyPublicExpertPayload(old.expert,'alpha',{});const current=document.getElementById('ep-ai-alpha-guide');return obRenderAiPublicExtras(old.expert,old)===false&&current===document.getElementById('ep-ai-alpha-guide');}),true,'stale native content operation cannot replace the current page');
  await page.goBack();await page.waitForFunction(()=>__OB_TEST_HOOKS__.marketplacePublicTransitions.state.publicView==='profile');
  await page.goForward();await page.waitForFunction(()=>window._currentEpPage==='ai-alpha-guide');
  assert.equal(await page.evaluate(()=>__OB_TEST_HOOKS__.marketplacePublicTransitions.state.publicView),'grid','forward to content cannot stick on reader profile');
  await page.evaluate(()=>{window.__overlayOpenCount=0;obMarketplaceStartMini('a1','chat');obMarketplaceNav('ai-alpha-guide');});
  await page.waitForTimeout(90);assert.equal(await page.evaluate(()=>window.__overlayOpenCount),0,'old-page live callback cannot override shared content route');
  for(const action of ['live','booking','written']){
    await page.evaluate(action=>{
      window.__overlayOpenCount=0;window.__bookLaterOpenCount=0;window.__writtenOpenCount=0;
      if(action==='live')obMarketplaceStartMini('a1','chat');else if(action==='booking')obMarketplaceBookLater('a1');else obMarketplaceWritten('a1');
      obMarketplaceNav('ai-alpha-guide');
    },action);
    await page.waitForTimeout(90);
    assert.deepEqual(await page.evaluate(()=>[__overlayOpenCount,__bookLaterOpenCount,__writtenOpenCount]),[0,0,0],action+' same-URL navigation cancels queued CTA');
  }
  await page.evaluate(()=>{__overlayOpenCount=0;obMarketplaceStartMini('a1','chat');obMarketplaceNav('home');obMarketplaceNav('ai-alpha-guide');});
  await page.waitForTimeout(90);assert.equal(await page.evaluate(()=>__overlayOpenCount),0,'away and back to identical final URL does not revive queued CTA');
  await page.evaluate(()=>{__overlayOpenCount=0;obMarketplaceStartMini('a1','chat');window.__beforePopIntent=__OB_TEST_HOOKS__.marketplacePublicTransitions.state.publicActionSequence;dispatchEvent(new PopStateEvent('popstate'));});
  await page.waitForTimeout(90);assert.equal(await page.evaluate(()=>__overlayOpenCount===0&&__OB_TEST_HOOKS__.marketplacePublicTransitions.state.publicActionSequence===__beforePopIntent+1),true,'history navigation invalidates queued intent');
  await page.waitForFunction(()=>!__OB_TEST_HOOKS__.marketplacePublicTransitions.state.publicRefreshInFlight);
  await page.evaluate(()=>{
    const hooks=__OB_TEST_HOOKS__.marketplacePublicTransitions;
    if(window.__obPublicGateAllowedSlug!=='alpha'||window.__obPublicExpertUnavailableSlug==='alpha'||!window.obPublicApplyAccepted(window.__fixtureProfiles.alpha))throw new Error('Native public authority precondition');
    hooks.state.publicRefreshAt=Date.now();
    __overlayOpenCount=0;obMarketplaceStartMini('a1','chat');window.__queuedIntent=hooks.state.publicActionSequence;window.__queuedGeneration=hooks.state.publicGeneration;window.__queuedFetchCount=__refreshCalls;
    const next=structuredClone(hooks.state.publicMarketplace);next.experts.find(reader=>reader.id==='a2').is_online=false;
    __refreshPayloads.push({expert:{slug:'alpha',name:'Alpha Practice',marketplace_public:next}});hooks.state.publicRefreshAt=0;hooks.refresh();
  });
  await page.waitForFunction(()=>!__OB_TEST_HOOKS__.marketplacePublicTransitions.state.publicRefreshInFlight);
  await page.waitForTimeout(90);
  const presenceCheckpoint=await page.evaluate(()=>({
    overlayOpenedOnce:__overlayOpenCount===1,
    exactlyOneRefresh:__refreshCalls===__queuedFetchCount+1,
    queueConsumed:__refreshPayloads.length===0,
    intentUnchanged:__OB_TEST_HOOKS__.marketplacePublicTransitions.state.publicActionSequence===__queuedIntent,
    generationUnchanged:__OB_TEST_HOOKS__.marketplacePublicTransitions.state.publicGeneration===__queuedGeneration
  }));
  const checkpointPath=process.env.OWNLYBIZ_SYNTHETIC_CHECKPOINT_PATH;
  assert(checkpointPath&&path.isAbsolute(checkpointPath),'reviewed controller-owned checkpoint path required');
  fs.writeFileSync(checkpointPath,JSON.stringify({checkpoint:'public_presence_preserves_start',...presenceCheckpoint})+'\n',{flag:'wx',mode:0o600});
  assert.equal(Object.values(presenceCheckpoint).every(value=>value===true),true,'unrelated reader presence refresh preserves valid queued start');
  for(const disposition of ['offline','busy']){
    await page.evaluate(disposition=>{
      const hooks=__OB_TEST_HOOKS__.marketplacePublicTransitions;
      const eligible=structuredClone(hooks.state.publicMarketplace);
      Object.assign(eligible.experts.find(reader=>reader.id==='a1'),{is_online:true,reader_presence_status:'online'});
      __refreshPayloads.push({expert:{slug:'alpha',name:'Alpha Practice',marketplace_public:eligible}});hooks.state.publicRefreshAt=0;hooks.refresh();
    },disposition);
    await page.waitForFunction(()=>!__OB_TEST_HOOKS__.marketplacePublicTransitions.state.publicRefreshInFlight);
    await page.evaluate(disposition=>{
      const hooks=__OB_TEST_HOOKS__.marketplacePublicTransitions;
      hooks.state.publicRefreshAt=Date.now();__overlayOpenCount=0;obMarketplaceStartMini('a1','chat');
      window.__selectedRaceFetchCount=__refreshCalls;window.__selectedRaceIntent=hooks.state.publicActionSequence;window.__selectedRaceGeneration=hooks.state.publicGeneration;
      const next=structuredClone(hooks.state.publicMarketplace),selected=next.experts.find(reader=>reader.id==='a1');
      if(disposition==='offline')selected.is_online=false;else selected.reader_presence_status='busy';
      __refreshPayloads.push({expert:{slug:'alpha',name:'Alpha Practice',marketplace_public:next}});hooks.state.publicRefreshAt=0;hooks.refresh();
    },disposition);
    await page.waitForFunction(()=>!__OB_TEST_HOOKS__.marketplacePublicTransitions.state.publicRefreshInFlight);
    await page.waitForTimeout(90);
    assert.equal(await page.evaluate(()=>__overlayOpenCount===0&&__refreshCalls===__selectedRaceFetchCount+1&&__refreshPayloads.length===0&&__OB_TEST_HOOKS__.marketplacePublicTransitions.state.publicActionSequence===__selectedRaceIntent&&__OB_TEST_HOOKS__.marketplacePublicTransitions.state.publicGeneration===__selectedRaceGeneration),true,'latest selected reader '+disposition+' cancels queued live admission without navigation');
  }
  await page.evaluate(()=>{
    const hooks=__OB_TEST_HOOKS__.marketplacePublicTransitions,next=structuredClone(hooks.state.publicMarketplace);
    Object.assign(next.experts.find(reader=>reader.id==='a1'),{is_online:true,reader_presence_status:'online'});
    __refreshPayloads.push({expert:{slug:'alpha',name:'Alpha Practice',marketplace_public:next}});hooks.state.publicRefreshAt=0;hooks.refresh();
  });
  await page.waitForFunction(()=>!__OB_TEST_HOOKS__.marketplacePublicTransitions.state.publicRefreshInFlight);
  await page.evaluate(()=>{__overlayOpenCount=0;__bookLaterOpenCount=0;obMarketplaceStartMini('a1','chat');obMarketplaceBookLater('a1');});
  await page.waitForTimeout(90);assert.deepEqual(await page.evaluate(()=>[__overlayOpenCount,__bookLaterOpenCount]),[0,1],'new queued CTA supersedes the previous intent');
  assert.equal(await page.evaluate(()=>_obClientSessionSnapshot===__activeReaderCall&&_obClientWs===__sessionSocket&&__liveMedia.isConnected&&_obClientSessionSnapshot.started_at===1000&&_obClientSessionSnapshot.rate_per_minute===3),true,'queued intent fencing never resets active paid media or billing identity');
  await page.evaluate(()=>history.replaceState({},'', '/'));

  const blocked = { ...plainB, slug: 'blocked', name: 'Blocked Expert', service_pause: { blocked: true, message: 'Paused for testing.' } };
  await page.evaluate(payload => {
    window._browseExpert = payload.slug;
    window.obBeginPublicMarketplaceLoad(payload.slug);
    window.__fixtureProfiles[payload.slug]=structuredClone(payload);
    window.obApplyPublicExpertPayload(payload, payload.slug, {});
  }, blocked);
  assert.equal(await page.locator('#ob-book-unavailable-card').count(), 1);
  await page.evaluate(payload => {
    window._browseExpert = payload.slug;
    window.obBeginPublicMarketplaceLoad(payload.slug);
    window.__fixtureProfiles[payload.slug]=structuredClone(payload);
    window.obApplyPublicExpertPayload(payload, payload.slug, {});
  }, plainB);
  assert.equal(await page.locator('#booking-main-layout #stype-grid').count(), 1, 'blocked→eligible must restore the canonical booking layout');
  assert.equal(await page.locator('#booking-main-layout').getAttribute('data-ob-booking-blocked'), null);

  await page.evaluate(() => {
    window.__realUnavailableRenderer = window.obRenderPublicBookUnavailable;
    window.obRenderPublicBookUnavailable = () => false;
    document.getElementById('ew-hero-cta').textContent = 'Start Session Now';
    window.__heroCtaBeforeBlock = document.getElementById('hero-primary-btn').innerHTML;
  });
  await page.evaluate(payload => window._applyExpertWebsite(payload), blocked);
  assert.equal(await page.locator('#hero-primary-btn #ew-hero-cta').count(), 0, 'fallback setup must exercise nested CTA replacement');
  await page.evaluate(payload => window._applyExpertWebsite(payload), plainB);
  assert.equal(await page.locator('#hero-primary-btn').innerHTML(), await page.evaluate(() => window.__heroCtaBeforeBlock), 'fallback clear must restore nested CTA DOM exactly');
  assert.equal(await page.locator('#expert-site-links a[data-ob-expert-page="book"]').evaluate(link => link.style.display), '');

  // Exercise the actual base renderer's early hidden-page navigation, followed by
  // the actual content renderer, inside the same accepted native transaction.
  await page.evaluate(()=>{window.obRenderPublicBookUnavailable=window.__realUnavailableRenderer;});
  await page.addScriptTag({content:nativeBase});
  const nativeA=structuredClone(marketplaceA);
  nativeA.website_content.pages={about:false};
  nativeA.website_content.nav_labels.book='Talk to Alpha';
  for(let repeat=0;repeat<2;repeat++){
    await page.evaluate(async payload=>{
      history.replaceState({},'', '/alpha/alpha-guide');window._browseExpert=payload.slug;
      window.__fixtureProfiles[payload.slug]=structuredClone(payload);await loadExpertWebsite(payload.slug);
      document.querySelectorAll('#view-4 .expert-page').forEach(node=>node.classList.toggle('active',node.id==='ep-about'));
      window._currentEpPage='about';
      obApplyPublicExpertPayload(payload,payload.slug,{});
    },nativeA);
    assert.equal(await page.locator('#ep-ai-alpha-guide.active').count(),1,'native base early navigation preserves the final shared-content route');
    assert.equal(await page.locator('#expert-site-links a[data-nav-key="book"]').count(),1,'repeated native Marketplace apply has one book link');
    assert.equal(await page.evaluate(()=>__OB_TEST_HOOKS__.marketplacePublicTransitions.state.publicRenderPending===null),true,'accepted native render releases shell ownership');
  }
  const nativeSolo=structuredClone(nativeA);nativeSolo.marketplace_public.enabled=false;
  await page.evaluate(payload=>{window.__fixtureProfiles[payload.slug]=structuredClone(payload);obApplyPublicExpertPayload(payload,payload.slug,{});},nativeSolo);
  assert.equal(await page.locator('#expert-site-links a[data-ob-expert-page="book"]').count(),1,'same-owner Marketplace to solo restores the native book anchor');
  assert.equal(await page.locator('#expert-site-links a[data-ob-expert-page="book"]').textContent(),'Talk to Alpha','solo snapshot captures completed owner-specific native labels');
  assert(!await page.locator('#expert-site-links').innerHTML().then(html=>html.includes('obMarketplaceNav')),'solo restores native handlers');
  assert.equal(await page.locator('#ep-ai-alpha-guide.active').count(),1,'shared content stays available in solo publication');
  await page.evaluate(payload=>{
    window.__fixtureProfiles[payload.slug]=structuredClone(payload);obApplyPublicExpertPayload(payload,payload.slug,{});
    const saved=window.obApplyWebsiteFoundation;
    try{
      window.obApplyWebsiteFoundation=()=>{throw new Error('Synthetic native render failure');};
      try{obApplyPublicExpertPayload(payload,payload.slug,{});}catch(error){if(error.message!=='Synthetic native render failure')throw error;}
    }finally{window.obApplyWebsiteFoundation=saved;}
  },nativeA);
  assert.equal(await page.evaluate(()=>__OB_TEST_HOOKS__.marketplacePublicTransitions.state.publicRenderPending===null),true,'native render failure always releases ownership');
  await page.evaluate(payload=>{obApplyPublicExpertPayload(payload,payload.slug,{});showExpertPage('book');},nativeA);
  assert.equal(await page.locator('#ep-book.active').count(),1,'navigation remains usable after native failure recovery');
  assert.equal(await page.evaluate(payload=>{
    const first=obPreparePublicMarketplacePayload(payload),second=obPreparePublicMarketplacePayload(payload);
    obFinalizePublicMarketplacePayload(first);obReleasePublicMarketplacePayload(first);
    const newerStillOwned=__OB_TEST_HOOKS__.marketplacePublicTransitions.state.publicRenderPending===second;
    obBeginPublicMarketplaceLoad('beta');obReleasePublicMarketplacePayload(second);
    return newerStillOwned&&__OB_TEST_HOOKS__.marketplacePublicTransitions.state.publicRenderPending===null;
  },nativeA),true,'stale completion cannot release a newer generation and owner cancellation releases ownership');
  await page.evaluate(async payload=>{
    history.replaceState({},'', '/beta/beta-method');window._browseExpert=payload.slug;
    window.__fixtureProfiles[payload.slug]=structuredClone(payload);await loadExpertWebsite(payload.slug);obApplyPublicExpertPayload(payload,payload.slug,{});
  },plainB);
  assert.equal(await page.locator('#expert-site-links a[data-ob-expert-page="book"]').count(),1,'next owner retains native book anchor after stale-owner cancellation');
  assert.equal(await page.locator('#expert-site-links a[data-ob-expert-page="book"]').textContent(),'Talk to Beta');
  assert.equal(await page.locator('#ep-ai-beta-method.active').count(),1,'next owner native shared route renders once');
  assert(!await page.locator('#expert-site-links').innerHTML().then(html=>html.includes('Alpha guide')),'previous owner content navigation is removed');
  assert.equal(await page.evaluate(()=>_obClientSessionSnapshot===__activeReaderCall&&_obClientWs===__sessionSocket&&__liveMedia.isConnected&&_obClientSessionSnapshot.started_at===1000),true,'native shell ownership never changes paid session identity, transport, media or start time');

  assert.equal(await page.evaluate(()=>__unexpectedRequests),0,'all native requests match explicit synthetic public routes');
  assert.equal(await page.evaluate(()=>__refreshPayloads.length),0,'all queued Marketplace refresh responses were consumed');
  console.log(JSON.stringify({
    status: 'PASS',
    transitions: ['marketplace A → plain B', 'marketplace action A → B before timer', 'same-owner enabled → disabled', 'booking blocked → eligible', 'fallback nested CTA restore'],
    network: 'offline and all requests aborted',
  }));
} finally {
  await browser.close();
}
