'use strict';

// These standalone marketing pages never resolve tenants or call application APIs.
const fs = require('fs');
const path = require('path');
const PAGES = Object.freeze({
  '/demos/personal-assistant': path.join(process.cwd(), 'data', 'demo-personal-assistant.html'),
  '/demos/email-center': path.join(process.cwd(), 'data', 'demo-email-center.html'),
  '/demos/custom-domain': path.join(process.cwd(), 'data', 'demo-custom-domain.html'),
  '/demos/website-editor': path.join(process.cwd(), 'data', 'demo-website-editor.html'),
  '/demos': path.join(process.cwd(), 'data', 'demos.html'),
  '/demos/meet-ownlybiz': path.join(process.cwd(), 'data', 'brand-film.html'),
  '/demos/overview': path.join(process.cwd(), 'data', 'demo-overview.html'),
  '/how/booking-page-demo': path.join(process.cwd(), 'data', 'booking-page-demo.html'),
  '/how/live-session-demo': path.join(process.cwd(), 'data', 'live-session-demo.html'),
  '/tools/consultation-pricing-calculator': path.join(process.cwd(), 'data', 'consultation-pricing-calculator.html'),
  '/solutions/pay-per-minute-consulting': path.join(process.cwd(), 'data', 'pay-per-minute-consulting.html'),
});
const STAGING = 'ownlybiz-git-staging-shugo11111978-4289s-projects.vercel.app';

function hostname(value) {
  const host = String(value || '').trim().toLowerCase();
  // Reject ambiguous proxy chains and malformed host input instead of guessing.
  return /^[a-z0-9.-]+(?::\d+)?$/.test(host) ? host.replace(/:\d+$/, '').replace(/\.+$/, '') : '';
}

function allowedHost(host) {
  if (['ownlybiz.com', 'www.ownlybiz.com', 'ownlybiz.vercel.app', STAGING].includes(host)) return true;
  // Vercel supplies its deployment URL. Never accept arbitrary tenant or *.vercel.app hosts.
  const deployment = hostname(process.env.VERCEL_URL);
  if (deployment && deployment.endsWith('.vercel.app') && host === deployment) return true;
  return process.env.NODE_ENV !== 'production' && ['localhost', '127.0.0.1'].includes(host);
}

module.exports = function handler(req, res) {
  const method = String(req.method || 'GET').toUpperCase();
  const host = hostname((req.headers || {})['x-forwarded-host'] || (req.headers || {}).host);
  const raw = String(req.url || '/');
  const rawPath = raw.split('?')[0];
  const route = rawPath.replace(/\/$/, '');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cache-Control', 'no-store');
  const send = (status, body) => res.status(status).send(method === 'HEAD' ? '' : body);
  const fail = status => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    return send(status, '<!doctype html><html lang="en"><title>Page unavailable</title><body><h1>Page unavailable</h1></body></html>');
  };
  if (!allowedHost(host) || !Object.hasOwn(PAGES, route)) return fail(404);
  if (!['GET', 'HEAD'].includes(method)) {
    res.setHeader('Allow', 'GET, HEAD');
    return fail(405);
  }
  if (host === 'www.ownlybiz.com' || rawPath !== route) {
    const query = raw.includes('?') ? '?' + raw.split('?').slice(1).join('?') : '';
    res.setHeader('Location', (host === 'www.ownlybiz.com' ? 'https://ownlybiz.com' : '') + route + query);
    return send(308, '');
  }
  if (host !== 'ownlybiz.com' || process.env.VERCEL_ENV === 'preview') res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  try {
    const html = fs.readFileSync(PAGES[route], 'utf8');
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=3600');
    return send(200, html);
  } catch (_) {
    return fail(503);
  }
};
