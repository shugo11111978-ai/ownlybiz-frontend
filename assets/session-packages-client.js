/* Native session-package commerce. All balances and booking terms come from the server. */
(function (root) {
  'use strict';
  if (root.OBSessionPackagesClient) return;
  var state = { generation: 0, catalogSeq: 0, purchasesSeq: 0, offers: [], linkedOffer: null, linkedState: '', purchases: [], bookings: [], refunds: [], refundActionsEnabled: false, refundAttempts: {}, busy: new Set(), dialog: null, returnChecks: 0, returnTimer: null };
  var controllers = new Set();
  var checkoutIntentKey = 'ob_session_package_checkout', checkoutIntentMaxAge = 20 * 60 * 1000;
  var checkoutIntent = null, resumedIntent = '', checkoutResume = null;
  function paymentMode() { return root.OWNLYBIZ_IS_STAGING === true ? 'test' : root.OWNLYBIZ_IS_STAGING === false ? 'live' : ''; }
  function enabled() { return !!paymentMode() && root.OWNLYBIZ_SESSION_PACKAGES_ENABLED === true; }
  function byId(id) { return document.getElementById('ob-pc-' + id); }
  function esc(value) { return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]; }); }
  function base() {
    try {
      var url = new URL(String(root.OWNLYBIZ_API_URL || root._OB_BACKEND || root.OWNLY_API || ''));
      var local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
      if (url.username || url.password || url.search || url.hash || url.pathname !== '/' || !['http:', 'https:'].includes(url.protocol)) return '';
      var expectedHost = paymentMode() === 'test' ? 'ownlybiz-backend-production.up.railway.app' : 'ownlybiz-backend-production.up.railway.app';
      if (!paymentMode() || local && paymentMode() !== 'test' || !local && (url.hostname !== expectedHost || url.protocol !== 'https:' || url.port)) return '';
      return url.origin;
    } catch (error) { return ''; }
  }
  function allowed() { return enabled() && !!base() && !root._adminViewingExpertId && !(root.obSupportSessionActive && root.obSupportSessionActive()); }
  function publicSurface() { return allowed() && !!document.querySelector('#view-4.active'); }
  function capture() {
    try {
      if (!allowed() || !root.OB_CLIENT_CONTEXT) return null;
      var operation = root.OB_CLIENT_CONTEXT.capture('session-package-client');
      return operation.token && operation.principal && operation.role === 'client' && root.OB_CLIENT_CONTEXT.isCurrent(operation, { exactCredential: true }) ? operation : null;
    } catch (error) { return null; }
  }
  function current(operation) { try { return !!(capture() && operation && root.OB_CLIENT_CONTEXT.isCurrent(operation, { exactCredential: true })); } catch (error) { return false; } }
  function id(value) { return typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{7,127}$/.test(value); }
  function unitId(value) { return typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_:-]{7,159}$/.test(value); }
  function readerScopeValid(scope){return scope==null||scope.version===1&&['assigned','pooled'].includes(scope.mode)&&Array.isArray(scope.readers)&&scope.readers.length>0&&scope.readers.length<=20&&(scope.mode!=='assigned'||scope.readers.length===1)&&scope.readers.every(function(r){return id(r.reader_id)&&typeof r.name==='string';});}
  function readerScopeLabel(scope){return scope?'<p class="ob-pc-policy">'+(scope.mode==='assigned'?'With ':'Choose from ')+scope.readers.map(function(r){return esc(r.name);}).join(', ')+'. The package price is the same for every included reader. Each credit keeps its reader after its first reservation.</p>':'';}
  function termsValid(terms) {
    return terms && typeof terms.title === 'string' && terms.title.length >= 2 && terms.title.length <= 120 && typeof terms.description === 'string' && terms.description.length <= 2000 &&
      Number.isInteger(terms.session_count) && terms.session_count >= 1 && terms.session_count <= 20 && Number.isInteger(terms.duration_minutes) && terms.duration_minutes >= 15 && terms.duration_minutes <= 120 && terms.duration_minutes % 15 === 0 &&
      ['chat', 'voice', 'video'].includes(terms.channel) && terms.currency === 'usd' && Number.isInteger(terms.price_cents) && terms.price_cents >= 50 && terms.price_cents <= 1000000 && terms.expires === false && readerScopeValid(terms.reader_scope);
  }
  function purchaseValid(purchase) {
    if (!purchase || !id(purchase.id) || !termsValid(purchase.terms) || !purchase.counts || !['pending', 'payment_processing', 'paid', 'failed', 'refunded', 'frozen'].includes(purchase.status)) return false;
    var total = 0;
    for (var key of ['available', 'reserved', 'consumed', 'refund_pending', 'refunded', 'frozen']) { var count = purchase.counts[key]; if (!Number.isInteger(count) || count < 0) return false; total += count; }
    return total <= purchase.terms.session_count && purchase.terms.cancellation_policy === 'credit_returned_before_start' && purchase.terms.overtime === false;
  }
  function money(cents) { return '$' + (cents / 100).toFixed(2) + ' USD'; }
  function details(terms) { return terms.session_count + ' × ' + terms.duration_minutes + '-minute ' + terms.channel + ' appointments'; }
  function opaqueId() { return root.crypto && root.crypto.randomUUID ? root.crypto.randomUUID() : 'package-' + Date.now() + '-' + Math.random().toString(36).slice(2); }
  function checkoutUrl(value) { try { var url = new URL(value); return url.protocol === 'https:' && url.hostname === 'checkout.stripe.com' && !url.username && !url.password && !url.port ? url.href : ''; } catch (error) { return ''; } }
  function clearCheckoutIntent() {
    checkoutIntent = null; resumedIntent = ''; checkoutResume = null;
    try { root.sessionStorage.removeItem(checkoutIntentKey); } catch (error) {}
    var prompt = document.getElementById('clm-checkout-context'); if (prompt) { prompt.hidden = true; prompt.textContent = ''; }
  }
  function saveCheckoutIntent(intent) {
    checkoutIntent = intent;
    try { root.sessionStorage.setItem(checkoutIntentKey, JSON.stringify(intent)); } catch (error) {}
    return intent;
  }
  function readCheckoutIntent() {
    var intent = checkoutIntent;
    try { intent = JSON.parse(root.sessionStorage.getItem(checkoutIntentKey) || 'null') || intent; } catch (error) {}
    if (!intent) return null;
    var expert = publicExpert(), age = Date.now() - intent.createdAt;
    if (intent.version !== 1 || !id(intent.offerId) || !id(intent.expertId) || !id(intent.requestId) ||
        !Number.isFinite(age) || age < 0 || age > checkoutIntentMaxAge ||
        intent.origin !== root.location.origin || intent.path !== root.location.pathname ||
        (intent.readerId||'')!==selectedReader() ||
        (intent.linkedOfferId !== undefined && intent.linkedOfferId !== linkedOfferId()) ||
        (linkedOfferId() && linkedOfferId() !== intent.offerId) ||
        expert.id && (expert.id !== intent.expertId || expert.slug !== intent.expertSlug) ||
        !['auth', 'checkout'].includes(intent.phase) || typeof intent.principal !== 'string' || !termsValid(intent.terms)) {
      clearCheckoutIntent(); return null;
    }
    return intent;
  }
  function selectedTerms(offer) {
    var terms = {};
    ['title', 'description', 'session_count', 'duration_minutes', 'channel', 'currency', 'price_cents', 'expires', 'cancellation_policy', 'overtime'].forEach(function (key) { terms[key] = offer[key]; });
    return terms;
  }
  function newCheckoutIntent(offer, operation) {
    var expert = publicExpert();
    return saveCheckoutIntent({ version: 1, offerId: offer.id, expertId: expert.id, expertSlug: expert.slug,
      origin: root.location.origin, path: root.location.pathname, readerId:selectedReader(), linkedOfferId: linkedOfferId(), createdAt: Date.now(),
      requestId: opaqueId(), phase: operation ? 'checkout' : 'auth', principal: operation ? operation.principal : '', terms: selectedTerms(offer) });
  }
  function authPrompt() {
    var intent = readCheckoutIntent();
    return intent && intent.phase === 'auth' ? 'Sign in or create your client account to continue to secure checkout for ' + intent.terms.title + ' · ' + money(intent.terms.price_cents) + '. You will review and pay next.' : '';
  }
  async function request(path, method, payload, operation, requestKey, timeoutMs) {
    if (!allowed() || (operation && !current(operation))) throw Object.assign(new Error('Please sign in again.'), { detached: true });
    var controller = new AbortController(); controllers.add(controller);
    var timedOut = false;
    var deadline = timeoutMs && setTimeout(function () {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    var headers = { 'Content-Type': 'application/json' };
    if (operation) headers.Authorization = 'Bearer ' + operation.token;
    if (requestKey) headers['Idempotency-Key'] = requestKey;
    try {
      var response = await root.fetch(base() + path, { method: method || 'GET', headers: headers, body: payload ? JSON.stringify(payload) : undefined, cache: 'no-store', signal: controller.signal });
      var data = await response.json();
      if (operation && !current(operation)) throw Object.assign(new Error('Your account changed.'), { detached: true });
      if (!response.ok) throw Object.assign(new Error(data.error || 'This request could not be completed.'), { status: response.status, code: data.code });
      return data;
    } catch (error) {
      if (timedOut) throw new Error('The package details took too long to load. Please try again.');
      throw error;
    } finally {
      if (deadline) clearTimeout(deadline);
      controllers.delete(controller);
    }
  }
  function publicExpert() {
    var expert = root._currentExpert || {};
    return { id: String(expert.user_id || expert.id || root._currentExpertId || ''), slug: String(expert.slug || root._currentExpertSlug || '') };
  }
  var catalogSurfaces = [
    { key: 'reader-catalog', placement: 'services', readerProfile:true, host:'#ob-marketplace-home .ob-mp-profile' },
    { key: 'catalog', placement: 'services', host: '#ep-services .services-full-inner' },
    { key: 'home-catalog', placement: 'home', host: '#ep-home .services-preview-inner' },
    { key: 'book-catalog', placement: 'book', host: '#ep-book .book-inner' }
  ];
  function linkedOfferId() {
    var values = new URLSearchParams(root.location.search).getAll('session_package');
    return values.length > 1 ? '!' : values.length === 1 ? values[0] || '!' : '';
  }
  function syncPackagePage() {
    var page = document.getElementById('ep-book');
    if (page) page.toggleAttribute('data-ob-package-page', !!linkedOfferId());
  }
  function offerValid(offer, expertId) { return offer && id(offer.id) && offer.status === 'active' && termsValid(offer) && String(offer.expert_id) === expertId; }
  function selectedReader() { return typeof root.obMarketplaceSelectedId==='function' ? String(root.obMarketplaceSelectedId()||'') : ''; }
  function matchesReader(offer,readerId) { return !readerId || !!offer.reader_scope?.readers.some(function(reader){return reader.reader_id===readerId;}); }
  function listedOn(offer, placement) {
    var distribution = offer.distribution;
    // Older offers retain their original Home + Services placement during rollout.
    if (!distribution) return ['home', 'services'].includes(placement);
    return distribution.visibility === 'listed' && Array.isArray(distribution.placements) && distribution.placements.includes(placement);
  }
  function catalogMessage(message) {
    state.catalogMessage = message;
    ['reader-catalog-status', 'catalog-status', 'home-catalog-status', 'book-catalog-status', 'linked-catalog-status'].forEach(function (key) { if (byId(key)) byId(key).textContent = message; });
  }
  function packageCard(offer, featured) {
    var channel = { chat: 'Live chat', voice: 'Voice call', video: 'Video call' }[offer.channel];
    var count = offer.session_count;
    return '<article class="ob-pc-card ob-pc-offer' + (featured ? ' is-featured' : '') + '" data-ob-pc-offer="' + esc(offer.id) + '">' +
      '<details class="ob-pc-offer-details"' + (featured ? ' open' : '') + '><summary class="ob-pc-offer-summary">' +
      '<span class="ob-pc-offer-copy"><strong class="ob-pc-offer-title">' + esc(offer.title) + '</strong><span class="ob-pc-offer-meta">' + count + (count === 1 ? ' session' : ' sessions') + ' × ' + offer.duration_minutes + ' minutes · ' + esc(channel) + '</span></span>' +
      '<span class="ob-pc-offer-total"><strong class="ob-pc-price">' + money(offer.price_cents) + '</strong><span>Total · paid once</span></span>' +
      '<span class="ob-pc-offer-chevron" aria-hidden="true"></span></summary><div class="ob-pc-offer-body">' +
      (offer.description ? '<p class="ob-pc-description">' + esc(offer.description) + '</p>' : '') +
      readerScopeLabel(offer.reader_scope) +
      '<p class="ob-pc-policy">No expiry. Each appointment uses one session credit. Cancel before it starts to return the credit. No automatic overtime charges.</p>' +
      '<div class="ob-pc-offer-footer"><button type="button" class="ob-pc-button" data-ob-pc-buy="' + esc(offer.id) + '" aria-label="Buy package: ' + esc(offer.title) + '">Buy package</button>' +
      '<p class="ob-pc-muted">After payment, choose your times in My account → Packages.</p></div></div></details></article>';
  }
  function renderOfferList(list, offers, featured) {
    // Preserve a visitor's expanded/collapsed choice when the catalog refreshes.
    var expansion = new Map();
    list.querySelectorAll('[data-ob-pc-offer]').forEach(function (card) {
      var disclosure = card.querySelector('.ob-pc-offer-details');
      if (disclosure) expansion.set(card.dataset.obPcOffer, disclosure.open);
    });
    list.innerHTML = offers.map(function (offer) { return packageCard(offer, featured); }).join('');
    list.querySelectorAll('[data-ob-pc-offer]').forEach(function (card) {
      if (expansion.has(card.dataset.obPcOffer)) card.querySelector('.ob-pc-offer-details').open = expansion.get(card.dataset.obPcOffer);
    });
  }
  function positionBookingCatalogs() {
    var host = document.querySelector('#ep-book .book-inner'), anchor = document.getElementById('booking-main-layout');
    if (!host || !anchor || anchor.parentElement !== host) return;
    ['linked-catalog', 'book-catalog'].forEach(function (key) {
      var section = byId(key); if (!section) return;
      if (section.previousElementSibling !== anchor) host.insertBefore(section, anchor.nextSibling);
      anchor = section;
    });
  }
  function bindCatalog(section) {
    section.addEventListener('click', function (event) {
      var button = event.target.closest('[data-ob-pc-buy]');
      if (button && !button.disabled) buy(button.dataset.obPcBuy);
      if (event.target.closest('[data-ob-pc-retry-link]')) { state.catalogLoadedAt = 0; loadCatalog(); }
      if (event.target.closest('[data-ob-pc-dismiss-link]')) {
        var url = new URL(root.location.href); url.searchParams.delete('session_package');
        root.history.replaceState(root.history.state, '', url.pathname + url.search + url.hash);
        state.linkedOffer = null; state.linkedState = ''; renderCatalogs();
      }
    });
  }
  function catalogHost(surface) {
    var host = document.querySelector(surface.host);
    if (!host) return null;
    var section = byId(surface.key);
    if (!section) {
      section = document.createElement('section'); section.id = 'ob-pc-' + surface.key; section.className = 'ob-pc-catalog'; section.hidden = true;
      section.setAttribute('aria-labelledby', section.id + '-title');
      section.innerHTML = '<div class="ob-pc-catalog-heading"><h2 id="' + section.id + '-title">Session packages</h2><p class="ob-pc-muted">Prefer to plan ahead? Explore fixed-duration sessions in a package.</p></div><div id="' + section.id + '-list" class="ob-pc-grid"></div><p id="' + section.id + '-status" role="status" aria-live="polite"></p>';
      host.appendChild(section);
      bindCatalog(section);
    }
    return section;
  }
  function linkedCatalogHost() {
    var host = document.querySelector('#ep-book .book-inner');
    if (!host) return null;
    var section = byId('linked-catalog');
    if (!section) {
      section = document.createElement('section'); section.id = 'ob-pc-linked-catalog'; section.className = 'ob-pc-catalog ob-pc-linked-catalog';
      section.setAttribute('aria-labelledby', 'ob-pc-linked-catalog-title');
      section.innerHTML = '<div class="ob-pc-catalog-heading"><h1 id="ob-pc-linked-catalog-title">Package details</h1><p class="ob-pc-muted">Review your package, then continue to secure checkout.</p></div><div id="ob-pc-linked-catalog-list" class="ob-pc-grid"></div><p id="ob-pc-linked-catalog-status" role="status" aria-live="polite"></p><button type="button" class="ob-pc-button is-secondary ob-pc-all-options" data-ob-pc-dismiss-link>View all session options</button>';
      host.appendChild(section); bindCatalog(section);
    }
    return section;
  }
  function renderLinkedCatalog() {
    var offerId = linkedOfferId(), section = offerId ? linkedCatalogHost() : byId('linked-catalog');
    if (!section) return;
    section.hidden = !offerId;
    if (!offerId) return;
    var offer = state.linkedOffer;
    byId('linked-catalog-title').textContent = state.linkedState === 'unavailable' ? 'Package unavailable' : 'Package details';
    if (offer && offer.id === offerId) renderOfferList(byId('linked-catalog-list'), [offer], true);
    else if (state.linkedState === 'unavailable') byId('linked-catalog-list').innerHTML = '<div class="ob-pc-empty"><p>This package is no longer available to purchase. Choose “View all session options” to explore other ways to work with this expert.</p></div>';
    else if (state.linkedState === 'error') byId('linked-catalog-list').innerHTML = '<div class="ob-pc-empty"><p>We couldn’t load this package. Please try again.</p><button type="button" class="ob-pc-button is-secondary" data-ob-pc-retry-link>Try again</button></div>';
    else byId('linked-catalog-list').innerHTML = '<p class="ob-pc-muted" role="status">Loading your package…</p>';
  }
  function renderCatalogs() {
    syncPackagePage();
    catalogSurfaces.forEach(function (surface) {
      var section = catalogHost(surface); if (!section) return;
      var offers = state.offers.filter(function (offer) { return (!surface.readerProfile||!!selectedReader()) && matchesReader(offer,selectedReader()) && listedOn(offer, surface.placement) && !(surface.placement === 'book' && offer.id === linkedOfferId() && state.linkedOffer); });
      renderOfferList(byId(surface.key + '-list'), offers, false);
      section.hidden = !offers.length || surface.placement === 'book' && !!linkedOfferId();
    });
    renderLinkedCatalog();
    positionBookingCatalogs();
    catalogMessage(state.catalogMessage || '');
  }
  async function loadCatalog() {
    if (!publicSurface()) return;
    var expert = publicExpert(), directId = linkedOfferId(), catalogKey = expert.id + ':' + directId;
    if (!expert.id) return;
    if (state.catalogPending === catalogKey) return;
    if (state.catalogExpert === catalogKey && Date.now() - (state.catalogLoadedAt || 0) < 10000) { renderCatalogs(); return; }
    var sequence = ++state.catalogSeq, generation = state.generation;
    state.catalogPending = catalogKey;
    if (state.catalogExpert !== catalogKey) {
      state.offers = []; state.linkedOffer = null; state.purchasingEnabled = false;
      state.linkedState = directId && !id(directId) ? 'unavailable' : 'loading';
    }
    renderCatalogs();
    try {
      var path = '/api/session-packages/experts/' + encodeURIComponent(expert.id) + '/offers';
      var results = await Promise.allSettled([request(path, 'GET'), directId && id(directId) ? request(path + '/' + encodeURIComponent(directId), 'GET') : Promise.resolve(null)]);
      if (sequence !== state.catalogSeq || generation !== state.generation || publicExpert().id !== expert.id || linkedOfferId() !== directId || !publicSurface()) return;
      var data = results[0].status === 'fulfilled' ? results[0].value : null;
      state.purchasingEnabled = !!(data && data.purchasing_enabled === true);
      state.offers = (state.purchasingEnabled && Array.isArray(data.offers) ? data.offers : []).filter(function (offer) { return offerValid(offer, expert.id) && (!offer.distribution || offer.distribution.visibility === 'listed'); });
      if (directId && id(directId)) {
        var linked = results[1].status === 'fulfilled' ? results[1].value : null;
        if (linked && linked.purchasing_enabled === true && offerValid(linked.offer, expert.id) && linked.offer.id === directId) {
          state.linkedOffer = linked.offer; state.linkedState = 'ready';
        } else {
          state.linkedOffer = null;
          state.linkedState = results[1].status === 'rejected' && ![403, 404].includes(results[1].reason.status) ? 'error' : 'unavailable';
        }
      }
      renderCatalogs();
      state.catalogExpert = catalogKey; state.catalogLoadedAt = Date.now();
      restoreCheckoutIntent();
    } catch (error) { if (sequence === state.catalogSeq) { state.offers = []; state.linkedOffer = null; state.linkedState = 'error'; renderCatalogs(); } }
    finally{if(sequence===state.catalogSeq)state.catalogPending='';}
  }
  async function buy(offerId) {
    var offer = state.linkedOffer && state.linkedOffer.id === offerId ? state.linkedOffer : state.purchasingEnabled && state.offers.find(function (record) { return record.id === offerId; });
    if (!offer || !matchesReader(offer,selectedReader()) || !publicSurface() || state.busy.has(offerId)) return;
    if (linkedOfferId() && linkedOfferId() !== offerId) {
      var url = new URL(root.location.href); url.searchParams.set('session_package', offerId);
      root.history.replaceState(root.history.state, '', url.pathname + url.search + url.hash);
      state.linkedOffer = offer; state.linkedState = 'ready'; renderCatalogs();
    }
    var operation = capture();
    if (!operation) {
      if (typeof root.obRequireClientViewer === 'function' && !root.obRequireClientViewer()) return;
      newCheckoutIntent(offer, null);
      catalogMessage('Your package is selected. Sign in or create your client account to continue to secure checkout.');
      if (typeof root.showClientLoginModal === 'function') root.showClientLoginModal({ packageCheckout: true });
      return;
    }
    var intent = readCheckoutIntent();
    if (!intent || intent.offerId !== offerId || intent.phase !== 'checkout' || intent.principal !== operation.principal || JSON.stringify(intent.terms) !== JSON.stringify(selectedTerms(offer))) intent = newCheckoutIntent(offer, operation);
    return openCheckout(offer, operation, intent);
  }
  async function openCheckout(offer, operation, intent) {
    var offerId = offer.id;
    if (!current(operation) || !publicSurface() || state.busy.has(offerId)) return false;
    var generation = state.generation;
    if(root.OBExpertTracking){root.OBExpertTracking.event('select_item',{service_type:'package'});root.OBExpertTracking.event('view_item',{service_type:'package'});}
    state.busy.add(offerId);
    resumedIntent = intent.requestId;
    var buttons=Array.from(document.querySelectorAll('[data-ob-pc-buy="'+offerId+'"]'));
    buttons.forEach(function(button){button.disabled = true;button.textContent='Opening secure checkout…';});
    catalogMessage('Confirm the total in secure checkout. Session credits are added only after payment is verified.');
    try {
      var data = await root.OB_EXPERT_CHECKOUT.post(function (body) {
        return request('/api/session-packages/offers/' + encodeURIComponent(offerId) + '/checkout', 'POST', body, operation);
      }, {request_id:intent.requestId, checkout_ui:'embedded'}, {title:intent.terms.title, signal:operation.signal,
        current:function () { return generation === state.generation && current(operation) && publicSurface() && publicExpert().id === intent.expertId; }});
      if (generation !== state.generation || !current(operation)) return false;
      var pending = readCheckoutIntent();
      if (!pending || pending.requestId !== intent.requestId || publicExpert().id !== intent.expertId || !publicSurface()) return false;
      if (data.stripe_mode !== paymentMode() || !id(data.purchase_id)) throw new Error('The package payment could not be verified.');
      var purchaseId=data.purchase_id,verified=false,terminalStatus='';
      if(root.OBExpertTracking)root.OBExpertTracking.bind('package',purchaseId);
      function clearOwnIntent(){var saved=readCheckoutIntent();if(saved&&saved.requestId===intent.requestId)clearCheckoutIntent();}
      function terminalMessage(status){return status==='failed'?'This unpaid checkout ended. Choose Buy package to start a new purchase.':status==='refunded'?'This purchase was refunded. Review its history in My Packages.':status==='frozen'?'This purchase needs review. Open My Packages for its status and contact your expert for help.':'';}
      if(data.status==='paid'){clearOwnIntent();catalogMessage('Payment is already confirmed. Open My Packages to book an appointment.');return true;}
      if(terminalMessage(data.status)){clearOwnIntent();catalogMessage(terminalMessage(data.status));if(data.status!=='failed')openAccount();return true;}
      var paymentOwner=Object.assign({},operation,{expertId:intent.expertId,mode:paymentMode()});
      function checkoutCurrent(){return generation===state.generation&&current(operation)&&publicSurface()&&publicExpert().id===intent.expertId;}
      await root.OB_COMMERCE_CHECKOUT.open({data:data,owner:paymentOwner,title:intent.terms.title,summary:details(intent.terms)+' · No expiry.',isCurrent:checkoutCurrent,
        loadWalletConfig:function(){return request('/api/config','GET',null,operation);},
        verify:async function(checkoutId){
          if(!checkoutCurrent())throw new Error('Your account or expert changed.');
          var result=await request('/api/session-packages/purchases/'+encodeURIComponent(purchaseId)+'/confirm-checkout','POST',{checkout_session_id:checkoutId},operation);
          if(!checkoutCurrent())throw new Error('Your account or expert changed.');
          var purchase=result&&result.purchase,valid=!!(purchaseValid(purchase)&&purchase.id===purchaseId),paid=valid&&purchase.status==='paid';
          terminalStatus=valid&&terminalMessage(purchase.status)?purchase.status:'';
          if(terminalStatus)clearOwnIntent();
          return {verified:paid,terminal:!!terminalStatus,message:paid?'Payment confirmed. Your package is ready to book.':terminalMessage(terminalStatus)||'Your package payment is still being confirmed. Check its status before paying again.',purchase:purchase};
        },onVerified:function(){verified=true;clearOwnIntent();catalogMessage('Payment confirmed. Open My Packages to book your appointments.');},
        onClose:function(){if(!checkoutCurrent())return;if(verified||['refunded','frozen'].includes(terminalStatus))openAccount();else catalogMessage(terminalMessage(terminalStatus)||'Your package checkout is saved. Choose Buy package to continue the same payment.');}});
      return true;
    } catch (error) {
      var latest = readCheckoutIntent();
      if (generation === state.generation && !error.detached && latest && latest.requestId === intent.requestId) {
        var message = error.message || 'Checkout could not be opened. Please try again.';
        catalogMessage(message); if (typeof root.toast === 'function') root.toast(message, 'err');
      }
      return false;
    }
    finally { if (generation === state.generation) { state.busy.delete(offerId);buttons.forEach(function(button){button.disabled = false;button.textContent = 'Buy package';}); } }
  }
  async function resumeAfterAuth(operation) {
    var intent = readCheckoutIntent();
    if (!intent || !publicSurface()) return false;
    if (!current(operation) || operation.role !== 'client' || intent.principal && intent.principal !== operation.principal) { clearCheckoutIntent(); return false; }
    intent.phase = 'checkout'; intent.principal = operation.principal; saveCheckoutIntent(intent);
    if (checkoutResume && checkoutResume.requestId === intent.requestId) return checkoutResume.promise;
    if (resumedIntent === intent.requestId) return false;
    resumedIntent = intent.requestId;
    var resume = { requestId: intent.requestId, promise: null };
    checkoutResume = resume;
    resume.promise = resumeSelectedCheckout(operation, intent).finally(function () {
      if (checkoutResume === resume) checkoutResume = null;
    });
    return resume.promise;
  }
  async function resumeSelectedCheckout(operation, intent) {
    catalogMessage('Your account is ready. Opening your selected package in secure checkout…');
    var navigating = false;
    try {
      var data = await request('/api/session-packages/experts/' + encodeURIComponent(intent.expertId) + '/offers/' + encodeURIComponent(intent.offerId), 'GET', null, operation);
      var pending = readCheckoutIntent();
      if (!current(operation) || !pending || pending.requestId !== intent.requestId || !publicSurface()) return false;
      var offer = data.purchasing_enabled === true && offerValid(data.offer, intent.expertId) && data.offer.id === intent.offerId ? data.offer : null;
      if (!offer || !matchesReader(offer,intent.readerId) || JSON.stringify(selectedTerms(offer)) !== JSON.stringify(intent.terms)) {
        clearCheckoutIntent();
        var changedMessage = 'This package changed while you signed in. Review the current package and choose Buy package to continue.';
        catalogMessage(changedMessage); if (typeof root.toast === 'function') root.toast(changedMessage, 'err'); return false;
      }
      // The selected offer is independently revalidated; unrelated catalog/profile reads
      // are not prerequisites for a client's secure checkout handoff.
      if (linkedOfferId() === offer.id) { state.linkedOffer = offer; state.linkedState = 'ready'; }
      else { state.offers = [offer]; state.purchasingEnabled = true; }
      renderCatalogs();
      navigating = await openCheckout(offer, operation, intent);
      return navigating;
    } catch (error) {
      var latest = readCheckoutIntent();
      if (current(operation) && !error.detached && latest && latest.requestId === intent.requestId) {
        var message;
        if ([403, 404].includes(error.status)) { clearCheckoutIntent(); message = 'This package is no longer available. Please review the expert’s current session options.'; }
        else message = 'Your account is ready, but checkout could not open. Choose Buy package to try again.';
        catalogMessage(message); if (typeof root.toast === 'function') root.toast(message, 'err');
      }
      return false;
    } finally {
      if (!navigating && current(operation) && publicSurface()) {
        var latest = readCheckoutIntent();
        if (!latest || latest.requestId === intent.requestId) {
          state.catalogLoadedAt = 0;
          loadCatalog().then(function () {
            if (!current(operation) || !publicSurface()) return;
            document.querySelectorAll('[data-ob-pc-offer="' + intent.offerId + '"] .ob-pc-offer-details').forEach(function (details) { details.open = true; });
          });
        }
      }
    }
  }
  function restoreCheckoutIntent() {
    if (new URLSearchParams(root.location.search).has('package_purchase_id') || new URLSearchParams(root.location.search).get('checkout') === 'cancelled') { clearCheckoutIntent(); return; }
    var intent = readCheckoutIntent(), operation = capture();
    if (!intent || !publicSurface()) return;
    if (intent.phase === 'checkout') {
      if (!operation || intent.principal !== operation.principal) { clearCheckoutIntent(); return; }
      resumeAfterAuth(operation);
    } else if (!operation && typeof root.showClientLoginModal === 'function') root.showClientLoginModal({ packageCheckout: true });
  }
  function accountHost() {
    var menu = document.getElementById('client-nav-packages');
    if (menu) menu.hidden = !enabled();
    var tab = document.getElementById('client-packages-tab');
    var list = document.getElementById('client-packages-list');
    if (!tab || !list) return null;
    tab.hidden = !enabled();
    if (!list.dataset.obPcBound) {
      list.dataset.obPcBound = '1';
      list.addEventListener('click', function (event) {
        if (event.target.closest('[data-ob-pc-reload]')) { loadPurchases(); return; }
        var book = event.target.closest('[data-ob-pc-book]'); if (book && !book.disabled) openBooking(book.dataset.obPcBook);
        var reschedule = event.target.closest('[data-ob-pc-reschedule]'); if (reschedule && !reschedule.disabled) openBooking(reschedule.dataset.obPcPurchase, reschedule.dataset.obPcReschedule);
        var cancel = event.target.closest('[data-ob-pc-cancel]'); if (cancel && !cancel.disabled) cancelBooking(cancel.dataset.obPcCancel);
        var refund = event.target.closest('[data-ob-pc-refund]'); if (refund && !refund.disabled) requestRefund(refund.dataset.obPcRefund);
      });
    }
    return list;
  }
  function bookingState(booking) {
    var session=String(booking.session_status||'').toLowerCase();
    return ['active','settling','ended','cancelled','failed'].includes(session)?session:String(booking.status||'').toLowerCase();
  }
  function bookingGuidance(booking){
    var status=bookingState(booking);
    if(status==='pending')return {label:'Awaiting expert confirmation',next:'Your session credit is reserved. Check back here for confirmation before joining.'};
    if(status==='confirmed')return {label:'Confirmed',next:'Your expert approved this appointment. Open the appointment for joining instructions and your local start time.'};
    if(['started','active'].includes(status))return {label:'Session ready',next:'Your session is ready to join. It is covered by one package credit.'};
    if(['ended','completed'].includes(status))return {label:'Completed',next:'This appointment has ended. Review the session in Session History.'};
    if(status==='settling')return {label:'Finishing',next:'Your appointment has ended. The session record is being finalized.'};
    if(['cancelled','declined','expired','no_show','failed'].includes(status))return {label:status.replace(/_/g,' '),next:'This appointment is closed. Check your available session balance before booking another time.'};
    return {label:status.replace(/_/g,' ')||'Checking appointment',next:'Refresh to check the latest appointment status.'};
  }
  function bookingDate(booking){
    var seconds=Number(booking.scheduled_at),zone=String(booking.scheduled_timezone||'');
    if(Number.isFinite(seconds)&&seconds>0){try{return new Date(seconds*1000).toLocaleString(undefined,{year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'})+' · your local time';}catch(_){}}
    return String(booking.scheduled_date||'')+' '+String(booking.scheduled_time||'')+(zone?' ('+zone+')':'');
  }
  function editableBooking(booking) { return ['pending', 'confirmed'].includes(String(booking.status)) && !booking.session_started_at && !['active', 'settling', 'ended', 'cancelled', 'failed'].includes(String(booking.session_status || '')); }
  function bookingCards(purchase) {
    return state.bookings.filter(function (booking) { return booking.session_package_purchase_id === purchase.id; }).sort(function(a,b){var open=function(row){return ['pending','confirmed','started','active'].includes(bookingState(row));};return Number(open(b))-Number(open(a))||(Number(a.scheduled_at)||0)-(Number(b.scheduled_at)||0);}).map(function (booking) {
      var date = bookingDate(booking);
      var mutable = editableBooking(booking), status = bookingState(booking), guidance=bookingGuidance(booking);
      var join = typeof root.clientBookingJoinUrl === 'function' ? root.clientBookingJoinUrl(booking) : '';
      return '<article class="ob-pc-appointment" data-ob-pc-appointment="'+esc(booking.id)+'" tabindex="-1"><div><strong>' + esc(date) + '</strong><p><span class="ob-pc-badge">' + esc(guidance.label) + '</span> · ' + purchase.terms.duration_minutes + ' min · ' + esc(purchase.terms.channel) + '</p><p class="ob-pc-muted">'+esc(guidance.next)+'</p></div><div class="ob-pc-actions">' + (join && ['confirmed', 'started', 'active'].includes(String(booking.status)) && !['ended', 'settling', 'cancelled', 'failed'].includes(String(booking.session_status || '')) ? '<a class="ob-pc-button" href="' + esc(join) + '">'+(['started','active'].includes(status)?'Join session':'Open appointment')+'</a>' : '') + (mutable ? '<button type="button" class="ob-pc-button is-secondary" data-ob-pc-reschedule="' + esc(booking.id) + '" data-ob-pc-purchase="' + esc(purchase.id) + '">Reschedule</button><button type="button" class="ob-pc-button is-secondary" data-ob-pc-cancel="' + esc(booking.id) + '">Cancel appointment</button>' : '') + '</div></article>';
    }).join('');
  }
  function refundableUnits(purchase) {
    return Array.isArray(purchase.units) ? purchase.units.filter(function(unit){return unitId(unit.id)&&unit.status==='available'&&!unit.booking_id&&Number.isInteger(unit.allocated_amount_cents)&&unit.allocated_amount_cents>=0;}) : [];
  }
  function refundCards(purchase) {
    var units=refundableUnits(purchase);
    var history=state.refunds.filter(function(refund){return refund.purchase_id===purchase.id;}).map(function(refund){
      var bankReview=refund.customer_issue==='bank_refund_requires_review',status=bankReview||refund.customer_status==='manual_review'||refund.status==='manual_review'||refund.customer_status&&refund.customer_status!==refund.status?'manual_review':refund.customer_status||refund.status;
      return '<p class="ob-pc-policy" data-ob-pc-refund-history>Refund request · '+esc(String(status).replace(/_/g,' '))+' · '+money(refund.amount_cents)+' · '+refund.unit_ids.length+' session(s)</p>'+(bankReview?'<p class="ob-pc-policy" data-ob-pc-refund-bank-review>The bank refund requires review. Contact support for an update; do not submit another request for these sessions. Your approved refund value has no processing fee deducted.</p>':'');
    }).join('');
    if(!state.refundActionsEnabled||purchase.refunds_enabled!==true||purchase.status!=='paid'||!units.length)return history;
    return history+'<details class="ob-pc-refund" data-ob-pc-refund-form="'+esc(purchase.id)+'"><summary>Request a refund for unused sessions</summary><p class="ob-pc-policy">Choose unbooked, unused sessions. The displayed allocated value is sent for expert approval; it is not a guaranteed refund. If approved, you receive the full allocated value with no processing or refund fee deducted. Requested sessions are held until a decision. Cancel any booked appointment first.</p><fieldset><legend>Unused session credits</legend>'+units.map(function(unit){return '<label><input type="checkbox" name="refund-unit" value="'+esc(unit.id)+'"> Session '+Number(unit.ordinal)+' · '+money(unit.allocated_amount_cents)+'</label>';}).join('')+'<label>Reason<input name="refund-reason" type="text" minlength="3" maxlength="1000" placeholder="Briefly explain your request"></label></fieldset><button type="button" class="ob-pc-button is-secondary" data-ob-pc-refund="'+esc(purchase.id)+'">Send refund request</button><p data-ob-pc-refund-status role="status" aria-live="polite"></p></details>';
  }
  async function requestRefund(purchaseId){
    var operation=capture(),purchase=state.purchases.find(function(item){return item.id===purchaseId;}),host=document.querySelector('[data-ob-pc-refund-form="'+purchaseId+'"]');
    if(!operation||!purchase||!state.refundActionsEnabled||purchase.refunds_enabled!==true||!host||state.busy.has('refund:'+purchaseId))return;
    var status=host.querySelector('[data-ob-pc-refund-status]'),attempt=state.refundAttempts[purchaseId];
    if(!attempt){
      var selected=Array.from(host.querySelectorAll('input[name="refund-unit"]:checked')).map(function(input){return input.value;}).sort();
      var reason=host.querySelector('[name="refund-reason"]').value.trim(),eligible=refundableUnits(purchase);
      if(!selected.length||selected.some(function(value){return !eligible.some(function(unit){return unit.id===value;});})||reason.length<3||reason.length>1000||/[\u0000-\u001f]/.test(reason)){status.textContent='Select unused sessions and add a reason (3–1000 characters).';return;}
      var total=eligible.filter(function(unit){return selected.includes(unit.id);}).reduce(function(sum,unit){return sum+unit.allocated_amount_cents;},0);
      if(!root.confirm('Request '+money(total)+' for '+selected.length+' unused session(s)? The expert must approve; these credits will be held while the request is pending.'))return;
      attempt=state.refundAttempts[purchaseId]={request_id:opaqueId(),unit_ids:selected,reason:reason};
    }
    var generation=state.generation;state.busy.add('refund:'+purchaseId);host.querySelector('fieldset').disabled=true;host.querySelector('button').disabled=true;status.textContent='Submitting your request…';
    try{
      var data=await request('/api/session-packages/purchases/'+encodeURIComponent(purchaseId)+'/refunds','POST',attempt,operation);
      if(generation!==state.generation)return;
      if(!data.refund||data.refund.purchase_id!==purchaseId||!id(data.refund.id))throw new Error('The refund request could not be verified.');
      delete state.refundAttempts[purchaseId];await loadPurchases();
      if(byId('account-status'))byId('account-status').textContent='Refund request recorded. Session balances and refund status are refreshed from the server.';
    }catch(error){if(generation===state.generation&&!error.detached){status.textContent=(error.message||'The result could not be confirmed.')+' Retry the same request or refresh to check its status.';host.querySelector('button').disabled=false;}}
    finally{state.busy.delete('refund:'+purchaseId);}
  }
  function renderPurchases() {
    var host = accountHost(); if (!host) return;
    host.innerHTML = '<div class="ob-pc-account-heading"><div><h2>My session packages</h2><p class="ob-pc-muted">Choose an appointment → wait for expert confirmation → return here to join. Each appointment uses one package credit.</p></div><button type="button" class="ob-pc-button is-secondary" data-ob-pc-reload>Refresh</button></div><p id="ob-pc-account-status" role="status" aria-live="polite"></p>' +
      (state.purchases.length ? state.purchases.map(function (purchase) {
        var terms = purchase.terms, counts = purchase.counts;
        var reservable = purchase.status === 'paid' && counts.available > 0;
        return '<article class="ob-pc-card ob-pc-purchase"><div class="ob-pc-card-heading"><h3>' + esc(terms.title) + '</h3><span class="ob-pc-badge">' + esc(purchase.status.replace(/_/g, ' ')) + '</span></div><p class="ob-pc-muted">With ' + esc(purchase.expert_slug || 'your expert') + ' · ' + esc(details(terms)) + '</p><p>' + money(terms.price_cents) + ' package total</p>'+readerScopeLabel(terms.reader_scope)+'<dl class="ob-pc-counts">' + [['available', 'Available'], ['reserved', 'Booked'], ['consumed', 'Used'], ['refund_pending', 'Refund pending'], ['refunded', 'Refunded'], ['frozen', 'On hold']].map(function (pair) { return '<div><dt>' + pair[1] + '</dt><dd>' + counts[pair[0]] + '</dd></div>'; }).join('') + '</dl><p class="ob-pc-policy">No expiry. One credit per fixed-duration appointment. Cancel before it starts to return the credit. No automatic overtime.</p><div class="ob-pc-actions"><button type="button" class="ob-pc-button" data-ob-pc-book="' + esc(purchase.id) + '"' + (reservable ? '' : ' disabled') + '>Book an appointment</button></div>' + (['pending', 'payment_processing'].includes(purchase.status) ? '<p class="ob-pc-muted">Payment is not yet confirmed. Refresh to check; returning from checkout does not unlock credits by itself.</p>' : '') + bookingCards(purchase) + '</article>';
      }).join('') : '<p class="ob-pc-empty">No session packages yet. Published packages appear on your expert’s Services & Rates page.</p>');
    state.purchases.forEach(function(purchase){
      var button=host.querySelector('[data-ob-pc-book="'+purchase.id+'"]');if(button)button.closest('.ob-pc-purchase').insertAdjacentHTML('beforeend',refundCards(purchase));
      var attempt=state.refundAttempts[purchase.id],form=host.querySelector('[data-ob-pc-refund-form="'+purchase.id+'"]');
      if(attempt&&form){form.open=true;form.querySelectorAll('[name="refund-unit"]').forEach(function(input){input.checked=attempt.unit_ids.includes(input.value);});form.querySelector('[name="refund-reason"]').value=attempt.reason;form.querySelector('fieldset').disabled=true;form.querySelector('button').textContent='Retry same refund request';form.querySelector('[data-ob-pc-refund-status]').textContent='An earlier result is unconfirmed. Retry keeps the same selected credits and reason.';}
    });
  }
  async function loadPurchases(background) {
    if (!enabled()||state.refreshing) return;
    var host = accountHost(), operation = capture();
    if (!host) return;
    if (!operation) { host.innerHTML = '<p class="ob-pc-empty">Sign in to your client account to see your session packages.</p>'; return; }
    var generation = state.generation, sequence = ++state.purchasesSeq;
    state.refreshing=true;
    host.setAttribute('aria-busy', 'true');
    var confirmedStatus = host.querySelector('#ob-pc-account-status');
    var refreshFailure = 'The latest update could not load. Your last confirmed details are still shown. Use Refresh to check again.';
    if (!confirmedStatus && (!background || !host.querySelector('[data-ob-pc-reload]'))) host.innerHTML = '<p class="ob-pc-empty">Loading your session packages…</p>';
    try {
      var result = await Promise.all(['/api/session-packages/purchases/me', '/api/bookings/client', '/api/session-packages/refunds/me'].map(function(path) {
        return request(path, 'GET', null, operation, null, 12000);
      }));
      if (generation !== state.generation || sequence !== state.purchasesSeq) return;
      if(background && confirmedStatus && (state.dialog||state.busy.size||host.contains(document.activeElement)||host.querySelector('details[open]')))return;
      if (!Array.isArray(result[0].purchases) || !result[0].purchases.every(purchaseValid)) throw new Error('Your session balances could not be verified. Please refresh before booking.');
      var stable=function(key,value){return key==='server_now'?undefined:value;};
      var previous=JSON.stringify([state.purchases,state.bookings,state.refunds,state.refundActionsEnabled],stable);
      state.purchases = result[0].purchases;
      state.bookings = Array.isArray(result[1].bookings) ? result[1].bookings : [];
      state.refunds = Array.isArray(result[2].refunds) ? result[2].refunds.filter(function(item){return id(item.id)&&id(item.purchase_id)&&Number.isInteger(item.amount_cents)&&item.amount_cents>=0&&Array.isArray(item.unit_ids)&&typeof item.status==='string';}) : [];
      state.refundActionsEnabled=result[2].refunds_enabled===true;
      Object.keys(state.refundAttempts).forEach(function(purchaseId){var attempt=state.refundAttempts[purchaseId];if(state.refunds.some(function(refund){return refund.purchase_id===purchaseId&&refund.reason===attempt.reason&&JSON.stringify(refund.unit_ids.slice().sort())===JSON.stringify(attempt.unit_ids);}))delete state.refundAttempts[purchaseId];});
      if (!background || !confirmedStatus || previous !== JSON.stringify([state.purchases,state.bookings,state.refunds,state.refundActionsEnabled],stable)) renderPurchases();
      else if (confirmedStatus.textContent === refreshFailure) confirmedStatus.textContent = '';
      if(!background)reconcileReturn(operation);
    } catch (error) { if (generation === state.generation && sequence === state.purchasesSeq && !error.detached) {
      if (confirmedStatus) confirmedStatus.textContent = refreshFailure;
      else host.innerHTML = '<p class="ob-pc-empty" role="status">' + esc(error.message || 'Could not load packages.') + '</p><button type="button" class="ob-pc-button is-secondary" data-ob-pc-reload>Try again</button>';
    } }
    finally { if (generation === state.generation&&sequence===state.purchasesSeq){state.refreshing=false;host.removeAttribute('aria-busy');} }
  }
  async function reconcileReturn(operation) {
    var params = new URLSearchParams(root.location.search), purchaseId = params.get('package_purchase_id');
    if (!id(purchaseId) || state.returnChecks >= 8 || !current(operation)) return;
    var generation = state.generation;
    state.returnChecks += 1;
    try {
      var data = await request('/api/session-packages/purchases/' + encodeURIComponent(purchaseId), 'GET', null, operation);
      if (generation !== state.generation || !purchaseValid(data.purchase) || data.purchase.id !== purchaseId) return;
      state.purchases = [data.purchase].concat(state.purchases.filter(function (record) { return record.id !== purchaseId; })); renderPurchases();
      if (byId('account-status')) byId('account-status').textContent = data.purchase.status === 'paid' ? (data.purchase.counts.available>0?'Payment verified. Next, choose Book an appointment below to use a session credit.':'Payment verified. Your appointments and remaining session credits are shown below.') : params.get('checkout') === 'cancelled' ? 'Checkout was cancelled. No session credits are added unless payment is verified.' : 'Checking payment confirmation. You can refresh this page safely.';
      if (['pending', 'payment_processing'].includes(data.purchase.status) && state.returnChecks < 8 && params.get('checkout') !== 'cancelled') state.returnTimer = setTimeout(function () { if (generation === state.generation) reconcileReturn(operation); }, 2500);
    } catch (error) { if (generation === state.generation && byId('account-status')) byId('account-status').textContent = 'We could not confirm the payment status yet. Refresh to check; no unverified credits have been added.'; }
  }
  function dialogStatus(message) { if (byId('dialog-status')) byId('dialog-status').textContent = message; }
  function closeDialog() {
    if (state.dialog && state.dialog.busy) { dialogStatus('Wait for the booking result before closing.'); return; }
    var refresh=state.dialog&&state.dialog.frozen;
    var dialog = byId('dialog'); if (dialog) dialog.remove(); state.dialog = null;
    if(refresh)loadPurchases();
  }
  function openBooking(purchaseId, bookingId) {
    var operation = capture(), purchase = state.purchases.find(function (item) { return item.id === purchaseId; });
    var booking = bookingId ? state.bookings.find(function (item) { return item.id === bookingId && item.session_package_purchase_id === purchaseId; }) : null;
    if (!operation || state.refreshing || state.busy.size || !purchase || purchase.status !== 'paid' || (!booking && purchase.counts.available < 1) || (bookingId && (!booking || !editableBooking(booking)))) return;
    closeDialog(); if (state.dialog) return;
    var readerScope=purchase.terms.reader_scope,readers=readerScope?readerScope.readers.filter(function(reader){return booking?reader.reader_id===booking.marketplace_expert_id:purchase.units.some(function(unit){return unit.status==='available'&&(!unit.reader_id||unit.reader_id===reader.reader_id);});}):[];
    state.dialog = { purchase: purchase, booking: booking, operation: operation, requestId: opaqueId(), date: '', time: '', slots: [], slotsSeq: 0, busy: false };
    state.dialog.readerId=booking?booking.marketplace_expert_id||'':readers.length===1?readers[0].reader_id:'';
    var overlay = document.createElement('div'); overlay.id = 'ob-pc-dialog'; overlay.className = 'ob-pc-overlay';
    overlay.innerHTML = '<section class="ob-pc-dialog" role="dialog" aria-modal="true" aria-labelledby="ob-pc-dialog-title"><div class="ob-pc-card-heading"><h2 id="ob-pc-dialog-title">' + (booking ? 'Reschedule appointment' : 'Book one package session') + '</h2><button type="button" class="ob-pc-close" aria-label="Close package booking">×</button></div><p><strong>' + esc(purchase.terms.title) + '</strong></p><p class="ob-pc-muted">' + purchase.terms.duration_minutes + '-minute ' + esc(purchase.terms.channel) + ' appointment · ' + (booking ? 'Your existing session credit stays reserved.' : 'Uses one available session credit. No additional payment.') + '</p><label class="ob-pc-label">Appointment date<span class="ob-date-control"><input id="ob-pc-date" type="date" required min="' + new Date().toISOString().slice(0, 10) + '"><span aria-hidden="true">Choose a date</span></span></label><p id="ob-pc-timezone" class="ob-pc-muted">Times are shown in your expert’s booking timezone.</p><div id="ob-pc-slots" class="ob-pc-slots"><p class="ob-pc-muted">Choose a date to see available times.</p></div><p id="ob-pc-dialog-status" role="status" aria-live="polite"></p><button type="button" class="ob-pc-button" id="ob-pc-confirm" disabled>' + (booking ? 'Confirm new time' : 'Reserve one session') + '</button><p class="ob-pc-policy">Cancel before the appointment starts to return its credit. The session ends at its fixed duration; no automatic overtime.</p></section>';
    document.body.appendChild(overlay);
    if(readerScope){var label=document.createElement('label');label.className='ob-pc-label';label.textContent='Reader included in your package';var select=document.createElement('select');select.id='ob-pc-reader';select.innerHTML='<option value="">Choose your reader</option>'+readers.map(function(reader){return '<option value="'+esc(reader.reader_id)+'">'+esc(reader.name||'Reader')+'</option>';}).join('');select.value=state.dialog.readerId;select.disabled=!!booking||readerScope.mode==='assigned';label.appendChild(select);byId('date').parentNode.before(label);select.addEventListener('change',function(){if(!state.dialog||state.dialog.busy)return;state.dialog.readerId=this.value;state.dialog.requestId=opaqueId();loadSlots();});}

    overlay.querySelector('.ob-pc-close').addEventListener('click', closeDialog);
    byId('date').addEventListener('change', loadSlots);
    byId('slots').addEventListener('click', function (event) { var button = event.target.closest('[data-ob-pc-time]'); if (!button || !state.dialog || state.dialog.busy || state.dialog.frozen) return; state.dialog.time = button.dataset.obPcTime; Array.from(byId('slots').querySelectorAll('button')).forEach(function (node) { node.setAttribute('aria-pressed', node === button ? 'true' : 'false'); }); byId('confirm').disabled = false; });
    byId('confirm').addEventListener('click', reserve);
    overlay.addEventListener('keydown', function (event) { if (event.key === 'Escape') { event.preventDefault(); closeDialog(); } if (event.key === 'Tab') { var focusables = Array.from(overlay.querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled])')); var first = focusables[0], last = focusables[focusables.length - 1]; if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); } else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); } } });
    byId('date').focus();
  }
  async function loadSlots() {
    var dialog = state.dialog; if (!dialog || dialog.busy || dialog.frozen || !current(dialog.operation)) return;
    if(dialog.purchase.terms.reader_scope&&!dialog.readerId){dialogStatus('Choose an included reader before selecting a time.');return;}
    var date = byId('date').value; dialog.date = date; dialog.time = ''; dialog.slots = [];
    byId('confirm').disabled = true;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    var sequence = ++dialog.slotsSeq; byId('slots').textContent = 'Loading available times…'; dialogStatus('');
    try {
      var data = await request('/api/bookings/slots/' + encodeURIComponent(dialog.purchase.expert_slug) + '?date=' + encodeURIComponent(date) + '&session_package_purchase_id=' + encodeURIComponent(dialog.purchase.id)+(dialog.readerId?'&marketplace_expert_id='+encodeURIComponent(dialog.readerId):''), 'GET', null, dialog.operation);
      if (state.dialog !== dialog || sequence !== dialog.slotsSeq) return;
      if (data.duration_minutes !== dialog.purchase.terms.duration_minutes || data.channel !== dialog.purchase.terms.channel || !Array.isArray(data.slots)) throw new Error('The booking terms could not be verified. Refresh your package before booking.');
      dialog.slots = [...new Set(data.slots.filter(function (time) { return typeof time === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time); }))];
      dialog.timezone=String(data.timezone||'');dialog.slotDetails=Array.isArray(data.slot_details)?data.slot_details:[];
      byId('slots').innerHTML = dialog.slots.length ? dialog.slots.map(function (time) {
        var detail=dialog.slotDetails.find(function(row){return row.time===time&&Number.isFinite(Number(row.scheduled_at))&&Number(row.scheduled_at)>0;});
        var local=detail?new Date(Number(detail.scheduled_at)*1000).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'}):'';
        return '<button type="button" class="ob-pc-slot" data-ob-pc-time="' + time + '" aria-pressed="false">' + esc(local||time+(dialog.timezone?' '+dialog.timezone:'')) +(local?'<small style="display:block;margin-top:3px">'+esc(time+' '+dialog.timezone+' · expert time')+'</small>':'')+ '</button>';
      }).join('') : '<p class="ob-pc-muted">No times are available on this date. Choose another day.</p>';
      byId('timezone').textContent = dialog.slotDetails.length?'The date picker uses '+dialog.timezone+'. Each available time shows your local time first and the expert’s time below.':'Choose a time in '+(dialog.timezone||'the expert’s booking timezone')+'.';
    } catch (error) { if (state.dialog === dialog && sequence === dialog.slotsSeq && !error.detached) { byId('slots').textContent = ''; dialogStatus(error.message || 'Could not load times. Choose the date again to retry.'); } }
  }
  async function reserve() {
    var dialog = state.dialog; if (!dialog || dialog.busy || !current(dialog.operation) || !dialog.slots.includes(dialog.time)) return;
    dialog.busy = true; dialog.frozen = true;if(byId('reader'))byId('reader').disabled=true; byId('confirm').disabled = true; byId('date').disabled = true;
    byId('slots').querySelectorAll('button').forEach(function (button) { button.disabled = true; });
    dialogStatus(dialog.booking ? 'Moving your reservation…' : 'Reserving one session credit…');
    var payload = { scheduled_date: dialog.date, scheduled_time: dialog.time }, url = '/api/bookings', method = 'POST';
    if (dialog.booking) { payload.expected_scheduled_at = Number(dialog.booking.scheduled_at); url += '/' + encodeURIComponent(dialog.booking.id) + '/reschedule'; method = 'PUT'; }
    else { payload.expert_slug = dialog.purchase.expert_slug; payload.credit_mode = 'session_package'; payload.session_package_purchase_id = dialog.purchase.id;if(dialog.readerId)payload.marketplace_expert_id=dialog.readerId; }
    try {
      function submitBooking(body){return request(url,method,body,dialog.operation,dialog.requestId);}
      var data = dialog.booking ? await submitBooking(payload) : await root.OB_EXPERT_CHECKOUT.post(submitBooking,payload,{
        current:function(){return state.dialog===dialog && current(dialog.operation);},signal:dialog.operation.signal,
        title:'Book a package session',action:'Reserve session'
      });
      if (state.dialog !== dialog) return;
      if (data.success !== true || !id(data.booking_id) || !data.booking || data.booking.id !== data.booking_id || data.booking.credit_mode !== 'session_package' || data.booking.session_package_purchase_id !== dialog.purchase.id || (dialog.readerId&&data.booking.marketplace_expert_id!==dialog.readerId) || (dialog.booking && data.booking_id !== dialog.booking.id)) throw new Error('The reservation could not be verified.');
      dialog.busy = false; dialog.frozen=false; closeDialog(); await loadPurchases();
      if (byId('account-status')) byId('account-status').textContent = data.booking.status==='confirmed'?'Appointment confirmed. Open your appointment below for joining instructions.':'Booking request sent. One session credit is reserved. Your expert needs to confirm; return to My account → Packages to check and join.';
      var savedCard=document.querySelector('[data-ob-pc-appointment="'+data.booking_id+'"]');if(savedCard){savedCard.scrollIntoView({block:'nearest'});savedCard.focus({preventScroll:true});}
    } catch (error) {
      if (state.dialog !== dialog || error.detached) return;
      dialogStatus((error.message || 'The result could not be confirmed.') + ' Retry the same request or close and refresh your package before choosing another time.');
      dialog.busy = false; byId('confirm').disabled = false;
      // Keep date/time frozen until closing/reloading after an ambiguous result.
    }
  }
  async function cancelBooking(bookingId) {
    var operation = capture(), booking = state.bookings.find(function (item) { return item.id === bookingId; });
    if (!operation || !booking || !editableBooking(booking) || state.busy.has(bookingId)) return;
    if (!root.confirm('Cancel this appointment? If it has not started, the session credit returns to this package.')) return;
    var generation = state.generation; state.busy.add(bookingId);
    try {
      await request('/api/bookings/' + encodeURIComponent(bookingId) + '/status', 'PUT', { status: 'cancelled', expected_scheduled_at: Number(booking.scheduled_at) }, operation);
      if (generation !== state.generation) return;
      await loadPurchases(); if (byId('account-status')) byId('account-status').textContent = 'Cancellation processed. The displayed session balance is confirmed by the server.';
    } catch (error) { if (generation === state.generation && !error.detached && byId('account-status')) byId('account-status').textContent = (error.message || 'Cancellation could not be confirmed.') + ' Refresh to check the appointment before retrying.'; }
    finally { state.busy.delete(bookingId); }
  }
  function openAccount() {
    if (!enabled() || !capture() || typeof root.showExpertPage !== 'function' || typeof root.switchClientTab !== 'function') return;
    var dropdown = document.getElementById('client-nav-dropdown');
    if (dropdown) dropdown.style.display = 'none';
    root.showExpertPage('account');
    root.switchClientTab('packages');
  }
  function onPublicPage() {
    if (!enabled()) return;
    syncPackagePage();
    accountHost();
    var params = new URLSearchParams(root.location.search);
    if (params.has('package_purchase_id') || params.get('checkout') === 'cancelled') clearCheckoutIntent();
    var intent = readCheckoutIntent(), operation = capture();
    if (intent && operation && publicSurface() && (!intent.principal || intent.principal === operation.principal) && (checkoutResume || resumedIntent !== intent.requestId)) { resumeAfterAuth(operation); return; }
    loadCatalog();
    var list=document.getElementById('client-packages-list');
    if (document.querySelector('#ep-account.active') && (new URLSearchParams(root.location.search).has('package_purchase_id')||list&&list.style.display==='block') && typeof root.switchClientTab === 'function') root.switchClientTab('packages');
  }
  function scrub() {
    state.generation += 1; state.catalogSeq += 1; state.purchasesSeq += 1;
    checkoutResume = null; resumedIntent = '';
    controllers.forEach(function (controller) { controller.abort(); }); controllers.clear();
    if (state.returnTimer) clearTimeout(state.returnTimer);
    state.returnTimer = null; state.returnChecks = 0; state.refreshing=false;state.catalogPending='';state.catalogExpert='';state.catalogLoadedAt=0;state.offers = []; state.purchases = []; state.bookings = []; state.refunds=[];state.refundActionsEnabled=false;state.refundAttempts={};state.busy.clear();
    if (byId('dialog')) byId('dialog').remove(); state.dialog = null;
    state.linkedOffer = null; state.linkedState = ''; state.catalogMessage = '';
    ['reader-catalog', 'catalog', 'home-catalog', 'book-catalog', 'linked-catalog'].forEach(function (key) { if (byId(key)) byId(key).remove(); });
    var host = document.getElementById('client-packages-list');
    if (host) {
      host.removeAttribute('aria-busy');
      host.replaceChildren();
    }
  }
  function boot() {
    if (!enabled()) return;
    document.addEventListener('ownlybiz:expert-page-changed', onPublicPage);
    document.addEventListener('ownlybiz:expert-profile-rendered', onPublicPage);
    setInterval(function(){var host=document.getElementById('client-packages-list');if(!document.hidden&&document.querySelector('#ep-account.active')&&host&&host.style.display==='block'&&!state.dialog&&!state.busy.size&&!host.contains(document.activeElement)&&!host.querySelector('details[open]'))loadPurchases(true);},15000);
    root.addEventListener('popstate', function () { scrub(); onPublicPage(); });
    if (root.OB_CLIENT_CONTEXT && root.OB_CLIENT_CONTEXT.register) root.OB_CLIENT_CONTEXT.register('session-package-client', { teardown: function () { clearCheckoutIntent(); scrub(); }, changed: function () { scrub(); onPublicPage(); }, credentialRotated: function () { scrub(); onPublicPage(); } });
    onPublicPage();
  }
  root.OBSessionPackagesClient = Object.freeze({ load: loadPurchases, refreshPublic: onPublicPage, renderReaderOffers:renderCatalogs, openBooking: openBooking, openAccount: openAccount, resumeAfterAuth: resumeAfterAuth, authPrompt: authPrompt, cancelCheckoutIntent: clearCheckoutIntent });
  if (root.__OB_TEST_HOOKS__) root.__OB_TEST_HOOKS__.sessionPackagesClient = { termsValid: termsValid, purchaseValid: purchaseValid, checkoutUrl: checkoutUrl, base: base, paymentMode: paymentMode, scrub: scrub };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true }); else boot();
})(window);
