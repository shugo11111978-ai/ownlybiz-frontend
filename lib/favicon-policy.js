'use strict';
// Only routes that serve stored images may be followed by the favicon proxy.
// Absolute values must name an explicitly configured platform origin. Requests
// and profile-controlled custom domains never authorize server-side fetches.
function mediaPath(value, origins = []) {
  if (typeof value !== 'string' || !value || /[\u0000-\u0020\u007f\\%]/.test(value)) return '';
  let url;
  try {
    url = new URL(value, 'https://favicon.invalid');
    if (url.username || url.password || url.search || url.hash) return '';
    if (value[0] === '/' && value[1] !== '/') {
      if (url.origin !== 'https://favicon.invalid') return '';
    } else if (!/^https?:\/\//i.test(value) || !origins.some(origin => {
      try { return new URL(origin).origin === url.origin; } catch (_) { return false; }
    })) return '';
    // Reject parser normalization (dot segments etc.), rather than silently
    // reinterpreting the supplied address as a different stored image.
    const rawPath = value[0] === '/' ? value : value.slice(value.indexOf('/', value.indexOf('://') + 3));
    if (rawPath !== url.pathname) return '';
    if (/^\/api\/media\/website\/[a-zA-Z0-9_.-]{16,180}$/.test(url.pathname)) return url.pathname;
    if (/^\/uploads\/(?:avatars|logos|covers|files)\/[a-zA-Z0-9_-]+\.(?:png|jpe?g|gif|webp|ico)$/i.test(url.pathname)) return url.pathname;
  } catch (_) {}
  return '';
}
module.exports = { mediaPath };
