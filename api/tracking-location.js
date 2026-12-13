'use strict';

const crypto = require('node:crypto');
const AUDIENCE = 'ownlybiz-marketing';
const MAX_AGE_SECONDS = 300;
const US_STATES = new Set('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' '));

function header(req, name) {
  const value = (req.headers || {})[name];
  return typeof value === 'string' ? value.trim() : '';
}
function hostName(value) {
  return /^[a-z0-9.-]+(?::\d+)?$/i.test(value) ? value.toLowerCase().replace(/:\d+$/, '') : '';
}
function platformHost(host) {
  if (['ownlybiz.com', 'www.ownlybiz.com', 'ownlybiz.vercel.app', 'ownlybiz-git-staging-shugo11111978-4289s-projects.vercel.app'].includes(host)) return true;
  const deployment = hostName(process.env.VERCEL_URL || '');
  if (deployment && deployment.endsWith('.vercel.app') && host === deployment) return true;
  return process.env.NODE_ENV !== 'production' && ['localhost', '127.0.0.1'].includes(host);
}
function hash(value) { return crypto.createHash('sha256').update(value).digest('hex'); }

// Only Vercel's own country/state headers are used. Browser-supplied query
// locations, timezone, language and forwarded client-IP headers are ignored.
module.exports = function trackingLocation(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('Vercel-CDN-Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  const send = (status, value) => res.status(status).json(value);
  if (String(req.method || 'GET').toUpperCase() !== 'GET') {
    res.setHeader('Allow', 'GET');
    return send(405, { success: false, error: 'Method not allowed.' });
  }
  const host = hostName(header(req, 'host'));
  if (!platformHost(host)) return send(404, { success: false, error: 'Not found.' });
  const origin = header(req, 'origin');
  if (origin) {
    try { if (new URL(origin).host !== header(req, 'host')) return send(403, { success: false, error: 'Same-origin request required.' }); }
    catch (_) { return send(403, { success: false, error: 'Invalid origin.' }); }
  }
  if (header(req, 'sec-fetch-site') === 'cross-site') return send(403, { success: false, error: 'Same-origin request required.' });
  let consentId;
  try {
    const params = new URL(req.url || '/', 'https://' + host).searchParams;
    if (params.getAll('consent_id').length !== 1) throw new Error('ambiguous');
    consentId = params.get('consent_id');
  } catch (_) { return send(400, { success: false, error: 'Invalid consent identifier.' }); }
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{7,159}$/.test(consentId || '')) return send(400, { success: false, error: 'Invalid consent identifier.' });
  const secret = process.env.TRACKING_GEO_SIGNING_SECRET || '';
  const unavailable = () => send(200, { success: true, location_token: '', location_verified: false, expires_at: 0 });
  if (process.env.VERCEL !== '1' || Buffer.byteLength(secret) < 32) return unavailable();
  const country = header(req, 'x-vercel-ip-country').toUpperCase();
  let state = header(req, 'x-vercel-ip-country-region').toUpperCase().replace(/^US-/, '');
  if (!/^[A-Z]{2}$/.test(country) || ['XX', 'ZZ', 'T1', 'A1', 'A2', 'O1'].includes(country)) return unavailable();
  if (country !== 'US' || !US_STATES.has(state)) state = '';
  const ua = header(req, 'user-agent').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 500);
  if (!ua || ua.length > 2048) return unavailable();
  const now = Math.floor(Date.now() / 1000);
  const payload = { v: 1, aud: AUDIENCE, country, state, iat: now, exp: now + MAX_AGE_SECONDS, consent_hash: hash(consentId), ua_hash: hash(ua) };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  return send(200, { success: true, location_token: encoded + '.' + signature, location_verified: true, expires_at: payload.exp });
};
