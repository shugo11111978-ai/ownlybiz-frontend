(function () {
  'use strict';
  if (document.documentElement.getAttribute('data-ob-home-public') !== '1') return;
  var offer = window.__OB_PUBLIC_OFFER__, ui = window.OB_SUBSCRIPTION_OFFER;
  var form = document.getElementById('ob-home-trial-form');
  // The existing signup page consumes this same one-use session entry. Email
  // never enters a URL or an analytics payload; marketing opt-in stays separate.
  form.addEventListener('submit', function (event) {
    event.preventDefault();
    if (!available) return;
    var input = document.getElementById('ob-home-trial-email');
    if (!input.reportValidity()) return;
    var entry = {email:input.value.trim(), marketing:document.getElementById('ob-home-marketing').checked};
    try { sessionStorage.setItem('ob_signup_entry_v1', JSON.stringify(entry)); } catch (_) {}
    var target = new URL('/signup', location.origin), current = new URL(location.href);
    ['utm_source','utm_medium','utm_campaign'].forEach(function (key) {
      var values = current.searchParams.getAll(key);
      if (values.length !== 1) return;
      var value = key === 'utm_source' && /^chatgpt\.com$/i.test(values[0]) ? 'chatgpt' : values[0];
      if (/^[a-z0-9][a-z0-9_:-]{0,79}$/i.test(value)) target.searchParams.set(key, value.toLowerCase());
    });
    location.assign(target.pathname + target.search);
  });
  var applying = offer && offer.signup_requires_approval === true;
  var available = !!ui && ui.valid(offer) && !ui.unavailable(offer) && offer.signup_available === true;
  form.querySelector('button').textContent = applying ? 'Apply to join' : 'Start Free Trial';
  form.querySelector('button').disabled = !available;
  var note = form.querySelector('.ob-home-trial-note');
  note.textContent = !available ? 'Current signup availability could not be confirmed. Review the pricing page before continuing.' : applying ? 'Apply first. After approval, choose and activate your plan. No card needed to apply.' : ui.trialDescription(offer) + ' Payment fees apply.';
  var nav = document.querySelector('#mkt-nav-actions .btn');
  if (nav) { nav.textContent = available ? (applying ? 'Apply to join' : 'Start Free Trial') : 'Review current plans'; if (!available) nav.href = '/pricing'; }
  // Uses the same confirmed public offer and rendering module as server HTML.
  // No account, billing, signup or payment request is made on this document.
  window.obSetPublicOfferInterval = function (interval) {
    if (!ui) return;
    document.getElementById('ob-marketing-home-offer').innerHTML = '<div class="section-inner">' + ui.render(offer, 'home', interval === 'annual' ? 'annual' : 'monthly') + '</div>';
    document.dispatchEvent(new Event('ob:marketing-links-ready'));
  };
  var cookies = document.querySelector('[data-ob-cookie-preferences]');
  cookies.addEventListener('click', function (event) {
    if (typeof window.obOpenConsentManager === 'function') { event.preventDefault(); window.obOpenConsentManager(); }
  });
})();
