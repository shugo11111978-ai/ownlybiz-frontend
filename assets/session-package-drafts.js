/* Native catalog management. Checkout and sessions have separate owners. */
(function (root) {
  'use strict';
  if (root.__obSessionPackageDrafts) return;
  root.__obSessionPackageDrafts = true;
  var state = { readerOptions:[],readerPackagesEnabled:false,readerMode:'owner',readerIds:[], records: [], offers: [], distributionEdits: Object.create(null), publishDistribution: { visibility: 'listed', placements: ['book'] }, publishDirty: false, refunds: [], refundQuotes: {}, refundMessages: {}, refundActionsEnabled: false, refundLoading: false, refundSeq: 0, quoteTimer: null, capabilities: {}, selected: null, allowed: false, busy: false, dirty: false, conflict: false, uncertain: false, pendingCreate: null, generation: 0, showArchived: false };
  var controllers = new Set();
  function byId(id) { return document.getElementById('ob-sp-' + id); }
  function esc(value) { return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]; }); }
  function enabled() { return typeof root.OWNLYBIZ_IS_STAGING === 'boolean' && root.OWNLYBIZ_SESSION_PACKAGE_DRAFTS_ENABLED === true; }
  function commerceEnabled() { return enabled() && root.OWNLYBIZ_SESSION_PACKAGES_ENABLED === true; }
  function canPublish() { return commerceEnabled() && state.capabilities.publication_enabled === true && state.capabilities.purchasing_enabled === true && state.capabilities.sales_paused !== true && state.capabilities.seller_eligible === true; }
  function selectedRevisionPublished() { return !!(state.selected && state.offers.some(function (offer) { return offer.status === 'active' && offer.draft_id === state.selected.id && offer.source_revision === state.selected.revision; })); }
  function apiBase() {
    var raw = String(root.OWNLYBIZ_API_URL || root._OB_BACKEND || root.OWNLY_API || '').replace(/\/+$/, '');
    try {
      var url = new URL(raw);
      var local = ['127.0.0.1', 'localhost', '[::1]'].indexOf(url.hostname) >= 0;
      if (url.username || url.password || url.search || url.hash || url.pathname !== '/' || !['http:', 'https:'].includes(url.protocol) || (!local && (url.protocol !== 'https:' || url.port))) return '';
      var expectedHost = root.OWNLYBIZ_IS_STAGING === true ? 'ownlybiz-backend-production.up.railway.app' : 'ownlybiz-backend-production.up.railway.app';
      if (typeof root.OWNLYBIZ_IS_STAGING !== 'boolean' || local && root.OWNLYBIZ_IS_STAGING !== true || !local && url.hostname !== expectedHost) return '';
      return raw;
    } catch (error) { return ''; }
  }
  function capture() {
    if (!enabled() || !apiBase() || root._adminViewingExpertId || root.__OB_EXPERT_DELIVERY__) return null;
    try {
      if (root.obSupportSessionActive && root.obSupportSessionActive()) return null;
      if (root.obIsMiniSuiteRoute && root.obIsMiniSuiteRoute()) return null;
      if (!/^\/dash\/[^/]+(?:\/|$)/.test(root.location.pathname)) return null;
      var client = root.OB_CLIENT_CONTEXT;
      if (!client || typeof client.capture !== 'function' || typeof client.isCurrent !== 'function') return null;
      var operation = client.capture('session-package-drafts');
      return operation && operation.token && operation.principal && operation.role === 'expert' && client.isCurrent(operation, { exactCredential: true }) ? operation : null;
    } catch (error) { return null; }
  }
  function current(operation) {
    var now = capture();
    try { return !!(now && operation && now.principal === operation.principal && root.OB_CLIENT_CONTEXT.isCurrent(operation, { exactCredential: true })); }
    catch (error) { return false; }
  }
  function active() {
    var panel = document.getElementById('db-panel-payments');
    return !!(panel && panel.classList.contains('active') && panel.classList.contains('show-pricing'));
  }
  function money(cents) { return '$' + (cents / 100).toFixed(2) + ' USD'; }
  function cents(value) {
    value = String(value || '').trim();
    if (!/^\d+(?:\.\d{1,2})?$/.test(value)) return null;
    var pieces = value.split('.');
    var amount = Number(pieces[0]) * 100 + Number((pieces[1] || '').padEnd(2, '0'));
    return Number.isSafeInteger(amount) && amount >= 50 && amount <= 1000000 ? amount : null;
  }
  function validPayload(payload) {
    return payload && typeof payload.title === 'string' && payload.title.trim().length >= 2 && payload.title.length <= 120 &&
      typeof payload.description === 'string' && payload.description.length <= 2000 &&
      Number.isInteger(payload.session_count) && payload.session_count >= 1 && payload.session_count <= 20 &&
      Number.isInteger(payload.duration_minutes) && payload.duration_minutes >= 15 && payload.duration_minutes <= 120 && payload.duration_minutes % 15 === 0 &&
      ['chat', 'voice', 'video'].indexOf(payload.channel) >= 0 && Number.isInteger(payload.price_cents) && payload.price_cents >= 50 && payload.price_cents <= 1000000 && payload.currency === 'usd';
  }
  function validRecord(record) {
    return validPayload(record) && typeof record.id === 'string' && !!record.id && ['draft', 'archived'].indexOf(record.status) >= 0 && Number.isInteger(record.revision) && record.revision > 0;
  }
  var placementLabels = { book: 'Book a session', home: 'Home', services: 'Services' };
  function validDistribution(value, requireRevision) {
    return !!(value && ['listed', 'unlisted'].includes(value.visibility) && Array.isArray(value.placements) && value.placements.length <= 3 &&
      value.placements.every(function (placement, index) { return Object.prototype.hasOwnProperty.call(placementLabels, placement) && value.placements.indexOf(placement) === index; }) &&
      (value.visibility === 'unlisted' || value.placements.length > 0) && (!requireRevision || Number.isSafeInteger(value.revision) && value.revision > 0));
  }
  function distributionKey(value) { return value.visibility + '|' + value.placements.slice().sort().join(','); }
  function offerEdit(offer) {
    if (!validDistribution(offer.distribution, true)) return null;
    if (!state.distributionEdits[offer.id]) state.distributionEdits[offer.id] = { visibility: offer.distribution.visibility, placements: offer.distribution.placements.slice(), revision: offer.distribution.revision, dirty: false, conflict: false, message: '', error: false };
    return state.distributionEdits[offer.id];
  }
  function distributionDirty() { return Object.keys(state.distributionEdits).some(function (id) { return state.distributionEdits[id].dirty; }); }
  function offerCard(id) { return Array.from(byId('offers-list').querySelectorAll('[data-ob-sp-offer]')).find(function (node) { return node.dataset.obSpOffer === id; }); }
  function offerLink(offer) {
    if (!capture() || !offer || !/^[a-zA-Z0-9-]{1,128}$/.test(offer.id || '') || typeof root.obExpertPublicUrl !== 'function') return '';
    var match = String(root.location.pathname || '').match(/^\/dash\/([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(?:\/|$)/i);
    if (!match) return '';
    var slug = match[1].toLowerCase();
    if (offer.expert_slug && String(offer.expert_slug).toLowerCase() !== slug) return '';
    try {
      var base = new URL(root.obExpertPublicUrl(slug));
      if (base.username || base.password || base.search || base.hash || !['https:', 'http:'].includes(base.protocol)) return '';
      if (root.OWNLYBIZ_IS_STAGING === true && (base.origin !== root.location.origin || base.pathname !== '/' + slug)) return '';
      if (base.protocol !== 'https:' && !(root.OWNLYBIZ_IS_STAGING === true && ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname))) return '';
      base.pathname = base.pathname.replace(/\/$/, '') + '/book'; base.searchParams.set('session_package', offer.id);
      return base.toString();
    } catch (error) { return ''; }
  }
  function distributionInputs(value, prefix) {
    return '<label class="ob-sp-visibility-toggle"><input type="checkbox" data-ob-sp-visibility' + (value.visibility === 'listed' ? ' checked' : '') + '> Show on website</label>' +
      '<p class="ob-sp-save-note">Unlisted is not private: anyone with the link can view the offer and buy while sales are enabled. Purchased sessions are unchanged.</p>' +
      '<div class="ob-sp-placement-options" role="group" aria-label="' + esc(prefix) + ' website pages">' + Object.keys(placementLabels).map(function (placement) {
        return '<label><input type="checkbox" data-ob-sp-placement="' + placement + '"' + (value.placements.includes(placement) ? ' checked' : '') + '> ' + placementLabels[placement] + '</label>';
      }).join('') + '</div>';
  }
  function readDistribution(node) {
    return { visibility: node.querySelector('[data-ob-sp-visibility]').checked ? 'listed' : 'unlisted', placements: Array.from(node.querySelectorAll('[data-ob-sp-placement]')).filter(function (input) { return input.checked; }).map(function (input) { return input.dataset.obSpPlacement; }) };
  }
  function renderOffers() {
    byId('offers-list').innerHTML = state.offers.length ? state.offers.map(function (offer) {
      var edit = offerEdit(offer), link = offerLink(offer), activeOffer = offer.status === 'active';
      return '<article class="ob-sp-published-offer" data-ob-sp-offer="' + esc(offer.id) + '"><div class="ob-sp-offer-summary"><strong>' + esc(offer.title) + '</strong><p class="ob-sp-meta">' + Number(offer.session_count) + ' × ' + Number(offer.duration_minutes) + ' min · ' + esc(offer.channel) + ' · ' + money(Number(offer.price_cents)) + '</p><span class="ob-sp-badge">' + (activeOffer ? edit ? offer.distribution.visibility === 'listed' ? 'Listed on website' : 'Unlisted · link only' : 'Published' : 'Sales stopped') + '</span></div>' +
        (activeOffer && edit ? '<fieldset class="ob-sp-distribution-fields"><legend>Website visibility and placement</legend>' + distributionInputs(edit, offer.title) + '</fieldset><div class="ob-sp-form-actions"><button type="button" class="ob-sp-button" data-ob-sp-save-distribution="' + esc(offer.id) + '">Save visibility & placement</button><button type="button" class="ob-sp-button is-secondary" data-ob-sp-reset-distribution="' + esc(offer.id) + '">Reset changes</button></div>' : activeOffer ? '<p class="ob-sp-save-note">Placement settings are unavailable. Reload saved offers before changing visibility.</p>' : '<p class="ob-sp-save-note">This offer cannot accept new purchases. Clients keep their purchased sessions.</p>') +
        '<div class="ob-sp-share"><label>Package link<input type="text" readonly data-ob-sp-share-link value="' + esc(link) + '" aria-label="Share link for ' + esc(offer.title) + '"' + (!link ? ' disabled' : '') + '></label><div class="ob-sp-form-actions"><button type="button" class="ob-sp-button is-secondary" data-ob-sp-copy-offer="' + esc(offer.id) + '"' + (!link ? ' disabled' : '') + '>Copy link</button>' + (link ? '<a class="ob-sp-button is-secondary" href="' + esc(link) + '" target="_blank" rel="noopener noreferrer">Preview package<span class="ob-sp-sr-only"> (opens in a new tab)</span></a>' : '<span class="ob-sp-save-note">The website link is not available. Reload your expert dashboard to check it.</span>') + '</div></div>' +
        '<p class="ob-sp-offer-status' + (edit && edit.error ? ' is-error' : '') + '" data-ob-sp-offer-status role="status" aria-live="polite" tabindex="-1">' + esc(edit && edit.message || '') + '</p>' +
        (activeOffer ? '<div class="ob-sp-stop-sales"><p class="ob-sp-save-note">Want to stop purchases entirely? This is separate from hiding a package.</p><button type="button" class="ob-sp-button is-secondary" data-ob-sp-stop-offer="' + esc(offer.id) + '">Stop new sales</button></div>' : '') + '</article>';
    }).join('') : '<p class="ob-sp-empty">No published offers. Save a draft, review its terms, then publish when ready.</p>';
  }
  function syncDistributionControls() {
    var publishing = byId('publish-settings');
    if (publishing) {
      publishing.hidden = !commerceEnabled(); publishing.disabled = state.busy || !state.allowed || state.uncertain || !!(state.selected && state.selected.status === 'archived');
      Array.from(publishing.querySelectorAll('[data-ob-sp-placement]')).forEach(function (input) { input.disabled = publishing.disabled || state.publishDistribution.visibility !== 'listed'; });
      byId('publish-settings-status').textContent = state.publishDistribution.visibility === 'unlisted' ? 'Publish as unlisted. Page selections are remembered, but it will not be listed on any website page.' : validDistribution(state.publishDistribution) ? 'Publish on: ' + state.publishDistribution.placements.map(function (key) { return placementLabels[key]; }).join(', ') + '.' : 'Choose at least one website page before publishing.';
      byId('publish').disabled = byId('publish').disabled || !validDistribution(state.publishDistribution);
    }
    state.offers.forEach(function (offer) {
      var card = offerCard(offer.id), edit = state.distributionEdits[offer.id]; if (!card) return;
      var fields = card.querySelector('.ob-sp-distribution-fields');
      if (fields && edit) {
        fields.disabled = state.busy || !state.allowed || edit.conflict;
        Array.from(fields.querySelectorAll('[data-ob-sp-placement]')).forEach(function (input) { input.disabled = fields.disabled || edit.visibility !== 'listed'; });
        var save = card.querySelector('[data-ob-sp-save-distribution]'), reset = card.querySelector('[data-ob-sp-reset-distribution]');
        save.disabled = state.busy || !state.allowed || !edit.dirty || edit.conflict || !validDistribution(edit); save.textContent = state.busy && edit.saving ? 'Saving…' : 'Save visibility & placement';
        reset.disabled = state.busy || !edit.dirty; reset.textContent = edit.conflict ? 'Reload saved settings' : 'Reset changes';
        var notice = card.querySelector('[data-ob-sp-offer-status]'); notice.textContent = edit.message || (edit.dirty ? 'Unsaved website settings. ' + (validDistribution(edit) ? 'Save to apply them.' : 'Choose at least one website page.') : ''); notice.classList.toggle('is-error', !!edit.error);
      }
      var copy = card.querySelector('[data-ob-sp-copy-offer]'); copy.disabled = state.busy || !offerLink(offer);
      var stop = card.querySelector('[data-ob-sp-stop-offer]'); if (stop) stop.disabled = state.busy || state.dirty || state.uncertain || !!(edit && edit.dirty);
    });
  }
  function values() {
    return { title: byId('title').value.trim(), description: byId('description').value.trim(), session_count: Number(byId('count').value), duration_minutes: Number(byId('duration').value), channel: byId('channel').value, price_cents: cents(byId('price').value), currency: 'usd' };
  }
  function message(text, error) {
    var node = byId('status');
    if (node) { node.textContent = text; node.classList.toggle('is-error', !!error); }
  }
  function syncControls() {
    if (!byId('workspace')) return;
    byId('workspace').setAttribute('aria-busy', state.busy ? 'true' : 'false');
    byId('fields').disabled = state.busy || !state.allowed || state.uncertain || !!(state.selected && state.selected.status === 'archived');
    byId('save').disabled = state.busy || !state.allowed || state.conflict || !!(state.selected && state.selected.status === 'archived');
    var saveLabel = state.busy ? 'Working…' : state.uncertain ? 'Retry same draft' : state.selected ? 'Save changes' : 'Save draft';
    // A field's change event can run between pointer down and click. Keep the
    // button's existing text node when its label is unchanged so WebKit retains
    // the pending native submit click.
    if (byId('save').textContent !== saveLabel) byId('save').textContent = saveLabel;
    byId('new').disabled = state.busy || !state.allowed || state.uncertain;
    byId('reload').disabled = state.busy;
    byId('archive').hidden = !state.selected || state.selected.status !== 'draft';
    byId('archive').disabled = state.busy || !state.allowed || state.dirty || state.conflict;
    byId('publish').hidden = !commerceEnabled();
    byId('publish').disabled = state.busy || !canPublish() || !state.selected || state.selected.status !== 'draft' || state.dirty || state.conflict || state.uncertain || selectedRevisionPublished();
    byId('publish').textContent = selectedRevisionPublished() ? 'Already published' : 'Publish saved offer';
    byId('publish-note').hidden = !commerceEnabled();
    byId('publish-note').textContent = state.capabilities.sales_paused===true || state.capabilities.seller_eligible===true&&state.capabilities.purchasing_enabled===false
      ? 'New package sales are temporarily paused. Existing clients keep their purchased sessions. Drafts, sales history, and enabled refund review remain available.'
      : selectedRevisionPublished() ? 'This saved revision is already published. Edit its website visibility and placement in Published offers below. To change the package terms, edit and save a new draft revision first.' : canPublish() ? (state.capabilities.seller_eligibility_source === 'marketplace_grant' ? 'Your administrator-enabled marketplace can publish packages. Choose the saved offer’s website visibility below. Existing purchases always retain their original terms.' : 'Publishing makes a saved offer available to buy. Choose its website visibility below. Existing purchases always retain their original terms.') : 'Publishing requires an eligible plan or administrator-enabled marketplace packages, with package sales enabled. Drafting remains available.';
    byId('offers').hidden = !commerceEnabled();
    byId('archived-toggle').disabled = state.busy;
    Array.from(byId('list').querySelectorAll('button')).forEach(function (button) { button.disabled = state.busy || state.uncertain; });
    Array.from(byId('offers').querySelectorAll('button')).forEach(function (button) { button.disabled = state.busy || state.dirty || state.uncertain; });
    if(byId('refunds'))Array.from(byId('refunds').querySelectorAll('button')).forEach(function(button){
      var refund=state.refunds.find(function(item){return item.id===button.dataset.obSpRefundId;});
      button.disabled=state.busy||state.refundLoading||(button.dataset.obSpRefundDecision==='approve'&&!validRefundQuote(state.refundQuotes[button.dataset.obSpRefundId],refund));
    });
    byId('form-title').textContent = state.selected ? state.selected.status === 'archived' ? 'Archived draft' : 'Edit draft' : 'Create a draft';
    byId('edit-state').textContent = state.selected && state.selected.status === 'archived' ? 'Read-only' : state.dirty ? 'Unsaved changes' : state.selected ? 'Saved · revision ' + state.selected.revision : 'Not saved yet';
    syncDistributionControls();
  }
  function renderPreview() {
    var payload = values();
    byId('preview-title').textContent = payload.title || 'Your package title';
    byId('preview-description').textContent = payload.description || 'Your short description will appear here.';
    var count = Number.isInteger(payload.session_count) && payload.session_count >= 1 && payload.session_count <= 20 ? payload.session_count : '—';
    var duration = Number.isInteger(payload.duration_minutes) && payload.duration_minutes >= 15 && payload.duration_minutes <= 120 && payload.duration_minutes % 15 === 0 ? payload.duration_minutes : '—';
    byId('preview-details').textContent = count + ' session' + (count === 1 ? '' : 's') + ' × ' + duration + ' minutes · ' + ({ chat: 'Chat', voice: 'Voice', video: 'Video' }[payload.channel] || 'Choose delivery');
    byId('preview-price').textContent = payload.price_cents === null ? 'Enter a total price' : money(payload.price_cents) + ' total';
  }
  function renderList() {
    var shown = state.records.filter(function (record) { return state.showArchived || record.status !== 'archived'; });
    byId('count-label').textContent = state.records.filter(function (record) { return record.status === 'draft'; }).length + ' saved drafts';
    byId('list').innerHTML = shown.length ? shown.map(function (record) {
      var selected = state.selected && state.selected.id === record.id;
      return '<button type="button" class="ob-sp-item' + (selected ? ' is-selected' : '') + '" data-ob-sp-id="' + esc(record.id) + '" aria-pressed="' + !!selected + '"><span class="ob-sp-item-title">' + esc(record.title) + '</span><span class="ob-sp-meta">' + record.session_count + ' × ' + record.duration_minutes + ' min · ' + esc(record.channel) + '</span><span class="ob-sp-item-bottom"><strong>' + money(record.price_cents) + '</strong><span class="ob-sp-badge">' + (record.status === 'archived' ? 'Archived' : 'Draft') + '</span></span></button>';
    }).join('') : '<p class="ob-sp-empty">' + (state.records.length ? 'No active drafts. Turn on “Show archived” to see archived drafts.' : 'No saved drafts yet. Start with one clear offer; nothing will appear on your public website.') + '</p>';
    renderOffers();
    syncControls();
  }
  function fill(record) {
    state.selected = record || null; state.dirty = false; state.conflict = false; state.uncertain = false; state.pendingCreate = null;
    byId('title').value = record ? record.title : '';
    byId('description').value = record ? record.description : '';
    byId('count').value = record ? record.session_count : 1;
    byId('duration').value = record ? record.duration_minutes : 30;
    byId('channel').value = record ? record.channel : 'video';
    byId('price').value = record ? (record.price_cents / 100).toFixed(2) : '';
    renderList(); renderPreview();
  }
  function confirmDiscard() {
    if (state.busy) { message('Wait for this request to finish before leaving.', true); return false; }
    if (!state.dirty && !state.uncertain && !distributionDirty() && !state.publishDirty) return true;
    var accepted = root.confirm(state.uncertain ? 'The last save result is unknown. Reload saved drafts before creating another copy. Leave this form?' : 'Discard unsaved draft, website visibility, or publish-setting changes?');
    if (accepted) { state.distributionEdits = Object.create(null); resetPublishSettings(); }
    return accepted;
  }
  function resetPublishSettings() {
    state.publishDistribution = { visibility: 'listed', placements: ['book'] }; state.publishDirty = false;
    var node = byId('publish-settings'); if (!node) return;
    node.querySelector('[data-ob-sp-visibility]').checked = true;
    Array.from(node.querySelectorAll('[data-ob-sp-placement]')).forEach(function (input) { input.checked = input.dataset.obSpPlacement === 'book'; });
  }
  function mount() {
    var host = document.querySelector('#db-panel-payments #ob-pricing-panel-packages');
    if (!host) return false;
    if (byId('workspace')) return host.contains(byId('workspace'));
    var section = document.createElement('section');
    section.id = 'ob-sp-workspace'; section.className = 'ob-sp-workspace';
    section.setAttribute('aria-labelledby', 'ob-sp-heading');
    section.innerHTML = '<div class="ob-sp-heading"><div><span class="ob-sp-eyebrow">Package workspace</span><h2 id="ob-sp-heading">Fixed-session packages</h2><p>Shape a repeat-session offer without changing your live services.</p></div><span class="ob-sp-badge">Drafts only</span></div>' +
      '<div class="ob-sp-boundary"><strong>Not available for purchase.</strong> These drafts are private to your expert dashboard. They cannot be published, bought, booked, or redeemed. Purchase and redemption policies are not set in this draft.</div>' +
      '<div class="ob-sp-toolbar"><span id="ob-sp-count-label">Checking draft access…</span><div><button type="button" class="ob-sp-button is-secondary" id="ob-sp-reload">Reload saved drafts</button><button type="button" class="ob-sp-button" id="ob-sp-new" disabled>New draft</button></div></div>' +
      '<p id="ob-sp-status" role="status" aria-live="polite">Checking package availability…</p>' +
      '<div id="ob-sp-body" hidden class="ob-sp-layout"><aside aria-label="Saved session-package drafts"><label class="ob-sp-filter"><input id="ob-sp-archived-toggle" type="checkbox"> Show archived</label><div id="ob-sp-list"></div></aside>' +
      '<div class="ob-sp-editor"><form id="ob-sp-form"><div class="ob-sp-form-heading"><h3 id="ob-sp-form-title">Create a draft</h3><span id="ob-sp-edit-state">Not saved yet</span></div>' +
      '<fieldset id="ob-sp-fields" disabled><label>Package title<input id="ob-sp-title" name="title" required minlength="2" maxlength="120" autocomplete="off" placeholder="Name the outcome or focus"></label>' +
      '<label>Short description<textarea id="ob-sp-description" name="description" maxlength="2000" rows="3" placeholder="What will clients work on with you?"></textarea></label>' +
      '<div class="ob-sp-field-grid"><label>Number of sessions<input id="ob-sp-count" name="session_count" type="number" min="1" max="20" step="1" required value="1" aria-describedby="ob-sp-count-help"><small id="ob-sp-count-help">1–20 sessions in one package</small></label>' +
      '<label>Minutes per session<select id="ob-sp-duration" name="duration_minutes">' + [15, 30, 45, 60, 75, 90, 105, 120].map(function (duration) { return '<option value="' + duration + '"' + (duration === 30 ? ' selected' : '') + '>' + duration + ' minutes</option>'; }).join('') + '</select></label>' +
      '<label>Delivery<select id="ob-sp-channel" name="channel"><option value="chat">Chat</option><option value="voice">Voice</option><option value="video" selected>Video</option></select></label>' +
      '<label>Total package price (USD)<input id="ob-sp-price" name="price" type="text" inputmode="decimal" required pattern="[0-9]+([.][0-9]{1,2})?" placeholder="0.00" aria-describedby="ob-sp-price-help"><small id="ob-sp-price-help">$0.50–$10,000 total, not per session</small></label></div></fieldset>' +
      '<fieldset id="ob-sp-publish-settings" class="ob-sp-distribution-fields" hidden><legend>When you publish</legend>' + distributionInputs(state.publishDistribution, 'Publish') + '<div id="ob-sp-reader-scope" hidden></div>' + '<p class="ob-sp-save-note">These choices apply when you publish, not when you save the draft. New offers default to Book a session.</p><p class="ob-sp-save-note" id="ob-sp-publish-settings-status" role="status" aria-live="polite"></p></fieldset>' +
      '<div class="ob-sp-form-actions"><button class="ob-sp-button" id="ob-sp-save" type="submit" disabled>Save draft</button><button class="ob-sp-button is-secondary" id="ob-sp-publish" type="button" hidden>Publish saved offer</button><button class="ob-sp-button is-secondary" id="ob-sp-archive" type="button" hidden>Archive draft</button></div><p class="ob-sp-save-note">Save draft stores only this offer. It does not change your rates, prepaid credit, or payment settings.</p><p class="ob-sp-save-note" id="ob-sp-publish-note" hidden></p></form>' +
      '<section class="ob-sp-preview" aria-labelledby="ob-sp-preview-heading"><div class="ob-sp-form-heading"><h3 id="ob-sp-preview-heading">Client-card preview</h3><span class="ob-sp-badge">Private preview</span></div><div class="ob-sp-preview-card"><span class="ob-sp-eyebrow">Draft / not available for purchase</span><h4 id="ob-sp-preview-title">Your package title</h4><p id="ob-sp-preview-description">Your short description will appear here.</p><p id="ob-sp-preview-details">1 session × 30 minutes · Video</p><strong id="ob-sp-preview-price">Enter a total price</strong><p class="ob-sp-preview-note">Preview only — clients cannot see or buy this draft.</p></div></section></div></div><section id="ob-sp-offers" class="ob-sp-preview" hidden aria-labelledby="ob-sp-offers-heading"><h3 id="ob-sp-offers-heading">Published offers</h3><p class="ob-sp-save-note">Stopping new sales never removes sessions a client already purchased.</p><div id="ob-sp-offers-list"></div></section>';
    host.appendChild(section);
    var refunds=document.createElement('section');refunds.id='ob-sp-refunds';refunds.className='ob-sp-preview';refunds.hidden=true;refunds.setAttribute('aria-labelledby','ob-sp-refunds-heading');refunds.innerHTML='<h3 id="ob-sp-refunds-heading">Unused-session refund requests</h3><p class="ob-sp-save-note">The client receives the full allocated value of approved unused sessions. You absorb the non-returned processing cost. Review a current cost quote before approving. The client refund and the separate Ownlybiz fee return can complete at different times.</p><div id="ob-sp-refunds-list"></div><p id="ob-sp-refund-status" role="status" aria-live="polite"></p><button type="button" class="ob-sp-button is-secondary" id="ob-sp-refunds-reload">Refresh requests</button>';section.appendChild(refunds);
    var sales=document.createElement('section');sales.id='ob-sp-sales';sales.className='ob-sp-preview';sales.hidden=true;sales.innerHTML='<h3>Package sales</h3><p class="ob-sp-save-note">Package payment is collected upfront after checkout is verified. Appointments use session credits and create no additional session charge. Stripe remains authoritative for your bank payout status.</p><div id="ob-sp-sales-list"></div><p id="ob-sp-sales-status" role="status" aria-live="polite"></p><button type="button" class="ob-sp-button is-secondary" id="ob-sp-sales-reload">Refresh sales</button>';section.insertBefore(sales,refunds);
    byId('sales-reload').addEventListener('click',function(){var operation=capture();if(operation&&!state.busy)loadSales(operation);});
    refunds.addEventListener('click',function(event){
      var quoteButton=event.target.closest('[data-ob-sp-refund-quote]');
      if(quoteButton&&!quoteButton.disabled){reviewRefundQuote(quoteButton.dataset.obSpRefundQuote);return;}
      var button=event.target.closest('[data-ob-sp-refund-decision]');if(button&&!button.disabled)decideRefund(button.dataset.obSpRefundId,button.dataset.obSpRefundDecision);
    });
    byId('refunds-reload').addEventListener('click',function(){var operation=capture();if(operation&&!state.busy)loadRefunds(operation);});
    byId('new').addEventListener('click', function () { if (!state.allowed || !confirmDiscard()) return; resetPublishSettings(); fill(null); message('New draft. Save when you are ready.'); byId('title').focus(); });
    byId('reload').addEventListener('click', function () { if (confirmDiscard()) load(true); });
    byId('list').addEventListener('click', function (event) {
      var button = event.target.closest('[data-ob-sp-id]');
      if (!button || button.disabled || !confirmDiscard()) return;
      var record = state.records.find(function (item) { return item.id === button.dataset.obSpId; });
      if (record) { fill(record); message(record.status === 'archived' ? 'Archived draft. Kept for reference; it is not available for purchase.' : 'Saved draft loaded.'); }
    });
    byId('archived-toggle').addEventListener('change', function () { state.showArchived = this.checked; renderList(); });
    function formChanged(event) {
      if(event.target.closest('#ob-sp-reader-scope')){state.readerMode=byId('reader-scope').querySelector('select').value;state.readerIds=Array.from(byId('reader-scope').querySelectorAll('[data-ob-sp-reader-id]:checked')).map(function(n){return n.dataset.obSpReaderId;}).sort();state.publishDirty=true;}
      else if (event.target.closest('#ob-sp-publish-settings')) { state.publishDistribution = readDistribution(byId('publish-settings')); state.publishDirty = true; }
      else { state.dirty = true; renderPreview(); }
      syncControls();
    }
    byId('form').addEventListener('input', formChanged);
    byId('form').addEventListener('change', formChanged);
    byId('form').addEventListener('submit', function (event) { event.preventDefault(); save(); });
    byId('archive').addEventListener('click', archive);
    byId('publish').addEventListener('click', publish);
    byId('offers-list').addEventListener('change', function (event) {
      var card = event.target.closest('[data-ob-sp-offer]'), offer = card && state.offers.find(function (item) { return item.id === card.dataset.obSpOffer; });
      var edit = offer && offerEdit(offer); if (!edit || state.busy || edit.conflict || !event.target.matches('[data-ob-sp-visibility],[data-ob-sp-placement]')) return;
      Object.assign(edit, readDistribution(card)); edit.dirty = distributionKey(edit) !== distributionKey(offer.distribution); edit.message = ''; edit.error = false; syncControls();
    });
    byId('offers-list').addEventListener('click', function (event) {
      var input = event.target.closest('[data-ob-sp-share-link]'); if (input && !input.disabled) input.select();
      var button = event.target.closest('button'); if (!button || button.disabled) return;
      if (button.dataset.obSpStopOffer) stopSales(button.dataset.obSpStopOffer);
      if (button.dataset.obSpSaveDistribution) saveDistribution(button.dataset.obSpSaveDistribution);
      if (button.dataset.obSpResetDistribution) resetDistribution(button.dataset.obSpResetDistribution);
      if (button.dataset.obSpCopyOffer) copyOfferLink(button.dataset.obSpCopyOffer);
    });
    if (commerceEnabled()) {
      section.querySelector('.ob-sp-heading p').textContent = 'Create fixed-duration appointment packages and manage published offers.';
      section.querySelector('.ob-sp-heading > .ob-sp-badge').textContent = root.OWNLYBIZ_IS_STAGING ? 'Test mode' : 'Session packages';
      section.querySelector('.ob-sp-boundary').innerHTML = '<strong>Save first, publish separately.</strong> Drafts stay private. Published packages are for scheduled appointments: one session credit per appointment, no expiry, cancellation before start returns the credit, and no automatic overtime.';
    }
    return true;
  }
  async function request(path, method, body, operation) {
    if (!current(operation)) throw Object.assign(new Error('Your account changed. Reopen Services & Rates.'), { detached: true });
    var controller = new AbortController(); controllers.add(controller);
    try {
      var response = await root.fetch(apiBase() + '/api/session-packages' + path, { method: method, headers: { Authorization: 'Bearer ' + operation.token, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, cache: 'no-store', signal: controller.signal });
      var data = await response.json();
      if (!current(operation)) throw Object.assign(new Error('Your account changed.'), { detached: true });
      if (!response.ok) throw Object.assign(new Error(data.error || 'The draft request failed.'), { status: response.status, code: data.code });
      return data;
    } finally { controllers.delete(controller); }
  }
  async function load(discard) {
    var operation = capture();
    if (!operation || !active()) { scrub(); return false; }
    if (state.busy || !mount()) return false;
    var generation = state.generation;
    state.busy = true; state.allowed = false; syncControls(); byId('count-label').textContent = 'Checking draft access…'; message('Loading saved drafts…');
    try {
      var data = await request('/me', 'GET', null, operation);
      if (generation !== state.generation) return false;
      var capabilities = data.capabilities || {};
      if (capabilities.drafts_enabled !== true || typeof capabilities.purchasing_enabled !== 'boolean' || typeof capabilities.publication_enabled !== 'boolean' || (!commerceEnabled() && (capabilities.purchasing_enabled !== false || capabilities.publication_enabled !== false))) throw new Error('Draft authoring is not enabled in this environment.');
      if (!Array.isArray(data.packages) || !data.packages.every(validRecord)) throw new Error('Saved drafts could not be verified. Reload before making changes.');
      state.readerOptions=Array.isArray(data.reader_options)?data.reader_options:[];state.readerPackagesEnabled=data.reader_packages_enabled===true;renderReaderScope();
      state.records = data.packages; state.offers = Array.isArray(data.offers) ? data.offers.filter(function (offer) { return offer && typeof offer.id === 'string' && ['active', 'archived'].includes(offer.status) && validPayload(offer); }) : []; state.capabilities = capabilities; state.allowed = true;
      if (discard) state.distributionEdits = Object.create(null);
      Object.keys(state.distributionEdits).forEach(function (id) {
        var offer = state.offers.find(function (item) { return item.id === id; }), edit = state.distributionEdits[id];
        if (!offer || !edit.dirty) delete state.distributionEdits[id];
        else if (offer.status !== 'active' || !validDistribution(offer.distribution, true) || offer.distribution.revision !== edit.revision) { edit.conflict = true; edit.message = 'This offer changed elsewhere. Your selections are kept here. Reload saved settings before editing again.'; edit.error = true; }
      });
      byId('body').hidden = false;
      var selected = state.selected && state.records.find(function (record) { return record.id === state.selected.id; });
      if (discard || !state.dirty) fill(selected || null); else renderList();
      message(commerceEnabled() ? 'Saved drafts and published offers loaded.' : 'Drafts loaded. Nothing here is available for purchase.');
      if(commerceEnabled())await loadSales(operation);
      if(commerceEnabled())await loadRefunds(operation);
      return true;
    } catch (error) {
      if (generation !== state.generation || error.detached) return false;
      var savedCount = state.records.filter(function (record) { return record.status === 'draft'; }).length;
      byId('count-label').textContent = state.records.length ? savedCount + ' saved draft' + (savedCount === 1 ? '' : 's') + ' · Refresh unavailable' : 'Draft access unavailable';
      message(error.status === 404 ? 'Draft packages are not enabled on this server yet. Existing services are unchanged.' : error.message || 'Could not load drafts. Try reloading.', true);
      return false;
    } finally { if (generation === state.generation) { state.busy = false; syncControls(); } }
  }
  function requestId() { return root.crypto && root.crypto.randomUUID ? root.crypto.randomUUID() : 'draft-' + Date.now() + '-' + Math.random().toString(36).slice(2); }
  async function save() {
    var operation = capture();
    if (!operation || !active() || state.busy || !state.allowed || state.conflict || (state.selected && state.selected.status !== 'draft')) return;
    var payload = values();
    if (!validPayload(payload)) { message('Check the title, session count, duration, and total price. Use a price with no more than two decimal places.', true); return; }
    var selected = state.selected, generation = state.generation;
    if (selected) payload.expected_revision = selected.revision;
    else {
      var signature = JSON.stringify(payload);
      if (state.pendingCreate && state.pendingCreate.signature !== signature && state.uncertain) { message('Retry the unchanged draft or reload saved drafts before editing.', true); return; }
      if (!state.pendingCreate || state.pendingCreate.signature !== signature) state.pendingCreate = { signature: signature, request_id: requestId() };
      payload.request_id = state.pendingCreate.request_id;
    }
    state.busy = true; syncControls(); message('Saving private draft…');
    try {
      var data = await request('/me' + (selected ? '/' + encodeURIComponent(selected.id) : ''), selected ? 'PUT' : 'POST', payload, operation);
      if (generation !== state.generation) return;
      if (!validRecord(data.package) || data.package.status !== 'draft' || (selected && data.package.id !== selected.id)) throw new Error('The save result could not be verified. Reload saved drafts.');
      state.records = [data.package].concat(state.records.filter(function (record) { return record.id !== data.package.id; }));
      fill(data.package); message('Draft saved. It is not published or available for purchase.');
    } catch (error) {
      if (generation !== state.generation || error.detached) return;
      if (error.status === 409) {
        state.conflict = true;
        message('This draft changed elsewhere, or the earlier request no longer matches. Your text is still here. Copy anything you want to keep, then reload saved drafts before editing again.', true);
      } else {
        state.uncertain = !error.status || error.status >= 500;
        message(state.uncertain ? 'The save result could not be confirmed. Your text is preserved. Retry this unchanged draft, or reload saved drafts before editing.' : error.message || 'Draft was not saved. Your changes are still here.', true);
      }
    } finally { if (generation === state.generation) { state.busy = false; syncControls(); } }
  }
  async function archive() {
    var operation = capture(), selected = state.selected;
    if (!operation || !active() || state.busy || state.dirty || !state.allowed || state.conflict || !selected || selected.status !== 'draft') return;
    if (!root.confirm('Archive “' + selected.title + '”? It will be kept as a read-only draft. No client purchases or sessions are affected.')) return;
    var generation = state.generation;
    state.busy = true; syncControls(); message('Archiving draft…');
    try {
      var data = await request('/me/' + encodeURIComponent(selected.id) + '/archive', 'POST', { expected_revision: selected.revision }, operation);
      if (generation !== state.generation) return;
      if (!validRecord(data.package) || data.package.id !== selected.id || data.package.status !== 'archived') throw new Error('The archive result could not be verified.');
      state.records = state.records.map(function (record) { return record.id === selected.id ? data.package : record; });
      state.showArchived = true; byId('archived-toggle').checked = true;
      fill(data.package); message('Draft archived. It remains available here for reference.');
    } catch (error) {
      if (generation !== state.generation || error.detached) return;
      state.conflict = true;
      message('The archive result could not be confirmed. Reload saved drafts before making another change.', true);
    } finally { if (generation === state.generation) { state.busy = false; syncControls(); } }
  }
  function renderReaderScope(){var node=byId('reader-scope');if(!node)return;node.hidden=!state.readerPackagesEnabled;node.innerHTML='<label>Who delivers these sessions?<select data-ob-sp-reader-mode><option value="owner">Business owner</option><option value="assigned">One assigned reader</option><option value="pooled">Client chooses from selected readers</option></select></label><div>'+state.readerOptions.map(function(reader){return '<label><input type="checkbox" data-ob-sp-reader-id="'+esc(reader.id)+'"'+(state.readerIds.includes(reader.id)?' checked':'')+'> '+esc(reader.display_name||'Reader')+'</label>';}).join('')+'</div><p class="ob-sp-save-note">The package price stays fixed for every included reader. A session credit keeps its selected reader after its first reservation. Published purchases retain these reader choices.</p>';node.querySelector('select').value=state.readerMode;}
  async function publish() {
    var operation = capture(), selected = state.selected;
    if (!operation || !active() || state.busy || state.dirty || state.conflict || state.uncertain || !canPublish() || !selected || selected.status !== 'draft' || selectedRevisionPublished() || !validDistribution(state.publishDistribution)) return;
    var distribution = { visibility: state.publishDistribution.visibility, placements: state.publishDistribution.placements.slice() };
    var readerScope=state.readerMode==='owner'?null:{mode:state.readerMode,reader_ids:state.readerIds.slice()};if(readerScope&&(!state.readerPackagesEnabled||!readerScope.reader_ids.length||readerScope.mode==='assigned'&&readerScope.reader_ids.length!==1)){message('Choose exactly one assigned reader, or at least one reader for a shared package.',true);return;}
    var visibilityNote = distribution.visibility === 'unlisted' ? ' It will be unlisted, available through its direct link, not private.' : ' It will be listed on: ' + distribution.placements.map(function (key) { return placementLabels[key]; }).join(', ') + '.';
    if (!root.confirm('Publish “' + selected.title + '” for ' + money(selected.price_cents) + '? Clients can buy ' + selected.session_count + ' scheduled ' + selected.duration_minutes + '-minute appointments.' + visibilityNote + ' Sessions do not expire; cancelling before start returns the credit. No automatic overtime. Existing purchases keep their original terms.')) return;
    var generation = state.generation; state.busy = true; syncControls(); message('Publishing the saved offer…');
    try {
      var data = await request('/me/' + encodeURIComponent(selected.id) + '/publish', 'POST', { expected_revision: selected.revision, distribution: distribution,reader_scope:readerScope }, operation);
      if (generation !== state.generation) return;
      if (!data.offer || !validPayload(data.offer) || data.offer.status !== 'active' || !validDistribution(data.offer.distribution, true) || distributionKey(data.offer.distribution) !== distributionKey(distribution)) throw new Error('Publication and website settings could not be verified. Reload saved offers.');
      state.offers = [data.offer].concat(state.offers.filter(function (offer) { return offer.id !== data.offer.id; }).map(function (offer) { return offer.draft_id === data.offer.draft_id ? Object.assign({}, offer, { status: 'archived' }) : offer; }));
      state.publishDirty = false;
      renderList(); message('Offer published. Future term edits must be saved and published again; website visibility can be changed below without republishing. Existing purchases keep their original terms.');
    } catch (error) { if (generation === state.generation && !error.detached) { state.conflict = true; message((error.message || 'Publication could not be confirmed.') + ' Reload saved drafts before trying again.', true); } }
    finally { if (generation === state.generation) { state.busy = false; syncControls(); } }
  }
  async function saveDistribution(id) {
    var operation = capture(), offer = state.offers.find(function (item) { return item.id === id; }), edit = offer && offerEdit(offer);
    if (!operation || !active() || state.busy || !state.allowed || !commerceEnabled() || !offer || offer.status !== 'active' || !edit || !edit.dirty || edit.conflict || !validDistribution(edit)) return;
    var generation = state.generation, payload = { expected_revision: edit.revision, visibility: edit.visibility, placements: edit.placements.slice() };
    state.busy = true; edit.saving = true; edit.message = 'Saving website visibility and placement…'; edit.error = false; syncControls();
    try {
      var data = await request('/offers/' + encodeURIComponent(id) + '/distribution', 'PUT', payload, operation);
      if (generation !== state.generation) return;
      if (!data.offer || data.offer.id !== id || data.offer.status !== 'active' || !validPayload(data.offer) || !validDistribution(data.offer.distribution, true) ||
        data.offer.distribution.revision <= payload.expected_revision || distributionKey(data.offer.distribution) !== distributionKey(payload) ||
        ['title', 'description', 'session_count', 'duration_minutes', 'channel', 'price_cents', 'currency'].some(function (key) { return data.offer[key] !== offer[key]; })) throw new Error('The saved website settings could not be verified.');
      state.offers = state.offers.map(function (item) { return item.id === id ? data.offer : item; }); delete state.distributionEdits[id];
      var saved = offerEdit(data.offer); saved.message = payload.visibility === 'unlisted' ? 'Saved as unlisted. The direct link still works; purchased sessions are unchanged.' : 'Saved. Listed on: ' + payload.placements.map(function (key) { return placementLabels[key]; }).join(', ') + '.';
      renderOffers();
    } catch (error) {
      if (generation !== state.generation || error.detached) return;
      edit.conflict = error.status === 409 || !error.status || error.status >= 500; edit.error = true;
      edit.message = error.status === 409 ? 'This offer changed elsewhere. Your selections are kept here. Reload saved settings before editing again.' : edit.conflict ? 'The save result is unknown. Your selections are kept here. Reload saved settings before making another change.' : (error.message || 'Could not save website settings. Your selections are kept here.');
    } finally {
      if (generation === state.generation) { state.busy = false; edit.saving = false; syncControls(); var card = offerCard(id); if (card) card.querySelector('[data-ob-sp-offer-status]').focus(); }
    }
  }
  async function resetDistribution(id) {
    var operation = capture(), offer = state.offers.find(function (item) { return item.id === id; }), edit = offer && state.distributionEdits[id];
    if (!operation || !active() || state.busy || !edit) return;
    if (!edit.conflict) { delete state.distributionEdits[id]; renderOffers(); syncControls(); return; }
    if (!root.confirm('Replace your unsaved website selections with the latest saved settings for this offer?')) return;
    var generation = state.generation; state.busy = true; edit.message = 'Reloading saved website settings…'; syncControls();
    try {
      var data = await request('/me', 'GET', null, operation); if (generation !== state.generation) return;
      var latest = Array.isArray(data.offers) && data.offers.find(function (item) { return item.id === id; });
      if (!latest || !validPayload(latest) || !validDistribution(latest.distribution, true) || !['active', 'archived'].includes(latest.status)) throw new Error('The latest offer settings could not be verified.');
      state.offers = state.offers.map(function (item) { return item.id === id ? latest : item; }); delete state.distributionEdits[id]; offerEdit(latest).message = 'Latest saved settings loaded.'; renderOffers();
    } catch (error) { if (generation === state.generation && !error.detached) { edit.error = true; edit.message = 'Could not reload saved settings. Your selections are still here; try again.'; } }
    finally { if (generation === state.generation) { state.busy = false; syncControls(); } }
  }
  async function copyOfferLink(id) {
    var operation = capture(), generation = state.generation, offer = state.offers.find(function (item) { return item.id === id; }), link = offerLink(offer);
    if (!operation || !active() || state.busy || !link) return;
    var copied = false;
    try { if (root.navigator.clipboard && root.navigator.clipboard.writeText) { await root.navigator.clipboard.writeText(link); copied = true; } } catch (error) {}
    if (generation !== state.generation || !current(operation)) return;
    var card = offerCard(id); if (!card) return;
    var text = copied ? 'Package link copied.' : 'Select and copy the package link below using your browser.';
    var edit = state.distributionEdits[id]; if (edit && edit.dirty) text += ' Your website settings still have unsaved changes.';
    if (edit) { edit.message = text; edit.error = !copied; }
    card.querySelector('[data-ob-sp-offer-status]').textContent = text;
    if (!copied) { var input = card.querySelector('[data-ob-sp-share-link]'); input.focus(); input.select(); }
  }
  async function stopSales(id) {
    var operation = capture();
    if (!operation || !active() || state.busy || state.dirty || !commerceEnabled() || !state.allowed) return;
    if (!root.confirm('Stop new sales for this offer? Clients keep every session they already purchased.')) return;
    var generation = state.generation; state.busy = true; syncControls(); message('Stopping new sales…');
    try {
      var data = await request('/offers/' + encodeURIComponent(id) + '/archive', 'POST', {}, operation);
      if (generation !== state.generation) return;
      if (!data.offer || data.offer.id !== id || data.offer.status !== 'archived') throw new Error('Offer status could not be verified.');
      state.offers = state.offers.map(function (offer) { return offer.id === id ? data.offer : offer; }); renderList(); message('New sales stopped. Existing client sessions are unchanged.');
    } catch (error) { if (generation === state.generation && !error.detached) message((error.message || 'Could not stop sales.') + ' Reload to confirm the saved status.', true); }
    finally { if (generation === state.generation) { state.busy = false; syncControls(); } }
  }
  function refundCustomerStatus(refund){
    if(refund.customer_issue==='bank_refund_requires_review'||refund.customer_status==='manual_review'||refund.status==='manual_review')return 'manual_review';
    if(refund.customer_status&&refund.customer_status!==refund.status)return 'manual_review';
    return refund.customer_status||refund.status;
  }
  var directRefundVersion='direct_fee_only_v1',refundCurrencies=[];
  try{refundCurrencies=Intl.supportedValuesOf('currency').map(function(code){return code.toLowerCase();});}catch(error){}
  function minorMoney(value){return !!(value&&Number.isSafeInteger(value.amount_minor)&&value.amount_minor>=0&&refundCurrencies.includes(value.currency)&&(!['isk','ugx'].includes(value.currency)||value.amount_minor%100===0));}
  function nativeMoney(value){
    if(!minorMoney(value))return 'Amount unavailable';
    var currency=value.currency.toUpperCase(),digits;
    try{digits=new Intl.NumberFormat('en',{style:'currency',currency:currency}).resolvedOptions().maximumFractionDigits;}catch(error){return String(value.amount_minor)+' '+currency+' minor units';}
    // Stripe keeps ISK/UGX API amounts in hundredths and HUF/TWD charge/fee
    // amounts in hundredths despite their payout/locale display conventions.
    var apiDigits=['isk','ugx','huf','twd'].includes(value.currency)?2:digits;
    if(!Number.isInteger(apiDigits)||apiDigits<0||apiDigits>3)return String(value.amount_minor)+' '+currency+' minor units';
    var divisor=BigInt(10)**BigInt(apiDigits),amount=BigInt(value.amount_minor),whole=(amount/divisor).toString(),fraction=(amount%divisor).toString().padStart(apiDigits,'0');
    return whole+(apiDigits&&!['isk','ugx'].includes(value.currency)?'.'+fraction:'')+' '+currency;
  }
  function directRefund(value){return !!(value&&(String(value.version||'').indexOf('direct_')===0||value.customer_refund||value.actual_fee_return||value.processor_costs_paid_directly!==undefined));}
  function validSettlement(value){
    if(!value||typeof value.id!=='string'||!value.id||typeof value.source_id!=='string'||!value.source_id||!refundCurrencies.includes(value.currency)||!Number.isSafeInteger(value.amount_minor)||value.amount_minor<=0||!Number.isSafeInteger(value.fee_minor)||!Number.isSafeInteger(value.net_minor)||value.net_minor!==value.amount_minor-value.fee_minor)return false;
    if(value.currency==='usd'?value.exchange_rate!==null:typeof value.exchange_rate!=='number'||!Number.isFinite(value.exchange_rate)||value.exchange_rate<=0)return false;
    return Array.isArray(value.fee_details)&&value.fee_details.every(function(item){return item&&typeof item.type==='string'&&!!item.type&&item.currency===value.currency&&Number.isSafeInteger(item.amount_minor);})&&value.fee_details.reduce(function(sum,item){return sum+BigInt(item.amount_minor);},BigInt(0))===BigInt(value.fee_minor);
  }
  function sameRefundMoney(left,right){return minorMoney(left)&&minorMoney(right)&&left.currency===right.currency&&left.amount_minor===right.amount_minor;}
  function validDirectFeeReturnEvidence(value,refund){
    var proof=value.fee_return_evidence,item=proof&&proof.refund,balance=proof&&proof.balance;
    if(!proof||proof.version!=='direct_fee_return_evidence_v1'||!sameRefundMoney(proof.requested,value.actual_fee_return)||!sameRefundMoney(value.fee_return_requested,proof.requested)||proof.requested.amount_minor<=0)return false;
    if(!item||item.object!=='fee_refund'||!/^fr_[A-Za-z0-9]+$/.test(item.id||'')||!/^fee_[A-Za-z0-9]+$/.test(item.fee||'')||!sameRefundMoney(value.actual_fee_returned,{amount_minor:item.amount,currency:item.currency})||item.amount<=0||value.fee_return_currency!==item.currency)return false;
    var metadata=item.metadata;
    if(!metadata||metadata.type!=='session_package_fee_return'||metadata.refund_request_id!==refund.id||typeof refund.purchase_id!=='string'||!refund.purchase_id||metadata.purchase_id!==refund.purchase_id||!/^re_[A-Za-z0-9]+$/.test(metadata.customer_refund_id||'')||!['expert_id','client_id'].every(function(key){return typeof metadata[key]==='string'&&metadata[key].length>0&&metadata[key].length<=255;}))return false;
    if(!balance||balance.object!=='balance_transaction'||!/^txn_[A-Za-z0-9]+$/.test(balance.id||'')||item.balance_transaction!==balance.id||balance.source!==item.fee||balance.type!=='application_fee_refund'||balance.currency!==proof.requested.currency||balance.amount!==-proof.requested.amount_minor||!Number.isSafeInteger(balance.fee)||!Number.isSafeInteger(balance.net)||BigInt(balance.net)!==BigInt(balance.amount)-BigInt(balance.fee))return false;
    if(item.currency===balance.currency?item.amount!==proof.requested.amount_minor||!(balance.exchange_rate===null||balance.exchange_rate===1):typeof balance.exchange_rate!=='number'||!Number.isFinite(balance.exchange_rate)||balance.exchange_rate<=0)return false;
    return Array.isArray(balance.fee_details)&&balance.fee_details.every(function(part){return part&&typeof part.type==='string'&&part.type&&part.currency===balance.currency&&Number.isSafeInteger(part.amount);})&&balance.fee_details.reduce(function(sum,part){return sum+BigInt(part.amount);},BigInt(0))===BigInt(balance.fee);
  }
  function validDirectRefund(value,refund){
    if(value.version!==directRefundVersion||value.refund_id!==refund.id||value.processor_costs_paid_directly!==true||!minorMoney(value.customer_refund)||value.customer_refund.currency!=='usd'||value.customer_refund.amount_minor!==refund.amount_cents||!minorMoney(value.nominal_application_fee)||value.nominal_application_fee.currency!=='usd'||value.nominal_application_fee.amount_minor>value.customer_refund.amount_minor||!minorMoney(value.actual_fee_return)||!validSettlement(value.settlement_evidence))return false;
    if(value.actual_fee_return.currency==='usd'&&value.actual_fee_return.amount_minor!==value.nominal_application_fee.amount_minor)return false;
    if(['customer_refund_cents','allocated_application_fee_cents','processing_fee_retained_cents','ownlybiz_fee_return_cents','expert_net_debit_cents','fee_returned_cents'].some(function(key){return Object.prototype.hasOwnProperty.call(value,key);}))return false;
    if(value.fee_return_requested!==undefined&&!sameRefundMoney(value.fee_return_requested,value.actual_fee_return))return false;
    if(value.fee_return_evidence!==undefined){
      if(!validDirectFeeReturnEvidence(value,refund))return false;
    }else if(value.actual_fee_returned!==undefined||value.fee_return_currency!==undefined){
      // Historical same-currency confirmations retain their original contract.
      // A different returned currency requires linked, typed provider evidence;
      // numeric values in different denominations are never compared.
      if(!minorMoney(value.actual_fee_returned)||value.actual_fee_returned.currency!==value.actual_fee_return.currency||value.fee_return_currency!==value.actual_fee_return.currency||value.actual_fee_returned.amount_minor>value.actual_fee_return.amount_minor)return false;
    }
    return true;
  }
  function validRefundFinancial(value,refund){
    if(!value||!refund||value.currency!=='usd'||!['waiting_customer','processing','succeeded','not_required','manual_review'].includes(value.fee_return_status))return false;
    if(directRefund(value))return validDirectRefund(value,refund);
    if(value.version!==undefined&&value.version!=='expert_processing_v1')return false;
    var fields=['customer_refund_cents','allocated_application_fee_cents','processing_fee_retained_cents','ownlybiz_fee_return_cents','expert_net_debit_cents'];
    if(!fields.every(function(key){return Number.isSafeInteger(value[key])&&value[key]>=0;})||value.customer_refund_cents!==refund.amount_cents)return false;
    return value.ownlybiz_fee_return_cents<=value.customer_refund_cents&&value.expert_net_debit_cents===value.customer_refund_cents-value.ownlybiz_fee_return_cents&&value.allocated_application_fee_cents===value.processing_fee_retained_cents+value.ownlybiz_fee_return_cents;
  }
  function validRefundQuote(quote,refund,now){
    var currentTime=now===undefined?Math.floor(Date.now()/1000):now;
    return !!(refund&&refundCustomerStatus(refund)==='requested'&&validRefundFinancial(quote,refund)&&quote.refund_id===refund.id&&typeof quote.quote_token==='string'&&quote.quote_token.length>0&&quote.quote_token.length<=256&&Number.isSafeInteger(quote.expires_at)&&quote.expires_at>currentTime&&quote.expires_at<=currentTime+360);
  }
  function refundFinancialMarkup(value,refund,quote){
    if(!validRefundFinancial(value,refund))return quote?'':'<p class="ob-sp-save-note">Refund cost details are not available yet. Refresh to check the server-confirmed amounts.</p>';
    if(value.version===directRefundVersion)return directRefundMarkup(value,refund,quote);
    var provisional=quote||!['succeeded','not_required'].includes(value.fee_return_status),prefix=provisional?'Expected ':'';
    var rows=[['Client refund — no fee deducted',value.customer_refund_cents],['Allocated payment fee',value.allocated_application_fee_cents],[prefix+'processing cost borne by you',value.processing_fee_retained_cents],[prefix+'Ownlybiz fee return to you',value.ownlybiz_fee_return_cents],[prefix+'net refund debit after fee return',value.expert_net_debit_cents]];
    if(!quote&&Number.isSafeInteger(value.fee_returned_cents)&&value.fee_returned_cents>=0&&value.fee_returned_cents<=value.ownlybiz_fee_return_cents)rows.push(['Ownlybiz fee return confirmed',value.fee_returned_cents]);
    var states={waiting_customer:'Awaiting the client refund',processing:'In progress',succeeded:'Confirmed',not_required:'No fee return required',manual_review:'Needs review'};
    return '<div class="ob-sp-refund-economics"><h4>'+(quote?'Review refund costs':'Refund costs')+'</h4><dl>'+rows.map(function(row){return '<div><dt>'+esc(row[0])+'</dt><dd>'+money(row[1])+'</dd></div>';}).join('')+'</dl><p class="ob-sp-save-note">The processing cost is already included in the net debit; it is not added again. These are refund economics, not your current Stripe balance.</p>'+(provisional?'<p class="ob-sp-save-note">Processing cost, fee return, and net debit remain provisional until reconciliation confirms them.</p>':'')+(quote?'<p class="ob-sp-save-note">This quote is valid until '+esc(new Date(value.expires_at*1000).toLocaleTimeString())+'. Approval rechecks the amounts.</p>':'<p class="ob-sp-fee-return-state"><strong>Ownlybiz fee return:</strong> '+esc(states[value.fee_return_status])+'</p>')+(value.explanation?'<p class="ob-sp-save-note">'+esc(value.explanation)+'</p>':'')+(value.fee_return_status==='manual_review'?'<p class="ob-sp-save-note">The fee return needs manual review; contact support if it remains unresolved. '+(refundCustomerStatus(refund)==='succeeded'?'A succeeded client refund is tracked separately and is not reversed by this fee-review state.':'The client refund status is shown separately.')+' Do not submit another refund.</p>':'')+'</div>';
  }
  function directRefundMarkup(value,refund,quote){
    var rows=[['Client refund — no fee deducted',value.customer_refund],['Allocated Ownlybiz application fee (USD)',value.nominal_application_fee],[quote?'Fee-return allocation to approve':'Approved fee-return allocation',value.fee_return_requested||value.actual_fee_return]];
    if(!quote&&value.actual_fee_returned)rows.push(['Ownlybiz fee return confirmed',value.actual_fee_returned]);
    if(!quote&&value.fee_return_evidence)rows.push(['Confirmed platform fee-return debit',{amount_minor:-value.fee_return_evidence.balance.amount,currency:value.fee_return_evidence.balance.currency}]);
    var states={waiting_customer:'Awaiting the client refund',processing:'In progress',succeeded:'Confirmed',not_required:'No fee return required',manual_review:'Needs review'};
    return '<div class="ob-sp-refund-economics"><h4>'+(quote?'Review refund costs':'Refund costs')+'</h4><dl>'+rows.map(function(row){return '<div><dt>'+esc(row[0])+'</dt><dd>'+nativeMoney(row[1])+'</dd></div>';}).join('')+'</dl><p class="ob-sp-save-note">Stripe bills processing and any currency conversion costs directly to your connected account. The client refund and fee return may use different currencies and complete separately; no combined net debit or payout is estimated here.</p>'+(quote?'<p class="ob-sp-save-note">This quote is valid until '+esc(new Date(value.expires_at*1000).toLocaleTimeString())+'. Approval rechecks the amounts.</p>':'<p class="ob-sp-fee-return-state"><strong>Ownlybiz fee return:</strong> '+esc(states[value.fee_return_status])+'</p>')+(value.explanation?'<p class="ob-sp-save-note">'+esc(value.explanation)+'</p>':'')+(value.fee_return_status==='manual_review'?'<p class="ob-sp-save-note">The fee return needs manual review. The client refund status is tracked separately. Contact support; do not submit another refund.</p>':'')+'</div>';
  }
  function refundApprovalAmount(quote){return quote.version===directRefundVersion?nativeMoney(quote.customer_refund):money(quote.customer_refund_cents);}
  function refundConfirmation(quote){
    if(quote.version===directRefundVersion)return 'Refund '+nativeMoney(quote.customer_refund)+' in full to the client? Allocated Ownlybiz application fee: '+nativeMoney(quote.nominal_application_fee)+'. Fee-return allocation to request: '+nativeMoney(quote.actual_fee_return)+'. Stripe may return that fee in a different currency. Stripe bills processing and any currency conversion costs directly to your connected account. These amounts may use different currencies; no combined net debit or bank payout is estimated. The client refund and fee return may complete separately.';
    return 'Refund '+money(quote.customer_refund_cents)+' in full to the client? Expected processing cost borne by you: '+money(quote.processing_fee_retained_cents)+'. Expected Ownlybiz fee return: '+money(quote.ownlybiz_fee_return_cents)+'. Expected net refund debit after that return: '+money(quote.expert_net_debit_cents)+'. Processing is included in this net debit, not added again. Costs remain provisional until reconciliation; the fee return may complete separately.';
  }
  function scheduleQuoteExpiry(){
    if(state.quoteTimer)root.clearTimeout(state.quoteTimer);state.quoteTimer=null;
    var quotes=Object.keys(state.refundQuotes).map(function(id){return state.refundQuotes[id];});
    if(!quotes.length)return;
    var next=Math.min.apply(null,quotes.map(function(quote){return quote.expires_at*1000;}));
    state.quoteTimer=root.setTimeout(function(){
      state.quoteTimer=null;
      Object.keys(state.refundQuotes).forEach(function(id){var refund=state.refunds.find(function(item){return item.id===id;});if(!validRefundQuote(state.refundQuotes[id],refund)){delete state.refundQuotes[id];state.refundMessages[id]='The quote expired. Review updated costs before approving.';}});
      renderRefunds();
    },Math.max(20,next-Date.now()+20));
  }
  function renderRefunds(){
    if(!byId('refunds-list'))return;
    byId('refunds-list').innerHTML=state.refunds.length?state.refunds.map(function(item){
      var customerStatus=refundCustomerStatus(item),review=customerStatus==='requested'&&state.refundActionsEnabled,quote=state.refundQuotes[item.id],verified=state.refundActionsEnabled&&validRefundQuote(quote,item);
      var status={requested:'Awaiting your decision',declined:'Declined',processing:'Processing',pending:'Pending confirmation',succeeded:'Succeeded',manual_review:'Needs review'}[customerStatus]||String(customerStatus).replace(/_/g,' ');
      var recovery=customerStatus==='manual_review'?'<p class="ob-sp-save-note">'+(item.customer_issue==='bank_refund_requires_review'?'The bank refund requires review.':'This client refund needs manual review.')+' Refresh for updates, and contact support if it remains unresolved. Do not approve again or submit another refund.</p>':['processing','pending'].includes(customerStatus)?'<p class="ob-sp-save-note">No second approval is needed. Reconciliation runs automatically; use Refresh requests to check the result.</p>':customerStatus==='requested'&&!state.refundActionsEnabled?'<p class="ob-sp-save-note">New refund decisions are temporarily unavailable. Existing refund statuses remain available here.</p>':'';
      return '<article class="ob-sp-published-offer ob-sp-refund-card" data-ob-sp-refund-card="'+esc(item.id)+'"><div class="ob-sp-refund-summary"><strong>'+money(item.amount_cents)+' · '+item.unit_ids.length+' unused session(s)</strong><p class="ob-sp-meta">Package purchase '+esc(item.purchase_id)+'</p><p>'+esc(item.reason)+'</p><p class="ob-sp-refund-customer-state"><strong>Client refund:</strong> '+esc(status)+'</p>'+recovery+'</div>'+(verified?refundFinancialMarkup(quote,item,true):review?'':refundFinancialMarkup(item.financial,item,false))+'<p class="ob-sp-save-note" data-ob-sp-refund-message role="status">'+esc(state.refundMessages[item.id]||'')+'</p><div class="ob-sp-form-actions">'+(review?'<button type="button" class="ob-sp-button'+(verified?' is-secondary':'')+'" data-ob-sp-refund-quote="'+esc(item.id)+'">'+(verified?'Refresh cost quote':'Review refund costs')+'</button>':'')+(verified?'<button type="button" class="ob-sp-button" data-ob-sp-refund-id="'+esc(item.id)+'" data-ob-sp-refund-decision="approve">Approve '+refundApprovalAmount(quote)+' refund</button>':'')+(review?'<button type="button" class="ob-sp-button is-secondary" data-ob-sp-refund-id="'+esc(item.id)+'" data-ob-sp-refund-decision="decline">Decline request</button>':'')+'</div></article>';
    }).join(''):'<p class="ob-sp-empty">No refund requests.</p>';
    scheduleQuoteExpiry();syncControls();
  }
  async function reviewRefundQuote(id){
    var operation=capture(),refund=state.refunds.find(function(item){return item.id===id;});
    if(!operation||!active()||!refund||refundCustomerStatus(refund)!=='requested'||state.busy||state.refundLoading||!commerceEnabled()||state.capabilities.refunds_enabled!==true||!state.refundActionsEnabled)return;
    var generation=state.generation;state.busy=true;delete state.refundQuotes[id];state.refundMessages[id]='Getting the current server-calculated costs…';renderRefunds();
    try{
      var data=await request('/refunds/'+encodeURIComponent(id)+'/quote','GET',null,operation);
      if(generation!==state.generation)return;
      if(!validRefundQuote(data.quote,refund))throw new Error('The refund cost quote could not be verified. Approval is unavailable until a current quote is available.');
      state.refundQuotes[id]=data.quote;state.refundMessages[id]='Review these amounts before approving. No fee is deducted from the client’s refund.';
    }catch(error){if(generation===state.generation&&!error.detached){delete state.refundQuotes[id];state.refundMessages[id]=(error.message||'The quote could not be loaded.')+' No approval was sent.';}}
    finally{if(generation===state.generation){state.busy=false;renderRefunds();}}
  }
  async function loadRefunds(operation){
    if(!commerceEnabled()||!byId('refunds'))return;
    var generation=state.generation,sequence=++state.refundSeq;byId('refunds').hidden=false;state.refundLoading=true;state.refundActionsEnabled=false;state.refundQuotes={};renderRefunds();
    try{
      var data=await request('/refunds/sales','GET',null,operation);
      if(generation!==state.generation||sequence!==state.refundSeq)return;
      if(typeof data.refunds_enabled!=='boolean'||!Array.isArray(data.refunds))throw new Error('Refund history could not be verified.');
      state.refundActionsEnabled=state.capabilities.refunds_enabled===true&&data.refunds_enabled===true;
      state.refunds=data.refunds.filter(function(item){return item&&typeof item.id==='string'&&typeof item.status==='string'&&Number.isInteger(item.amount_cents)&&item.amount_cents>=0&&Array.isArray(item.unit_ids);});
      state.refundMessages={};renderRefunds();
      byId('refund-status').textContent='';
    }catch(error){if(generation===state.generation&&sequence===state.refundSeq&&!error.detached){state.refunds=[];renderRefunds();byId('refund-status').textContent=error.message||'Could not load refund requests.';}}
    finally{if(generation===state.generation&&sequence===state.refundSeq){state.refundLoading=false;syncControls();}}
  }
  async function loadSales(operation){
    if(!commerceEnabled()||!byId('sales'))return;
    var generation=state.generation;byId('sales').hidden=false;
    try{
      var data=await request('/sales/me','GET',null,operation);
      if(generation!==state.generation)return;
      if(!Array.isArray(data.purchases))throw new Error('Package sales could not be verified.');
      byId('sales-list').innerHTML=data.purchases.length?data.purchases.map(function(sale){
        var terms=sale.terms||{},counts=sale.counts||{};
        var amounts=saleFinancialMarkup(sale);
        var units=Array.isArray(sale.units)?'<details class="ob-sp-sale-units"><summary>Session credit details</summary>'+sale.units.map(function(unit){return '<p class="ob-sp-meta">Session '+Number(unit.ordinal)+' · '+esc(String(unit.status||'').replace(/_/g,' '))+'</p>';}).join('')+'</details>':'';
        return '<article class="ob-sp-sale"><div class="ob-sp-form-heading"><strong>'+esc(terms.title||'Session package')+'</strong><span class="ob-sp-badge">'+esc(String(sale.status||'unknown').replace(/_/g,' '))+'</span></div><p class="ob-sp-meta">Client: '+esc(sale.client_name||'Client')+' · '+Number(terms.session_count||0)+' × '+Number(terms.duration_minutes||0)+' min · '+esc(terms.channel||'')+'</p><div class="ob-sp-sale-amounts">'+amounts+'</div><p class="ob-sp-meta">Available '+Number(counts.available||0)+' · Booked '+Number(counts.reserved||0)+' · Used '+Number(counts.consumed||0)+' · Refund pending '+Number(counts.refund_pending||0)+' · Refunded '+Number(counts.refunded||0)+' · On hold '+Number(counts.frozen||0)+'</p>'+units+'</article>';
      }).join(''):'<p class="ob-sp-empty">No package purchases yet. Pending checkout is not a confirmed sale.</p>';
      byId('sales-status').textContent='';
    }catch(error){if(generation===state.generation&&!error.detached)byId('sales-status').textContent=(error.message||'Could not load package sales.')+' Use Refresh sales to try again.';}
  }
  function saleFinancialMarkup(sale){
    var terms=sale.terms||{},accounting=sale.financial||{},amounts='<span>Package price <strong>'+money(Number(terms.price_cents||0))+'</strong></span>';
    if(accounting.financial_source!=='package_purchase')return amounts;
    var direct=accounting.processing_included===false||Object.prototype.hasOwnProperty.call(accounting,'amount_after_ownlybiz_fee_cents');
    var validAmount=function(value){return Number.isSafeInteger(value)&&value>=0;};
    if(validAmount(accounting.gross_paid_cents))amounts+='<span>Confirmed payment <strong>'+money(accounting.gross_paid_cents)+'</strong></span>';
    if(direct){
      var valid=accounting.processing_included===false&&['gross_paid_cents','platform_fee_cents','amount_after_ownlybiz_fee_cents'].every(function(key){return validAmount(accounting[key]);})&&accounting.platform_fee_cents<=accounting.gross_paid_cents&&accounting.amount_after_ownlybiz_fee_cents===accounting.gross_paid_cents-accounting.platform_fee_cents;
      amounts+=valid?'<span>Ownlybiz application fee <strong>'+money(accounting.platform_fee_cents)+'</strong></span><span>Before Stripe processing/FX costs <strong>'+money(accounting.amount_after_ownlybiz_fee_cents)+'</strong></span>':'<p class="ob-sp-save-note">The Ownlybiz fee breakdown could not be verified. Refresh for confirmed amounts.</p>';
      amounts+='<p class="ob-sp-save-note">Stripe separately deducts processing and any currency conversion costs. The USD amount above is not net earnings, settlement currency, or a bank payout.</p>';
    }else{
      if(Number.isInteger(accounting.platform_fee_cents))amounts+='<span>Payment fee <strong>'+money(accounting.platform_fee_cents)+'</strong></span>';
      if(Number.isInteger(accounting.net_before_refunds_cents))amounts+='<span>Original expert amount before refunds <strong>'+money(accounting.net_before_refunds_cents)+'</strong></span>';
    }
    if(validAmount(accounting.customer_refunded_cents))amounts+='<span>Refunds recorded <strong>'+money(accounting.customer_refunded_cents)+'</strong></span>';
    return amounts+'<p class="ob-sp-save-note">Original sale figures, not your current bank or Stripe balance. Refunds recorded is a historical ledger total; check each refund’s status for bank-review exceptions. Stripe manages actual payout status.</p>';
  }
  async function decideRefund(id,decision){
    var operation=capture(),refund=state.refunds.find(function(item){return item.id===id;});
    if(!operation||!active()||!refund||refundCustomerStatus(refund)!=='requested'||state.busy||state.refundLoading||!commerceEnabled()||state.capabilities.refunds_enabled!==true||!state.refundActionsEnabled||!['approve','decline'].includes(decision))return;
    var quote=state.refundQuotes[id],payload={decision:decision};
    if(decision==='approve'){
      if(!validRefundQuote(quote,refund)){delete state.refundQuotes[id];state.refundMessages[id]='Review a current cost quote before approving.';renderRefunds();return;}
      payload.quote_token=quote.quote_token;
    }
    if(!root.confirm(decision==='approve'?refundConfirmation(quote):'Decline this refund request and restore its unused session credits?'))return;
    if(decision==='approve'&&!validRefundQuote(quote,refund)){delete state.refundQuotes[id];state.refundMessages[id]='The quote expired. Review updated costs before approving.';renderRefunds();return;}
    var generation=state.generation;state.busy=true;syncControls();byId('refund-status').textContent='Recording your decision…';
    try{
      var data=await request('/refunds/'+encodeURIComponent(id)+'/decision','POST',payload,operation);
      if(generation!==state.generation)return;
      if(!data.refund||data.refund.id!==id)throw new Error('The refund decision could not be verified.');
      await loadRefunds(operation);
      if(generation!==state.generation)return;
      byId('refund-status').textContent='Client refund status: '+String(refundCustomerStatus(data.refund)).replace(/_/g,' ')+'. Only succeeded confirms the client refund. The Ownlybiz fee return is tracked separately.';
    }catch(error){if(generation===state.generation&&!error.detached){
      delete state.refundQuotes[id];await loadRefunds(operation);if(generation!==state.generation)return;
      var quoteChanged=['session_package_refund_quote_changed','session_package_refund_quote_expired'].includes(error.code);
      byId('refund-status').textContent=quoteChanged?'The refund quote changed or expired. Review a new cost quote before approving; no approval from this attempt was accepted.':(error.message||'The result could not be confirmed.')+' Refresh the request status before taking another action. Do not submit a second refund.';
    }}
    finally{if(generation===state.generation){state.busy=false;syncControls();}}
  }
  function scrub() {
    state.generation += 1;
    if(state.quoteTimer)root.clearTimeout(state.quoteTimer);state.quoteTimer=null;state.refundSeq+=1;state.refundQuotes={};state.refundMessages={};state.refundLoading=false;state.refundActionsEnabled=false;
    controllers.forEach(function (controller) { controller.abort(); }); controllers.clear();
    state.readerOptions=[];state.readerPackagesEnabled=false;state.readerMode='owner';state.readerIds=[];state.records = []; state.offers = []; state.distributionEdits = Object.create(null); state.publishDistribution = { visibility: 'listed', placements: ['book'] }; state.publishDirty = false; state.refunds=[];state.capabilities = {}; state.selected = null; state.allowed = false; state.busy = false; state.dirty = false; state.conflict = false; state.uncertain = false; state.pendingCreate = null; state.showArchived = false;
    var node = byId('workspace'); if (node) node.remove();
  }
  function activate() { if (capture() && active()) return load(false); scrub(); return Promise.resolve(false); }
  function boot() {
    if (!enabled()) return;
    root.addEventListener('ownlybiz:before-dashboard-panel-change', function (event) {
      // Pricing shares the Payments DOM panel, so the native event's `from`
      // can be "payments" even while the Services & Rates route is active.
      if (event.detail && active() && event.detail.to !== 'pricing' && byId('workspace') && !confirmDiscard()) {
        event.preventDefault();
        if (state.busy && root.OBServicesRatesTabs) root.OBServicesRatesTabs.select('packages');
      }
    });
    root.addEventListener('ownlybiz:dashboard-panel-changed', function (event) {
      if (event.detail && event.detail.to === 'pricing') activate();
      else if (event.detail && byId('workspace')) scrub();
    });
    root.addEventListener('beforeunload', function (event) { if (state.dirty || state.busy || state.uncertain || distributionDirty() || state.publishDirty) { event.preventDefault(); event.returnValue = ''; } });
    root.addEventListener('popstate', function () { if (!/^\/dash\/[^/]+\/pricing\/?$/.test(root.location.pathname)) scrub(); });
    function identityChanged() { scrub(); return activate(); }
    if (root.OB_CLIENT_CONTEXT && typeof root.OB_CLIENT_CONTEXT.register === 'function') root.OB_CLIENT_CONTEXT.register('session-package-drafts', { teardown: scrub, changed: identityChanged, credentialRotated: identityChanged });
    activate();
  }
  if (root.__OB_TEST_HOOKS__) root.__OB_TEST_HOOKS__.sessionPackageDrafts = { cents: cents, validPayload: validPayload, validDistribution: validDistribution, distributionKey: distributionKey, offerLink: offerLink, validRefundFinancial: validRefundFinancial, validRefundQuote: validRefundQuote, refundFinancialMarkup:refundFinancialMarkup, refundApprovalAmount:refundApprovalAmount, refundConfirmation:refundConfirmation, saleFinancialMarkup:saleFinancialMarkup, nativeMoney:nativeMoney, capture: capture, scrub: scrub };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true }); else boot();
})(window);
