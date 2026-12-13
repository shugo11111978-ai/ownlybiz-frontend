(function (root) {
  'use strict';
  if (root.OB_HUMAN_REPLY_SETTINGS) return;
  var pricing = null, pricingRequired = false, balance = null;
  var doc = root.document, API = '/api/ai/reply-assistant', owner = null, sequence = 0, settings = null, controls = null, loading = false, saving = false, dirty = false, registered = false;
  function node(id) { return doc.getElementById(id); }
  function text(value) { return value == null ? '' : String(value); }
  function capture() {
    try {
      if ((root.obSupportSessionActive && root.obSupportSessionActive()) || (root.obIsMiniSuiteRoute && root.obIsMiniSuiteRoute())) return null;
      var value = root.OB_CLIENT_CONTEXT && root.OB_CLIENT_CONTEXT.capture('human-reply-settings');
      return value && value.role === 'expert' && value.token && root.OB_CLIENT_CONTEXT.isCurrent(value, {exactCredential: true}) ? value : null;
    } catch (_) { return null; }
  }
  function same(left, right) { return !!left && !!right && left.principal === right.principal && left.token === right.token && left.identityGeneration === right.identityGeneration && left.credentialGeneration === right.credentialGeneration; }
  function current(context, run) { return sequence === run && same(context, owner) && same(context, capture()) && visible(); }
  function visible() { var panel = node('sblock-ai'), human = node('ob-expert-ai-human-tab'); return !!(panel && panel.style.display !== 'none' && !panel.hidden && human && !human.hidden); }
  function status(copy, tone) { var value = node('ob-ra-suggestions-status'); if (value) { value.textContent = copy; value.dataset.tone = tone || ''; } }
  function values() { return {enabled: !!node('ob-ra-auto-suggestions').checked, learn_from_history: !!node('ob-ra-style-history').checked, reply_length: node('ob-ra-reply-length').value, tone: node('ob-ra-reply-tone').value}; }
  function project(value) { node('ob-ra-auto-suggestions').checked = value.enabled; node('ob-ra-style-history').checked = value.learn_from_history; node('ob-ra-reply-length').value = value.reply_length; node('ob-ra-reply-tone').value = value.tone; }
  function availability() {
    ['ob-ra-auto-suggestions', 'ob-ra-style-history', 'ob-ra-reply-length', 'ob-ra-reply-tone'].forEach(function (id) { var value = node(id); if (value) value.disabled = loading || saving || !settings || !controls || !pricing; });
    var save = node('ob-ra-suggestions-save'); if (save) save.disabled = loading || saving || !settings || !controls || !pricing || !dirty || !!(values().enabled && needsAcceptance() && !node('ob-ra-accept-price').checked);
    var accept = node('ob-ra-accept-price'); if (accept) accept.disabled = loading || saving || !pricing;
    pricingView();
    var reload = node('ob-ra-suggestions-reload'); if (reload) reload.disabled = loading || saving;
  }
  function reset() { sequence += 1; owner = null; settings = null; controls = null; pricing = null; pricingRequired = false; balance = null; loading = false; saving = false; dirty = false; if (node('ob-ra-auto-suggestions')) { project({enabled: false, learn_from_history: false, reply_length: 'balanced', tone: 'match_expert'}); status(''); if (node('ob-ra-accept-price')) node('ob-ra-accept-price').checked = false; node('ob-ra-style-preview').textContent = ''; node('ob-ra-style-consent-version').textContent = 'the current knowledge-consent document'; node('ob-ra-suggestions-credits').textContent = ''; availability(); } }
  async function request(path, options, context, run) {
    if (!current(context, run)) throw {code: 'identity_changed'};
    var response = await root.fetch(text(root.OWNLYBIZ_API_URL || root._OB_BACKEND).replace(/\/+$/, '') + path, Object.assign({method: 'GET', cache: 'no-store'}, options || {}, {headers: {Authorization: 'Bearer ' + context.token, Accept: 'application/json', 'Content-Type': 'application/json'}}));
    var data = await response.json(); if (!current(context, run)) throw {code: 'identity_changed'};
    if (!response.ok || !data || data.success !== true) throw {status: response.status, code: data && data.code}; return data;
  }
  function parse(data) { var value = data && data.settings; return value && Number.isSafeInteger(value.revision) && value.revision > 0 && typeof value.enabled === 'boolean' && typeof value.learn_from_history === 'boolean' && ['short', 'balanced'].indexOf(value.reply_length) >= 0 && ['match_expert', 'warm', 'direct'].indexOf(value.tone) >= 0 ? value : null; }
  function parseControls(data) { var value = data && data.controls; return value && Number.isSafeInteger(value.revision) && value.revision > 0 && typeof value.reply_assistant_enabled === 'boolean' && typeof value.training_consent === 'boolean' && typeof value.current_training_consent_version === 'string' && value.current_training_consent_version ? value : null; }
  function needsAcceptance() { return !!(settings && !settings.enabled && !(balance && Number.isSafeInteger(balance.available_suggestions) && balance.available_suggestions > 0)); }
  function pricingView() {
    var price = node('ob-ra-suggestions-price'), summary = node('ob-ra-suggestions-balance'), details = node('ob-ra-suggestions-balance-details'), confirmation = node('ob-ra-price-confirmation');
    if (!price || !confirmation) return;
    price.textContent = pricing && root.OB_REPLY_PRICING ? root.OB_REPLY_PRICING.terms(pricing) + ' · charged when a new bundle starts.' : 'Price unavailable. Refresh before turning on suggestions.';
    confirmation.hidden = !pricing || !(pricingRequired || settings && !settings.enabled && values().enabled);
    node('ob-ra-price-confirmation-copy').textContent = pricing && root.OB_REPLY_PRICING ? 'I accept ' + root.OB_REPLY_PRICING.terms(pricing) + ' for new bundles. My prepaid suggestions keep their original price.' : '';
    if (!summary) return;
    summary.textContent = '';
    if (details) details.textContent = '';
    if (balance && ['available_suggestions', 'reserved_suggestions', 'included_suggestions', 'purchased_suggestions'].every(function (key) { return Number.isSafeInteger(balance[key]) && balance[key] >= 0; })) {
      summary.textContent = balance.available_suggestions + ' prepaid suggestion' + (balance.available_suggestions === 1 ? '' : 's') + ' available' + (balance.reserved_suggestions ? ' · ' + balance.reserved_suggestions + ' preparing' : '') + '.';
      if (pricingRequired) summary.textContent += balance.available_suggestions ? ' These keep their price. Accept the new price for your next bundle.' : ' Accept the new price before your next bundle.';
      var breakdown = balance.included_suggestions + ' from included credits; ' + balance.purchased_suggestions + ' from purchased credits.';
      if (balance.next_expiry_at) { var expiry = new Date(balance.next_expiry_at * 1000); if (!isNaN(expiry.getTime())) breakdown += ' Next included-credit expiry: ' + expiry.toLocaleString() + '.'; }
      if (balance.included_suggestions) breakdown += ' Unused suggestions keep the expiry of the credits that bought them.';
      if (details) details.textContent = breakdown; else summary.textContent += ' ' + breakdown;
    }
  }
  function stylePreview(data) {
    var target = node('ob-ra-style-preview'); if (!target) return;
    target.textContent = '';
    if (!data || data.basis !== 'previous_human_replies' || typeof data.enabled !== 'boolean' || typeof data.available !== 'boolean' || !Number.isSafeInteger(data.sample_count) || !Number.isSafeInteger(data.session_count)) { target.textContent = 'Saved style information is temporarily unavailable.'; return; }
    if (!data.enabled) { target.textContent = 'Style matching is off.'; return; }
    if (!data.available) { target.textContent = 'Your style will develop as you complete more chats.'; return; }
    var summary = Array.isArray(data.summary) ? data.summary.filter(function (value) { return typeof value === 'string' && value.length <= 300; }).slice(0, 6) : [];
    target.textContent = 'Based on ' + data.sample_count + ' of your replies in ' + data.session_count + ' completed chats.' + (summary.length ? ' ' + summary.join(' ') : '');
  }
  async function load(force, preserve) {
    if (!visible()) return false;
    var context = capture(); if (!context) { reset(); return false; }
    if (!same(context, owner)) { reset(); owner = context; }
    if ((loading || settings) && !force) return true;
    var draft = preserve && dirty ? values() : null, run = ++sequence; loading = true; status('Loading settings…'); availability();
    try {
      var results = await Promise.all([request(API + '/suggestions/settings', {}, context, run), request(API + '/controls', {}, context, run)]);
      if (!current(context, run)) return false;
      var next = parse(results[0]), nativeControls = parseControls(results[1]), nextPrice = root.OB_REPLY_PRICING && root.OB_REPLY_PRICING.parse(results[0].pricing); if (!next || !nativeControls || !nextPrice || typeof results[0].pricing_confirmation_required !== 'boolean') throw {code: 'invalid_response'};
      settings = next; controls = nativeControls; pricing = nextPrice; pricingRequired = results[0].pricing_confirmation_required; balance = results[0].bundle_balance; project(draft || settings); dirty = !!draft; node('ob-ra-accept-price').checked = false;
      node('ob-ra-style-consent-version').textContent = controls.current_training_consent_version;
      var active = results[0].effective === true || results[0].effective && results[0].effective.enabled === true;
      status(draft ? 'Your unsaved choices are kept. Review and save when ready.' : settings.enabled ? (active ? 'On. You choose what to send.' : 'On, but suggestions are currently unavailable. Check your access and AI credits.') : 'Suggestions are off.', draft ? 'warn' : '');
      request(API + '/history-style', {}, context, run).then(function (data) { if (current(context, run)) stylePreview(data); }).catch(function () { if (current(context, run)) stylePreview(null); });
      loadCredits(context, run); return true;
    } catch (error) { if (current(context, run)) { settings = null; controls = null; status('Settings could not be loaded. Refresh to try again.', 'error'); } return false; }
    finally { if (current(context, run)) { loading = false; availability(); } }
  }
  function loadCredits(context, run) {
    request('/api/ai/website-editor/status', {}, context, run).then(function (data) {
      if (!current(context, run)) return;
      var credits = data.credits || data.credit_status && data.credit_status.credits, available = credits && credits.available;
      node('ob-ra-suggestions-credits').textContent = typeof available === 'number' && Number.isFinite(available) && available >= 0 ? available + ' AI credits available. Applying or sending a suggestion uses no extra AI credit.' : 'Applying or sending a suggestion uses no extra AI credit.';
      if (typeof root.obAiSetWebsiteStatus === 'function') root.obAiSetWebsiteStatus(data);
      var packs = node('ob-ra-suggestions-packs'); if (packs && typeof root.obAiCreditPacksHtml === 'function') packs.innerHTML = root.obAiCreditPacksHtml(data);
    }).catch(function () { if (current(context, run)) node('ob-ra-suggestions-credits').textContent = 'Credit balance unavailable. Refresh to try again. There are no automatic overage charges.'; });
  }
  async function save() {
    if (saving || loading || !settings || !controls || !pricing || !dirty) return false;
    var context = owner, run = sequence, submitted = values(), revision = settings.revision;
    if (!current(context, run)) return false;
    var acceptPrice = node('ob-ra-accept-price').checked === true;
    if (submitted.enabled && needsAcceptance() && !acceptPrice) { status('Accept the price above to turn on suggestions.', 'warn'); return false; }
    var acceptedRevision = acceptPrice ? pricing.revision : null;
    var change = root.OB_REPLY_ASSISTANT && typeof root.OB_REPLY_ASSISTANT.beginSettingsChange === 'function' ? root.OB_REPLY_ASSISTANT.beginSettingsChange('settings') : null, confirmed = false;
    if (root.OB_REPLY_ASSISTANT && typeof root.OB_REPLY_ASSISTANT.beginSettingsChange === 'function' && !change) { status('Another change is saving. Please wait, then try again.', 'warn'); return false; }
    saving = true; status('Saving…'); availability();
    try {
      // Save explicit history consent even when automatic suggestions remain off.
      // Base draft authority is granted only when enabling paid automatic work.
      var needsHistoryConsent = submitted.learn_from_history && (submitted.enabled || !settings.learn_from_history);
      if (submitted.enabled || needsHistoryConsent) {
        var nativeBody = {expected_revision: controls.revision}, changed = false;
        if (submitted.enabled && !controls.reply_assistant_enabled) { nativeBody.reply_assistant_enabled = true; changed = true; }
        if (needsHistoryConsent && !(controls.training_consent && controls.training_consent_version === controls.current_training_consent_version)) { nativeBody.training_consent = true; nativeBody.training_consent_version = controls.current_training_consent_version; changed = true; }
        if (changed) { var nativeResult = await request(API + '/controls', {method: 'PUT', body: JSON.stringify(nativeBody)}, context, run); var accepted = parseControls(nativeResult); if (!accepted) throw {code: 'invalid_response'}; controls = accepted; }
      }
      var settingsBody = Object.assign({expected_revision: revision}, submitted);
      if (acceptedRevision !== null) settingsBody.accepted_pricing_revision = acceptedRevision;
      var result = await request(API + '/suggestions/settings', {method: 'PUT', body: JSON.stringify(settingsBody)}, context, run);
      var parsed = parse(result); if (!parsed) throw {code: 'invalid_response'}; if (!current(context, run)) return false;
      settings = parsed; project(settings); dirty = false; saving = false; confirmed = true;
      if (root.OB_REPLY_ASSISTANT) root.OB_REPLY_ASSISTANT.authorityChanged();
      if (typeof root.obReplyKnowledgeLoad === 'function') root.obReplyKnowledgeLoad();
      var reloaded = await load(true, false); if (!reloaded) return false;
      if (current(context, sequence)) status(settings && settings.enabled ? (pricingRequired ? 'Saved. Accept the new price when you need another bundle.' : 'Saved. Suggestions are on. You choose what to send.') : 'Saved. Suggestions are off.', 'ok'); return true;
    } catch (_) {
      if (!current(context, run)) return false;
      saving = false; dirty = true;
      if (root.OB_REPLY_ASSISTANT) root.OB_REPLY_ASSISTANT.authorityChanged();
      await load(true, true);
      if (same(context, owner) && visible()) status('Save not confirmed. Your choices are kept. Review the refreshed settings and try again.', 'warn'); return false;
    } finally { if (change && root.OB_REPLY_ASSISTANT && typeof root.OB_REPLY_ASSISTANT.endSettingsChange === 'function') await root.OB_REPLY_ASSISTANT.endSettingsChange(change, confirmed); if (same(context, owner)) { saving = false; availability(); } }
  }
  function boot() {
    if (!node('ob-ra-auto-suggestions')) return;
    ['ob-ra-auto-suggestions', 'ob-ra-style-history', 'ob-ra-reply-length', 'ob-ra-reply-tone', 'ob-ra-accept-price'].forEach(function (id) { node(id).addEventListener('change', function () { dirty = true; status('You have unsaved changes.', 'warn'); availability(); }); });
    node('ob-ra-suggestions-save').addEventListener('click', save); node('ob-ra-suggestions-reload').addEventListener('click', function () { load(true, true); });
    if (root.MutationObserver) { var observer = new root.MutationObserver(function () { if (visible()) load(false, false); else reset(); }); ['sblock-ai', 'ob-expert-ai-human-tab'].forEach(function (id) { if (node(id)) observer.observe(node(id), {attributes: true, attributeFilter: ['hidden', 'style']}); }); }
    if (!registered && root.OB_CLIENT_CONTEXT) { root.OB_CLIENT_CONTEXT.register('human-reply-settings', {teardown: reset, changed: reset, credentialRotated: function () { reset(); if (visible()) load(true); }}); registered = true; }
    load(false, false);
  }
  root.OB_HUMAN_REPLY_SETTINGS = Object.freeze({load: load, save: save, reset: reset, refreshFromLive: function () { if (visible()) return load(true, true); reset(); return Promise.resolve(false); }});
  if (root.__OB_TEST_HOOKS__) root.__OB_TEST_HOOKS__.humanReplySettings = {parse: parse, parseControls: parseControls, stylePreview: stylePreview, state: function () { return {settings: settings, controls: controls, pricing: pricing, pricingRequired: pricingRequired, dirty: dirty, saving: saving}; }};
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot, {once: true}); else boot();
})(window);
