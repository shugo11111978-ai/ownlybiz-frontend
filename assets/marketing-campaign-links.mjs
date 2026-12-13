// Carry campaign labels through these public links; no storage or event delivery.
const keys = ['utm_source', 'utm_medium', 'utm_campaign'];
const routes = new Set([
  '/demos/personal-assistant', '/demos/email-center', '/demos/custom-domain', '/demos/website-editor',
  '', '/pricing', '/signup', '/how', '/features', '/experts', '/contact', '/blog',
  '/demos', '/demos/meet-ownlybiz', '/demos/overview', '/how/booking-page-demo', '/how/live-session-demo',
  '/tools/consultation-pricing-calculator',
  '/solutions/pay-per-minute-consulting'
]);

function publicRoute(pathname) {
  const path = pathname.replace(/\/$/, '');
  return routes.has(path) || /^\/blog\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(path);
}

export function campaignLink(href, currentHref) {
  try {
    if (!href || href.startsWith('#')) return href;
    const current = new URL(currentHref);
    const next = new URL(href, current);
    const platformHost = ['ownlybiz.com', 'www.ownlybiz.com', 'localhost', '127.0.0.1'].includes(current.hostname) || current.hostname.endsWith('.vercel.app');
    if (!platformHost || current.searchParams.has('expert') || next.searchParams.has('expert') ||
        !['http:', 'https:'].includes(current.protocol) || next.origin !== current.origin ||
        next.username || next.password || !publicRoute(current.pathname) ||
        !publicRoute(next.pathname) ||
        keys.some(key => next.searchParams.has(key))) return href;
    let changed = false;
    for (const key of keys) {
      const values = current.searchParams.getAll(key);
      if (values.length !== 1) continue;
      // ChatGPT's default source maps to the existing short campaign label.
      const value = key === 'utm_source' && /^chatgpt\.com$/i.test(values[0]) ? 'chatgpt' : values[0];
      if (!/^[a-z0-9][a-z0-9_:-]{0,79}$/i.test(value)) continue;
      next.searchParams.set(key, value.toLowerCase());
      changed = true;
    }
    return changed ? next.pathname + next.search + next.hash : href;
  } catch (_) { return href; }
}

export function refreshCampaignLinks() {
  if (document.documentElement.hasAttribute('data-ob-expert-delivery') || document.getElementById('ob-expert-site-metadata')) return;
  for (const link of document.querySelectorAll('a[href]')) {
    const href = link.getAttribute('href');
    const next = campaignLink(href, location.href);
    if (next !== href) link.setAttribute('href', next);
  }
}

if (typeof document !== 'undefined') {
  refreshCampaignLinks();
  document.addEventListener('ob:marketing-links-ready', refreshCampaignLinks);
}
