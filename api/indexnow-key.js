'use strict';

// Public ownership proof only. This handler never reads application APIs,
// resolves a tenant, or performs an IndexNow submission.
const fs = require('fs');
const path = require('path');
const KEY_PATH = path.join(process.cwd(), 'data', 'indexnow-key.txt');

module.exports = function handler(req, res) {
  const method = String(req.method || 'GET').toUpperCase();
  const headers = req.headers || {};
  const host = String(headers['x-forwarded-host'] || headers.host || '').trim().toLowerCase();
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Cache-Control', 'no-store');
  const send = (status, body) => res.status(status).send(method === 'HEAD' ? '' : body);
  if (host !== 'ownlybiz.com' || process.env.VERCEL_ENV === 'preview') return send(404, 'Not found\n');
  if (!['GET', 'HEAD'].includes(method)) {
    res.setHeader('Allow', 'GET, HEAD');
    return send(405, 'Method not allowed\n');
  }
  try {
    const key = fs.readFileSync(KEY_PATH, 'utf8').trim();
    if (!/^[a-f0-9]{64}$/.test(key)) return send(503, 'Unavailable\n');
    if (String(req.url || '') !== `/${key}.txt`) return send(404, 'Not found\n');
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=300');
    return send(200, `${key}\n`);
  } catch (_) {
    return send(503, 'Unavailable\n');
  }
};
