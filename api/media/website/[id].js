const BACKEND = (process.env.OWNLYBIZ_API_URL || process.env.OWNLY_API || 'https://ownlybiz-backend-production.up.railway.app').replace(/\/+$/, '');

function cleanId(value) {
  return String(Array.isArray(value) ? value[0] : value || '')
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '')
    .slice(0, 220);
}

const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

module.exports = async function handler(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  const fail = status => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(status).json({ error: status === 404 ? 'Media not found' : status === 400 ? 'Missing media id' : 'Media unavailable' });
  };
  const id = cleanId(req.query && req.query.id);
  if (!id) return fail(400);
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 15000);
  let upstream;
  try {
    // The configured media store serves image bytes directly; never follow an upstream redirect.
    upstream = await fetch(`${BACKEND}/api/media/website/${encodeURIComponent(id)}`, {
      redirect: 'manual', signal: controller.signal,
      headers: { accept: 'image/png,image/jpeg,image/webp,image/gif' },
    });
    if (upstream.status === 404) return fail(404);
    const type = String(upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (upstream.status !== 200 || !IMAGE_TYPES.has(type)) return fail(502);
    const body = Buffer.from(await upstream.arrayBuffer());
    res.setHeader('Content-Type', type);
    res.setHeader('Cache-Control', upstream.headers.get('cache-control') || 'public, max-age=31536000, immutable');
    res.status(200).send(body);
  } catch (_) { return fail(502); }
  finally {
    clearTimeout(timer);
    if (upstream && upstream.body && !upstream.body.locked) await upstream.body.cancel().catch(() => {});
  }
};
