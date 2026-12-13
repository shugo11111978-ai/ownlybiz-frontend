'use strict';

const presentation = require('../assets/subscription-offer');

// Public commercial documents all read the same published catalog. Never use a
// cached legacy price when the authoritative offer cannot be confirmed.
async function readPublicSubscriptionOffer() {
  const backend = (process.env.OWNLYBIZ_API_URL || process.env.OWNLY_API || 'https://ownlybiz-backend-production.up.railway.app').replace(/\/+$/, '');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);
  try {
    const response = await fetch(`${backend}/api/billing/public-offer`, {
      headers: {accept: 'application/json'}, signal: controller.signal, cache: 'no-store',
    });
    if (!response.ok) return null;
    const data = await response.json();
    return presentation.mode(data) !== 'unknown' ? presentation.publicOffer(data) : null;
  } catch (_) { return null; }
  finally { clearTimeout(timeout); }
}

module.exports = {readPublicSubscriptionOffer};
