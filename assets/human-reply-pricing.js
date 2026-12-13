/* Runtime Human Reply Assistant pricing. No price or authority is persisted in browser storage. */
(function (root) {
  'use strict';
  if (root.OB_REPLY_PRICING) return;
  var doc = root.document, API = '/api/ai/admin/reply-assistant/pricing';
  var owner = null, sequence = 0, saved = null, draft = '', dirty = false, busy = false, confirmed = false, mounted = null, registered = false;
  function parse(value) { return value && Number.isSafeInteger(value.revision) && value.revision > 0 && value.credits_per_bundle === 1 && Number.isSafeInteger(value.suggestions_per_bundle) && value.suggestions_per_bundle >= 1 && value.suggestions_per_bundle <= 1000 ? {revision: value.revision, credits_per_bundle: 1, suggestions_per_bundle: value.suggestions_per_bundle} : null; }
  function terms(value) { var p = parse(value); return p ? '1 AI credit for ' + p.suggestions_per_bundle + (p.suggestions_per_bundle === 1 ? ' suggestion' : ' suggestions') : 'Current AI credit pricing is available in AI Settings'; }
  function detail(value) { return parse(value) ? terms(value) + '. One credit is charged when a new bundle is first used; later suggestions use its remaining balance.' : 'Load the current AI credit price before enabling suggestions.'; }
  function receipt(value) { return value && parse(value.pricing) && (value.charged === 0 || value.charged === 1) ? (value.charged === 1 ? '1 AI credit charged · ' + value.pricing.suggestions_per_bundle + ' suggestion' + (value.pricing.suggestions_per_bundle === 1 ? '' : 's') + ' in this bundle' : 'Used a prepaid suggestion · no new AI credit charge') : 'Review before sending'; }
  function node(id) { return doc.getElementById(id); }
  function capture() { try { if (root.obSupportSessionActive && root.obSupportSessionActive() || root.obIsMiniSuiteRoute && root.obIsMiniSuiteRoute()) return null; var c = root.OB_CLIENT_CONTEXT && root.OB_CLIENT_CONTEXT.capture('admin-reply-pricing'); return c && c.role === 'admin' && c.token && c.principal && root.OB_CLIENT_CONTEXT.isCurrent(c, {exactCredential: true}) ? c : null; } catch (_) { return null; } }
  function same(a, b) { return !!a && !!b && a.role === b.role && a.principal === b.principal && a.token === b.token && a.identityGeneration === b.identityGeneration && a.credentialGeneration === b.credentialGeneration; }
  function current(context, run) { return sequence === run && same(context, owner) && same(context, capture()); }
  function status(copy, error) { var n = node('ob-admin-reply-price-status'); if (n) { n.textContent = copy; n.dataset.error = String(!!error); } }
  function number() { return /^\d+$/.test(draft) && Number(draft) >= 1 && Number(draft) <= 1000 ? Number(draft) : null; }
  function render() {
    if (!mounted || mounted !== node('ob-admin-reply-pricing')) return;
    mounted.hidden = !same(owner, capture());
    node('ob-admin-reply-price-count').value = draft;
    node('ob-admin-reply-price-count').disabled = busy || !confirmed;
    node('ob-admin-reply-price-save').disabled = busy || !confirmed || !dirty || number() === null;
    node('ob-admin-reply-price-reload').disabled = busy;
    mounted.setAttribute('aria-busy', String(busy));
    node('ob-admin-reply-price-current').textContent = saved ? 'Saved price: ' + terms(saved) + '.' : 'Saved price is unavailable.';
    var count = number(); node('ob-admin-reply-price-preview').textContent = count ? 'New bundle: 1 AI credit / ' + count + ' suggestion' + (count === 1 ? '' : 's') + ' · ' + Number((1 / count).toPrecision(4)) + ' credit per suggestion.' : 'Enter a whole number from 1 to 1,000.';
  }
  function reset() { sequence += 1; owner = null; saved = null; draft = ''; dirty = false; busy = false; confirmed = false; if (mounted) { mounted.hidden = true; status(''); render(); } }
  async function request(method, body, context, run) {
    if (!current(context, run)) throw {code: 'identity_changed'};
    var result = await root.fetch(String(root.OWNLYBIZ_API_URL || root._OB_BACKEND || '').replace(/\/+$/, '') + API, {method: method, cache: 'no-store', headers: {Authorization: 'Bearer ' + context.token, Accept: 'application/json', 'Content-Type': 'application/json'}, ...(body ? {body: JSON.stringify(body)} : {})});
    var data = await result.json(); if (!current(context, run)) throw {code: 'identity_changed'};
    if (!result.ok || !data || data.success !== true || !parse(data.pricing)) throw {code: data && data.code, status: result.status}; return parse(data.pricing);
  }
  async function load() {
    var context = capture(); if (!context) { reset(); return false; }
    if (!same(context, owner)) { reset(); owner = context; }
    if (busy) return false;
    var run = ++sequence; busy = true; status('Loading the saved price…'); render();
    try { saved = await request('GET', null, context, run); if (!current(context, run)) return false; confirmed = true; if (!dirty) draft = String(saved.suggestions_per_bundle); status(dirty ? 'Saved price reloaded. Your unsaved number is kept; review it before saving.' : 'Price changes apply to new bundles.'); return true; }
    catch (_) { if (current(context, run)) { confirmed = false; status('The saved price could not be confirmed. Reload before saving; your unsaved number is kept.', true); } return false; }
    finally { if (current(context, run)) { busy = false; render(); } }
  }
  async function save() {
    var count = number(), context = owner; if (busy || !confirmed || !dirty || count === null || !same(context, capture())) return false;
    var run = ++sequence, expected = saved.revision, accepted = null, success = false; busy = true; status('Saving the new bundle price…'); render();
    try { accepted = await request('PUT', {expected_revision: expected, credits_per_bundle: 1, suggestions_per_bundle: count}, context, run); } catch (_) { /* A lost acknowledgement needs readback, never an automatic resave. */ }
    if (!current(context, run)) return false;
    try {
      saved = await request('GET', null, context, run); if (!current(context, run)) return false; confirmed = true;
      success = !!accepted && accepted.revision === saved.revision && saved.suggestions_per_bundle === count;
      if (success) { dirty = false; draft = String(saved.suggestions_per_bundle); status('Saved. New bundles use ' + terms(saved) + '. Existing bundle balances keep their terms.'); }
      else { dirty = true; status('The change was not confirmed. The saved price is shown; your unsaved number is kept. Review and save again to retry.', true); }
    } catch (_) { if (current(context, run)) { confirmed = false; dirty = true; status('The save could not be confirmed. Reload the saved price before trying again. Your unsaved number is kept.', true); } }
    finally { if (current(context, run)) { busy = false; render(); } }
    return success;
  }
  function adminHtml() { return '<section id="ob-admin-reply-pricing" class="ob-reply-pricing-admin" aria-labelledby="ob-admin-reply-price-title" hidden><h4 id="ob-admin-reply-price-title">Suggestion pricing</h4><p id="ob-admin-reply-price-current">Loading the saved price…</p><div class="ob-reply-price-fields"><label for="ob-admin-reply-price-count">Suggestions per credit<input id="ob-admin-reply-price-count" type="number" min="1" max="1000" step="1" inputmode="numeric" disabled aria-describedby="ob-admin-reply-price-preview"></label><p id="ob-admin-reply-price-preview"></p></div><p class="ob-ai-route-note">One whole AI credit buys a bundle. Existing balances and receipts keep their original terms; suggestions bought with included credits expire with those credits. A higher rate requires the expert to confirm the new terms.</p><div class="ob-ai-actions"><button id="ob-admin-reply-price-save" class="ob-ai-btn primary" type="button" disabled>Save price</button><button id="ob-admin-reply-price-reload" class="ob-ai-btn secondary" type="button">Reload saved price</button></div><p id="ob-admin-reply-price-status" class="ob-ai-status" role="status" aria-live="polite"></p></section>'; }
  function mountAdmin() {
    var host = node('ob-admin-reply-pricing'), context = capture(); if (!host || !context) { if (host) host.hidden = true; if (!context) reset(); return false; }
    if (!same(context, owner)) { reset(); owner = context; }
    if (mounted !== host) { mounted = host; node('ob-admin-reply-price-count').addEventListener('input', function () { draft = node('ob-admin-reply-price-count').value; dirty = true; status('Unsaved price. Save price to apply it.'); render(); }); node('ob-admin-reply-price-save').addEventListener('click', save); node('ob-admin-reply-price-reload').addEventListener('click', load); }
    render(); if (!busy) load(); return true;
  }
  function boot() { if (!registered && root.OB_CLIENT_CONTEXT) { root.OB_CLIENT_CONTEXT.register('admin-reply-pricing', {teardown: reset, changed: reset, credentialRotated: reset}); registered = true; } }
  root.OB_REPLY_PRICING = Object.freeze({parse: parse, terms: terms, detail: detail, receipt: receipt, adminHtml: adminHtml, mountAdmin: mountAdmin, loadAdmin: load, saveAdmin: save, reset: reset});
  if (root.__OB_TEST_HOOKS__) root.__OB_TEST_HOOKS__.humanReplyPricing = {state: function () { return {saved: saved, draft: draft, dirty: dirty, busy: busy, confirmed: confirmed}; }};
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot, {once: true}); else boot();
})(window);
