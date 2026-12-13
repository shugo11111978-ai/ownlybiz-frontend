const { mediaPath } = require('../../lib/favicon-policy');
const BACKEND = (process.env.OWNLYBIZ_API_URL || process.env.OWNLY_API || 'https://ownlybiz-backend-production.up.railway.app').replace(/\/+$/, '');
const TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/x-icon', 'image/vnd.microsoft.icon']);
const MAX_BYTES = 8 * 1024 * 1024;

module.exports = async function handler(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  const fallback = () => {
    // The authored platform SVG is trusted; arbitrary upstream SVG is not.
    res.setHeader('Cache-Control', 'no-store');
    res.redirect(302, '/favicon.svg');
  };
  const query = new URLSearchParams();
  Object.entries(req.query || {}).forEach(([key, value]) => {
    if (Array.isArray(value)) value.forEach(item => query.append(key, String(item || '')));
    else if (value !== undefined) query.set(key, String(value || ''));
  });
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 15000);
  const options = { redirect: 'manual', signal: controller.signal, headers: { accept: 'image/png,image/jpeg,image/webp,image/gif,image/x-icon,image/vnd.microsoft.icon' } };
  let upstream;
  try {
    upstream = await fetch(`${BACKEND}/api/experts/favicon?${query}`, options);
    if ([301,302,303,307,308].includes(upstream.status)) {
      const target = mediaPath(upstream.headers.get('location'), [BACKEND]);
      if (upstream.body) await upstream.body.cancel();
      upstream = null;
      if (!target) return fallback();
      upstream = await fetch(new URL(target, BACKEND), options);
    }
    const type = String(upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (upstream.status !== 200 || !TYPES.has(type)) return fallback();
    const advertised = upstream.headers.get('content-length');
    if (advertised && (!/^\d+$/.test(advertised) || Number(advertised) > MAX_BYTES)) return fallback();
    const chunks = []; let bytes = 0;
    for await (const chunk of upstream.body) {
      bytes += chunk.length;
      if (bytes > MAX_BYTES) throw Error('FAVICON_TOO_LARGE');
      chunks.push(chunk);
    }
    if (!bytes) return fallback();
    res.setHeader('Content-Type', type);
    res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
    res.status(200).send(Buffer.concat(chunks));
  } catch (_) { return fallback(); }
  finally {
    clearTimeout(timer);
    if (upstream && upstream.body && !upstream.body.locked) await upstream.body.cancel().catch(() => {});
  }
};
