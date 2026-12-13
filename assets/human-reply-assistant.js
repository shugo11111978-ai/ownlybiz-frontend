/* Human-reviewed suggestions. The native outbox remains the only message sender. */
(function (root) {
  'use strict';
  if (root.OB_REPLY_ASSISTANT) return;
  var doc = root.document, rooms = new Map(), owner = null, generation = 0, card = null, registered = false;
  var API = '/api/ai/reply-assistant', settings = null, authority = null, settingsPromise = null, authoritySequence = 0;
  var confirmedAuthority = null, authorityUncertain = false, pricing = null, pricingRequired = false, pricingOnlyBlocked = false, prepaidAvailable = 0;
  var controlsState = null, eligible = false, creditsEnabled = false, liveWasVisible = false, liveRefreshNeeded = true, composing = false;
  var accountChange = null, accountBlocked = false, accountNotice = '', accountError = false;
  var toggleBound = null;
  function text(value) { return value == null ? '' : String(value); }
  function runtime() { return root._obExpertRealtime; }
  function capture() {
    try {
      if ((root.obIsMiniSuiteRoute && root.obIsMiniSuiteRoute()) || (root.obSupportSessionActive && root.obSupportSessionActive())) return null;
      var api = root.OB_CLIENT_CONTEXT, value = api && api.capture('human-reply-suggestions');
      return value && value.role === 'expert' && value.token && value.principal && api.isCurrent(value, {exactCredential: true}) ? value : null;
    } catch (_) { return null; }
  }
  function same(left, right) { return !!left && !!right && left.principal === right.principal && left.token === right.token && left.identityGeneration === right.identityGeneration && left.credentialGeneration === right.credentialGeneration; }
  function current(value) { return same(value, owner) && same(value, capture()); }
  function cancel(item) { if (item.timer) root.clearTimeout(item.timer); item.timer = null; item.version += 1; if (item.controller) item.controller.abort(); item.controller = null; }
  function reset() {
    generation += 1; authoritySequence += 1; rooms.forEach(cancel); rooms.clear(); owner = null; settings = null; authority = null; settingsPromise = null; confirmedAuthority = null; authorityUncertain = false; pricing = null; pricingRequired = false; pricingOnlyBlocked = false; prepaidAvailable = 0; controlsState = null; eligible = false; creditsEnabled = false; accountChange = null; accountBlocked = false; accountNotice = ''; accountError = false; liveRefreshNeeded = true; liveWasVisible = false;
    composing = false;
    var input = doc.getElementById('expert-chat-input'); if (input) input.dataset.obReplyPreview = 'false';
    if (card) { card.host.hidden = true; card.preview.hidden = true; card.preview.textContent = ''; card.description.textContent = ''; card.status.textContent = ''; card.cost.textContent = ''; card.cost.title = ''; card.apply.hidden = true; card.field.dataset.obReplyVisible = 'false'; }
  }
  function bindOwner() { var next = capture(); if (!same(owner, next)) { reset(); owner = next; } return owner; }
  function room(sid) { return runtime() && runtime().roomsById && runtime().roomsById[sid]; }
  function active(sid) {
    var value = room(sid), session = value && value.session;
    return !!(value && !value.terminal && session && text(session.id || session.session_id) === sid && text(session.channel).toLowerCase() === 'chat' && text(session.status || value.status).toLowerCase() === 'active' && session.started_at != null && text(session.capacity_pool).toLowerCase() !== 'ai' && text(session.capacity_service_actor).toLowerCase() !== 'ai');
  }
  function messageId(message) { return text(message && (message.id || message.message_id || message.messageId)); }
  function clientMessage(value, message) {
    var session = value && value.session, sender = text(message && (message.sender_id || message.senderId));
    return !!(session && message && messageId(message) && text(message.content).trim() && sender && sender === text(session.client_id || session.clientId) && !message.attachment && !message.attachment_id);
  }
  function lastMessage(sid) { var value = room(sid); return value && (value.messages || []).filter(function (message) { return !!text(message.content).trim(); }).slice(-1)[0]; }
  function latest(item) { var value = room(item.sid), last = lastMessage(item.sid); return active(item.sid) && clientMessage(value, last) && messageId(last) === item.trigger; }
  function stateFor(sid) {
    if (!rooms.has(sid)) rooms.set(sid, {sid: sid, trigger: '', version: 0, timer: null, controller: null, attempted: new Set(), paused: false, status: 'idle', suggestion: '', error: '', credits: null, retryable: false});
    return rooms.get(sid);
  }
  async function request(path, options, expectedOwner) {
    if (!current(expectedOwner)) throw {code: 'identity_changed'};
    var response = await root.fetch(text(root.OWNLYBIZ_API_URL || root._OB_BACKEND).replace(/\/+$/, '') + path, Object.assign({method: 'GET', cache: 'no-store'}, options || {}, {headers: {'Accept': 'application/json', 'Authorization': 'Bearer ' + expectedOwner.token, 'Content-Type': 'application/json'}}));
    var data; try { data = await response.json(); } catch (_) { throw {code: 'response_uncertain'}; }
    if (!current(expectedOwner)) throw {code: 'identity_changed'};
    if (!response.ok || !data || data.success !== true) throw {code: text(data && data.code), status: response.status, data: data};
    return data;
  }
  function parseSettings(data) {
    var value = data && (data.settings || data);
    return value && Number.isSafeInteger(value.revision) && value.revision >= 1 && typeof value.enabled === 'boolean' && typeof value.learn_from_history === 'boolean' && ['short', 'balanced'].indexOf(value.reply_length) >= 0 && ['match_expert', 'warm', 'direct'].indexOf(value.tone) >= 0 ? {revision: value.revision, enabled: value.enabled, learn_from_history: value.learn_from_history, reply_length: value.reply_length, tone: value.tone} : null;
  }
  function loadAuthority(force) {
    var context = bindOwner(); if (!context) return Promise.resolve(false);
    if (settingsPromise && !force) return settingsPromise;
    if (settings && authority !== null && !authorityUncertain && !force) return Promise.resolve(authority);
    var sequence = ++authoritySequence;
    var manifest = typeof root.obExpertAiLoadFeatureAuthority === 'function' ? root.obExpertAiLoadFeatureAuthority(false) : Promise.resolve(true);
    var promise = Promise.resolve(manifest).then(function () {
      return Promise.all([request(API + '/suggestions/settings', {}, context), request(API + '/controls', {}, context)]);
    }).then(function (data) {
      if (!current(context) || sequence !== authoritySequence) return false;
      var parsed = parseSettings(data[0]), controls = data[1], nextPricing = root.OB_REPLY_PRICING && root.OB_REPLY_PRICING.parse(data[0].pricing);
      if (!parsed || !nextPricing || typeof data[0].pricing_confirmation_required !== 'boolean' || typeof data[0].draft_ready !== 'boolean' || !controls.effective || typeof controls.effective.draft_available !== 'boolean' || typeof data[0].eligible !== 'boolean' || typeof data[0].effective !== 'boolean' || typeof data[0].credit_enabled !== 'boolean') throw {code: 'invalid_authority'};
      var nativeAuthority = data[0].draft_ready === true && data[0].eligible && data[0].credit_enabled && controls.effective.draft_available && parsed.enabled;
      var onlyPriceBlocks = nativeAuthority && data[0].pricing_confirmation_required;
      var nextAuthority = nativeAuthority && data[0].effective;
      var nextSnapshot = {revision: parsed.revision, draftReady: data[0].draft_ready, nativeAuthority: nativeAuthority, available: nextAuthority, controlsRevision: controls.controls && controls.controls.revision};
      if (confirmedAuthority && (confirmedAuthority.revision !== nextSnapshot.revision || confirmedAuthority.draftReady !== nextSnapshot.draftReady || confirmedAuthority.nativeAuthority !== nextSnapshot.nativeAuthority || confirmedAuthority.available !== nextSnapshot.available && !onlyPriceBlocks || confirmedAuthority.controlsRevision !== nextSnapshot.controlsRevision)) discardSuggestions();
      prepaidAvailable = data[0].bundle_balance && Number.isSafeInteger(data[0].bundle_balance.available_suggestions) && data[0].bundle_balance.available_suggestions > 0 ? data[0].bundle_balance.available_suggestions : 0;
      pricing = nextPricing; pricingRequired = data[0].pricing_confirmation_required; pricingOnlyBlocked = onlyPriceBlocks; settings = parsed; controlsState = controls; eligible = data[0].eligible; creditsEnabled = data[0].credit_enabled; authority = nextAuthority; confirmedAuthority = nextSnapshot; authorityUncertain = false;
      rooms.forEach(function (item) { if (item.status === 'awaiting_authority' && (authority || pricingOnlyBlocked) && latest(item)) item.status = 'ready'; });
      return authority;
    }).catch(function () { if (current(context) && sequence === authoritySequence) { authority = false; authorityUncertain = true; } return false; }).finally(function () { if (settingsPromise === promise) { settingsPromise = null; renderLiveControls(); } });
    settingsPromise = promise; return promise;
  }
  function errorCopy(error) {
    var code = text(error && error.code);
    if (/pricing_confirmation/.test(code)) return 'Your next bundle needs price confirmation. Review the updated terms in AI Settings; your own reply is unchanged.';
    if (code === 'reply_assistant_credit_reconciliation_required') return 'The reserved AI credit is being checked. Your own reply is unchanged; you can keep chatting.';
    if (/credit|quota|allowance/.test(code) || error && error.status === 402) return 'No AI credits available. Add credits in AI Settings to continue; you can still write and send your own reply.';
    if (/stale|superseded|trigger|session_not|session_ended/.test(code)) return 'The conversation changed. Waiting for the next client message.';
    if (error && (error.status === 403 || error.status === 401) || /not_enabled|consent|entitle/.test(code)) return 'Suggestions are unavailable. Review your access and saved choices in AI Settings.';
    if (error && error.data && error.data.suggestion_status === 'failed' && error.data.retryable === false) return 'A suggestion could not be prepared for this message.' + (error.data.credits_charged === 0 ? ' No AI credit was charged.' : '') + ' You can reply yourself; suggestions resume with the next client message.';
    if (code === 'reply_assistant_suggestion_pending') return 'A suggestion is still being prepared. Retry checks the same request; your own draft is unchanged.';
    if (error && error.status === 429) return 'Suggestions are busy. You can retry this message in a moment or write your own reply.';
    return 'The suggestion could not be confirmed. Retry checks the same request; your own draft is unchanged.';
  }
  function validSuggestion(data, trigger) { return data && data.trigger_message_id === trigger && data.mode === 'human_draft' && data.human_review_required === true && typeof data.suggestion === 'string' && data.suggestion.trim().length > 0 && data.suggestion.length <= 4000; }
  async function generate(item, retry) {
    var context = bindOwner(); if (!context || accountChange || accountBlocked || rooms.get(item.sid) !== item || item.paused || !latest(item)) return false;
    var trigger = item.trigger;
    if (item.attempted.has(trigger) && !retry) return false;
    cancel(item); var version = item.version, ownGeneration = generation;
    item.status = 'loading'; item.suggestion = ''; item.error = ''; item.retryable = false; render();
    function owned() { return current(context) && generation === ownGeneration && rooms.get(item.sid) === item && item.version === version && item.trigger === trigger && !item.paused && latest(item); }
    function live() { return !accountChange && !accountBlocked && owned(); }
    var allowed = await loadAuthority(false);
    if (!live()) return false;
    if (!allowed) { item.status = 'unavailable'; item.error = settings && !settings.enabled ? 'Turn on automatic suggestions in AI Settings after reviewing the bundle price.' : pricingRequired ? 'Review the updated price in AI Settings before your next suggestion bundle.' : 'Set up Human Reply Assistant in AI Settings to receive suggestions.'; render(); return false; }
    item.attempted.add(trigger);
    while (item.attempted.size > 200) item.attempted.delete(item.attempted.values().next().value);
    var controller = new root.AbortController(); item.controller = controller;
    try {
      var data = await request('/api/ai/expert-chat/suggest', {method: 'POST', body: JSON.stringify({session_id: item.sid, trigger_message_id: trigger}), signal: controller.signal}, context);
      // A passive authority refresh must finish before projecting a paid response.
      // Unchanged authority preserves it; changed authority cancels its room version.
      if (settingsPromise) await settingsPromise;
      if (!owned() || accountChange) return false;
      if (!validSuggestion(data, trigger)) throw {code: 'response_uncertain'};
      if (authorityUncertain) { item.suggestion = data.suggestion.trim(); item.credits = data.credits || null; item.status = 'awaiting_authority'; render(); return false; }
      if (!live() || authority !== true && !pricingOnlyBlocked) return false;
      item.suggestion = data.suggestion.trim(); item.credits = data.credits || data.credit_status || null; item.status = 'ready'; render(); return true;
    } catch (error) {
      if (!owned() || accountChange || !authorityUncertain && !live()) return false;
      item.status = 'error'; item.error = errorCopy(error); item.retryable = !(error && error.data && error.data.suggestion_status === 'failed' && error.data.retryable === false) && !/credit|quota|allowance|stale|superseded|trigger|not_enabled|consent|entitle|pricing_confirmation/.test(text(error && error.code)) && !(error && [401, 402, 403].indexOf(error.status) >= 0); render(); return false;
    } finally { if (item.controller === controller) item.controller = null; }
  }
  function incoming(value, event) {
    if (!bindOwner() || accountChange || accountBlocked || !value || !active(text(value.id))) return false;
    if (typeof root.obExpertAiFeatureAuthorityResolved === 'function' && root.obExpertAiFeatureAuthorityResolved() && typeof root.obExpertAiFeatureVisible === 'function' && !root.obExpertAiFeatureVisible('human')) return false;
    var sid = text(value.id), item = stateFor(sid);
    if (messageId(lastMessage(sid)) !== messageId(event)) return false;
    if (!clientMessage(value, event)) { if (text(event && (event.sender_id || event.senderId)) === text(value.session.expert_id)) clearRoom(sid); return false; }
    var trigger = messageId(event);
    if (item.trigger === trigger || item.attempted.has(trigger)) return false;
    cancel(item); item.trigger = trigger; item.suggestion = ''; item.credits = null; item.error = ''; item.status = item.paused ? 'paused' : 'waiting';
    if (!item.paused) item.timer = root.setTimeout(function () { item.timer = null; generate(item, false); }, 700);
    render(); return true;
  }
  function clearRoom(sid) { var item = rooms.get(text(sid)); if (item) { cancel(item); item.trigger = ''; item.suggestion = ''; item.status = item.paused ? 'paused' : 'idle'; item.error = ''; } render(); }
  function changed(reason, value) {
    if (!bindOwner()) { render(); return; }
    if (value && (value.terminal || !active(text(value.id)))) { var item = rooms.get(text(value.id)); if (item) { cancel(item); rooms.delete(text(value.id)); } }
    render();
  }
  function focused() { return text(runtime() && runtime().focusedRoomId); }
  function selected() { return rooms.get(focused()); }
  function apply() {
    var context = bindOwner(), item = selected(), input = doc.getElementById('expert-chat-input');
    if (!context || settingsPromise || accountChange || accountBlocked || authorityUncertain || !(authority || pricingOnlyBlocked) || composing || !item || item.status !== 'ready' || !latest(item) || !input || input.disabled || input.readOnly || text(input.dataset && input.dataset.obComposerSessionId) !== item.sid || input.value !== '' || input.selectionStart !== input.selectionEnd) { render(); return false; }
    var operation = root.obExpertWorkspaceCaptureOperation && root.obExpertWorkspaceCaptureOperation(item.sid);
    if (!operation || !root.obExpertWorkspaceOperationCurrent(operation) || !root.obExpertWorkspacePrincipalOperationCurrent(operation) || !current(context)) return false;
    if (!root.obExpertWorkspaceSetComposerDraft(item.sid, item.suggestion, operation)) return false;
    item.status = 'applied'; item.suggestion = ''; render(); input.dispatchEvent(new root.Event('input', {bubbles: true})); input.focus({preventScroll: true}); return true;
  }
  function dismiss() { var item = selected(); if (!item) return; cancel(item); item.suggestion = ''; item.error = ''; item.status = item.paused ? 'paused' : 'dismissed'; render(); }
  function pause() { var item = selected(); if (!item) return; cancel(item); item.paused = !item.paused; item.suggestion = ''; item.error = ''; item.status = item.paused ? 'paused' : 'idle'; render(); }
  function retry() { var item = selected(); return item && item.retryable ? generate(item, true) : Promise.resolve(false); }
  function openSettings() {
    if (!bindOwner()) return false;
    root.__obExpertAiSettingsTab = 'human';
    if (typeof root.dbNav === 'function') root.dbNav(doc.querySelector('.db-nav-item[onclick*=settings]'), 'settings');
    if (typeof root.settingsNav === 'function') root.settingsNav(doc.getElementById('ob-settings-ai-nav'), 'sblock-ai');
    if (typeof root.obExpertAiSettingsTab === 'function') root.obExpertAiSettingsTab('human');
    return false;
  }
  function make(tag, name, value) { var element = doc.createElement(tag); element.className = name; if (value != null) element.textContent = value; return element; }
  function button(label, action) { var element = make('button', 'ob-suggestion-button', label); element.type = 'button'; element.addEventListener('click', action); return element; }
  function mount() {
    var input = doc.getElementById('expert-chat-input'); if (!input || !input.parentNode) return null;
    if (card && card.host.isConnected) return card;
    // The native composer owns this field. The ghost never becomes editable text.
    var field = input.parentNode, bar = field.parentNode;
    if (!bar || !bar.parentNode) return null;
    var preview = make('div', 'ob-reply-ghost'); preview.id = 'ob-reply-ghost'; preview.hidden = true; preview.setAttribute('aria-hidden', 'true'); field.appendChild(preview);
    var host = make('div', 'ob-reply-note'); host.id = 'ob-reply-note'; host.hidden = true;
    var cost = make('span', 'ob-reply-cost'); cost.id = 'ob-session-reply-cost'; host.appendChild(cost);
    var status = make('span', 'ob-reply-status'); status.id = 'ob-session-reply-status'; status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite'); host.appendChild(status);
    var description = make('span', 'ob-reply-description'); description.id = 'ob-reply-description'; host.appendChild(description);
    var applyButton = button('Insert', apply); applyButton.className = 'ob-reply-insert'; applyButton.hidden = true; applyButton.setAttribute('aria-label', 'Insert suggested reply into your message'); host.appendChild(applyButton);
    bar.parentNode.insertBefore(host, bar.nextSibling || null);
    var described = input.getAttribute ? text(input.getAttribute('aria-describedby')).split(/\s+/).filter(Boolean) : [];
    ['ob-session-reply-cost', 'ob-session-reply-status', 'ob-reply-description'].forEach(function (id) { if (described.indexOf(id) < 0) described.push(id); });
    input.setAttribute('aria-describedby', described.join(' '));
    input.addEventListener('input', render);
    input.addEventListener('compositionstart', function () { composing = true; input.dataset.obReplyComposing = 'true'; render(); });
    input.addEventListener('compositionend', function () { composing = false; input.dataset.obReplyComposing = 'false'; render(); });
    input.addEventListener('keydown', function (event) {
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || composing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.key === 'Tab' && card && !card.preview.hidden && apply()) event.preventDefault();
      else if (event.key === 'Escape' && card && !card.preview.hidden) { dismiss(); event.preventDefault(); }
    });
    preview.addEventListener('click', function () { input.focus({preventScroll: true}); });
    input.addEventListener('scroll', function () { if (preview.hidden) { preview.scrollTop = input.scrollTop; preview.scrollLeft = input.scrollLeft; } });
    card = {host: host, field: field, cost: cost, status: status, description: description, preview: preview, apply: applyButton}; return card;
  }
  function render() {
    var view = mount(); if (!view) return;
    var item = selected(), context = capture(), input = doc.getElementById('expert-chat-input');
    var entitled = typeof root.obExpertAiFeatureAuthorityResolved !== 'function' || !root.obExpertAiFeatureAuthorityResolved() || typeof root.obExpertAiFeatureVisible !== 'function' || root.obExpertAiFeatureVisible('human');
    var shown = !!(entitled && same(owner, context) && input && text(input.dataset && input.dataset.obComposerSessionId) === focused() && active(focused()));
    view.host.hidden = !shown;
    var ready = !!(shown && item && !settingsPromise && !accountChange && !accountBlocked && !authorityUncertain && (authority || pricingOnlyBlocked) && !composing && !input.disabled && !input.readOnly && input.value === '' && item.status === 'ready' && latest(item));
    var previewText = ready ? item.suggestion : '';
    if (view.preview.textContent !== previewText) { view.preview.textContent = previewText; view.preview.scrollTop = 0; }
    view.preview.hidden = !ready; view.field.dataset.obReplyVisible = String(ready); input.dataset.obReplyPreview = String(ready); view.apply.hidden = !ready;
    view.description.textContent = ready ? 'Suggested reply: ' + item.suggestion : '';
    if (!shown) { view.status.textContent = ''; view.cost.textContent = ''; view.cost.title = ''; return; }
    view.cost.textContent = root.OB_REPLY_PRICING ? root.OB_REPLY_PRICING.terms(pricing) : 'AI credit pricing unavailable';
    // A receipt retains its own prepaid terms; the visible note is the current new-bundle price.
    view.cost.title = root.OB_REPLY_PRICING && item && item.credits ? root.OB_REPLY_PRICING.receipt(item.credits) : '';
    var state = item && item.status || 'idle', copy = '';
    if (accountChange || settingsPromise) copy = 'Checking AI settings…';
    else if (authorityUncertain || accountBlocked || state === 'awaiting_authority') copy = 'AI settings unavailable. Your message is unchanged.';
    else if (ready) copy = 'Tab to insert · Esc to dismiss';
    else if (state === 'loading' || state === 'waiting') copy = 'Preparing a suggestion…';
    else if (item && item.error) copy = item.error;
    else if (pricingRequired) copy = 'Confirm the updated price in AI Settings.';
    else if (settings && !settings.enabled) copy = 'Reply Assistant is off.';
    else if (settings && !authority) copy = 'Review Reply Assistant in AI Settings.';
    view.host.dataset.state = state;
    if (view.status.textContent !== copy) view.status.textContent = copy;
  }
  function discardSuggestions() { rooms.forEach(function (item) { cancel(item); item.status = item.paused ? 'paused' : 'idle'; item.suggestion = ''; item.error = ''; }); render(); }
  function authorityChanged() {
    settings = null; controlsState = null; authority = null; confirmedAuthority = null; authorityUncertain = false; pricing = null; pricingRequired = false; pricingOnlyBlocked = false; prepaidAvailable = 0; authoritySequence += 1; settingsPromise = null; liveRefreshNeeded = true;
    discardSuggestions(); renderLiveControls();
  }
  function liveVisible() {
    var panel = doc.getElementById('db-panel-live-session');
    return !!(panel && !panel.hidden && panel.style.display !== 'none' && !doc.hidden && (!panel.getClientRects || panel.getClientRects().length));
  }
  function configuredForEnable() {
    var controls = controlsState && controlsState.controls, effective = controlsState && controlsState.effective;
    return !!(settings && pricing && (!pricingRequired || authority || prepaidAvailable > 0) && eligible && creditsEnabled && controls && controls.reply_assistant_enabled === true && effective && effective.draft_available === true && (!settings.learn_from_history || (controls.training_consent === true && controls.training_consent_version === controls.current_training_consent_version && effective.training_available === true)));
  }
  function renderLiveControls() {
    var group = doc.getElementById('ob-human-reply-controls'), toggle = doc.getElementById('ob-session-reply-enabled');
    if (group && toggle) {
      var live = runtime();
      var entitled = active(text(live && live.focusedRoomId)) && same(owner, capture()) && (typeof root.obExpertAiFeatureVisible !== 'function' || root.obExpertAiFeatureVisible('human'));
      if (group.hidden !== !entitled) group.hidden = !entitled;
      var toolbar = doc.getElementById('ob-human-reply-toolbar');
      if (toolbar && toolbar.hidden !== !entitled) toolbar.hidden = !entitled;
      toggle.checked = !!(settings && settings.enabled);
      toggle.disabled = !entitled || !!accountChange || !!settingsPromise || authorityUncertain || !settings;
      var label = doc.getElementById('ob-session-reply-toggle-label');
      if (label) label.textContent = settings ? 'Suggestions ' + (settings.enabled ? 'on' : 'off') : 'Suggestions';
      var status = doc.getElementById('ob-session-reply-control-status');
      if (status) status.textContent = entitled ? (accountNotice || (accountChange ? 'Saving…' : authorityUncertain ? 'Suggestions unavailable. Open settings to retry.' : '')) : '';
      if (toggleBound !== toggle) { toggleBound = toggle; toggle.addEventListener('change', function () { setAccountEnabled(toggle.checked); }); }
    }
    render();
  }
  function beginSettingsChange(source) {
    var context = bindOwner(); if (!context || accountChange) return null;
    var operation = {context: context, source: source || 'settings'};
    accountChange = operation; accountBlocked = true; accountNotice = ''; accountError = false; authorityChanged(); return operation;
  }
  async function endSettingsChange(operation, confirmed) {
    if (!operation || accountChange !== operation || !current(operation.context)) return false;
    // Read back the actual shared setting even after a lost acknowledgement. Never retry a write.
    authorityChanged(); liveRefreshNeeded = false;
    await loadAuthority(true);
    if (accountChange !== operation || !current(operation.context)) return false;
    accountChange = null; accountBlocked = authorityUncertain || !settings;
    if (confirmed && settings && !authorityUncertain) { accountNotice = settings.enabled ? 'On. Suggestions start with the next client message; you choose what to send.' : 'Off. New suggestions have stopped; your typed replies are kept.'; accountError = false; }
    else { accountError = true; accountNotice = settings && !authorityUncertain ? 'The change was not confirmed. Saved setting: ' + (settings.enabled ? 'On.' : 'Off.') + ' Review AI Settings or try again.' : 'The change could not be confirmed. Suggestions stay paused here until you reload the saved setting.'; }
    if (operation.source === 'live' && root.OB_HUMAN_REPLY_SETTINGS && typeof root.OB_HUMAN_REPLY_SETTINGS.refreshFromLive === 'function') root.OB_HUMAN_REPLY_SETTINGS.refreshFromLive();
    renderLiveControls(); render(); return confirmed && !!settings && !authorityUncertain;
  }
  async function setAccountEnabled(enabled) {
    var context = bindOwner(); enabled = enabled === true;
    if (!context || accountChange || settingsPromise || authorityUncertain || !settings) { renderLiveControls(); return false; }
    if (enabled && !configuredForEnable()) { accountNotice = 'Finish setup in AI Settings first. Your saved permissions and history choices have not changed.'; accountError = true; renderLiveControls(); return false; }
    var submitted = Object.assign({}, settings, {enabled: enabled}), operation = beginSettingsChange('live'); if (!operation) return false;
    try {
      // Preserve all existing preferences; the backend remains the final authority.
      var body = {expected_revision: submitted.revision, enabled: enabled, learn_from_history: submitted.learn_from_history, reply_length: submitted.reply_length, tone: submitted.tone};
      var data = await request(API + '/suggestions/settings', {method: 'PUT', body: JSON.stringify(body)}, context);
      var saved = parseSettings(data); if (!saved || saved.enabled !== enabled) throw {code: 'response_uncertain'};
      return await endSettingsChange(operation, true);
    } catch (_) { return endSettingsChange(operation, false); }
  }
  async function refreshLiveControls(explicit) {
    var context = bindOwner(); if (!context || accountChange) return false;
    if (settingsPromise) return settingsPromise;
    liveRefreshNeeded = false;
    if (explicit) { accountNotice = ''; accountError = false; }
    var result = loadAuthority(true); renderLiveControls(); render(); await result;
    if (!current(context)) return false;
    accountBlocked = authorityUncertain || !settings; renderLiveControls(); render(); return !!settings && !authorityUncertain;
  }
  function syncLiveControls() {
    var context = bindOwner(), view = mount(), visible = liveVisible();
    if (!context || !view) { if (view) view.host.hidden = true; liveWasVisible = false; return; }
    renderLiveControls();
    if (visible && (!liveWasVisible || liveRefreshNeeded) && !accountChange && !settingsPromise) refreshLiveControls(false);
    liveWasVisible = visible;
  }
  function boot() {
    if (!registered && root.OB_CLIENT_CONTEXT) { root.OB_CLIENT_CONTEXT.register('human-reply-suggestions', {teardown: reset, changed: reset, credentialRotated: reset}); registered = true; }
    mount(); syncLiveControls();
    if (typeof root.addEventListener === 'function') root.addEventListener('focus', function () { if (liveVisible()) refreshLiveControls(true); });
    doc.addEventListener('visibilitychange', function () { if (!doc.hidden && liveVisible()) refreshLiveControls(true); });
  }
  root.OB_REPLY_ASSISTANT = Object.freeze({incoming: incoming, changed: changed, messageQueued: clearRoom, apply: apply, dismiss: dismiss, pause: pause, retry: retry, openSettings: openSettings, authorityChanged: authorityChanged, reset: reset, loadAuthority: loadAuthority, syncLiveControls: syncLiveControls, setAccountEnabled: setAccountEnabled, beginSettingsChange: beginSettingsChange, endSettingsChange: endSettingsChange, refreshLiveControls: refreshLiveControls});
  if (root.__OB_TEST_HOOKS__) root.__OB_TEST_HOOKS__.humanReplySuggestions = {rooms: rooms, generate: generate, render: render, parseSettings: parseSettings, state: function () { return {owner: owner, settings: settings, authority: authority, accountBusy: !!accountChange, accountBlocked: accountBlocked, accountNotice: accountNotice, controlsState: controlsState, pricing: pricing, pricingRequired: pricingRequired, authorityUncertain: authorityUncertain}; }};
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot, {once: true}); else boot();
})(window);
