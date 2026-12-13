(function () {
  'use strict';
  if (document.documentElement.getAttribute('data-ob-marketing-public') !== '1') return;

  var pricing = document.getElementById('mkt-page-pricing');
  if (pricing) {
    // Use the same authoritative offer and renderer as this document's server
    // response. Interval changes never fetch account, billing or checkout data.
    window.obSetPublicOfferInterval = function (interval) {
      var ui = window.OB_SUBSCRIPTION_OFFER;
      if (!ui) return;
      pricing.innerHTML = ui.render(window.__OB_PUBLIC_OFFER__, 'pricing', interval === 'annual' ? 'annual' : 'monthly');
      document.dispatchEvent(new Event('ob:marketing-links-ready'));
    };
  }

  var button = document.getElementById('mkt-contact-btn');
  if (button) window.OBSupportSubmission.mountDisclosure(document.getElementById('mkt-support-ai-disclosure'));
  if (button) button.addEventListener('click', function () {
    if (button.disabled) return;
    var statusNode = document.getElementById('mkt-contact-status');
    function value(id) { var node = document.getElementById(id); return node ? node.value.trim() : ''; }
    function status(message, ok) {
      statusNode.textContent = message;
      statusNode.style.display = 'block';
      statusNode.style.color = ok ? '#166534' : '#b91c1c';
      button.disabled = false;
      button.textContent = 'Send Message →';
    }
    var payload = {name:value('mkt-contact-name'), email:value('mkt-contact-email'), subject:value('mkt-contact-subject'), message:value('mkt-contact-message')};
    Object.assign(payload,window.OBSupportSubmission.preference(document.getElementById('mkt-support-ai-disclosure')));
    if (!payload.name || !payload.email || !payload.message) return status('Please add your name, email, and message.', false);
    button.disabled = true;
    button.textContent = 'Sending...';
    var api = String(window.OWNLYBIZ_API_URL).replace(/\/+$/, '');
    return window.OBSupportSubmission.send('contact', payload, function (headers) {
      return fetch(api + '/api/marketing/contact', {method:'POST', headers:Object.assign({'Content-Type':'application/json'}, headers), body:JSON.stringify(payload)})
        .then(function (response) { return response.json().then(function (data) { if (!response.ok) throw new Error(data.error || 'Failed to send'); return data; }); });
    })
      .then(function (data) {
        status(data.message || 'Message sent. We will get back to you soon.', true);
        ['mkt-contact-name','mkt-contact-email','mkt-contact-subject','mkt-contact-message'].forEach(function (id) { document.getElementById(id).value = ''; });
      })
      .catch(function (error) { status(error.message || 'Network error', false); });
  });
})();
