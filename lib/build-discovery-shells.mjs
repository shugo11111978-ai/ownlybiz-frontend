import { createHash } from 'node:crypto';
import { elementRange } from './build-expert-shell.mjs';

const digest = value => createHash('sha256').update(value).digest('hex');
function element(source, id) { const range = elementRange(source, id); return source.slice(range.start, range.end); }
function assert(condition, message) { if (!condition) throw new Error('Discovery shell: ' + message); }

// Reuse the established public document's exact consent, analytics and menu
// resources. Application routes and their original script order stay separate.
export function buildDiscoveryShells(source, features) {
  const files = new Map();
  let home = element(source, 'mkt-page-home');
  home = home.replace(/<button([^>]*?) onclick="switchView\(2\)"([^>]*)>([\s\S]*?)<\/button>/g, '<a$1 href="/signup"$2>$3</a>')
    .replace(/<button([^>]*?) onclick="showMktPage\('how'\)"([^>]*)>([\s\S]*?)<\/button>/g, '<a$1 href="/how"$2>$3</a>')
    .replace(' onclick="obOpenConsentManager();return false;"', ' data-ob-cookie-preferences')
    .replace('<section class="legal-page" id="legal-page" aria-live="polite"></section>', '')
    .replace('<div class="stat-num">3 plans</div>', '<div class="stat-num">Your plan</div>');
  const footer = {'How It Works':['/how','How It Works'], Features:['/features','Features'], Pricing:['/pricing','Pricing'], Security:['/contact','Contact & support'], 'Get Started':['/signup','Get Started'], 'Expert Types':['/experts','Expert Types'], 'Billing Modes':['/tools/consultation-pricing-calculator','Consultation calculator'], 'Success Stories':['/blog','Practical guides']};
  for (const [label, [href, text]] of Object.entries(footer)) {
    const old = `<li><a href="#">${label}</a></li>`;
    assert(home.split(old).length === 2, 'footer boundary: ' + label);
    home = home.replace(old, `<li><a href="${href}">${text}</a></li>`);
  }
  assert(!/\son[a-z]+\s*=|href="#"/.test(home), 'unresolved home application action');
  assert((home.match(/<h1\b/gi) || []).length === 1, 'home heading');
  let html = features.html.replace(element(features.html, 'mkt-page-features'), home)
    .replace('data-ob-features-public="1"', 'data-ob-home-public="1"')
    .replace('<title>Ownlybiz Features - Websites, Payments, Sessions, and Email</title>', '<title>Ownlybiz - Own your expertise. Own your income.</title>')
    .replace('class="mkt-nav-link active" href="/features" aria-current="page"', 'class="mkt-nav-link" href="/features"')
    .replace('class="mkt-nav-link" href="/"', 'class="mkt-nav-link active" href="/" aria-current="page"')
    .replace('</head>', ['<link rel="stylesheet" href="/assets/marketing-demo.css">', '<link rel="stylesheet" href="/assets/subscription-offer.css">', '<link rel="stylesheet" href="/assets/international-payment-fees.css">', '<link rel="stylesheet" href="/assets/signup-experience.css">', '<script defer src="/assets/international-direct-payment-terms.js"></script>', '<script defer src="/assets/payment-country-policy.js"></script>', '<script defer src="/assets/subscription-offer.js"></script>', '<script defer src="/assets/home-public.js"></script>', '<script defer src="/assets/marketing-demo.js"></script>', '</head>'].join('\n'));
  assert(Buffer.byteLength(html) < 40000, 'home HTML budget');
  assert(!/id="(?:view-[2-7]|mkt-page-(?:pricing|how|features|experts|login))"/.test(html), 'home must not contain application/other page panels');
  files.set('data/home-public.html', html);

  const manifest = {version:1, sourceSha256:digest(source), homeHtmlSha256:digest(html), homeHtmlBytes:Buffer.byteLength(html), sharedConsentUrl:features.manifest.consentUrl, sharedAnalyticsUrl:features.manifest.analyticsUrl};
  files.set('data/discovery-public-build.json', JSON.stringify(manifest, null, 2) + '\n');
  return {files, manifest, homeHtml:html};
}
