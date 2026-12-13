/* Read-only staging calculator. No payment, country or pricing settings are changed. */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else api.boot(root);
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  var EXCLUDED = ['connect', 'payout', 'cross_border_payout'];
  var COUNTRIES = ('AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW').split(' ');
  function escape(value) { return String(value).replace(/[&<>"']/g, function (c) { return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function amount(value) {
    var match = String(value || '').trim().match(/^(\d+)(?:\.(\d{1,2}))?$/);
    if (!match) return null;
    var cents = Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0'));
    return Number.isSafeInteger(cents) && cents >= 50 && cents <= 1000000 ? cents : null;
  }
  function money(cents) { return '$' + (cents / 100).toFixed(2) + ' USD'; }
  function contextValid(data) {
    return !!(data && typeof data.version === 'string' && /^[a-zA-Z0-9._:-]{1,120}$/.test(data.version)
      && data.charging_enabled === false && data.processing_country === 'US' && data.currency === 'usd'
      && data.scope === 'us_processing_estimate' && Array.isArray(data.excluded_costs)
      && data.excluded_costs.length === EXCLUDED.length && EXCLUDED.every(function (key) { return data.excluded_costs.includes(key); }));
  }
  function configurationValid(data) {
    var policy = data && data.base_policy;
    return !!(contextValid(data) && data.status === 'preview' && data.features && data.features.international_fee_preview === true
      && policy && policy.currency === 'usd' && policy.processing_included === true && policy.quoted_scope === 'standard_us_domestic_card'
      && Number.isSafeInteger(policy.basis_points) && policy.basis_points >= 0 && policy.basis_points <= 10000
      && Number.isSafeInteger(policy.fixed_cents) && policy.fixed_cents >= 0 && policy.fixed_cents <= 100000
      && internationalValid(data.international_policy));
  }
  function internationalValid(policy) {
    return !!(policy && Number.isSafeInteger(policy.catalog_revision) && policy.catalog_revision >= 0
      && policy.version === 'ownly-international-fees-v1-r' + policy.catalog_revision
      && policy.currency === 'usd' && policy.processing_country === 'US'
      && ['international_card_basis_points','payment_conversion_basis_points'].every(function (key) {
        return Number.isSafeInteger(policy[key]) && policy[key] >= 0 && policy[key] <= 10000;
      }));
  }
  function sameFields(left, right, keys) { return !!(left && right && keys.every(function (key) { return left[key] === right[key]; })); }
  function quoteValid(data, input, version, basePolicy, internationalPolicy) {
    if (!contextValid(data) || data.version !== version || data.amount_cents !== input.amount_cents
      || data.card_country !== input.card_country || data.conversion_required !== input.conversion_required) return false;
    if (!internationalValid(internationalPolicy) || !sameFields(data.international_policy, internationalPolicy,
      ['version','catalog_revision','currency','processing_country','international_card_basis_points','payment_conversion_basis_points'])
      || !sameFields(data.base_policy, basePolicy, ['version','catalog_revision','basis_points','fixed_cents','currency','quoted_scope','processing_included'])) return false;
    var keys = ['base_fee_cents', 'international_card_fee_cents', 'conversion_fee_cents', 'total_fee_cents', 'expert_net_cents'];
    if (!keys.every(function (key) { return Number.isSafeInteger(data[key]) && data[key] >= 0 && data[key] <= data.amount_cents; })) return false;
    if (basePolicy) {
      var expectedBase = Math.min(input.amount_cents, Math.floor((input.amount_cents * basePolicy.basis_points + 5000) / 10000) + basePolicy.fixed_cents);
      if (data.base_fee_cents !== expectedBase) return false;
    }
    var expectedInternational = input.card_country === 'US' ? 0 : Math.floor((input.amount_cents * internationalPolicy.international_card_basis_points + 5000) / 10000);
    var expectedConversion = input.conversion_required ? Math.floor((input.amount_cents * internationalPolicy.payment_conversion_basis_points + 5000) / 10000) : 0;
    if (data.international_card_fee_cents !== expectedInternational || data.conversion_fee_cents !== expectedConversion) return false;
    return data.base_fee_cents + data.international_card_fee_cents + data.conversion_fee_cents === data.total_fee_cents
      && data.total_fee_cents + data.expert_net_cents === data.amount_cents
      && (input.card_country !== 'US' || data.international_card_fee_cents === 0)
      && (input.conversion_required || data.conversion_fee_cents === 0);
  }
  function apiBase(root) {
    if (root.OWNLYBIZ_IS_STAGING !== true) return '';
    try {
      var url = new URL(String(root.OWNLYBIZ_API_URL || root._OB_BACKEND || ''));
      var local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
      if (url.username || url.password || url.search || url.hash || url.pathname !== '/') return '';
      if (local ? !['http:', 'https:'].includes(url.protocol)
        : url.protocol !== 'https:' || url.port || url.origin !== 'https://ownlybiz-backend-production.up.railway.app') return '';
      return url.origin;
    } catch (_) { return ''; }
  }
  function boot(root) {
    if (!apiBase(root)) return;
    var doc = root.document, state = { generation: 0, loading: false, config: null, quoteSequence: 0, busy: false };
    var requests = new Set();
    var quoteController = null;
    function host() { return doc.getElementById('ob-international-payment-fees'); }
    function field(key) { return host() && host().querySelector('[data-international-fee="' + key + '"]'); }
    function capture() {
      try {
        if (!apiBase(root) || root._adminViewingExpertId || root.__OB_EXPERT_DELIVERY__
          || root.obSupportSessionActive && root.obSupportSessionActive()
          || !/^\/dash\/[^/]+\/payments\/?$/.test(root.location.pathname)) return null;
        var panel = doc.getElementById('db-panel-payments');
        if (!panel || !panel.classList.contains('active') || panel.classList.contains('show-pricing')) return null;
        var client = root.OB_CLIENT_CONTEXT;
        if (!client || typeof client.capture !== 'function' || typeof client.isCurrent !== 'function') return null;
        var operation = client.capture('international-payment-fee-preview');
        return operation && operation.token && operation.principal && operation.role === 'expert'
          && client.isCurrent(operation, { exactCredential: true }) ? operation : null;
      } catch (_) { return null; }
    }
    function current(operation, generation) {
      try {
        var now = capture();
        return !!(now && operation && state.generation === generation && now.principal === operation.principal
          && root.OB_CLIENT_CONTEXT.isCurrent(operation, { exactCredential: true }));
      } catch (_) { return false; }
    }
    function scrub() {
      state.generation++; state.quoteSequence++; state.config = null; state.loading = false; state.busy = false;
      requests.forEach(function (controller) { controller.abort(); }); requests.clear(); quoteController = null;
      var node = host(); if (node) { node.hidden = true; node.replaceChildren(); }
    }
    async function request(method, operation, body, controller) {
      requests.add(controller);
      var timer = root.setTimeout(function () { controller.abort(); }, 10000);
      try {
        var response = await root.fetch(apiBase(root) + '/api/experts/payments/international-preview', {
          method: method, cache: 'no-store', credentials: 'omit', redirect: 'error', signal: controller.signal,
          headers: Object.assign({ Authorization: 'Bearer ' + operation.token }, body ? { 'Content-Type': 'application/json' } : {}),
          ...(body ? { body: JSON.stringify(body) } : {})
        });
        if (!response.ok) throw new Error('Preview is unavailable.');
        return await response.json();
      } finally { root.clearTimeout(timer); requests.delete(controller); }
    }
    function message(text, error) {
      var node = field('status'); if (node) { node.textContent = text; node.setAttribute('role', error ? 'alert' : 'status'); }
    }
    function cancelQuote() {
      state.quoteSequence++; state.busy = false;
      if (quoteController) quoteController.abort(); quoteController = null;
      var results = field('results'); if (results) { results.hidden = true; results.replaceChildren(); }
      var button = field('submit'); if (button) { button.disabled = false; if (button.textContent !== 'Calculate estimate') button.textContent = 'Calculate estimate'; }
      message('Calculate again after changing the example.', false);
    }
    function render() {
      var node = host(), policy = state.config.base_policy, names;
      try { names = new Intl.DisplayNames(['en'], { type: 'region' }); } catch (_) {}
      var countries = COUNTRIES.map(function (code) { return { code: code, label: names ? names.of(code) : code }; }).sort(function (a, b) { return a.label.localeCompare(b.label); });
      node.innerHTML = '<div class="ob-ifp-heading"><h3>Legacy inclusive payment estimate</h3><span>Staging preview only</span></div>'
        + '<p class="ob-ifp-warning">This legacy calculator is not a quote for US or international direct payments. It cannot estimate Stripe’s actual charges. It does not enable countries, charge anyone, change your fees or show a final bank payout.</p>'
        + '<p>Legacy US-processing example. Inclusive base: <strong data-international-fee="base"></strong>, including ordinary processing and Ownlybiz payment services only under that legacy model.</p>'
        + '<p>Published staging adjustments: <strong data-international-fee="adjustments"></strong>. The fixed base charge is included once.</p>'
        + '<form data-international-fee="form"><div class="ob-ifp-fields"><div><label for="ob-ifp-amount">Example client payment (USD)</label><input id="ob-ifp-amount" data-international-fee="amount" type="text" inputmode="decimal" autocomplete="off" value="100.00" aria-describedby="ob-ifp-amount-help" required></div>'
        + '<div><label for="ob-ifp-country">Card issuing country</label><select id="ob-ifp-country" data-international-fee="country" aria-describedby="ob-ifp-country-help">'
        + countries.map(function (country) { return '<option value="' + country.code + '"' + (country.code === 'US' ? ' selected' : '') + '>' + escape(country.label) + '</option>'; }).join('') + '</select></div></div>'
        + '<p id="ob-ifp-amount-help" class="ob-ifp-help">Enter $0.50–$10,000.00. This is an example amount, not a payment request.</p>'
        + '<p id="ob-ifp-country-help" class="ob-ifp-help">Where the client’s card was issued—not the expert’s business country. Countries here are examples, not an eligibility list.</p>'
        + '<div class="ob-ifp-check"><input id="ob-ifp-conversion" data-international-fee="conversion" type="checkbox" aria-describedby="ob-ifp-conversion-help"><label for="ob-ifp-conversion">Include a currency-conversion cost assumption</label></div>'
        + '<p id="ob-ifp-conversion-help" class="ob-ifp-help">This toggle models an additional processing cost. It does not choose a currency or perform an exchange.</p>'
        + '<button data-international-fee="submit" class="ob-ifp-submit" type="submit">Calculate estimate</button></form>'
        + '<p data-international-fee="status" role="status" aria-live="polite"></p><div data-international-fee="results" hidden></div>'
        + '<p class="ob-ifp-exclusions"><strong>Not included:</strong> Connect fees, bank-payout fees and cross-border payout costs. These can reduce the amount eventually received. Actual provider charges and country eligibility still require verification.</p>';
      field('base').textContent = (policy.basis_points / 100).toFixed(2) + '%' + (policy.fixed_cents > 0 ? ' + ' + money(policy.fixed_cents) : '');
      var international = state.config.international_policy;
      field('adjustments').textContent = (international.international_card_basis_points / 100).toFixed(2) + '% international card; '
        + (international.payment_conversion_basis_points / 100).toFixed(2) + '% payment FX (' + international.version + ')';
      field('form').addEventListener('submit', calculate);
      field('form').addEventListener('input', cancelQuote);
      field('form').addEventListener('change', cancelQuote);
      node.hidden = false;
    }
    async function calculate(event) {
      event.preventDefault();
      var operation = capture();
      if (!operation || !state.config || state.busy) return;
      var input = { amount_cents: amount(field('amount').value), card_country: field('country').value, conversion_required: field('conversion').checked };
      if (input.amount_cents === null || !COUNTRIES.includes(input.card_country)) { message('Enter an amount from $0.50 to $10,000.00 and choose a card issuing country.', true); return; }
      var generation = state.generation, sequence = ++state.quoteSequence, version = state.config.version;
      var controller = new root.AbortController(); quoteController = controller; state.busy = true;
      field('results').hidden = true; field('results').replaceChildren(); field('submit').disabled = true; field('submit').textContent = 'Calculating…';
      message('Calculating a read-only estimate…', false);
      try {
        var data = await request('POST', operation, input, controller);
        if (!current(operation, generation) || sequence !== state.quoteSequence) return;
        if (!quoteValid(data, input, version, state.config.base_policy, state.config.international_policy)) throw new Error('The estimate could not be verified.');
        var rows = [['Example client payment', data.amount_cents], ['Legacy US inclusive base fee', data.base_fee_cents], ['International-card adjustment', data.international_card_fee_cents], ['Currency-conversion assumption', data.conversion_fee_cents], ['Estimated legacy fee (listed components only)', data.total_fee_cents], ['Estimated expert amount before excluded costs', data.expert_net_cents]];
        field('results').innerHTML = '<dl>' + rows.map(function (row) { return '<div><dt>' + row[0] + '</dt><dd>' + money(row[1]) + '</dd></div>'; }).join('') + '</dl>';
        field('results').hidden = false; message('Estimate only. Your payment configuration and actual fees have not changed.', false);
      } catch (_) {
        if (current(operation, generation) && sequence === state.quoteSequence) message('We could not verify this estimate. Try again, or reload this page if staging pricing changed. No payment or settings were changed.', true);
      } finally {
        if (current(operation, generation) && sequence === state.quoteSequence) { state.busy = false; quoteController = null; field('submit').disabled = false; field('submit').textContent = 'Calculate estimate'; }
      }
    }
    async function activate() {
      var operation = capture();
      if (!operation) { scrub(); return; }
      if (!host() || state.loading || state.config) return;
      state.loading = true;
      var generation = state.generation;
      try {
        var data = await request('GET', operation, null, new root.AbortController());
        if (!current(operation, generation)) return;
        if (!configurationValid(data)) return;
        state.config = data; render();
      } catch (_) { /* An unadvertised or unavailable preview must leave the existing screen unchanged. */ }
      finally { if (state.generation === generation) state.loading = false; }
    }
    function start() {
      if (!host()) return;
      root.addEventListener('ownlybiz:dashboard-panel-changed', activate);
      root.addEventListener('popstate', activate);
      var context = root.OB_CLIENT_CONTEXT;
      if (context && typeof context.register === 'function') context.register('international-payment-fee-preview', {
        teardown: scrub, changed: function () { scrub(); return activate(); }, credentialRotated: function () { scrub(); return activate(); }
      });
      activate();
    }
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start, { once: true }); else start();
  }
  return { amount: amount, configurationValid: configurationValid, quoteValid: quoteValid, apiBase: apiBase, boot: boot };
});
