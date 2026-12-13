(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.OBMarketplaceBetaInterest = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const slug = 'expert-marketplace-private-beta';
  const path = '/blog/' + slug;
  const receiptKey = 'ob_marketplace_beta_request_received_v1';
  const success = 'Request received. The Ownlybiz team will review it and may email you about the beta.';
  const subject = 'Ownlybiz Marketplace private beta access request';
  let pending = null;
  let received = false;

  function render() {
    return `<section id="marketplace-beta-interest" class="ob-blog-next-step" aria-labelledby="marketplace-beta-title">
      <h2 id="marketplace-beta-title">Request Marketplace beta access</h2>
      <p>Tell us who you’d like to bring together. The Ownlybiz team reviews each request before inviting a practice to join.</p>
      <form id="marketplace-beta-interest-form" method="post" aria-labelledby="marketplace-beta-title">
        <fieldset disabled><legend class="ob-beta-legend">Your beta request</legend>
          <label>Your name<input name="name" autocomplete="name" maxlength="100" required></label>
          <label>Email address<input name="email" type="email" autocomplete="email" maxlength="254" required></label>
          <label>What kind of experts would you bring together? (optional)<textarea name="practice" maxlength="1000" rows="3"></textarea></label>
          <p class="ob-beta-note">By sending this request, you agree that Ownlybiz may email you about the Marketplace beta. <a href="/privacy">Privacy policy</a></p>
          <button type="submit" class="ob-blog-read">Request beta access</button>
        </fieldset>
        <p data-beta-status role="status" aria-live="polite" aria-atomic="true"></p>
      </form>
      <p data-beta-fallback>You can also use the <a href="/contact">Ownlybiz contact form</a>. Mention “Marketplace private beta” in your message.</p>
    </section>`;
  }

  async function send(apiBase, payload) {
    try {
      const response = await fetch(apiBase.replace(/\/+$/, '') + '/api/marketing/contact', {
        method: 'POST', credentials: 'omit', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(payload)
      });
      if (!response.ok || (await response.json()).success !== true) return false;
      received = true;
      try { sessionStorage.setItem(receiptKey, '1'); } catch (_) {}
      return true;
    } catch (_) { return false; }
  }

  function mount(root, apiBase) {
    const form = root.querySelector('#marketplace-beta-interest-form');
    if (!form) return;
    const fields = form.querySelector('fieldset');
    const status = form.querySelector('[data-beta-status]');
    let active = true;
    try { received = received || sessionStorage.getItem(receiptKey) === '1'; } catch (_) {}
    function display() {
      if (!active) return;
      fields.disabled = received || !!pending;
      fields.hidden = received;
      form.setAttribute('aria-busy', String(!!pending));
      if (received) form.reset();
      status.textContent = received ? success : pending ? 'Sending your request…' : '';
    }
    async function follow(request) {
      const ok = await request;
      if (!active) return;
      display();
      if (!ok) status.textContent = 'We couldn’t confirm your request. Please try again or use the contact form linked below.';
    }
    function submit(event) {
      event.preventDefault();
      if (pending || received) return;
      const {name, email, practice} = form.elements;
      name.value = name.value.trim();
      email.value = email.value.trim();
      if (!form.reportValidity()) return;
      const description = practice.value.trim();
      const message = ['Please consider my practice for the Ownlybiz Marketplace private beta.',
        'Ownlybiz may email me about this beta request.', 'Article: ' + path];
      if (description) message.push('Experts I would bring together: ' + description);
      pending = send(apiBase, {name: name.value, email: email.value, subject, message: message.join('\n')})
        .finally(() => { pending = null; });
      display();
      follow(pending);
    }
    display();
    if (pending) follow(pending);
    form.addEventListener('submit', submit);
    return () => { active = false; form.removeEventListener('submit', submit); };
  }
  return {slug, path, render, mount};
});
