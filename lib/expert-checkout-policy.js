'use strict';

function escapeHtml(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function emailAddress(value) {
  const address = typeof value === 'string' ? value.trim() : '';
  return /^[^\s<>"'&?%#@]+@[^\s<>"'&?%#@]+\.[^\s<>"'&?%#@]+$/.test(address) ? address : '';
}

function contact(expert, privacy) {
  const publicEmail = emailAddress(expert.website_content?.contact_email);
  const email = (privacy && emailAddress(expert.privacy_contact_email)) || publicEmail;
  const address = email || 'support@ownlybiz.com';
  const link = '<a href="mailto:' + escapeHtml(address) + '">' + escapeHtml(address) + '</a>';
  return '<section id="contact"><h2>Contact</h2><p>' +
    (email ? (privacy ? 'For privacy requests, email ' : 'For order questions or to cancel, email ') + link :
      'Email Ownlybiz support at ' + link + ' for help reaching this expert. Include the expert’s name and your order reference if you have one') + '.</p></section>';
}

function additions(expert, key, heading) {
  const value = String(expert.website_content?.policy_additions?.[key] || '').trim().slice(0, 5000);
  if (!value) return '';
  return '<section data-expert-policy-addition="' + key + '"><h2>' + heading + '</h2><p class="notice">' + escapeHtml(value) + '</p><p>These additional details apply alongside the standard terms on this page. They do not override applicable rights, platform rules, or the payment and refund terms below.</p></section>';
}

function terms(expert) {
  return `<p>This website lets clients learn about the expert, request private sessions, make bookings, communicate, and complete secure payments. The expert is the service provider for client-facing services.</p>
${additions(expert, 'terms', 'Additional terms from the expert')}
<section><h2>Payments</h2><p>Clients authorize the prices and service type shown before payment or session start. Refunds, disputes, chargebacks, and payment holds may be handled according to the expert terms, payment processor rules, fraud controls, and applicable law.</p></section>
<section id="cancellation"><h2>Refunds and cancellations</h2>
${additions(expert, 'refunds', 'Additional cancellation details')}
<p>To cancel an order or ask for a refund, <a href="#contact">contact the expert</a>. Tell them which order you want to cancel. You can write “I wish to cancel my order”, with your name, the service and order date.</p>
<p>If UK or EU consumer cancellation rights apply to your service, you ordinarily have 14 days after you enter into the contract to cancel. If you expressly ask the expert to start during that period and then cancel, you may owe a proportionate amount for work already done. If you also acknowledge that you will lose the right to cancel on full performance, that right ends when the expert fully performs the service.</p>
<p>For session packages, cancelling a booked appointment before it starts returns that session to your available balance. You can request a refund of unbooked, unused sessions from your package. The expert reviews the request. For prepaid credit, you can ask about a refund of your remaining paid balance. Promotional credit has no cash refund value. Your statutory rights still apply.</p></section>
${contact(expert, false)}
<section><h2>Professional advice</h2><p>Unless the expert is properly licensed and clearly states that a regulated service is being provided, content and sessions on this website are not medical, legal, financial, mental-health, emergency, or other regulated professional advice.</p></section>
<section><h2>Account and session use</h2><p>Clients are responsible for accurate account details, secure login credentials, respectful communication, and lawful use of this website. Access may be limited for abuse, fraud, unsafe conduct, processor requirements, or legal compliance.</p></section>
<section><h2>Service availability</h2><p>Sessions, bookings, messages, and payments depend on expert availability, browser/device permissions, network connectivity, payment processor availability, and safety controls. This website is provided as available and may be paused for maintenance or risk review. The expert and platform are not responsible for missed opportunities or indirect losses caused by temporary technical issues to the fullest extent allowed by law.</p></section>`;
}

function privacy(expert) {
  const notice = String(expert.privacy_notice || '').trim();
  return `<p>This privacy notice belongs to the independent expert operating this website. The expert is responsible for the services they provide, their client relationship, and their privacy configuration for this expert site.</p>
<section><h2>Data used for sessions and bookings</h2><p>The expert may receive or use account details, contact details, booking information, messages, session metadata, payment status, and support or privacy request details to provide services, manage appointments, communicate with clients, and handle disputes or compliance requests.</p></section>
${notice ? '<section><h2>From the expert</h2><p class="notice">' + escapeHtml(notice) + '</p><p>These details supplement this notice and do not override applicable privacy rights or platform rules.</p></section>' : ''}
<section><h2>Your data rights</h2><p>Clients may request access, correction, deletion, portability, restriction, objection, or consent withdrawal where applicable. Some records may need to be retained for payment, tax, fraud prevention, chargeback, dispute, security, or legal reasons.</p></section>
${contact(expert, true)}`;
}

function render(expert, kind) {
  const name = escapeHtml(expert.name || expert.display_name || expert.business_name || expert.slug);
  const title = kind === 'terms' ? 'Client terms' : 'Privacy notice';
  const query = '?expert=' + encodeURIComponent(expert.slug);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${name} · ${title}</title>
<style>body{margin:0;background:#faf9f6;color:#273331;font:1rem/1.65 system-ui,sans-serif}main{max-width:46rem;margin:auto;padding:clamp(1.2rem,4vw,3.5rem)}h1{font:600 clamp(1.9rem,5vw,3.2rem)/1.15 Georgia,serif;margin:1rem 0 1.5rem}h2{font-size:1.3rem;margin:2rem 0 .3rem}p{margin:.5rem 0 1rem}a{color:#17594c;text-underline-offset:.18em;overflow-wrap:anywhere}nav{display:flex;flex-wrap:wrap;gap:1.2rem;border-top:1px solid #c6ceca;margin-top:2rem;padding-top:1rem}.notice{white-space:pre-wrap;overflow-wrap:anywhere}</style>
</head><body><main data-expert-policy="${kind}"><h1 data-expert-name="${name}">${name} · ${title}</h1>${kind === 'terms' ? terms(expert) : privacy(expert)}
<nav aria-label="Expert website and policies"><a href="/${query}">Back to ${name}’s website</a><a href="/terms${query}">Terms</a><a href="/privacy${query}">Privacy notice</a><a href="/terms${query}#cancellation">Refunds and cancellations</a></nav></main></body></html>`;
}

async function serve(req, res, host, resolver, failPublic) {
  const [pathname] = String(req.url || '/').split('?');
  const kind = /^\/(terms|privacy)\/?$/.exec(pathname)?.[1];
  if (!kind || !['GET', 'HEAD'].includes(req.method || 'GET')) return false;

  const query = new URLSearchParams(String(req.url || '').split('?').slice(1).join('?'));
  const slugs = query.getAll('expert');
  if (!slugs.length) return false;
  const slug = (slugs[0] || '').toLowerCase();
  if (slugs.length !== 1 || !/^[a-z0-9][a-z0-9-]{1,62}$/.test(slug)) {
    failPublic(404);
    return true;
  }
  // Resolve through the public storefront. Its resolver binds dedicated domains
  // before query parameters and filters unpublished experts and private fields.
  const lookup = { method: 'GET', headers: req.headers, url: '/?expert=' + encodeURIComponent(slug) };
  const result = await resolver.resolve(lookup, host);
  if (result.state !== 'found' || result.slug !== slug) {
    failPublic(result.state === 'unavailable' ? 503 : 404);
    return true;
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Robots-Tag', 'noindex,nofollow');
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'self'");
  res.status(200).send(req.method === 'HEAD' ? '' : render(result.expert, kind));
  return true;
}

module.exports = { serve };
