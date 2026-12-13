/* Optional expert customer events. Commerce never waits on this module. */
(function (root) {
  'use strict';
  if (root.OBExpertTracking) return;
  const API = String(root.OWNLYBIZ_API_URL || root._OB_BACKEND || '').replace(/\/$/, '') + '/api';
  const verifiedNames = new Set([
    'begin_checkout',
    'booking_confirmed',
    'purchase',
    'refund',
    'session_started',
    'session_completed',
    'reading_delivered',
  ]);
  const names = new Set([
    'page_view',
    'view_item',
    'select_item',
    'generate_lead',
    'sign_up',
    ...verifiedNames,
  ]);
  const services = new Set([
    'chat',
    'voice',
    'video',
    'written',
    'group',
    'package',
    'topup',
    'booking',
    'website',
  ]);
  const providers = new Set(['ga4', 'google_ads', 'meta', 'gtm', 'tiktok', 'microsoft_uet']);
  const frames = new Map(),
    delivered = new Map(),
    pendingPublicEvents = new Map();
  let site = null,
    grant = null,
    grantVerified = false,
    pendingGrant = null,
    pendingPoll = null,
    epoch = 0,
    choiceKey = '',
    pagePath = '',
    pageEvent = null;
  let measurementLifetime = new AbortController();
  let lastPublicActivity = null;
  let nextBackgroundPoll = 0,
    checkoutPollUntil = 0;
  let registered = false,
    testNonce = '';
  const uuid = () => root.crypto.randomUUID();
  const sourceId = /^[A-Za-z0-9_-]{1,128}$/;
  const bindingKey = 'ob_expert_bound_commerce_v1';
  let commerceBinding = null, commercePoll = null, commerceBatch = null, nextCommercePoll = 0;
  try { commerceBinding = JSON.parse(sessionStorage.getItem(bindingKey)); } catch (_) {}
  function trustedDashboardOrigin(url) {
    return url.origin === location.origin && url.protocol === 'https:' &&
      /^(?:ownlybiz\.com|www\.ownlybiz\.com|ownlybiz\.vercel\.app|ownlybiz-[a-z0-9-]+-shugo11111978-4289s-projects\.vercel\.app)$/.test(url.hostname);
  }

  try {
    const m = location.hash.match(/^#ob_tracking_test=([a-f0-9-]{36})$/);
    if (m) {
      if (trustedDashboardOrigin(location)) testNonce = m[1];
      history.replaceState(history.state, '', location.pathname + location.search);
    }
  } catch (_) {}

  function notify(status, provider, event) {
    if (testNonce && root.opener)
      try {
        root.opener.postMessage(
          {
            type: 'ob:tracking:test',
            nonce: testNonce,
            status,
            provider: provider || '',
            event: event || '',
          },
          location.origin
        );
      } catch (_) {}
  }
  function state() {
    try {
      const s = root.obExpertTrackingState?.();
      return s ? { ...s, marketing: s.marketing === true && navigator.globalPrivacyControl !== true } : null;
    } catch (_) {
      return null;
    }
  }
  function client() {
    try {
      const c = root.OB_CLIENT_CONTEXT?.capture('expert-tracking');
      return c?.token &&
        c.role === 'client' &&
        (!root.OB_CLIENT_CONTEXT.isCurrent || root.OB_CLIENT_CONTEXT.isCurrent(c, { exactCredential: true }))
        ? c
        : null;
    } catch (_) {
      return null;
    }
  }
  function sameClient(c) {
    const now = client();
    return (
      !!now &&
      !!c &&
      !c.signal?.aborted &&
      now.token === c.token &&
      now.principal === c.principal &&
      (!root.OB_CLIENT_CONTEXT.isCurrent || root.OB_CLIENT_CONTEXT.isCurrent(c, { exactCredential: true }))
    );
  }
  function eligible(s) {
    return !!(s?.slug && s.publicContext && s.eligible && s.updatedAt && (s.analytics || s.marketing));
  }
  function permissions(s) {
    return s ? JSON.stringify([s.slug, s.updatedAt, !!s.analytics, !!s.marketing, s.policyRevision]) : '';
  }
  function stamp(s, revision) {
    return JSON.stringify([permissions(s), revision]);
  }
  function current(s) {
    const now = state();
    return eligible(now) && permissions(now) === permissions(s) && now.slug === site?.slug;
  }
  function allowed(c, a, m) {
    return c.provider === 'gtm' ? a && m : c.purpose === 'analytics' ? a : c.purpose === 'marketing' && m;
  }
  function native(c) {
    return c && c.provider !== 'ga4' && providers.has(c.provider) && (c.provider === 'gtm' || c.route === 'native');
  }
  function directGa4(connections) {
    return connections.find(c => c.provider === 'ga4' && c.route === 'native' &&
      c.transport === 'measurement_protocol' && c.purpose === 'analytics');
  }
  function storageKey(slug) {
    return 'ob_expert_event_receipt_v1:' + slug;
  }
  function readGrant(slug) {
    try {
      const g = JSON.parse(sessionStorage.getItem(storageKey(slug)) || 'null');
      return g?.slug === slug && g.expiresAt > Date.now() / 1000 + 5 ? g : null;
    } catch (_) {
      return null;
    }
  }
  function store(g) {
    try {
      sessionStorage.setItem(storageKey(g.slug), JSON.stringify(g));
    } catch (_) {}
  }
  function api(path, body, c, lifetime) {
    const headers = { 'Content-Type': 'application/json' };
    if (c) {
      if (!sameClient(c)) return Promise.reject(new Error('Client changed'));
      headers.Authorization = 'Bearer ' + c.token;
    }
    const controller = new AbortController(), abort = () => controller.abort();
    const timer = setTimeout(abort, lifetime || path==='outcomes' ? 10000 : 5000);
    if (lifetime?.aborted) abort();
    else lifetime?.addEventListener('abort',abort,{once:true});
    return fetch(API + '/expert-tracking/' + path, {
      method: 'POST',
      headers,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      body: JSON.stringify(body),
      signal: controller.signal,
    }).then((r) => {
      if (!r.ok) throw new Error('Tracking unavailable');
      return r.status === 204 ? {} : r.json();
    }).finally(() => { clearTimeout(timer); lifetime?.removeEventListener('abort',abort); });
  }
  function revoke(g) {
    if (!g?.receipt) return;
    if (readGrant(g.slug)?.receipt === g.receipt)
      try {
        sessionStorage.removeItem(storageKey(g.slug));
      } catch (_) {}
    void api('revoke', { slug: g.slug, receipt: g.receipt }).catch(() => {});
  }
  function removeFrames() {
    for (const f of frames.values()) f.node.remove();
    frames.clear();
  }
  function invalidate(revokeGrant) {
    epoch++;
    measurementLifetime.abort();
    measurementLifetime = new AbortController();
    lastPublicActivity = null;
    grantVerified = false;
    pendingGrant = null;
    pendingPoll = null;
    pendingPublicEvents.clear();
    removeFrames();
    if (revokeGrant) {
      revoke(grant);
      grant = null;
    }
  }
  function resetSite() {
    nextBackgroundPoll = 0;
    checkoutPollUntil = 0;
    invalidate(true);
    site = null;
    choiceKey = '';
    pagePath = '';
    pageEvent = null;
    delivered.clear();
  }
  function safePage(s) {
    const parts = location.pathname.split('/').filter(Boolean);
    if (parts[0] === s.slug) parts.shift();
    const section =
      parts.length === 0
        ? 'home'
        : parts.length === 1 && /^(about|services|reviews|book|contact|terms|privacy|refunds)$/.test(parts[0])
          ? parts[0]
          : 'offer';
    const path = section === 'home' ? '/' : '/' + section;
    return {
      page_location: location.origin + path,
      page_title: section === 'home' ? 'Expert website' : section,
      page_path: path,
    };
  }
  function anonymousId(s, purpose) {
    const key = 'ob_expert_event_visitor_v1:' + s.slug + ':' + purpose;
    try {
      let id = localStorage.getItem(key);
      if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id || '')) {
        id = uuid();
        localStorage.setItem(key, id);
      }
      return id;
    } catch (_) {
      return uuid();
    }
  }
  function eraseDenied(s) {
    if (!s.analytics) {
      try { sessionStorage.removeItem(visitKey(s.slug)); } catch (_) {}
      if (lastPublicActivity?.slug === s.slug) lastPublicActivity=null;
    }
    for (const p of ['analytics', 'marketing'])
      if (!s[p])
        try {
          localStorage.removeItem('ob_expert_event_visitor_v1:' + s.slug + ':' + p);
        } catch (_) {}
  }
  function visitKey(slug) {
    return 'ob_expert_ga4_session_v1:' + slug;
  }
  // This per-tab session belongs to one consented, pseudonymous visitor at one expert.
  // Private payment outcomes reuse it without measuring time spent in the private room.
  function ga4Visit(g, publicEvent) {
    if (!g?.analytics || !g.ga4) return null;
    const id = anonymousId(g, 'analytics'), key = visitKey(g.slug), now = Date.now();
    let visit;
    try { visit = JSON.parse(sessionStorage.getItem(key)); } catch (_) {}
    const usable = visit?.id === id && Number.isSafeInteger(visit.start) && visit.start > 0 &&
      visit.start <= now / 1000 && visit.start >= now / 1000 - 7 * 86400 &&
      Number.isFinite(visit.last) && visit.last <= now;
    if (!publicEvent && !usable) return null;
    if (!usable || (publicEvent && now - visit.last >= 30 * 60000))
      visit = {id, start:Math.floor(now / 1000), last:now};
    let engagement = 1;
    if (publicEvent) {
      if (lastPublicActivity?.slug === g.slug && lastPublicActivity.start === visit.start &&
          document.visibilityState === 'visible')
        engagement = Math.max(1, Math.min(60000, now - lastPublicActivity.at));
      lastPublicActivity = document.visibilityState === 'visible' ? {slug:g.slug,start:visit.start,at:now} : null;
      visit.last = now;
      try { sessionStorage.setItem(key, JSON.stringify(visit)); } catch (_) {}
    }
    return {client_id:id, session_id:visit.start, engagement_time_msec:engagement};
  }
  function recordDelivery(key) {
    delivered.set(key,true);
    if (delivered.size > 2048) delivered.delete(delivered.keys().next().value);
  }
  function reportGa4(status, name) {
    if (['google_received','already_attempted','delivery_unconfirmed'].includes(status) && names.has(name))
      notify(status,'ga4',name);
  }
  function reportCommerce(response) {
    if (!Array.isArray(response.ga4_deliveries)) return;
    for (const item of response.ga4_deliveries.slice(0,100))
      if (verifiedNames.has(item?.name)) reportGa4(item.status,item.name);
  }
  function sendPublic(event,s) {
    for (const f of frames.values()) send(f,event);
    const g=grant, connection=site && directGa4(site.connections);
    if (verifiedNames.has(event.name) || !connection || !current(s) || !s.analytics || !g?.analytics ||
        !grantVerified || !g.ga4 || g.expiresAt <= Date.now()/1000 || g.stamp !== stamp(s,site.revision)) return;
    const {event_id:id,service_type,page_path}=event.parameters, key='ga4:'+connection.id+'|'+id;
    if (delivered.has(key)) return;
    const visit=ga4Visit(g,true);
    if (!visit) return;
    recordDelivery(key); // A lost HTTP reply could follow a provider submission. Never replay on refresh.
    const lifetime=measurementLifetime.signal;
    void api('ga4',{slug:g.slug,receipt:g.receipt,revision:g.revision,gpc:navigator.globalPrivacyControl===true,
      event:{name:event.name,id,service_type,page_path},...visit},null,lifetime)
      .then(result=>{if (!lifetime.aborted && current(s) && grant===g) reportGa4(result.status,event.name);})
      .catch(()=>{if (!lifetime.aborted && current(s) && grant===g) reportGa4('delivery_unconfirmed',event.name);});
  }
  function outcomesBody(g) {
    const context=ga4Visit(g,false);
    return {slug:g.slug,receipt:g.receipt,gpc:navigator.globalPrivacyControl===true,...(context ? {ga4:context} : {})};
  }
  function normalize(name, input, verified) {
    if (!names.has(name) || verifiedNames.has(name) !== verified) return null;
    const p = { service_type: services.has(input?.service_type) ? input.service_type : 'website' };
    const id = verified ? input?.id : null;
    p.event_id = typeof id === 'string' && /^[a-f0-9]{32,64}$/.test(id) ? id : uuid();
    if (verified) {
      if (typeof input.transaction_id === 'string' && /^[a-f0-9]{32,64}$/.test(input.transaction_id))
        p.transaction_id = input.transaction_id;
      if (
        Number.isFinite(input.value) &&
        input.value >= 0 &&
        input.value <= 10000000 &&
        /^[A-Z]{3}$/.test(input.currency)
      ) {
        p.value = input.value;
        p.currency = input.currency;
      }
    }
    return { name, parameters: p };
  }
  function frameCurrent(f, s) {
    if (f.batch) return frames.get(f.key) === f && activeCommerceBatch(f.batch);
    return !!(
      frames.get(f.key) === f &&
      current(s) &&
      grant &&
      grantVerified &&
      grant.stamp === stamp(s, site.revision) &&
      grant.expiresAt > Date.now() / 1000 &&
      allowed(f.connection, s.analytics && grant.analytics, s.marketing && grant.marketing)
    );
  }
  function send(f, event) {
    const s = state();
    if (
      !frameCurrent(f, s) ||
      (f.batch && (!event.lease || !verifiedNames.has(event.name))) ||
      (event.destinations && !event.destinations.includes(f.connection.provider))
    )
      return;
    if (f.connection.provider === 'google_ads' && event.name !== 'purchase') return;
    const id = event.parameters.event_id,
      key = f.key + '|' + id;
    if (delivered.has(key) || f.inFlight.has(id)) return;
    if (!f.ready) {
      if (f.queue.size < 48) f.queue.set(id, event);
      return;
    }
    f.inFlight.set(id, { name: event.name, lease: event.lease || '', receipt: (f.batch?.grant || grant).receipt });
    if (f.inFlight.size > 128) f.inFlight.delete(f.inFlight.keys().next().value);
    f.node.contentWindow.postMessage(
      {
        type: 'ob:pixel:event',
        channel: f.channel,
        event: { name: event.name, parameters: event.parameters },
      },
      '*'
    );
  }
  function publish(name, input, verified) {
    const s = state();
    if (!eligible(s)) return;
    if (!verified && (!site || site.slug !== s.slug || choiceKey !== permissions(s))) refreshQuietly();
    if (!current(s)) return;
    const event = normalize(name, input, verified);
    if (!event) return;
    if (verified) {
      event.destinations = Array.isArray(input.destinations) ? input.destinations : [];
      event.lease = input.lease || '';
    }
    Object.assign(event.parameters, safePage(s));
    if (
      !frames.size &&
      !verified &&
      name !== 'page_view' &&
      (site.fetching || pendingGrant || !site.fetchedAt)
    ) {
      // A quick consented click can precede the config/grant reply. Only the
      // normalized event lives briefly in memory, scoped to the current choice.
      if (pendingPublicEvents.size < 32)
        pendingPublicEvents.set(event.parameters.event_id, {
          event,
          epoch,
          choice: permissions(s),
          expires: Date.now() + 10000,
        });
      return;
    }
    sendPublic(event,s);
  }
  function createFrame(c, key, batch) {
    const node = document.createElement('iframe');
    node.hidden = true;
    node.setAttribute('aria-hidden', 'true');
    node.setAttribute('title', 'Optional ' + c.provider + ' customer events');
    node.setAttribute('sandbox', 'allow-scripts');
    node.referrerPolicy = 'no-referrer';
    // A fixed URL also keeps the parent URL out of the frame's document.baseURI.
    node.src = '/assets/expert-pixel-frame.html';
    const f = {
      node,
      key,
      batch,
      channel: uuid(),
      connection: c,
      ready: false,
      queue: new Map(),
      inFlight: new Map(),
    };
    frames.set(key, f);
    document.body.appendChild(node);
    return f;
  }
  function setupFrames(s) {
    if (!current(s) || !grant) return;
    const desired = new Set();
    for (const c of site.connections) {
      if (!native(c) || !allowed(c, s.analytics && grant.analytics, s.marketing && grant.marketing)) continue;
      const key = c.provider + ':' + c.id + ':' + (c.label || '');
      desired.add(key);
      if (!frames.has(key)) createFrame(c, key);
    }
    for (const [k, f] of frames)
      if (!desired.has(k)) {
        f.node.remove();
        frames.delete(k);
      }
    if (!pageEvent || pagePath !== location.pathname) {
      pagePath = location.pathname;
      pageEvent = normalize('page_view', null, false);
      Object.assign(pageEvent.parameters, safePage(s));
    }
    sendPublic(pageEvent,s);
    for (const item of pendingPublicEvents.values()) {
      if (item.epoch === epoch && item.choice === permissions(s) && item.expires > Date.now())
        sendPublic(item.event,s);
    }
    pendingPublicEvents.clear();
  }
  async function ensureGrant(s) {
    if (
      !current(s) ||
      !site.revision ||
      (!(s.analytics && directGa4(site.connections)) &&
        !site.connections.some((c) => native(c) && allowed(c, s.analytics, s.marketing)))
    )
      return null;
    const expected = stamp(s, site.revision);
    const prior = grant?.stamp === expected && grant.expiresAt > Date.now() / 1000 + 5 ? grant : null;
    if (prior && grantVerified) return prior;
    if (!prior && grant) {
      revoke(grant);
      grant = null;
    }
    if (pendingGrant?.stamp === expected) return pendingGrant.promise;
    const version = epoch,
      revision = site.revision;
    const op = { stamp: expected };
    pendingGrant = op;
    op.promise = api('consent', {
      slug: s.slug,
      analytics: !!s.analytics,
      marketing: !!s.marketing,
      gpc: navigator.globalPrivacyControl === true,
      basis: 'explicit',
      revision,
      ...(prior ? { receipt: prior.receipt } : {}),
    })
      .then((r) => {
        if (!r.receipt) return null;
        const g = {
          slug: s.slug,
          receipt: r.receipt,
          expiresAt: r.expiresAt,
          stamp: expected,
          revision,
          updatedAt: s.updatedAt,
          analytics: s.analytics && r.analytics === true,
          marketing: s.marketing && r.marketing === true,
          ga4: !!directGa4(site?.connections || []) && r.analytics === true,
          requestedAnalytics: !!s.analytics,
          requestedMarketing: !!s.marketing,
        };
        if (
          epoch !== version ||
          !current(s) ||
          site.revision !== revision ||
          pendingGrant !== op ||
          r.revision !== revision ||
          !(g.analytics || g.marketing)
        ) {
          if (g.receipt !== prior?.receipt) revoke(g);
          return null;
        }
        if (prior && (prior.analytics !== g.analytics || prior.marketing !== g.marketing)) removeFrames();
        if (prior && prior.receipt !== g.receipt) revoke(prior);
        eraseDenied(g);
        grant = g;
        grantVerified = true;
        store(g);
        return g;
      })
      .catch(() => {
        if (pendingGrant === op) {
          grantVerified = false;
          removeFrames();
        }
        return null;
      })
      .finally(() => {
        if (pendingGrant === op) pendingGrant = null;
      });
    return op.promise;
  }
  function privateGrant(slug) {
    if (typeof slug !== 'string' || !/^[a-z0-9][a-z0-9-]{0,62}$/.test(slug)) return null;
    const g = readGrant(slug);
    if (!g) return null;
    try {
      const choice = JSON.parse(localStorage.getItem('ob_expert_privacy_v1:' + slug) || 'null');
      const pending = JSON.parse(
        localStorage.getItem('ob_expert_privacy_v1:@' + location.hostname.toLowerCase()) || 'null'
      );
      if (
        !choice ||
        choice.updated_at !== g.updatedAt ||
        (pending && Date.parse(pending.updated_at) >= Date.parse(choice.updated_at) &&
          ((g.requestedAnalytics && !pending.analytics) || (g.requestedMarketing && !pending.marketing))) ||
        choice.analytics !== g.requestedAnalytics ||
        (choice.marketing === true && navigator.globalPrivacyControl !== true) !== g.requestedMarketing
      )
        return null;
      return g;
    } catch (_) {
      return null;
    }
  }
  function commerceSurface() {
    const group = location.pathname.match(/^\/group\/([A-Za-z0-9_-]{1,128})\/?$/);
    if (group) return 'group:' + group[1];
    if (!document.querySelector('#view-5.active') || document.querySelector('#view-3.active,#view-6.active')) return '';
    const receipt = document.querySelector('#view-5.active #screen-A5.active');
    const id = receipt ? root._obClientReceiptAuthorityState?.sid :
      root._obActiveSessId || root._sessId || root._sid || root._obClientSessionSnapshot?.id;
    return typeof id === 'string' && sourceId.test(id) ? 'session:' + id : '';
  }
  function clearCommerceBatch() {
    if (!commerceBatch) return;
    const previous = commerceBatch;
    commerceBatch = null;
    clearTimeout(previous.timeout);
    previous.watcher?.disconnect();
    for (const [key, f] of frames) {
      if (f.batch === previous) {
        f.node.remove();
        frames.delete(key);
      }
    }
  }
  function forgetCommerceBinding() {
    commerceBinding = null;
    commercePoll = null;
    clearCommerceBatch();
    try { sessionStorage.removeItem(bindingKey); } catch (_) {}
  }
  function rememberCommerceBinding(surface, g, c) {
    if (!surface || !sameClient(c) || privateGrant(g.slug)?.receipt !== g.receipt) return;
    const s = state();
    if ((s?.slug && s.slug !== g.slug) || (!s?.publicContext && commerceSurface() !== surface)) return;
    if (commerceBinding?.surface === surface && commerceBinding.receipt === g.receipt &&
        commerceBinding.principal === c.principal && commerceBinding.slug === g.slug) {
      nextCommercePoll = 0;
      return;
    }
    clearCommerceBatch();
    commercePoll = null;
    commerceBinding = {surface, slug:g.slug, receipt:g.receipt, principal:c.principal};
    nextCommercePoll = 0;
    try { sessionStorage.setItem(bindingKey, JSON.stringify(commerceBinding)); } catch (_) {}
  }
  function commerceCurrent(op) {
    const s = state(), b = op.binding;
    return commerceBinding === b && !s?.publicContext && (!s?.slug || s.slug === b.slug) &&
      commerceSurface() === b.surface && sameClient(op.client) && op.client.principal === b.principal &&
      privateGrant(b.slug)?.receipt === b.receipt;
  }
  function activeCommerceBatch(batch) {
    return commerceBatch === batch && commerceCurrent(batch) && Date.now() < batch.deadline;
  }
  // A private room can deliver a leased payment fact. It never supplies its URL,
  // content, clicks or page views to a destination, or issues a fresh consent grant.
  async function pollBoundCommerce() {
    const b = commerceBinding, c = client(), surface = commerceSurface();
    if (!b || !c) return;
    const s = state();
    if (b.principal !== c.principal || (s?.slug && s.slug !== b.slug) || (surface && surface !== b.surface) ||
        privateGrant(b.slug)?.receipt !== b.receipt ||
        (!surface && document.querySelector('#view-2.active,#view-3.active,#view-6.active'))) {
      forgetCommerceBinding();
      return;
    }
    const op = {binding:b, client:c};
    if (!commerceCurrent(op)) { clearCommerceBatch(); return; }
    if (commercePoll || commerceBatch || Date.now() < nextCommercePoll) return;
    commercePoll = op;
    nextCommercePoll = Date.now() + (Date.now() < checkoutPollUntil ? 5000 : 30000);
    try {
      const g = privateGrant(b.slug);
      const r = await api('outcomes', outcomesBody(g), c);
      if (commercePoll !== op || !commerceCurrent(op) || !r.lease ||
          r.revision !== (g.revision || JSON.parse(g.stamp)[1]) || r.analytics !== g.analytics ||
          r.marketing !== g.marketing || !(r.analytics || r.marketing)) return;
      if (g.analytics && g.ga4) reportCommerce(r);
      if (!r.events?.length) return;
      const res = await fetch(API + '/website/tracking/' + encodeURIComponent(b.slug), {
        credentials:'omit', referrerPolicy:'no-referrer', cache:'no-store', signal:AbortSignal.timeout(5000)
      });
      if (!res.ok) return;
      const config = await res.json();
      if (commercePoll !== op || !commerceCurrent(op) || config.slug !== b.slug ||
          config.revision !== r.revision || !Array.isArray(config.connections)) return;
      const batch = {...op, grant:g, deadline:Date.now()+15000};
      commerceBatch = batch;
      batch.timeout = setTimeout(() => { if (commerceBatch === batch) clearCommerceBatch(); }, 15000);
      batch.watcher = new MutationObserver(() => {
        if (commerceBatch === batch && !activeCommerceBatch(batch)) clearCommerceBatch();
      });
      for (const node of document.querySelectorAll('.app-view,#view-2,#view-3,#view-5,#view-6,#screen-A5'))
        batch.watcher.observe(node,{attributes:true,attributeFilter:['class']});
      for (const raw of r.events.slice(0,100)) {
        if (!/^[a-f0-9]{32,64}$/.test(raw.id) || !Array.isArray(raw.destinations)) continue;
        const event = normalize(raw.name,raw,true);
        if (!event) continue;
        event.lease = r.lease;
        event.destinations = raw.destinations;
        Object.assign(event.parameters, commercePage());
        for (const connection of config.connections) {
          if (!native(connection) || !allowed(connection,r.analytics,r.marketing) ||
              !raw.destinations.includes(connection.provider)) continue;
          const key = connection.provider + ':' + connection.id + ':' + (connection.label || '');
          const frame = frames.get(key) || createFrame(connection,key,batch);
          if (frame.batch === batch) send(frame,event);
        }
      }
      if (![...frames.values()].some(f => f.batch === batch && (f.queue.size || f.inFlight.size))) clearCommerceBatch();
    } finally {
      if (commercePoll === op) commercePoll = null;
    }
  }
  function commercePage() {
    return {page_location:location.origin+'/offer', page_path:'/offer', page_title:'offer'};
  }
  async function bind(kind, id, knownSlug) {
    if (
      !/^(authorization|session|booking|topup|written|group|package)$/.test(kind) ||
      typeof id !== 'string' ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(id)
    )
      return;
    const s = state(),
      c = client(),
      v = epoch;
    if (!c || (knownSlug && s?.publicContext && s.slug !== knownSlug)) return;
    let g;
    if (eligible(s) && current(s)) g = await ensureGrant(s);
    else if (knownSlug && (!s || (!s.publicContext && s.slug === knownSlug))) g = privateGrant(knownSlug);
    if (!g || !sameClient(c)) return;
    const surface = kind === 'session' ? 'session:' + id :
      kind === 'group' || kind === 'topup' ? commerceSurface() : '';
    const after = state();
    if (after?.publicContext) {
      if (epoch !== v || !current(s) || grant?.receipt !== g.receipt) return;
    } else {
      // An instant session can enter its private room in the same turn as the
      // successful response. Only bind its source to the prior public grant.
      if ((after?.slug && after.slug !== g.slug) || privateGrant(g.slug)?.receipt !== g.receipt) return;
    }
    await api(
      'bind',
      { slug: g.slug, receipt: g.receipt, kind, id, gpc: navigator.globalPrivacyControl === true },
      c
    );
    rememberCommerceBinding(surface, g, c);
    checkoutPollUntil = Date.now() + 10 * 60000;
    nextBackgroundPoll = Math.min(nextBackgroundPoll || Infinity, Date.now() + 5000);
    if (state()?.publicContext) void poll();
    else refreshQuietly();
  }
  async function poll() {
    const s = state(),
      c = client();
    if (
      pendingPoll ||
      !eligible(s) ||
      !c ||
      !current(s) ||
      !grant || !grantVerified || (!frames.size && !(grant.analytics && grant.ga4)) ||
      grant.stamp !== stamp(s, site.revision)
    )
      return;
    const op = {};
    pendingPoll = op;
    const v = epoch,
      g = grant,
      revision = site.revision;
    try {
      const r = await api(
        'outcomes',
        outcomesBody(g),
        c
      );
      if (
        v !== epoch ||
        !current(s) ||
        grant !== g ||
        !sameClient(c) ||
        site.revision !== revision ||
        r.revision !== revision ||
        g.analytics !== r.analytics ||
        g.marketing !== r.marketing
      )
        return;
      if (g.analytics && g.ga4) reportCommerce(r);
      for (const e of (r.events || []).slice(0, 100)) publish(e.name, { ...e, lease: r.lease }, true);
    } catch (_) {
    } finally {
      if (pendingPoll === op) pendingPoll = null;
    }
  }
  async function configFor(candidate) {
    if (candidate.fetching) return candidate.fetching;
    if (candidate.fetchedAt && Date.now() - candidate.fetchedAt < 60000) return;
    const op = (async () => {
      let data;
      try {
        const r = await fetch(API + '/website/tracking/' + encodeURIComponent(candidate.slug), {
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          cache: 'no-store',
          signal: AbortSignal.timeout(5000),
        });
        if (r.ok) data = await r.json();
        else notify('error');
      } catch (_) {
        notify('error');
      }
      if (site !== candidate) return;
      const valid =
        data?.slug === candidate.slug && typeof data.revision === 'string' && Array.isArray(data.connections);
      const revision = valid ? data.revision : null;
      if (candidate.revision && candidate.revision !== revision) invalidate(true);
      grantVerified = false;
      candidate.revision = revision;
      candidate.connections = valid ? data.connections : [];
      candidate.fetchedAt = Date.now();
    })();
    candidate.fetching = op;
    try {
      await op;
    } finally {
      if (candidate.fetching === op) candidate.fetching = null;
    }
  }
  async function refresh() {
    const s = state();
    if (!s?.slug || !s.publicContext) {
      if (choiceKey) {
        invalidate(false);
        choiceKey = '';
      }
      await pollBoundCommerce();
      return;
    }
    clearCommerceBatch();
    if (commerceBinding && (commerceBinding.slug !== s.slug || !s.analytics && !s.marketing)) forgetCommerceBinding();
    if (site?.slug !== s.slug) {
      resetSite();
      site = { slug: s.slug, revision: null, connections: [], fetchedAt: 0 };
      grant = readGrant(s.slug);
    }
    eraseDenied(s);
    if (!eligible(s)) {
      if (choiceKey || frames.size || pendingGrant) {
        invalidate(!!s.policyRevision || (!s.analytics && !s.marketing));
        choiceKey = '';
      }
      if (!s.analytics && !s.marketing) {
        if (grant) {
          revoke(grant);
          grant = null;
        }
        delivered.clear();
        pageEvent = null;
      }
      notify('waiting_consent');
      return;
    }
    const choice = permissions(s);
    if (choiceKey && choiceKey !== choice) invalidate(true);
    choiceKey = choice;
    await configFor(site);
    if (!current(s)) return;
    const g = await ensureGrant(s);
    if (!g || grant !== g || !current(s)) return;
    setupFrames(s);
    if (client() && Date.now() >= nextBackgroundPoll) {
      nextBackgroundPoll = Date.now() + (Date.now() < checkoutPollUntil ? 5000 : 60000);
      void poll();
    }
  }
  addEventListener('message', (e) => {
    const m = e.data;
    if (!m || typeof m !== 'object') return;
    for (const f of frames.values()) {
      if (e.source !== f.node.contentWindow) continue;
      const s = state();
      if (!frameCurrent(f, s)) continue;
      const g = f.batch?.grant || grant;
      const context = f.batch ? g : s;
      if (m.type === 'ob:pixel:loaded') {
        f.node.contentWindow.postMessage(
          {
            type: 'ob:pixel:init',
            channel: f.channel,
            connection: f.connection,
            context: {
              analytics: context.analytics && g.analytics,
              marketing: context.marketing && g.marketing,
              client_id: anonymousId(context, f.connection.purpose === 'analytics' ? 'analytics' : 'marketing'),
              ...(f.batch ? commercePage() : safePage(s)),
            },
          },
          '*'
        );
        continue;
      }
      if (m.type !== 'ob:pixel' || m.channel !== f.channel) continue;
      if (m.status === 'ready') {
        f.ready = true;
        notify('ready', f.connection.provider);
        for (const event of f.queue.values()) send(f, event);
        f.queue.clear();
      }
      if (m.status === 'dispatched' && f.inFlight.has(m.event)) {
        const record = f.inFlight.get(m.event);
        f.inFlight.delete(m.event);
        recordDelivery(f.key + '|' + m.event);
        notify('dispatched', f.connection.provider, record.name);
        const c = client();
        if (c && record.lease && g.receipt === record.receipt)
          void api(
            'ack',
            {
              slug: g.slug,
              receipt: record.receipt,
              lease: record.lease,
              events: [{ id: m.event, providers: [f.connection.provider] }],
              gpc: navigator.globalPrivacyControl === true,
            },
            c
          ).catch(() => {});
        // SDK handoff may precede its network flush. A private adapter drains
        // until its short deadline unless the surface, actor or permission changes.
      }
      if (m.status === 'error') notify('error', f.connection.provider);
    }
  });
  root.obExpertTrackingOpenTest = function (url, onStatus) {
    let target;
    try {
      target = new URL(url);
      if (target.protocol !== 'https:' || target.username || target.password) throw 0;
    } catch (_) {
      onStatus({ status: 'error' });
      return { close() {} };
    }
    if (!trustedDashboardOrigin(target)) {
      root.open(target.href, '_blank', 'noopener,noreferrer');
      onStatus({ status: 'external' });
      return { close() {} };
    }
    const nonce = uuid();
    target.hash = 'ob_tracking_test=' + nonce;
    const child = root.open(target.href, '_blank');
    function receive(e) {
      const d = e.data;
      if (
        e.source === child &&
        e.origin === target.origin &&
        d?.type === 'ob:tracking:test' &&
        d.nonce === nonce &&
        ['waiting_consent','ready','dispatched','blocked','error','google_received','already_attempted','delivery_unconfirmed'].includes(d.status)
      )
        onStatus({
          status: d.status,
          provider: providers.has(d.provider) ? d.provider : '',
          event: names.has(d.event) ? d.event : '',
        });
    }
    function close() {
      removeEventListener('message', receive);
      clearTimeout(timer);
    }
    addEventListener('message', receive);
    const timer = setTimeout(close, 300000);
    if (!child) onStatus({ status: 'blocked' });
    return { close };
  };
  const refreshQuietly = () => {
    refresh().catch(() => {});
  };
  root.OBExpertTracking = {
    refresh: refreshQuietly,
    event(name, data) {
      try {
        publish(name, data, false);
      } catch (_) {}
    },
    bind(kind, id, slug) {
      bind(kind, id, slug).catch(() => {});
    },
    poll,
  };
  document.addEventListener('click', (e) => {
    const el = e.target?.closest?.('[data-ob-track-service]');
    if (el) publish('select_item', { service_type: el.getAttribute('data-ob-track-service') }, false);
  });
  function boot() {
    if (root.OB_CLIENT_CONTEXT?.register && !registered) {
      registered = true;
      root.OB_CLIENT_CONTEXT.register('expert-tracking', {
        teardown() {
          forgetCommerceBinding();
          if (site) eraseDenied({ slug: site.slug, analytics: false, marketing: false });
          resetSite();
        },
        changed: refreshQuietly,
      });
    }
    refreshQuietly();
  }
  addEventListener('pagehide', clearCommerceBatch);
  addEventListener('storage', e => {
    if ((site || commerceBinding) && (e.key === null || e.key.startsWith('ob_expert_privacy_v1:'))) refreshQuietly();
  });
  addEventListener('popstate', boot);
  addEventListener('pageshow', boot);
  document.addEventListener('visibilitychange', () => {
    lastPublicActivity = null;
    if (document.visibilityState === 'visible') boot();
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  setInterval(() => {
    if (document.visibilityState === 'visible') boot();
  }, 5000);
})(window);
