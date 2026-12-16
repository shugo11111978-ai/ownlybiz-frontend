const fs = require('fs');
const path = require('path');
const publicSite = require('../lib/expert-public');
const expertRender = require('../lib/expert-render');
const subscriptionPresentation = require('../assets/subscription-offer');
const commercialContent = require('../assets/commercial-content');
const marketplaceBetaInterest = require('../assets/marketplace-beta-interest');
const {readPublicSubscriptionOffer} = require('../lib/public-subscription-offer');

const BACKEND = (process.env.OWNLYBIZ_API_URL || process.env.OWNLY_API || 'https://ownlybiz-backend-production.up.railway.app').replace(/\/+$/, '');
const STAGING_NOINDEX_HOST = 'ownlybiz-git-staging-shugo11111978-4289s-projects.vercel.app';
const INDEX_PATH = path.join(process.cwd(), 'index.html');
const UTILITY_INDEX_PATH = path.join(process.cwd(), 'data', 'ownlybiz-utility.html');
const PLATFORM_INDEX_PATH = path.join(process.cwd(), 'data', 'ownlybiz-platform.html');
const HOME_INDEX_PATH = path.join(process.cwd(), 'data', 'home-public.html');
const FEATURES_INDEX_PATH = path.join(process.cwd(), 'data', 'features-public.html');
const MARKETING_INDEX_PATHS = {
  how: path.join(process.cwd(), 'data', 'how-public.html'),
  pricing: path.join(process.cwd(), 'data', 'pricing-public.html'),
  experts: path.join(process.cwd(), 'data', 'experts-public.html'),
  contact: path.join(process.cwd(), 'data', 'contact-public.html'),
  blog: path.join(process.cwd(), 'data', 'blog-public.html'),
  legal: path.join(process.cwd(), 'data', 'legal-public.html'),
  login: path.join(process.cwd(), 'data', 'login-public.html'),
  signup: path.join(process.cwd(), 'data', 'signup-public.html'),
};
const EXPERT_INDEX_PATH = path.join(process.cwd(), 'data', 'ownlybiz-expert.html');
const PLATFORM_LEGAL_PATH = path.join(process.cwd(), 'data', 'ownlybiz-platform-legal.json');
const BLOG_POSTS_PATH = path.join(process.cwd(), 'data', 'ownlybiz-blog-posts.json');
const RESERVED = new Set([
  '', 'index.html', 'admin', 'api', 'app', 'auth', 'billing', 'checkout',
  'connect', 'dash', 'signup', 'dashboard', 'login', 'logout', 'expert',
  'session', 'workspaces', 'group', 'connectors', 'settings', 'messages', 'analytics',
  'payment', 'payments', 'packages', 'reviews', 'clients', 'sessions',
  'pricing', 'how', 'features', 'experts', 'blog', 'contact', 'support',
  'terms', 'legal', 'privacy', 'reset', 'reset-password', 'stripe', 'verify',
  'verify-email', 'wallet',
]);
const expertResolver = publicSite.createExpertResolver({ backend: BACKEND });
const PUBLIC_FIRST_PAINT_SLUGS = publicSlugSet(process.env.OB_PUBLIC_EXPERT_FIRST_PAINT_SLUGS);
const PUBLIC_LITE_EXPERT_SLUGS = publicSlugSet(process.env.OB_PUBLIC_EXPERT_LITE_SLUGS);

let cachedIndex = null;
let cachedUtilityIndex = null;
let cachedBlogPosts = null;
let cachedPlatformIndex = null;
let cachedExpertIndex = null;
let cachedPlatformLegal = null;
let cachedPlatformSeo = null;
let pendingPlatformSeo = null;
const publicExpertProfileCache = new Map();

function readIndex() {
  if (!cachedIndex || process.env.NODE_ENV !== 'production') {
    cachedIndex = fs.readFileSync(INDEX_PATH, 'utf8');
  }
  return cachedIndex;
}

function readUtilityIndex() {
  if (!cachedUtilityIndex || process.env.NODE_ENV !== 'production') {
    cachedUtilityIndex = fs.readFileSync(UTILITY_INDEX_PATH, 'utf8');
  }
  return cachedUtilityIndex;
}

function readPlatformIndex() {
  try {
    if (!cachedPlatformIndex || process.env.NODE_ENV !== 'production') {
      cachedPlatformIndex = fs.readFileSync(PLATFORM_INDEX_PATH, 'utf8');
    }
    return cachedPlatformIndex;
  } catch (_) {
    // Local source-only checks and older builds retain the original shell.
    return readIndex();
  }
}

function readExpertIndex() {
  if (!cachedExpertIndex || process.env.NODE_ENV !== 'production') {
    cachedExpertIndex = fs.readFileSync(EXPERT_INDEX_PATH, 'utf8');
    if (!cachedExpertIndex.includes('data-ob-expert-delivery="1"')) throw new Error('Expert delivery artifact is invalid');
  }
  return cachedExpertIndex;
}

function readPlatformLegal() {
  try {
    if (!cachedPlatformLegal || process.env.NODE_ENV !== 'production') {
      cachedPlatformLegal = JSON.parse(fs.readFileSync(PLATFORM_LEGAL_PATH, 'utf8'));
    }
    return cachedPlatformLegal;
  } catch (_) {
    return {};
  }
}

function normalizedPublicPath(pathname) {
  return String(pathname || '/').replace(/\/+$/, '') || '/';
}

const signupRoutePolicy = require('../assets/signup-route-policy.js');
const PLATFORM_MARKETING_PATHS = new Set(['/', '/how', '/features', '/pricing', '/experts', '/contact', '/login', '/signup']);
const PLATFORM_LEGAL_ROUTES = {
  '/legal/terms': { key: 'terms', title: 'Terms of Service' },
  '/legal/privacy': { key: 'privacy', title: 'Privacy Policy' },
  '/legal/independent-professional-terms': { key: 'independent', title: 'Independent Professional Terms' },
  '/legal/platform-policy': { key: 'platform', title: 'Platform Policy' },
  '/terms': { key: 'terms', title: 'Terms of Service', canonicalPath: '/legal/terms' },
  '/privacy': { key: 'privacy', title: 'Privacy Policy', canonicalPath: '/legal/privacy' },
};

function platformLegalRoute(pathname) {
  return PLATFORM_LEGAL_ROUTES[normalizedPublicPath(pathname)] || null;
}

function knownPublicPlatformPath(pathname) {
  const routePath = normalizedPublicPath(pathname);
  if (PLATFORM_MARKETING_PATHS.has(routePath) || platformLegalRoute(routePath) || routePath === '/blog') return true;
  if (!/^\/blog\/[^/]+$/.test(routePath)) return false;
  const slug = blogSlugFromPath(routePath);
  return !!slug && readBlogPosts().some((post) => post.slug === slug);
}

function publicPlatformRequest(req, host) {
  if (!isPlatformHost(host)) return false;
  if (!['GET', 'HEAD'].includes(String(req.method || 'GET').toUpperCase())) return false;
  if (normalizedPublicPath(pathOnly(req))==='/signup') return signupRoutePolicy.eligible(new URLSearchParams(queryOnly(req)));
  const allowed = /^(?:utm_(?:source|medium|campaign|term|content|id|source_platform|creative_format|marketing_tactic)|gclid|dclid|fbclid|msclkid|gbraid|wbraid)$/;
  // Unknown parameters may belong to an authenticated or payment-return flow.
  return [...new URLSearchParams(queryOnly(req)).keys()].every((key) => allowed.test(key));
}

function invalidPublicPlatformPath(pathname) {
  const routePath = normalizedPublicPath(pathname);
  const first = routePath.split('/')[1];
  return ['how', 'features', 'pricing', 'experts', 'contact', 'legal', 'terms', 'privacy'].includes(first)
    && !PLATFORM_MARKETING_PATHS.has(routePath) && !platformLegalRoute(routePath);
}

function esc(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function clean(value, fallback = '') {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  return text || fallback;
}

function trim(value, max) {
  const text = clean(value);
  return text.length > max ? text.slice(0, max - 1).trim() : text;
}

function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch (_) {
    return null;
  }
}

function readBlogPosts() {
  if (!cachedBlogPosts || process.env.NODE_ENV !== 'production') {
    try {
      const parsed = JSON.parse(fs.readFileSync(BLOG_POSTS_PATH, 'utf8'));
      cachedBlogPosts = Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      cachedBlogPosts = [];
    }
  }
  return cachedBlogPosts;
}

function blogSlugFromPath(pathname) {
  const parts = String(pathname || '/').replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
  if (parts[0] !== 'blog' || !parts[1]) return '';
  const decoded = safeDecode(parts[1]);
  return decoded == null ? null : decoded;
}

function isBlogPath(pathname) {
  const parts = String(pathname || '/').replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
  return parts[0] === 'blog';
}

function platformMarketingSeo(pathname) {
  const first = String(pathname || '/').replace(/^\/+|\/+$/g, '').split('/').filter(Boolean)[0] || '';
  const pages = {
    '': {
      title: 'Ownlybiz - Own your expertise. Own your income.',
      description: 'Ownlybiz helps independent experts launch paid chat, voice, and video sessions on their own branded website.',
      canonicalPath: '/',
    },
    how: {
      title: 'How to Take Bookings and Run Paid Sessions | Ownlybiz',
      description: 'Set up a booking website on your own domain, list services and rates, connect Stripe and see how clients request a time or start a paid session.',
      canonicalPath: '/how',
    },
    features: {
      title: 'Ownlybiz Features - Websites, Payments, Sessions, and Email',
      description: 'Compare online bookings, paid chat, voice and video, session packages and group workshops. See how each works on your own branded website.',
      canonicalPath: '/features',
    },
    pricing: {
      title: 'Ownlybiz Pricing | Booking and Paid Session Plans',
      description: 'Compare Ownlybiz plans, payment fees and usage limits for booking websites, paid consultations, session packages and online workshops.',
      canonicalPath: '/pricing',
    },
    experts: {
      title: 'Expert Types on Ownlybiz - Consulting, Coaching, Wellness, Tarot, and More',
      description: 'Explore the types of independent experts who can build a paid practice on Ownlybiz, from consultants and coaches to wellness, tarot, tutoring, and creative professionals.',
      canonicalPath: '/experts',
    },
    login: {title:'Sign in - Ownlybiz', description:'Sign in to your Ownlybiz account.', canonicalPath:'/login'},
    signup: {title:'Create your account - Ownlybiz', description:'Create your Ownlybiz account and review your plan.', canonicalPath:'/signup'},
    contact: {
      title: 'Contact Ownlybiz',
      description: 'Contact Ownlybiz about expert business infrastructure, paid-session workflows, platform setup, or support.',
      canonicalPath: '/contact',
    },
  };
  return pages[first] || pages[''];
}

function blogUrl(post) {
  return `https://ownlybiz.com/blog/${encodeURIComponent(post.slug)}`;
}

function renderBlogTags(post) {
  return (post.tags || []).slice(0, 3).map((tag) => `<span class="ob-blog-tag">${esc(tag)}</span>`).join('');
}

function renderBlogFeatures(post) {
  return (post.relatedFeatures || []).map((feature) => `<a class="ob-blog-feature-chip" href="/features">${esc(feature)}</a>`).join('');
}

function renderBlogReferences(post) {
  const references = Array.isArray(post.references) ? post.references : [];
  const items = references.map((reference) => {
    if (!reference || typeof reference.title !== 'string' || !reference.title.trim() || typeof reference.url !== 'string') return '';
    if (/[\u0000-\u0020\u007f]/.test(reference.url)) return '';
    let url;
    try { url = new URL(reference.url); } catch (_) { return ''; }
    if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) return '';
    const note = typeof reference.note === 'string' && reference.note.trim() ? `<p>${esc(reference.note.trim())}</p>` : '';
    return `<li><a href="${esc(url.href)}" target="_blank" rel="noopener noreferrer">${esc(reference.title.trim())}</a>${note}</li>`;
  }).filter(Boolean);
  return items.length ? `<section class="ob-blog-references"><h2>Sources and further reading</h2><ul>${items.join('')}</ul></section>` : '';
}

function renderBlogImage(post, featured = false, card = false) {
  const media = post.media;
  const safeSources = media && Array.isArray(media.sources) ? media.sources.filter(source =>
    source && typeof source.src === 'string' && /^\/assets\/blog\/[a-z0-9-]+\.webp$/.test(source.src) && [640, 960, 1600].includes(source.width)) : [];
  const sources = safeSources.map(source => `${source.src} ${source.width}w`).join(', ');
  const responsive = sources ? ` srcset="${esc(sources)}" sizes="${card ? (featured ? '(max-width: 900px) calc(100vw - 56px), 720px' : '(max-width: 640px) calc(100vw - 32px), (max-width: 900px) 45vw, 380px') : '(max-width: 800px) calc(100vw - 40px), 600px'}"` : '';
  return `<img${card ? ' class="ob-blog-img"' : ''} src="${esc(post.image)}"${responsive} alt="${esc(post.imageAlt)}" width="${media ? 1600 : 1200}" height="${media ? 900 : 630}" loading="${featured ? 'eager' : 'lazy'}" decoding="async"${featured ? ' fetchpriority="high"' : ''}>`;
}

function renderBlogContents(post) {
  return `<nav class="ob-blog-toc" aria-label="On this page"><h2>On this page</h2><ol>${(post.sections || []).map((section, index) => `<li><a href="#guide-section-${index + 1}">${esc(section.heading)}</a></li>`).join('')}<li><a href="#guide-faq">Frequently asked questions</a></li></ol></nav>`;
}

function renderBlogVisualSummary(summary) {
  if (!summary || !Array.isArray(summary.columns) || !Array.isArray(summary.rows)) return '';
  return `<div class="ob-blog-visual-summary"><table><caption>${esc(summary.title)}</caption><thead><tr>${summary.columns.map(column => `<th scope="col">${esc(column)}</th>`).join('')}</tr></thead><tbody>${summary.rows.map(row => `<tr>${row.map((cell, index) => index === 0 ? `<th scope="row">${esc(cell)}</th>` : `<td>${esc(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table><p>${esc(summary.note)}</p></div>`;
}

function renderBlogProductFigure(figure) {
  const safePath = value => typeof value === 'string' && /^\/assets\/blog\/product-[a-z0-9-]+\.(?:png|webp)$/.test(value) && !/\s/.test(value);
  if (!figure || figure.kind !== 'product-screenshot' || !safePath(figure.src) || !Number.isInteger(figure.width) || !Number.isInteger(figure.height) || figure.width < 1 || figure.height < 1 || figure.width > 4096 || figure.height > 4096 || !['title', 'alt', 'caption'].every(key => typeof figure[key] === 'string' && figure[key].trim())) return '';
  const portrait = figure.height > figure.width;
  const webp = safePath(figure.webp) && figure.webp.endsWith('.webp') && figure.webp.replace(/\.webp$/, '') === figure.src.replace(/\.(?:png|webp)$/, '') ? `<source type="image/webp" srcset="${esc(figure.webp)}">` : '';
  return `<figure class="ob-blog-product-figure${portrait ? ' ob-blog-product-portrait' : ''}" style="max-width:${figure.width}px"><picture>${webp}<img src="${esc(figure.src)}" alt="${esc(figure.alt)}" width="${figure.width}" height="${figure.height}" loading="lazy" decoding="async"></picture><figcaption><strong>${esc(figure.title)}</strong> ${esc(figure.caption)} <a href="${esc(figure.src)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(`Open full-size ${figure.title} (new tab)`)}">View full size</a></figcaption></figure>`;
}

function renderBlogHub(posts) {
  if (!posts.length) return '<div class="ob-blog-loading">Ownlybiz guides are being prepared.</div>';
  const featured = posts[0];
  const rest = posts.slice(1);
  return [
    '<div class="ob-blog-hub-grid">',
      '<article class="ob-blog-featured">',
        `<a href="${blogUrl(featured).replace('https://ownlybiz.com', '')}">${renderBlogImage(featured, true, true)}</a>`,
        '<div class="ob-blog-featured-body">',
          `<div class="ob-blog-kicker">${esc(featured.category)} · ${esc(featured.readTime)}</div>`,
          `<h2 class="ob-blog-title"><a href="${blogUrl(featured).replace('https://ownlybiz.com', '')}">${esc(featured.title)}</a></h2>`,
          `<p class="ob-blog-excerpt">${esc(featured.summary)}</p>`,
          `<div class="ob-blog-meta"><span>${esc(featured.date)}</span><span>Ownlybiz Team</span></div>`,
          `<div class="ob-blog-tag-row" style="margin:18px 0;">${renderBlogTags(featured)}</div>`,
          `<a class="ob-blog-read" href="${blogUrl(featured).replace('https://ownlybiz.com', '')}">Read guide</a>`,
        '</div>',
      '</article>',
      '<aside class="ob-blog-side-card">',
        '<h2>Built for expert revenue, not content filler.</h2>',
        '<p>These guides explain how Ownlybiz helps independent experts publish, sell, deliver, manage, and follow up. Marketing AI tools assist with drafts that experts review before publishing or sending.</p>',
        '<div class="ob-blog-side-list">',
          '<span>Transparent platform fee and expert keep-rate language.</span>',
          '<span>Stripe-powered checkout with card and wallet flows where available.</span>',
          '<span>Pay-by-minute, Email Center, domains, analytics and marketing draft tools, subject to account eligibility and setup.</span>',
        '</div>',
        '<div class="ob-growth-links"><a href="/tools/consultation-pricing-calculator">Try the consultation pricing calculator</a><a href="/solutions/pay-per-minute-consulting">Explore pay-per-minute consulting</a></div>',
        '<a class="btn btn-primary btn-sm" href="/features">Explore Ownlybiz</a>',
      '</aside>',
    '</div>',
    '<div class="ob-blog-card-grid">',
      rest.map((post) => [
        '<article class="ob-blog-card">',
          `<a href="${blogUrl(post).replace('https://ownlybiz.com', '')}">${renderBlogImage(post, false, true)}</a>`,
          '<div class="ob-blog-card-body">',
            `<div class="ob-blog-kicker">${esc(post.category)} · ${esc(post.readTime)}</div>`,
            `<h2><a href="${blogUrl(post).replace('https://ownlybiz.com', '')}">${esc(post.title)}</a></h2>`,
            `<p>${esc(post.summary)}</p>`,
            `<div class="ob-blog-tag-row">${renderBlogTags(post)}</div>`,
          '</div>',
        '</article>',
      ].join('')).join(''),
    '</div>',
  ].join('');
}

function renderBlogNextStep(post, offer) {
  if (post.slug === marketplaceBetaInterest.slug) return marketplaceBetaInterest.render();
  const next = commercialContent.articleCta(post, offer);
  return `<section class="ob-blog-next-step" aria-labelledby="guide-next-step"><h2 id="guide-next-step">${esc(next.title)}</h2><p>${esc(next.copy)}</p><div class="ob-blog-next-actions"><a class="ob-blog-read" href="${esc(next.href)}">${esc(next.label)}</a><a class="ob-blog-next-secondary" href="${esc(next.secondaryHref)}">${esc(next.secondaryLabel)}</a></div><p class="ob-blog-next-note">${esc(next.note)}</p></section>`;
}

function renderBlogArticle(post, posts, offer) {
  const tags = new Set((post.tags || []).map((tag) => String(tag).toLowerCase()));
  const overlap = (item) => (item.tags || []).filter((tag) => tags.has(String(tag).toLowerCase())).length;
  const related = posts.filter((item) => item.slug !== post.slug).sort((a, b) => overlap(b) - overlap(a)).slice(0, 3);
  return [
    post.media ? '<article class="ob-blog-article ob-blog-reading-first"><div class="ob-blog-article-top">' : '<article class="ob-blog-article">',
      post.media ? '' : `<div class="ob-blog-article-hero"><img src="${esc(post.image)}" alt="${esc(post.imageAlt)}"></div>`,
      '<div class="ob-blog-article-head">',
        '<a class="ob-blog-back" href="/blog">← Back to all guides</a>',
        `<div class="ob-blog-kicker">${esc(post.category)} · ${esc(post.readTime)}</div>`,
        `<h1>${esc(post.title)}</h1>`,
        `<p class="ob-blog-article-summary">${esc(post.summary)}</p>`,
        post.worksheet && /^[a-z0-9-]+\.pdf$/.test(post.worksheet.file)
          ? `<p><a class="ob-blog-read" href="/assets/worksheets/${esc(post.worksheet.file)}" download>${esc(post.worksheet.label)}</a></p>` : '',
        `<div class="ob-blog-meta"><span>${esc(post.date)}${post.dateModified && post.dateModified !== post.date ? ` · Updated ${esc(post.dateModified)}` : ''}</span><span>Ownlybiz Team</span><span>${esc(post.audience || 'Independent experts')}</span></div>`,
      '</div>',
      post.media ? `<figure class="ob-blog-article-hero">${renderBlogImage(post, true)}</figure></div>` : '',
      '<div class="ob-blog-article-body">',
        '<div class="ob-blog-prose">',
          post.media ? `<details class="ob-blog-mobile-toc"><summary>Jump to a section</summary>${renderBlogContents(post)}</details>` : '',
          `<div class="ob-blog-takeaways"><strong>Key takeaways</strong><ul>${(post.takeaways || []).map((item) => `<li>${esc(item)}</li>`).join('')}</ul></div>`,
          (post.sections || []).map((section, index) => [
            post.media ? `<section id="guide-section-${index + 1}" tabindex="-1">` : '<section>',
              `<h2>${esc(section.heading)}</h2>`,
              (section.body || []).map((p) => `<p>${esc(p)}</p>`).join(''),
              section.bullets && section.bullets.length ? `<ul>${section.bullets.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>` : '',
              section.visualSummary ? renderBlogVisualSummary(section.visualSummary) : '',
              Array.isArray(section.productFigures) ? section.productFigures.slice(0, 2).map(renderBlogProductFigure).join('') : '',
            '</section>',
          ].join('')).join(''),
          `<div class="ob-blog-faq"${post.media ? ' id="guide-faq" tabindex="-1"' : ''}><strong>FAQ</strong>${(post.faqs || []).map((faq) => `<div class="ob-blog-faq-item"><h3>${esc(faq.question)}</h3><p>${esc(faq.answer)}</p></div>`).join('')}</div>`,
          renderBlogNextStep(post, offer),
          renderBlogReferences(post),
          '<div class="ob-blog-legal-note"><strong>Responsible use note</strong><p>Ownlybiz provides business infrastructure for independent experts. This guide is educational and operational, not legal, tax, medical, financial, therapy, or professional advice. Experts should review claims, policies, and field-specific obligations before publishing or sending campaigns.</p></div>',
        '</div>',
        '<aside class="ob-blog-aside">',
          post.media ? renderBlogContents(post) : '',
          `<div class="ob-blog-aside-card"><h2>Ownlybiz features mentioned</h2><div class="ob-blog-feature-list">${renderBlogFeatures(post)}</div></div>`,
          `<div class="ob-blog-aside-card"><h2>Related guides</h2>${related.map((item) => `<p><a href="${blogUrl(item).replace('https://ownlybiz.com', '')}">${esc(item.title)}</a></p>`).join('')}</div>`,
        '</aside>',
      '</div>',
    '</article>',
  ].join('');
}

function blogJsonLd(post, posts) {
  if (!post) {
    return {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: 'Ownlybiz Blog',
      url: 'https://ownlybiz.com/blog',
      about: ['independent experts', 'paid sessions', 'expert business infrastructure'],
      hasPart: posts.map((item) => ({ '@type': 'Article', headline: item.title, url: blogUrl(item) })),
    };
  }
  const article = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: post.title,
    description: post.seoDescription || post.summary,
    image: `https://ownlybiz.com${post.image}`,
    datePublished: post.date,
    dateModified: post.dateModified || post.date,
    author: { '@type': 'Organization', name: 'Ownlybiz' },
    publisher: { '@type': 'Organization', name: 'Ownlybiz' },
    mainEntityOfPage: blogUrl(post),
    keywords: (post.tags || []).join(', '),
  };
  const faq = post.faqs && post.faqs.length ? {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: post.faqs.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: { '@type': 'Answer', text: item.answer },
    })),
  } : null;
  return faq ? [article, faq] : article;
}

function injectJsonLd(html, data, id = '') {
  const safe = JSON.stringify(data).replace(/</g, '\\u003c');
  return html.replace(/<\/head>/i, () => `<script${id ? ` id="${esc(id)}"` : ''} type="application/ld+json">${safe}</script>\n</head>`);
}

async function readPublicPlatformSeo() {
  if (cachedPlatformSeo && cachedPlatformSeo.expiresAt > Date.now()) return cachedPlatformSeo.value;
  if (pendingPlatformSeo) return pendingPlatformSeo;
  pendingPlatformSeo = (async () => {
    const config = await fetchJson(`${BACKEND}/api/config`, 1500);
    const source = config && config.seo;
    const fields = ['platform_schema_enabled', 'platform_schema_name', 'platform_schema_url', 'platform_schema_logo_url',
      'platform_schema_type', 'platform_schema_description', 'platform_schema_same_as', 'platform_schema_contact_email'];
    const value = source && typeof source === 'object' ? Object.fromEntries(fields
      .filter((key) => ['string', 'number', 'boolean'].includes(typeof source[key]))
      .map((key) => [key, String(source[key]).slice(0, 4096)])) : null;
    // Cache only this public allowlist, never other platform configuration.
    // Cache failures too: optional structured data must not create retry storms.
    cachedPlatformSeo = { value, expiresAt: Date.now() + 300000 };
    return value;
  })().finally(() => { pendingPlatformSeo = null; });
  return pendingPlatformSeo;
}

function identityUrl(value) {
  try {
    const url = new URL(clean(value));
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch (_) {
    return '';
  }
}

function platformIdentityJsonLd(seo) {
  if (!seo || !/^(?:1|true|on|yes|enabled)$/i.test(clean(seo.platform_schema_enabled))) return null;
  const url = identityUrl(seo.platform_schema_url);
  const name = clean(seo.platform_schema_name);
  if (!url || !name) return null;
  const description = clean(seo.platform_schema_description);
  const org = { '@type': 'Organization', '@id': `${url}#organization`, name, url };
  if (description) org.description = description;
  const logo = identityUrl(seo.platform_schema_logo_url);
  if (logo) org.logo = logo;
  const sameAs = String(seo.platform_schema_same_as || '').split(/,|\n/).map(identityUrl).filter(Boolean);
  if (sameAs.length) org.sameAs = sameAs;
  const email = clean(seo.platform_schema_contact_email);
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) org.contactPoint = [{ '@type': 'ContactPoint', email, contactType: 'customer support' }];
  const website = { '@type': 'WebSite', '@id': `${url}#website`, name, url, publisher: { '@id': org['@id'] } };
  if (description) website.description = description;
  const graph = [org, website];
  if (seo.platform_schema_type === 'SoftwareApplication') {
    const app = { '@type': 'SoftwareApplication', '@id': `${url}#software`, name, url, applicationCategory: 'BusinessApplication', operatingSystem: 'Web', publisher: { '@id': org['@id'] } };
    if (description) app.description = description;
    graph.push(app);
  }
  return {
    '@context': 'https://schema.org',
    '@graph': graph,
  };
}

function activatePlatformPage(html, page) {
  // Select the existing public markup before JavaScript runs; do not touch
  // expert, dashboard, signup, session or payment panels.
  if (!html.includes(`id="mkt-page-${page}"`)) return html;
  return html.replace(/<div class="mkt-page(?: active)?" id="mkt-page-([a-z-]+)"([^>]*)>/g,
    (tag, id, attrs) => `<div class="mkt-page${id === page ? ' active' : ''}" id="mkt-page-${id}"${attrs}>`);
}

function renderPlatformLegal(doc) {
  const body = (doc.body || []).map((row) => {
    if (row[0] === 'h2' || row[0] === 'p') return `<${row[0]}>${esc(row[1])}</${row[0]}>`;
    if (row[0] === 'links') return '<p>' + (Array.isArray(row[1]) ? row[1] : []).map((link) => {
      const href = String(link && link[1] || '');
      return /^https:\/\//i.test(href) ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(link[0] || href)}</a>` : '';
    }).filter(Boolean).join(' &middot; ') + '</p>';
    return '';
  }).join('');
  const links = Object.entries(PLATFORM_LEGAL_ROUTES).filter(([route]) => route.startsWith('/legal/'))
    .map(([route, info]) => `<a class="legal-pill" href="${route}" data-legal-link="${info.key}">${esc(info.title)}</a>`).join('');
  return `<div class="legal-shell"><div class="legal-kicker">${esc(doc.kicker)}</div><h1>${esc(doc.title)}</h1><div class="legal-updated">${esc(doc.updated)}</div>${body}<div class="legal-link-row">${links}<button class="legal-pill" onclick="obOpenConsentManager();return false;">Cookie Preferences</button></div></div>`;
}

function injectPlatformLegal(html, info, offer) {
  let doc = readPlatformLegal()[info.key];
  if (doc && subscriptionPresentation.valid(offer) && ['terms','independent','platform'].includes(info.key)) doc = {...doc, updated: doc.updated + ' · Current subscription catalog revision ' + offer.catalog_revision, body: [...doc.body, ...subscriptionPresentation.terms(offer)]};
  if (!doc || !Array.isArray(doc.body)) return html;
  html = activatePlatformPage(html, 'home');
  html = html.replace(/<section class="legal-page" id="legal-page" aria-live="polite"><\/section>/,
    () => `<section class="legal-page active" id="legal-page" aria-live="polite">${renderPlatformLegal(doc)}</section>`);
  html = html.replace(/<body([^>]*)>/i, (tag, attrs) => /\bclass=/.test(attrs)
    ? tag.replace(/class="([^"]*)"/, 'class="$1 ob-legal-route"')
    : `<body${attrs} class="ob-legal-route">`);
  return html.replace(/<\/head>/i, '<style id="ob-legal-ssr-style">body.ob-legal-route #mkt-page-home > :not(#legal-page){display:none!important}body.ob-legal-route #legal-page{display:block!important}</style>\n</head>');
}

function publicNotFoundHtml() {
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Page not found | Ownlybiz</title><meta name="robots" content="noindex,follow"></head><body><main><h1>Page not found</h1><p>This Ownlybiz page is not published.</p><nav><a href="/">Ownlybiz home</a> · <a href="/blog">Current guides</a> · <a href="/contact">Contact</a></nav></main></body></html>';
}

function injectBlogContent(html, rendered) {
  const marker = '<!--OB_BLOG_SSR-->\n        <div class="ob-blog-loading">Loading Ownlybiz guides...</div>';
  return html.includes(marker)
    ? html.replace(marker, () => rendered)
    : html;
}

function hostFromReq(req) {
  return String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase()
    .replace(/:\d+$/, '');
}

function isLocalNetworkHost(host) {
  return /^(?:10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}|0\.0\.0\.0|\[?::1\]?)$/.test(host);
}

function isPlatformHost(host) {
  return !host
    || host === 'ownlybiz.com'
    || host === 'www.ownlybiz.com'
    || host === 'localhost'
    || host === '127.0.0.1'
    || isLocalNetworkHost(host)
    || host.endsWith('.vercel.app');
}

function normalizeDomain(value, stripWww = false) {
  let domain = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/:\d+$/, '')
    .replace(/\.+$/, '');
  if (stripWww) domain = domain.replace(/^www\./, '');
  return domain;
}

function slugFromHost(host) {
  const match = host.match(/^([a-z0-9-]+)\.ownlybiz\.com$/i);
  return match && match[1] !== 'www' ? match[1] : '';
}

function cleanExpertSlug(value) {
  const slug = clean(value).toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,62}$/.test(slug)) return '';
  return RESERVED.has(slug) ? '' : slug;
}

function publicSlugSet(raw) {
  return new Set(
    String(raw || '')
      .split(',')
      .map((value) => clean(value) === '*' ? '*' : cleanExpertSlug(value))
      .filter(Boolean)
  );
}

function publicSlugSetHas(set, slug) {
  const cleanSlug = cleanExpertSlug(slug);
  return !!cleanSlug && (set.has(cleanSlug) || set.has('*'));
}

function firstPathSegment(req) {
  const rawPath = String((req.url || '/').split('?')[0] || '/').replace(/^\/+|\/+$/g, '');
  return rawPath.split('/').filter(Boolean)[0] || '';
}

function pathOnly(req) {
  return String((req.url || '/').split('?')[0] || '/') || '/';
}

function queryOnly(req) {
  const url = String(req.url || '');
  const index = url.indexOf('?');
  return index >= 0 ? url.slice(index) : '';
}

function queryExpertSlug(req) {
  try {
    return cleanExpertSlug(new URLSearchParams(queryOnly(req)).get('expert'));
  } catch (_) {
    return '';
  }
}

function queryFlag(req, name) {
  try {
    const value = new URLSearchParams(queryOnly(req)).get(name);
    return value === '1' || String(value || '').toLowerCase() === 'true';
  } catch (_) {
    return false;
  }
}

function isLegacyCpanelPath(req) {
  return /^\/cgi-sys(?:\/|$)/i.test(pathOnly(req));
}

function routeFromRequest(req, host) {
  const subdomainSlug = slugFromHost(host);
  if (subdomainSlug) return { kind: 'subdomain', slug: subdomainSlug };

  const platform = isPlatformHost(host);
  if (platform) {
    const querySlug = queryExpertSlug(req);
    if (querySlug) return { kind: 'query', slug: querySlug };
  }
  const first = firstPathSegment(req).toLowerCase();
  if (platform && first && !RESERVED.has(first)) return { kind: 'platform-path', slug: first };
  if (!platform) return { kind: 'custom-domain', slug: '' };
  return { kind: 'platform', slug: '' };
}

function primaryDomainFromExpert(expert) {
  return publicSite.primaryDomainFromExpert(expert);
}

function pathForPrimaryDomain(req, route) {
  let pathname = pathOnly(req) || '/';
  if (route && route.kind === 'platform-path') {
    const segments = pathname.split('/').filter(Boolean);
    segments.shift();
    pathname = '/' + segments.join('/');
  }
  return pathname === '' ? '/' : pathname;
}

function shouldRedirectToPrimary(host, route, primaryDomain) {
  if (!primaryDomain || !route) return false;
  if (route.kind === 'subdomain' || route.kind === 'platform-path') return true;
  if (route.kind === 'custom-domain') return normalizeDomain(host) !== primaryDomain;
  return false;
}

async function fetchJson(url, timeoutMs = 1800) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { accept: 'application/json' },
    });
    if (!response.ok) return null;
    return await response.json();
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchCachedPublicExpert(url, timeoutMs = 1800, ttlMs = 30000) {
  const now = Date.now();
  const cached = publicExpertProfileCache.get(url);
  if (cached && cached.expiresAt > now) return cached.value;
  const value = await fetchJson(url, timeoutMs);
  if (value) {
    publicExpertProfileCache.set(url, {
      value,
      expiresAt: now + ttlMs,
      staleUntil: now + Math.max(ttlMs * 4, 120000),
    });
    return value;
  }
  if (cached && cached.staleUntil > now) return cached.value;
  return null;
}

async function fetchCachedPublicOnDemand(slug) {
  const cleanSlug = clean(slug);
  if (!cleanSlug || !publicPreloadOnDemandEnabled(cleanSlug)) return null;
  const url = `${BACKEND}/api/on-demand/public/${encodeURIComponent(cleanSlug)}`;
  const value = await fetchCachedPublicExpert(url, 1400, 60000);
  return value && value.success !== false && value.available ? value : null;
}

async function resolveExpert(req, host) {
  return expertResolver.resolve(req, host);
}

function expertTitle(expert) {
  expert = expert || {};
  const explicit = clean(expert.meta_title);
  if (explicit && !/ownlybiz/i.test(explicit)) return trim(explicit, 70);
  const name = clean(expert.name || expert.footer_text, 'Independent Expert');
  const title = clean(expert.title, 'Private sessions');
  return trim(`${name} - ${title}`, 70);
}

function expertDescription(expert) {
  expert = expert || {};
  const fields = [
    expert.meta_description,
    expert.hero_tagline,
    expert.about_text,
    expert.bio,
    expert.tagline,
    expert.title,
  ];
  for (const field of fields) {
    const text = clean(field);
    if (text && !/ownlybiz/i.test(text)) return trim(text, 165);
  }
  return trim(`Book private chat, voice, or video sessions with ${clean(expert.name, 'this independent expert')}.`, 165);
}

function replaceTag(html, pattern, replacement) {
  return pattern.test(html)
    ? html.replace(pattern, () => replacement)
    : html.replace(/<\/head>/i, () => `${replacement}\n</head>`);
}

function setMeta(html, attr, name, content) {
  const safe = esc(content);
  const re = new RegExp(`<meta\\s+${attr}=["']${name}["'][^>]*>`, 'i');
  return replaceTag(html, re, `<meta ${attr}="${name}" content="${safe}">`);
}

function setCanonical(html, href) {
  const tag = `<link rel="canonical" href="${esc(href)}">`;
  return replaceTag(html, /<link\s+rel=["']canonical["'][^>]*>/i, tag);
}

function setFavicon(html, href) {
  const safe = esc(href);
  const tags = [
    `<link rel="icon" href="${safe}">`,
    `<link rel="apple-touch-icon" href="${safe}">`,
  ].join('\n');
  return /<\/head>/i.test(html) ? html.replace(/<\/head>/i, () => `${tags}\n</head>`) : `${tags}\n${html}`;
}

function whiteLabelAssetUrl(value, origin) {
  const url = clean(value);
  if (!url) return '';
  if (url.startsWith(`${BACKEND}/api/media/`)) return `${origin}${url.slice(BACKEND.length)}`;
  if (url.startsWith(`${BACKEND}/api/experts/favicon`)) return `${origin}${url.slice(BACKEND.length)}`;
  return url;
}

function injectSeo(html, seo) {
  html = html.replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${esc(seo.title)}</title>`);
  html = setMeta(html, 'name', 'description', seo.description);
  html = setMeta(html, 'name', 'robots', seo.robots);
  html = setMeta(html, 'property', 'og:title', seo.title);
  html = setMeta(html, 'property', 'og:description', seo.description);
  html = setMeta(html, 'property', 'og:type', 'website');
  html = setMeta(html, 'property', 'og:url', seo.canonical);
  html = setMeta(html, 'name', 'twitter:card', seo.image ? 'summary_large_image' : 'summary');
  html = setMeta(html, 'name', 'twitter:title', seo.title);
  html = setMeta(html, 'name', 'twitter:description', seo.description);
  if (seo.image) {
    html = setMeta(html, 'property', 'og:image', seo.image);
    html = setMeta(html, 'name', 'twitter:image', seo.image);
  }
  html = setCanonical(html, seo.canonical);
  return html;
}

function safeScriptJson(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

const PUBLIC_EXPERT_PRELOAD_FIELDS = [
  'id', 'user_id', 'slug', 'name', 'display_name', 'title', 'bio', 'about_text',
  'hero_tagline', 'footer_text', 'credentials', 'theme_color', 'theme_preset',
  'website_content', 'website_published', 'website_published_at', 'avatar_url',
  'logo_url', 'og_image_url', 'location', 'language', 'timezone', 'tags',
  'social_links', 'rate_chat', 'rate_voice', 'rate_video', 'chat_pm', 'voice_pm',
  'video_pm', 'free_minutes', 'chat_free_min', 'voice_free_min', 'video_free_min',
  'chat_free_min_available', 'voice_free_min_available',
  'video_free_min_available', 'free_minutes_available', 'avg_rating',
  'review_count', 'session_count', 'is_online', 'accept_offline',
  'payments_enabled', 'chat_enabled', 'voice_enabled', 'video_enabled',
  'service_pause', 'credit_amounts', 'credit_enabled', 'credit_no_expiration',
  'packages', 'meta_title', 'meta_description', 'allow_indexing',
  'primary_domain', 'ga4_id', 'gtm_id', 'meta_pixel_id', 'privacy_notice',
  'privacy_cookie_banner_enabled', 'privacy_contact_email',
];

function publicExpertPreloadData(expert, profile) {
  const preloaded = publicSite.publicExpertProjection(expert);
  if (Array.isArray(profile.packages) && !Array.isArray(preloaded.packages)) {
    preloaded.packages = profile.packages;
  }
  return preloaded;
}

function injectPublicExpertPreload(html, expertResult, host, onDemandResult) {
  const expert = expertResult && expertResult.expert;
  if (!expert || !(expert.name || expert.slug)) return html;

  const profile = (expertResult && expertResult.profile) || {};
  const preloadedExpert = publicExpertPreloadData(expert, profile);

  const payload = {
    version: 1,
    slug: clean(expert.slug || expertResult.slug),
    host: normalizeDomain(host, true),
    routeKind: expertResult && expertResult.route && expertResult.route.kind || '',
    expert: preloadedExpert,
  };
  const delivery = html.includes('data-ob-expert-delivery="1"');
  const firstPaint = delivery || publicFirstPaintEnabled(payload.slug)
    ? `window.__OB_PUBLIC_FIRST_PAINT__={slug:${safeScriptJson(payload.slug)}};`
    : '';
  const onDemand = onDemandResult
    ? `window.__OB_PRELOADED_ON_DEMAND__=${safeScriptJson(onDemandResult)};`
    : '';
  const script = `<script id="ob-public-expert-preload">${delivery ? 'window.__OB_EXPERT_DELIVERY__=true;' : ''}${firstPaint}window.__OB_PRELOADED_EXPERT__=${safeScriptJson(payload)};${onDemand}</script>`;
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head([^>]*)>/i, (_match, attributes) => `<head${attributes}>\n${script}`);
  return /<\/head>/i.test(html) ? html.replace(/<\/head>/i, () => `${script}\n</head>`) : `${script}\n${html}`;
}

function addHtmlClass(html, className) {
  return html.replace(/<html\b([^>]*)>/i, (match, attrs) => {
    const classMatch = attrs.match(/\sclass=(["'])(.*?)\1/i);
    if (classMatch) {
      const current = classMatch[2].split(/\s+/).filter(Boolean);
      if (!current.includes(className)) current.push(className);
      return match.replace(classMatch[0], () => ` class="${esc(current.join(' '))}"`);
    }
    return `<html${attrs} class="${esc(className)}">`;
  });
}

function publicFirstPaintPage(req, route) {
  const parts = pathOnly(req).replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
  if (route && route.kind === 'platform-path') parts.shift();
  return (parts[0] || 'home').toLowerCase();
}

function money(value, fallback) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) return fallback || '';
  return `$${amount.toFixed(2).replace(/\.00$/, '')}/min`;
}

function initials(name) {
  const parts = clean(name, 'Expert').split(/\s+/).filter(Boolean);
  return esc((parts[0] && parts[0][0] || 'E') + (parts[1] && parts[1][0] || ''));
}

function safeHex(value, fallback) {
  const color = clean(value);
  return /^#[0-9a-f]{3,8}$/i.test(color) ? color : fallback;
}

const PUBLIC_LITE_PALETTES = {
  warm: { accent: '#C4622D', action: '#FF6B47', status: '#637653', background: '#F7F1E8', surface: '#FFFDF8', text: '#241A15' },
  ocean: { accent: '#2B6CB0', action: '#4FD1C5', status: '#2563EB', background: '#F3F8FB', surface: '#FFFFFF', text: '#102033' },
  forest: { accent: '#2D5016', action: '#A3BE8C', status: '#2D8A4E', background: '#F4F7EF', surface: '#FFFFFA', text: '#142112' },
  midnight: { accent: '#6C5CE7', action: '#A29BFE', status: '#C8FF3D', background: '#0B0908', surface: '#1A1614', text: '#FAF7F2' },
  sunset: { accent: '#D35400', action: '#FF8A4C', status: '#84CC16', background: '#FFF4EA', surface: '#FFFFFF', text: '#27160E' },
  rose: { accent: '#BE185D', action: '#F472B6', status: '#22C55E', background: '#FFF1F5', surface: '#FFFFFF', text: '#2A101A' },
  slate: { accent: '#475569', action: '#64748B', status: '#22C55E', background: '#F8FAFC', surface: '#FFFFFF', text: '#111827' },
  charcoal: { accent: '#374151', action: '#94A3B8', status: '#86EFAC', background: '#111827', surface: '#1F2937', text: '#F9FAFB' },
};

function publicLitePalette(name) {
  return { ...(PUBLIC_LITE_PALETTES[clean(name).toLowerCase()] || PUBLIC_LITE_PALETTES.warm) };
}

function publicLiteRgb(hex) {
  const color = safeHex(hex, '');
  if (!color || color.length < 7) return null;
  return {
    r: parseInt(color.slice(1, 3), 16),
    g: parseInt(color.slice(3, 5), 16),
    b: parseInt(color.slice(5, 7), 16),
  };
}

function publicLiteAlpha(hex, alpha, fallback) {
  const rgb = publicLiteRgb(hex);
  return rgb ? `rgba(${rgb.r},${rgb.g},${rgb.b},${alpha})` : fallback;
}

function publicLiteColorChannel(value) {
  const channel = value / 255;
  return channel <= 0.03928 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
}

function publicLiteLuminance(hex) {
  const rgb = publicLiteRgb(hex);
  if (!rgb) return null;
  return 0.2126 * publicLiteColorChannel(rgb.r)
    + 0.7152 * publicLiteColorChannel(rgb.g)
    + 0.0722 * publicLiteColorChannel(rgb.b);
}

function publicLiteContrast(foreground, background) {
  const fg = publicLiteLuminance(foreground);
  const bg = publicLiteLuminance(background);
  if (fg === null || bg === null) return 0;
  const high = Math.max(fg, bg);
  const low = Math.min(fg, bg);
  return (high + 0.05) / (low + 0.05);
}

function publicLiteReadableOn(hex) {
  const luminance = publicLiteLuminance(hex);
  return luminance !== null && luminance >= 0.58 ? '#0B0908' : '#FFFDF8';
}

function publicLiteReadableText(tokens, dark) {
  const requested = safeHex(tokens.text, '');
  const fallback = dark ? '#F8F3EA' : '#241A15';
  if (requested && publicLiteContrast(requested, tokens.background) >= 4.5 && publicLiteContrast(requested, tokens.surface) >= 4.5) {
    return requested;
  }
  return fallback;
}

function publicLiteDesign(expert, wc) {
  const base = publicLitePalette(expert && expert.theme_preset);
  const saved = wc && wc.design_tokens || {};
  const tokens = {
    accent: safeHex(saved.accent || (expert && expert.theme_color), base.accent),
    action: safeHex(saved.action, base.action),
    status: safeHex(saved.status, base.status),
    background: safeHex(saved.background, base.background),
    surface: safeHex(saved.surface, base.surface),
    text: safeHex(saved.text, base.text),
  };
  const requestedMode = clean(wc && wc.site_mode, '').toLowerCase();
  const bgLuminance = publicLiteLuminance(tokens.background);
  const dark = requestedMode === 'dark' || (requestedMode !== 'light' && bgLuminance !== null && bgLuminance < 0.42);
  tokens.text = publicLiteReadableText(tokens, dark);
  return {
    mode: dark ? 'dark' : 'light',
    bg: tokens.background,
    surface: tokens.surface,
    text: tokens.text,
    accent: tokens.accent,
    action: tokens.action,
    status: tokens.status,
    muted: publicLiteAlpha(tokens.text, dark ? 0.78 : 0.74, dark ? 'rgba(248,243,234,.78)' : 'rgba(36,26,21,.74)'),
    soft: publicLiteAlpha(tokens.text, dark ? 0.05 : 0.035, dark ? 'rgba(255,255,255,.05)' : 'rgba(36,26,21,.035)'),
    border: publicLiteAlpha(tokens.text, dark ? 0.16 : 0.14, dark ? 'rgba(248,243,234,.16)' : 'rgba(36,26,21,.14)'),
    actionSoft: publicLiteAlpha(tokens.action, dark ? 0.20 : 0.14, 'rgba(233,121,74,.18)'),
    actionBorder: publicLiteAlpha(tokens.action, dark ? 0.72 : 0.46, 'rgba(233,121,74,.72)'),
    actionText: publicLiteReadableOn(tokens.action),
    statusSoft: publicLiteAlpha(tokens.status, dark ? 0.16 : 0.12, 'rgba(34,197,94,.12)'),
    statusBorder: publicLiteAlpha(tokens.status, dark ? 0.38 : 0.28, 'rgba(34,197,94,.35)'),
    shadow: dark ? '0 24px 90px rgba(0,0,0,.22)' : '0 18px 55px rgba(20,17,15,.10)',
  };
}

function publicLiteEnabled(slug) {
  return publicSlugSetHas(PUBLIC_LITE_EXPERT_SLUGS, slug);
}

function publicFirstPaintEnabled(slug) {
  return publicSlugSetHas(PUBLIC_FIRST_PAINT_SLUGS, slug);
}

function publicPreloadOnDemandEnabled(slug) {
  return publicFirstPaintEnabled(slug) || publicLiteEnabled(slug);
}

function publicLiteRequestOrigin(req, host) {
  const proto = clean(req.headers['x-forwarded-proto'], host && /^(localhost|127\.0\.0\.1)(?::|$)/.test(host) ? 'http' : 'https')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return `${proto || 'https'}://${host || 'ownlybiz.com'}`;
}

function publicLitePath(route, page) {
  const cleanPage = clean(page || 'home').toLowerCase();
  const suffix = cleanPage === 'home' ? '' : `/${encodeURIComponent(cleanPage)}`;
  if (route && route.kind === 'platform-path') return `/${encodeURIComponent(route.slug || '')}${suffix}`.replace(/\/+$/, '') || '/';
  return suffix || '/';
}

function publicLitePage(req, route) {
  const page = publicFirstPaintPage(req, route);
  return ['home', 'about', 'services', 'reviews', 'book', 'contact'].includes(page) ? page : 'home';
}

function publicLiteBoolean(value, fallback = true) {
  if (value === undefined || value === null || value === '') return !!fallback;
  if (value === false || value === 0) return false;
  return !['0', 'false', 'off', 'no', 'disabled'].includes(String(value).trim().toLowerCase());
}

function publicLiteMoneyCents(cents, currency = 'USD') {
  const amount = Number(cents);
  if (!Number.isFinite(amount) || amount <= 0) return '';
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: clean(currency, 'USD').toUpperCase(),
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount / 100);
  } catch (_) {
    return `$${(amount / 100).toFixed(2)}`;
  }
}

function publicLiteFirstName(name) {
  return clean(name, 'Expert').split(/\s+/)[0] || 'Expert';
}

function publicLiteRate(expert, channel, fallback) {
  const keys = [`rate_${channel}`, `${channel}_pm`, `${channel}_rate`];
  if (channel === 'chat') keys.push('rate', 'rate_per_min');
  for (const key of keys) {
    const amount = Number(expert && expert[key]);
    if (Number.isFinite(amount) && amount > 0) return `$${amount.toFixed(2)}/min`;
  }
  return fallback;
}

function publicLiteFree(expert, channel) {
  const keys = channel === 'chat'
    ? ['chat_free_min_available', 'chat_free_min', 'free_minutes_available', 'free_minutes']
    : [`${channel}_free_min_available`, `${channel}_free_min`];
  for (const key of keys) {
    const value = Number(expert && expert[key]);
    if (Number.isFinite(value) && value > 0) return `${Math.round(value)} min free`;
  }
  return '';
}

function publicLiteTextBlock(value, fallback = '') {
  const text = clean(value, fallback);
  if (!text) return [];
  return text
    .split(/\n{2,}/)
    .map((part) => clean(part))
    .filter(Boolean)
    .slice(0, 8);
}

function publicLiteOnDemand(onDemandResult) {
  if (!onDemandResult || !onDemandResult.available || !Array.isArray(onDemandResult.buckets) || !onDemandResult.buckets.length) return null;
  const settings = onDemandResult.settings || {};
  const buckets = onDemandResult.buckets.map((bucket) => ({
    id: clean(bucket.id || bucket.bucket_id || bucket.name),
    label: clean(bucket.label || bucket.name || bucket.title, 'Written answer'),
    price: publicLiteMoneyCents(bucket.price_cents, bucket.currency || 'USD'),
    price_cents: Number(bucket.price_cents || 0),
    currency: clean(bucket.currency, 'USD'),
  })).filter((bucket) => bucket.id || bucket.label);
  if (!buckets.length) return null;
  return {
    label: clean(settings.public_label, 'Written Reading'),
    intro: clean(settings.intro_text, 'Send one private question and receive a written answer.'),
    delivery: clean(settings.delivery_policy, 'Your private reading is delivered securely after login.'),
    placement: settings.placement || {},
    buckets,
  };
}

function liveStatusLabel(expert) {
  const live = expert.live_availability;
  if (live?.status === 'busy') return 'Busy now';
  if (live?.status === 'offline') return 'Offline';
  return 'Checking availability';
}

function publicLiteServiceCard(item) {
  const disabled = item.disabled ? ' is-disabled' : '';
  const attrDisabled = item.disabled ? ' aria-disabled="true" disabled' : '';
  const liveChannel = item.channel ? ` data-live-channel="${esc(item.channel)}"` : '';
  const action = item.disabled && !item.channel ? '' : ` onclick="${esc(item.action)}"`;
  if (item.channel) {
    return `<button type="button" class="ob-lite-card ob-lite-card-${item.kind}${disabled}"${liveChannel}${attrDisabled}${action}>
      <span class="ob-lite-card-title">${esc(item.title)}</span>
      ${item.copy ? `<span class="ob-lite-card-copy">${esc(item.copy)}</span>` : ''}
      <span class="ob-lite-card-price">${esc(item.price || '')}</span>
      ${item.free ? `<span class="ob-lite-free">${esc(item.free)}</span>` : ''}
      <span class="ob-lite-start">${item.disabled ? 'Unavailable now' : 'Start'}</span>
    </button>`;
  }
  if (item.kind === 'written') {
    return `<button type="button" class="ob-lite-card ob-lite-card-written${disabled}"${attrDisabled}${action}>
      <span class="ob-lite-badge">WR</span>
      <span class="ob-lite-card-title">${esc(item.title)}</span>
      <span class="ob-lite-card-copy">${esc(item.copy)}</span>
      <span class="ob-lite-card-price">${esc(item.price || '')}</span>
    </button>`;
  }
  if (item.kind === 'schedule') {
    return `<button type="button" class="ob-lite-card ob-lite-card-schedule${disabled}"${attrDisabled}${action}>
      <span class="ob-lite-badge ob-lite-badge-cal">CAL</span>
      <span class="ob-lite-card-title">${esc(item.title)}</span>
      <span class="ob-lite-card-copy">${esc(item.copy)}</span>
      <span class="ob-lite-card-price">${esc(item.status || '')}</span>
    </button>`;
  }
  return `<button type="button" class="ob-lite-service${disabled}"${attrDisabled}${action}>
    <span class="ob-lite-service-icon">${esc(item.icon)}</span>
    <span><strong>${esc(item.title)}</strong><small>${esc(item.copy)}</small></span>
    <em>${esc(item.price || item.status || '')}</em>
  </button>`;
}

function renderPublicLitePage(expertResult, req, host, onDemandResult) {
  const expert = expertResult && expertResult.expert;
  if (!expert || !(expert.name || expert.slug)) return '';
  const route = expertResult.route || {};
  const origin = publicLiteRequestOrigin(req, host);
  const page = publicLitePage(req, route);
  const slug = clean(expert.slug || expertResult.slug);
  const wc = websiteContent(expert);
  const design = publicLiteDesign(expert, wc);
  const name = clean(expert.name || expert.display_name, 'Independent Expert');
  const firstName = publicLiteFirstName(name);
  const title = clean(expert.title || expert.category || expert.specialty || expert.tagline || expert.subtitle, 'Expert');
  const tagline = clean(wc.hero_tagline || expert.hero_tagline || expert.tagline || expert.about_text || expert.bio, `Private sessions with ${name}.`);
  const logo = whiteLabelAssetUrl(wc.logo_image || expert.logo_url || wc.profile_image || expert.avatar_url || '', origin);
  const profileImage = whiteLabelAssetUrl(
    expert.photo_url || expert.profile_photo || expert.avatar_url || expert.image_url || expert.photo || expert.photoUrl || wc.profile_image || expert.logo_url || wc.logo_image || '',
    origin
  );
  const favicon = expertFaviconUrl(expert, req, host, origin);
  const online = Number(expert.is_online) === 1 || expert.is_online === true;
  const paid = publicLiteBoolean(expert.payments_enabled, false);
  const rawOnDemand = publicLiteOnDemand(onDemandResult);
  const onDemand = rawOnDemand && (
    page === 'services' ? rawOnDemand.placement.services !== false
      : page === 'book' ? rawOnDemand.placement.book === true
        : rawOnDemand.placement.home !== false
  ) ? rawOnDemand : null;
  const chatEnabled = paid && online && publicLiteBoolean(expert.chat_enabled, true) && expert.live_availability?.channels?.chat === true;
  const voiceEnabled = paid && online && publicLiteBoolean(expert.voice_enabled, true) && expert.live_availability?.channels?.voice === true;
  const videoEnabled = paid && online && publicLiteBoolean(expert.video_enabled, true) && expert.live_availability?.channels?.video === true;
  const scheduleEnabled = paid && (online || publicLiteBoolean(expert.accept_offline, true));
  const rating = Number(expert.avg_rating) > 0
    ? `${Number(expert.avg_rating).toFixed(1)} star${Number(expert.review_count) ? ` · ${Number(expert.review_count)} ratings` : ''}`
    : 'New expert';
  const avatar = profileImage
    ? `<img src="${esc(profileImage)}" alt="" width="96" height="96" decoding="async" loading="${page === 'book' || page === 'home' ? 'eager' : 'lazy'}">`
    : `<span>${initials(name)}</span>`;
  const navItems = ['home', 'about', 'services', 'reviews', 'book', 'contact'];
  const nav = navItems.map((item) => {
    const label = item === 'home' ? 'Home' : item === 'book' ? clean((wc.nav_labels || {}).book, 'Book a Session') : clean((wc.nav_labels || {})[item], item[0].toUpperCase() + item.slice(1));
    const active = item === page ? ' aria-current="page"' : '';
    return `<a${active} href="${esc(publicLitePath(route, item))}">${esc(label)}</a>`;
  }).join('');
  const fullHref = `${pathOnly(req)}${queryOnly(req) ? `${queryOnly(req)}&full=1` : '?full=1'}`;
  const liveCards = paid ? [
    {
      kind: 'chat',
      title: `Chat with ${firstName} now`,
      copy: 'Private live text session',
      price: publicLiteRate(expert, 'chat', '$3.50/min'),
      free: publicLiteFree(expert, 'chat'),
      channel: 'chat',
      action: "obLiteOpenLive('chat')",
      disabled: !chatEnabled,
    },
    {
      kind: 'live',
      title: 'Call',
      price: publicLiteRate(expert, 'voice', '$4.50/min'),
      free: publicLiteFree(expert, 'voice'),
      channel: 'voice',
      action: "obLiteOpenLive('voice')",
      disabled: !voiceEnabled,
    },
    {
      kind: 'live',
      title: 'Video',
      price: publicLiteRate(expert, 'video', '$6.00/min'),
      free: publicLiteFree(expert, 'video'),
      channel: 'video',
      action: "obLiteOpenLive('video')",
      disabled: !videoEnabled,
    },
  ] : [];
  if (onDemand) {
    liveCards.push({
      kind: 'written',
      title: onDemand.label,
      copy: 'Send one private question. Delivered securely after login.',
      price: onDemand.buckets[0] && onDemand.buckets[0].price ? `from ${onDemand.buckets[0].price}` : 'Written answer',
      action: 'obLiteOpenWritten()',
    });
  }
  const scheduleCard = scheduleEnabled ? {
      kind: 'schedule',
      title: 'Book a live session',
      copy: 'Choose a time that works for you.',
      status: 'Schedule',
      action: 'obLiteOpenSchedule()',
    } : null;
  const bookItems = scheduleCard ? liveCards.concat(scheduleCard) : liveCards.slice();
  const unavailableReason = !paid
    ? 'This expert is not accepting paid sessions yet. Please check back later.'
    : (!bookItems.length ? 'This expert is not accepting sessions right now. Please check back later.' : '');
  const bookCards = bookItems.length
    ? bookItems.map(publicLiteServiceCard).join('')
    : `<div class="ob-lite-unavailable"><strong>Sessions are not available yet</strong><span>${esc(unavailableReason)}</span></div>`;
  const serviceCards = liveCards.map(publicLiteServiceCard).join('');
  const aboutParagraphs = publicLiteTextBlock(expert.about_text || expert.bio || wc.about_body, tagline)
    .map((paragraph) => `<p>${esc(paragraph)}</p>`).join('');
  const pageTitle = {
    home: name,
    about: clean(wc.about_title, `About ${name}`),
    services: clean(wc.svc_title, 'Services & Rates'),
    reviews: 'Reviews',
    book: 'How would you like to connect?',
    contact: clean(wc.contact_heading, `Contact ${name}`),
  }[page];
  const pageBodies = {
    home: `<section class="ob-lite-hero">
      <div class="ob-lite-photo">${avatar}</div>
      <div>
        <p class="ob-lite-kicker" data-live-status>${esc(liveStatusLabel(expert))}</p>
        <h1>${esc(name)}</h1>
        <p>${esc(tagline)}</p>
        <div class="ob-lite-actions"><a class="ob-lite-primary" href="${esc(publicLitePath(route, 'book'))}">Book a Session</a><a class="ob-lite-secondary" href="${esc(publicLitePath(route, 'services'))}">View Services</a></div>
      </div>
    </section>
    <section class="ob-lite-section"><h2>${esc(clean(wc.svc_title, 'Choose your session'))}</h2><div class="ob-lite-services">${serviceCards}</div></section>`,
    about: `<section class="ob-lite-section ob-lite-split"><div><h1>${esc(pageTitle)}</h1>${aboutParagraphs}</div><div class="ob-lite-photo large">${avatar}</div></section>`,
    services: `<section class="ob-lite-section"><h1>${esc(pageTitle)}</h1><p>${esc(clean(wc.svc_subtitle, 'Choose the format that fits your question.'))}</p><div class="ob-lite-services stacked">${serviceCards}</div></section>`,
    reviews: `<section class="ob-lite-section"><h1>Reviews</h1><div class="ob-lite-review"><div class="ob-lite-stars">★★★★★</div><strong>${esc(rating)}</strong><p>${esc(Number(expert.review_count) > 0 ? 'Client feedback from completed sessions.' : `${name} is ready for first reviews on this site.`)}</p></div></section>`,
    book: `<section class="ob-lite-book-head">
      <div class="ob-lite-profile"><div class="ob-lite-photo small">${avatar}</div><div><h2>${esc(name)}</h2><p>${esc(title)}</p><div class="ob-lite-stars">★★★★★ <span>${esc(rating)}</span></div></div></div>
      <h1>How would you like to connect?</h1>
      <p>Start now, send a private written question, or reserve time for later.</p>
    </section><section class="ob-lite-book-grid">${bookCards}</section>`,
    contact: `<section class="ob-lite-section"><h1>${esc(pageTitle)}</h1><div class="ob-lite-contact">
      <p>${esc(clean(wc.contact_desc, 'For fastest support, book a session through this site.'))}</p>
      <div><strong>Email</strong><span>${esc(clean(wc.contact_email || expert.privacy_contact_email, 'Use the booking form'))}</span></div>
      <div><strong>Location</strong><span>${esc(clean(wc.contact_location || expert.location, 'Remote sessions'))}</span></div>
      <div><strong>Hours</strong><span>${esc(clean(wc.contact_hours, 'Flexible availability'))}</span></div>
    </div></section>`,
  };
  const config = {
    slug,
    name,
    firstName,
    title,
    backend: BACKEND,
    fullHref,
    live: {
      chat: { label: `Chat with ${firstName}`, enabled: chatEnabled, offered: paid && publicLiteBoolean(expert.chat_enabled, true), price: publicLiteRate(expert, 'chat', '$3.50/min'), free: publicLiteFree(expert, 'chat') },
      voice: { label: 'Call', enabled: voiceEnabled, offered: paid && publicLiteBoolean(expert.voice_enabled, true), price: publicLiteRate(expert, 'voice', '$4.50/min'), free: publicLiteFree(expert, 'voice') },
      video: { label: 'Video', enabled: videoEnabled, offered: paid && publicLiteBoolean(expert.video_enabled, true), price: publicLiteRate(expert, 'video', '$6.00/min'), free: publicLiteFree(expert, 'video') },
    },
    onDemand,
  };
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
  <title>${esc(expertTitle(expert))}</title>
  <meta name="description" content="${esc(expertDescription(expert))}">
  <meta name="robots" content="noindex,follow,max-image-preview:large">
  <link rel="canonical" href="${esc(origin + pathOnly(req))}">
  <link rel="icon" href="${esc(favicon)}">
  <link rel="apple-touch-icon" href="${esc(favicon)}">
  ${profileImage && (page === 'book' || page === 'home') ? `<link rel="preload" as="image" href="${esc(profileImage)}">` : ''}
  <style>
    :root{color-scheme:${design.mode};--bg:${design.bg};--surface:${design.surface};--text:${design.text};--muted:${design.muted};--border:${design.border};--soft:${design.soft};--accent:${design.accent};--action:${design.action};--action-soft:${design.actionSoft};--action-border:${design.actionBorder};--action-text:${design.actionText};--status:${design.status};--status-soft:${design.statusSoft};--status-border:${design.statusBorder};--shadow:${design.shadow};font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
    *{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font-family:inherit}a{color:inherit;text-decoration:none}button,input,textarea,select{font:inherit}
    .ob-lite-nav{height:60px;display:flex;align-items:center;justify-content:space-between;gap:14px;padding:0 clamp(16px,4vw,40px);border-bottom:1px solid var(--border);background:var(--bg);position:sticky;top:0;z-index:20}
    .ob-lite-brand{display:flex;align-items:center;gap:10px;min-width:0;font-weight:650;flex:1 1 auto}.ob-lite-brand img{width:32px;height:32px;border-radius:8px;object-fit:cover}.ob-lite-brand span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .ob-lite-links{display:none;position:absolute;top:60px;right:16px;width:min(320px,calc(100vw - 32px));z-index:50;background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:8px;box-shadow:0 24px 80px rgba(0,0,0,.28);grid-template-columns:1fr}.ob-lite-links a{white-space:nowrap;padding:11px 12px;border-radius:8px;color:var(--muted);font-size:14px;font-weight:520}.ob-lite-links a[aria-current="page"]{color:var(--action)}.ob-lite-menu-open .ob-lite-links{display:grid}
    .ob-lite-nav-actions{display:flex;align-items:center;gap:8px;flex:0 0 auto}.ob-lite-status{display:inline-flex;align-items:center;gap:7px;border:1px solid var(--status-border);background:var(--status-soft);border-radius:999px;padding:8px 13px;color:var(--status);font-size:12px;font-weight:650;line-height:1}.ob-lite-status:before{content:"";width:9px;height:9px;border-radius:50%;background:var(--status)}.ob-lite-status.is-offline{border-color:var(--border);background:var(--soft);color:var(--muted)}.ob-lite-status.is-offline:before{background:var(--muted)}.ob-lite-login{height:38px;border:1px solid var(--border);background:var(--surface);color:var(--text);border-radius:8px;padding:0 16px;font-weight:650}.ob-lite-menu-btn{width:42px;height:38px;border:0;background:transparent;color:var(--text);display:flex;align-items:center;justify-content:center;flex-direction:column;gap:5px}.ob-lite-menu-btn span{width:26px;height:3px;border-radius:2px;background:currentColor;display:block}
    main{width:min(720px,100%);margin:0 auto;padding:clamp(28px,5vw,44px) 16px 72px}.ob-lite-hero{display:grid;grid-template-columns:minmax(180px,280px) minmax(0,1fr);gap:clamp(20px,5vw,54px);align-items:center;min-height:calc(100svh - 124px)}
    h1{font-size:clamp(34px,7vw,64px);line-height:1.02;letter-spacing:0;margin:0 0 14px;font-weight:560}h2{font-size:clamp(24px,4vw,34px);line-height:1.08;letter-spacing:0;margin:0 0 12px}p{color:var(--muted);line-height:1.6;margin:0 0 16px}.ob-lite-kicker{color:var(--status);font-size:13px;font-weight:600;text-transform:uppercase;letter-spacing:.08em;margin-bottom:8px}
    .ob-lite-photo{aspect-ratio:1;border-radius:22px;overflow:hidden;background:var(--surface);border:1px solid var(--border);display:flex;align-items:center;justify-content:center;font-size:42px;font-weight:650;color:var(--text);box-shadow:var(--shadow)}.ob-lite-photo img{width:100%;height:100%;object-fit:cover}.ob-lite-photo.small{width:76px;height:76px;border-radius:14px;font-size:22px}.ob-lite-photo.large{width:min(320px,100%);margin:auto}
    .ob-lite-actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:28px}.ob-lite-primary,.ob-lite-secondary,.ob-lite-modal button,.ob-lite-service{border-radius:8px}.ob-lite-primary,.ob-lite-secondary{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 18px;font-weight:650}.ob-lite-primary{background:var(--action);color:var(--action-text)}.ob-lite-secondary{border:1px solid var(--border);background:var(--surface);color:var(--text)}
    .ob-lite-section{padding:22px 0}.ob-lite-split{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(180px,.9fr);gap:36px;align-items:start}.ob-lite-services{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-top:18px}.ob-lite-services.stacked{grid-template-columns:1fr}
    .ob-lite-service{width:100%;min-height:92px;border:1px solid var(--border);background:var(--surface);color:var(--text);display:grid;grid-template-columns:44px minmax(0,1fr) auto;gap:12px;align-items:center;text-align:left;padding:14px 16px;cursor:pointer}.ob-lite-service:not(.is-disabled):hover{border-color:var(--action);transform:translateY(-1px)}.ob-lite-service.is-disabled{opacity:.54;cursor:default}.ob-lite-service-icon{width:44px;height:44px;border-radius:999px;background:var(--soft);border:1px solid var(--border);display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:650;color:var(--accent)}.ob-lite-service strong{display:block;font-size:16px;font-weight:600}.ob-lite-service small{display:block;color:var(--muted);line-height:1.45;margin-top:4px}.ob-lite-service em{font-style:normal;color:var(--action);font-size:13px;font-weight:600;white-space:nowrap}
    .ob-lite-profile{display:grid;grid-template-columns:76px minmax(0,1fr);gap:14px;align-items:center;margin-bottom:22px}.ob-lite-profile h2{margin:0 0 4px;font-weight:650}.ob-lite-profile p{font-size:13px;margin:0 0 6px}.ob-lite-stars{color:#f59e0b;font-weight:650;font-size:13px}.ob-lite-stars span{color:var(--text);margin-left:5px;font-weight:600}.ob-lite-book-head{max-width:760px}.ob-lite-book-head>h1{font-size:clamp(32px,6vw,42px);font-weight:360;line-height:1.12;margin-bottom:8px}.ob-lite-book-grid{background:var(--surface);border:1px solid var(--border);border-radius:18px;padding:14px;box-shadow:var(--shadow);display:grid;grid-template-columns:1fr 1fr;gap:10px;max-width:760px}
    .ob-lite-card{border:1px solid var(--border);background:var(--soft);color:var(--text);border-radius:12px;text-align:left;cursor:pointer;padding:15px 22px;min-height:78px}.ob-lite-card.is-disabled{cursor:default}.ob-lite-card:not(.is-disabled):hover{border-color:var(--action-border)}.ob-lite-card-title{display:block;font-size:16px;line-height:1.15;font-weight:600}.ob-lite-card-copy{display:block;color:var(--muted);font-size:14px;line-height:1.35;font-weight:500}.ob-lite-card-price{display:block;color:var(--action);font-size:15px;font-weight:600;white-space:nowrap}.ob-lite-free{display:inline-flex;align-items:center;justify-content:center;width:max-content;border-radius:999px;background:var(--action-soft);color:var(--action);font-size:13px;font-weight:600;padding:4px 10px;white-space:nowrap}.ob-lite-start{display:inline-flex;align-items:center;justify-content:center;background:var(--action);color:var(--action-text);border-radius:999px;font-size:15px;font-weight:650;min-width:116px;height:36px;white-space:nowrap}.ob-lite-card-chat{grid-column:1/-1;display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"title price" "copy free" "copy start";gap:5px 16px;align-items:center;min-height:102px}.ob-lite-card-chat.is-disabled{grid-template-columns:1fr;grid-template-areas:"title" "copy";min-height:78px}.ob-lite-card-chat .ob-lite-card-title{grid-area:title}.ob-lite-card-chat .ob-lite-card-copy{grid-area:copy}.ob-lite-card-chat .ob-lite-card-price{grid-area:price;color:var(--text);font-size:16px}.ob-lite-card-chat .ob-lite-free{grid-area:free;justify-self:end}.ob-lite-card-chat .ob-lite-start{grid-area:start;justify-self:end}.ob-lite-card-live{display:grid;grid-template-columns:minmax(0,1fr) 58px;grid-template-areas:"title start" "price start" "free free";gap:8px 8px;align-items:center;min-height:92px}.ob-lite-card-live.is-disabled{display:flex;flex-direction:column;align-items:flex-start;justify-content:center;gap:4px;min-height:76px}.ob-lite-card-live.is-disabled .ob-lite-card-title{color:var(--muted)}.ob-lite-card-live .ob-lite-card-title{grid-area:title;font-size:18px}.ob-lite-card-live .ob-lite-card-price{grid-area:price;color:var(--text);font-size:14px}.ob-lite-card-live .ob-lite-free{grid-area:free}.ob-lite-card-live .ob-lite-start{grid-area:start;min-width:58px;height:32px;font-size:13px}.ob-lite-card-written,.ob-lite-card-schedule{grid-column:1/-1;display:grid;grid-template-columns:44px minmax(0,1fr) auto;grid-template-areas:"badge title price" "badge copy price";gap:4px 12px;align-items:center;min-height:84px}.ob-lite-badge{grid-area:badge;width:42px;height:42px;border-radius:999px;border:1px solid var(--action-border);display:flex;align-items:center;justify-content:center;color:var(--action);font-size:12px;font-weight:600;background:var(--action-soft)}.ob-lite-badge-cal{border-color:var(--status-border);background:var(--status-soft);color:var(--status)}.ob-lite-card-written .ob-lite-card-title,.ob-lite-card-schedule .ob-lite-card-title{grid-area:title}.ob-lite-card-written .ob-lite-card-copy,.ob-lite-card-schedule .ob-lite-card-copy{grid-area:copy}.ob-lite-card-written .ob-lite-card-price,.ob-lite-card-schedule .ob-lite-card-price{grid-area:price;justify-self:end}.ob-lite-card-schedule .ob-lite-card-price{color:var(--status)}
    .ob-lite-unavailable{grid-column:1/-1;border:1px solid var(--border);background:var(--soft);border-radius:12px;padding:28px;text-align:center}.ob-lite-unavailable strong{display:block;font-size:26px;line-height:1.15;font-weight:600}.ob-lite-unavailable span{display:block;color:var(--muted);font-size:15px;line-height:1.55;margin-top:8px}
    .ob-lite-review,.ob-lite-contact{border:1px solid var(--border);background:var(--surface);border-radius:12px;padding:20px}.ob-lite-contact{display:grid;gap:12px}.ob-lite-contact div{border-top:1px solid var(--border);padding-top:12px}.ob-lite-contact strong{display:block}.ob-lite-contact span{display:block;color:var(--muted);margin-top:3px}
    .ob-lite-modal{position:fixed;inset:0;background:rgba(0,0,0,.62);display:none;align-items:center;justify-content:center;padding:16px;z-index:40}.ob-lite-modal.is-open{display:flex}.ob-lite-sheet{width:min(620px,100%);max-height:90svh;overflow:auto;background:var(--surface);color:var(--text);border:1px solid var(--border);border-radius:14px;padding:22px;box-shadow:var(--shadow)}.ob-lite-sheet-head{display:flex;justify-content:space-between;gap:14px;align-items:flex-start}.ob-lite-close{border:1px solid var(--border);background:var(--bg);color:var(--text);width:40px;height:40px;font-weight:650}.ob-lite-field{display:grid;gap:6px;margin-top:12px}.ob-lite-field span{font-size:13px;font-weight:600}.ob-lite-field input,.ob-lite-field textarea,.ob-lite-field select{width:100%;border:1px solid var(--border);border-radius:8px;background:var(--bg);color:var(--text);padding:11px 12px;min-height:42px}.ob-lite-field textarea{min-height:92px;resize:vertical}.ob-lite-buckets{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:14px 0}.ob-lite-bucket{border:1px solid var(--border);background:var(--bg);color:var(--text);padding:12px;border-radius:8px;text-align:left}.ob-lite-bucket.is-active{border-color:var(--action);box-shadow:inset 0 0 0 1px var(--action)}.ob-lite-submit{border:0;background:var(--action);color:var(--action-text);padding:12px 16px;font-weight:650;margin-top:16px}.ob-lite-note{font-size:13px;color:var(--muted);line-height:1.55;margin-top:10px}
    .ob-lite-footer{border-top:1px solid var(--action-soft);background:var(--bg);color:var(--muted);padding:36px 28px;font-size:15px;line-height:1.65}.ob-lite-footer-inner{width:min(720px,100%);margin:0 auto}
    @media(max-width:720px){.ob-lite-nav{padding:0 14px}.ob-lite-brand span{max-width:145px;font-size:15px}.ob-lite-links{left:10px;right:10px;width:auto}.ob-lite-status{padding:8px 12px}.ob-lite-login{padding:0 14px}.ob-lite-hero,.ob-lite-split{grid-template-columns:1fr;min-height:0}.ob-lite-photo{width:min(260px,100%);margin:0 auto}.ob-lite-services,.ob-lite-buckets{grid-template-columns:1fr}.ob-lite-service{grid-template-columns:38px minmax(0,1fr);min-height:86px}.ob-lite-service em{grid-column:2}.ob-lite-book-grid{border-radius:16px;grid-template-columns:1fr 1fr;padding:14px}.ob-lite-profile{grid-template-columns:62px minmax(0,1fr);gap:14px}.ob-lite-photo.small{width:62px;height:62px}.ob-lite-card{padding:14px 16px}.ob-lite-book-head>h1{font-size:34px}.ob-lite-start{height:34px}.ob-lite-card-live{padding:14px 12px}.ob-lite-card-live .ob-lite-start{min-width:58px;height:32px}}
    @media(max-width:420px){main{padding-left:14px;padding-right:14px}.ob-lite-card-chat{grid-template-columns:minmax(0,1fr) auto;gap:4px 12px}.ob-lite-card-live{grid-template-columns:minmax(0,1fr) 58px;gap:8px 8px}.ob-lite-card-price{font-size:14px}.ob-lite-card-copy{font-size:13px}.ob-lite-login{height:36px}.ob-lite-status{height:36px}.ob-lite-menu-btn{width:36px}}
  </style>
</head>
<body>
  <nav class="ob-lite-nav">
    <a class="ob-lite-brand" href="${esc(publicLitePath(route, 'home'))}">${logo ? `<img src="${esc(logo)}" alt="">` : ''}<span>${esc(name)}</span></a>
    <div class="ob-lite-links">${nav}</div>
    <div class="ob-lite-nav-actions"><div class="ob-lite-status${online ? '' : ' is-offline'}">${esc(liveStatusLabel(expert))}</div><button class="ob-lite-login" type="button" onclick="location.href='/login'">Log In</button><button class="ob-lite-menu-btn" type="button" aria-label="Menu" onclick="obLiteToggleMenu()"><span></span><span></span><span></span></button></div>
  </nav>
  <main>${pageBodies[page]}</main>
  <footer class="ob-lite-footer"><div class="ob-lite-footer-inner">⚖️ ${esc(clean(wc.footer_disclaimer, 'Services are provided by the independent expert.'))}<br><br>© 2026 ${esc(name)} Readings.</div></footer>
  <div class="ob-lite-modal" id="ob-lite-modal" aria-hidden="true"><div class="ob-lite-sheet" role="dialog" aria-modal="true" aria-labelledby="ob-lite-modal-title"><div class="ob-lite-sheet-head"><div><h2 id="ob-lite-modal-title"></h2><p id="ob-lite-modal-copy"></p></div><button class="ob-lite-close" type="button" onclick="obLiteClose()">x</button></div><div id="ob-lite-modal-body"></div></div></div>
  <script>window.__OB_PUBLIC_LITE__=${safeScriptJson(config)};</script>
  <script src="/assets/live-session-availability.js?v=availability-20261216"></script>
  <script>
  (function(){
    var cfg = window.__OB_PUBLIC_LITE__ || {};
    var modal = document.getElementById('ob-lite-modal');
    var title = document.getElementById('ob-lite-modal-title');
    var copy = document.getElementById('ob-lite-modal-copy');
    var body = document.getElementById('ob-lite-modal-body');
    function escHtml(v){return String(v == null ? '' : v).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
    function open(t,c,h){title.textContent=t;copy.textContent=c || '';body.innerHTML=h || '';modal.classList.add('is-open');modal.setAttribute('aria-hidden','false');}
    window.obLiteClose=function(){modal.classList.remove('is-open');modal.setAttribute('aria-hidden','true');};
    window.obLiteToggleMenu=function(){document.body.classList.toggle('ob-lite-menu-open');};
    document.querySelectorAll('.ob-lite-links a').forEach(function(link){link.addEventListener('click',function(){document.body.classList.remove('ob-lite-menu-open');});});
    modal.addEventListener('click',function(ev){if(ev.target===modal) window.obLiteClose();});
    window.addEventListener('keydown',function(ev){if(ev.key==='Escape') window.obLiteClose();});
    window.obLiteOpenLive=function(channel){
      window.OBLiveAvailability.check(channel, function(){
      var item = (cfg.live && cfg.live[channel]) || {};
      if(!item.offered){open(item.label || 'Session', 'This option is unavailable right now.', '<p class="ob-lite-note">Choose another available option or check back later.</p>');return;}
      var detail = [item.price, item.free].filter(Boolean).join(' · ');
      open(item.label || 'Live session', detail, '<button class="ob-lite-submit" type="button" onclick="location.href='+JSON.stringify(cfg.fullHref)+'">Continue Securely</button><p class="ob-lite-note">Your account and payment step opens only after you continue.</p>');
      }, function(reason){open('Live session',reason,'');});
    };
    window.obLiteOpenSchedule=function(){
      open('Book a live session', 'Choose a time in the secure booking flow.', '<button class="ob-lite-submit" type="button" onclick="location.href='+JSON.stringify(cfg.fullHref)+'">Continue Securely</button>');
    };
    window.obLiteSelectBucket=function(btn){document.querySelectorAll('.ob-lite-bucket').forEach(function(el){el.classList.remove('is-active');});btn.classList.add('is-active');};
    window.obLiteOpenWritten=function(){
      var od = cfg.onDemand || {};
      var buckets = (od.buckets || []).map(function(b,i){return '<button class="ob-lite-bucket '+(i?'':'is-active')+'" type="button" data-bucket="'+escHtml(b.id)+'" onclick="obLiteSelectBucket(this)"><strong>'+escHtml(b.label)+'</strong><span style="display:block;color:var(--muted);margin-top:4px">'+escHtml(b.price)+'</span></button>';}).join('');
      open(od.label || 'Written Reading', od.delivery || '', '<div class="ob-lite-buckets">'+buckets+'</div><label class="ob-lite-field"><span>Your question</span><textarea placeholder="What do you want answered?"></textarea></label><label class="ob-lite-field"><span>Context</span><textarea placeholder="Share the details '+escHtml(cfg.firstName || 'the expert')+' should know."></textarea></label><label class="ob-lite-field"><span>Email</span><input type="email" autocomplete="email" placeholder="you@example.com"></label><button class="ob-lite-submit" type="button" onclick="obLiteWrittenReady()">Continue to Payment</button><p class="ob-lite-note">Payment opens after the client account step.</p>');
    };
    window.obLiteWrittenReady=function(){open('Continue to payment', 'The written request is ready for the secure checkout step.', '<button class="ob-lite-submit" type="button" onclick="location.href='+JSON.stringify(cfg.fullHref)+'">Continue Securely</button>');};
  })();
  </script>
</body>
</html>`;
}

function publicFirstPaintShell(expertResult, req, onDemandResult) {
  const expert = expertResult && expertResult.expert;
  const slug = clean(expert && (expert.slug || expertResult.slug));
  if (!publicFirstPaintEnabled(slug) || !expert || !(expert.name || expert.slug)) return '';

  const wc = websiteContent(expert);
  const tokens = wc.design_tokens || {};
  const page = publicFirstPaintPage(req, expertResult.route);
  const isBook = page === 'book';
  const name = clean(expert.name, 'Expert');
  const title = clean(expert.title || expert.category || expert.specialty || expert.tagline || expert.subtitle, 'Expert');
  const logo = whiteLabelAssetUrl(wc.logo_image || expert.logo_url || wc.profile_image || expert.avatar_url || '', 'https://ownlybiz.com');
  const profileImage = whiteLabelAssetUrl(
    expert.photo_url || expert.profile_photo || expert.avatar_url || expert.image_url || expert.photo || expert.photoUrl || wc.profile_image || expert.logo_url || wc.logo_image || '',
    'https://ownlybiz.com'
  );
  const bg = safeHex(tokens.background, wc.site_mode === 'dark' ? '#101112' : '#f7f1e8');
  const surface = safeHex(tokens.surface, wc.site_mode === 'dark' ? '#1c1a18' : '#fffdf8');
  const text = safeHex(tokens.text, wc.site_mode === 'dark' ? '#f8f3ea' : '#241a15');
  const accent = safeHex(tokens.accent || expert.theme_color, '#b38b59');
  const action = safeHex(tokens.action, accent);
  const status = safeHex(tokens.status, '#b7f36b');
  const muted = wc.site_mode === 'dark' ? 'rgba(248,243,234,.72)' : '#6b5b4f';
  const border = wc.site_mode === 'dark' ? 'rgba(248,243,234,.14)' : 'rgba(36,26,21,.12)';
  const online = Number(expert.is_online) === 1 || expert.is_online === true;
  const paid = ![false, 0, '0', 'false', 'off', 'no'].includes(expert.payments_enabled);
  const statusText = liveStatusLabel(expert);
  const statusColor = online ? status : '#9ca3af';
  const disabledCopy = !paid
    ? 'This expert is not accepting paid sessions yet.'
    : online
      ? 'The live page is almost ready.'
      : `${name} is offline right now.`;
  const chatLabel = paid && online && expert.live_availability?.channels?.chat === true && ![false, 0, '0'].includes(expert.chat_enabled) ? 'Start soon' : 'Unavailable now';
  const voiceLabel = paid && online && expert.live_availability?.channels?.voice === true && ![false, 0, '0'].includes(expert.voice_enabled) ? 'Available soon' : 'Unavailable now';
  const videoLabel = paid && online && expert.live_availability?.channels?.video === true && ![false, 0, '0'].includes(expert.video_enabled) ? 'Available soon' : 'Unavailable now';
  const rating = Number(expert.avg_rating) > 0
    ? `${Number(expert.avg_rating).toFixed(1)} star${Number(expert.review_count) ? ` &middot; ${Number(expert.review_count)} ratings` : ''}`
    : 'New expert';
  const image = profileImage
    ? `<img src="${esc(profileImage)}" alt="" loading="eager" decoding="async">`
    : `<span>${initials(name)}</span>`;
  const unavailableCard = `
        <div class="ob-pfp-unavailable">
          <strong>Sessions are not available yet</strong>
          <span>This expert is not accepting paid sessions yet. Please check back later.</span>
        </div>`;
  const onDemand = onDemandResult && onDemandResult.available && Array.isArray(onDemandResult.buckets)
    ? {
      label: clean(onDemandResult.settings && onDemandResult.settings.public_label, 'Written Reading'),
      price: onDemandResult.buckets.length ? money(onDemandResult.buckets[0].price_cents, '') : '',
    }
    : null;
  const hero = isBook
    ? `
      <section class="ob-pfp-profile">
        <div class="ob-pfp-avatar">${image}</div>
        <div>
          <h2>${esc(name)}</h2>
          <p>${esc(title)}</p>
          <div class="ob-pfp-rating">★★★★★ <span>${rating}</span></div>
        </div>
      </section>
      <section class="ob-pfp-book">
        <h1>How would you like to connect?</h1>
        <p>Start now, send a private written question, or reserve time for later.</p>
        ${!paid ? unavailableCard : `<div class="ob-pfp-card">
          <div class="ob-pfp-row ob-pfp-chat">
            <div><strong>Chat with ${esc(name)} now</strong><span>Private live text session</span></div>
            <div class="ob-pfp-price">${esc(money(expert.rate_chat || expert.chat_pm, '$3.50/min'))}</div>
            <button type="button" disabled>${esc(chatLabel)}</button>
          </div>
          <div class="ob-pfp-grid">
            <div><strong>Call</strong><span>${esc(voiceLabel)}</span></div>
            <div><strong>Video</strong><span>${esc(videoLabel)}</span></div>
          </div>
          ${onDemand ? `<div class="ob-pfp-row">
            <div class="ob-pfp-cal">WR</div>
            <div><strong>${esc(onDemand.label)}</strong><span>Private written answer${onDemand.price ? ` from ${esc(onDemand.price)}` : ''}</span></div>
            <em>Ask</em>
          </div>` : ''}
          <div class="ob-pfp-row">
            <div class="ob-pfp-cal">CAL</div>
            <div><strong>Book a live session</strong><span>${esc(disabledCopy)}</span></div>
            <em>Schedule</em>
          </div>
        </div>`}
      </section>`
    : `
      <section class="ob-pfp-hero">
        <div class="ob-pfp-avatar large">${image}</div>
        <h1>${esc(name)}</h1>
        <p>${esc(wc.hero_tagline || expert.hero_tagline || title)}</p>
      </section>`;
  return `
<style id="ob-public-first-paint-style">
html.ob-public-first-paint body,
html.ob-public-first-paint.ob-route-loading body{opacity:1!important;background:${bg}!important}
html.ob-public-first-paint.ob-public-shell-guard.ob-public-loading:before{display:none!important}
html.ob-public-first-paint.ob-public-shell-guard.ob-public-loading #views-container,
html.ob-public-first-paint.ob-public-loading #view-4{visibility:visible!important}
#ob-public-first-paint-shell{position:fixed;inset:0;z-index:2147483645;min-height:100vh;overflow:auto;background:${bg};color:${text};font-family:Inter,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
#ob-public-first-paint-shell *{box-sizing:border-box}
#ob-public-first-paint-shell .ob-pfp-nav{height:64px;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:0 40px;border-bottom:1px solid ${border};background:${bg}}
#ob-public-first-paint-shell .ob-pfp-brand{display:flex;align-items:center;gap:10px;min-width:0;font-weight:900}
#ob-public-first-paint-shell .ob-pfp-brand img{width:32px;height:32px;border-radius:8px;object-fit:cover}
#ob-public-first-paint-shell .ob-pfp-brand span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#ob-public-first-paint-shell .ob-pfp-actions{display:flex;align-items:center;gap:8px;flex:0 0 auto}
#ob-public-first-paint-shell .ob-pfp-pill{border:1px solid ${border};border-radius:999px;padding:6px 10px;color:${statusColor};font-size:12px;font-weight:900}
#ob-public-first-paint-shell .ob-pfp-login{border:1px solid ${border};border-radius:8px;background:${surface};color:${text};font-size:12px;font-weight:700;min-width:auto;padding:7px 14px;line-height:1;opacity:1}
#ob-public-first-paint-shell .ob-pfp-menu{width:36px;height:32px;display:flex;flex-direction:column;justify-content:center;gap:5px;padding:7px;background:transparent;border:0}
#ob-public-first-paint-shell .ob-pfp-menu span{display:block;width:22px;height:2px;border-radius:2px;background:${text}}
#ob-public-first-paint-shell main{max-width:720px;margin:0 auto;padding:clamp(24px,4vw,42px) 16px 64px}
#ob-public-first-paint-shell .ob-pfp-profile{display:grid;grid-template-columns:76px minmax(0,1fr);gap:14px;align-items:center;margin:0 0 20px;color:${text}}
#ob-public-first-paint-shell .ob-pfp-avatar{width:76px;height:76px;border-radius:14px;overflow:hidden;background:${surface};border:1px solid ${accent};display:flex;align-items:center;justify-content:center;color:${text};font-weight:900;font-size:22px;flex:0 0 auto}
#ob-public-first-paint-shell .ob-pfp-avatar.large{width:132px;height:132px;margin:0 auto 18px;border-radius:22px;font-size:34px}
#ob-public-first-paint-shell .ob-pfp-avatar img{width:100%;height:100%;object-fit:cover}
#ob-public-first-paint-shell h1{font-size:clamp(28px,5vw,34px);line-height:1.08;margin:0 0 6px;letter-spacing:0;font-weight:500}
#ob-public-first-paint-shell h2{font-size:clamp(22px,4vw,30px);line-height:1.08;margin:0;letter-spacing:0;font-weight:950}
#ob-public-first-paint-shell p{margin:0;color:${muted};line-height:1.42}
#ob-public-first-paint-shell .ob-pfp-profile p{font-size:13px;line-height:1.35;margin-top:4px;font-weight:650}
#ob-public-first-paint-shell .ob-pfp-book>p{max-width:560px;margin:0 0 14px}
#ob-public-first-paint-shell .ob-pfp-rating{margin-top:8px;color:${accent};font-size:13px;line-height:1.25;font-weight:850}
#ob-public-first-paint-shell .ob-pfp-rating span{color:${text};margin-left:6px}
#ob-public-first-paint-shell .ob-pfp-card{margin-top:18px;background:${surface};border:1px solid ${border};border-radius:18px;padding:14px;box-shadow:0 24px 80px rgba(0,0,0,.22)}
#ob-public-first-paint-shell .ob-pfp-unavailable{margin:8px auto 0;background:${surface};border:1px solid ${border};border-radius:8px;padding:28px;text-align:center;max-width:560px;box-shadow:0 24px 80px rgba(0,0,0,.18)}
#ob-public-first-paint-shell .ob-pfp-unavailable strong{font-size:28px;line-height:1.12;font-weight:500}
#ob-public-first-paint-shell .ob-pfp-unavailable span{display:block;color:${muted};font-size:16px;line-height:1.65;margin:10px auto 0;max-width:560px}
#ob-public-first-paint-shell .ob-pfp-row{display:grid;grid-template-columns:minmax(0,1fr) auto auto;align-items:center;gap:12px;border:1px solid ${border};border-radius:12px;padding:14px 16px;margin-bottom:10px;background:rgba(255,255,255,.03)}
#ob-public-first-paint-shell .ob-pfp-row:last-child{margin-bottom:0;grid-template-columns:auto minmax(0,1fr) auto}
#ob-public-first-paint-shell strong{display:block;color:${text};font-size:16px}
#ob-public-first-paint-shell .ob-pfp-row span,#ob-public-first-paint-shell .ob-pfp-grid span{display:block;color:${muted};font-size:13px;margin-top:4px}
#ob-public-first-paint-shell .ob-pfp-price{font-weight:900;color:${text};white-space:nowrap}
#ob-public-first-paint-shell button{border:0;border-radius:999px;background:${action};color:${bg};font-weight:900;min-width:130px;padding:11px 18px;opacity:.82}
#ob-public-first-paint-shell .ob-pfp-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px}
#ob-public-first-paint-shell .ob-pfp-grid>div{border:1px solid ${border};border-radius:12px;padding:13px 16px;background:rgba(255,255,255,.025)}
#ob-public-first-paint-shell .ob-pfp-cal{width:38px;height:38px;border-radius:999px;background:${accent};color:${bg};display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:900}
#ob-public-first-paint-shell em{font-style:normal;color:${status};font-size:13px;font-weight:900}
#ob-public-first-paint-shell .ob-pfp-hero{text-align:center;padding-top:30px}
#ob-public-first-paint-shell.is-hiding{opacity:0;transition:opacity .16s ease}
@media(max-width:620px){#ob-public-first-paint-shell .ob-pfp-nav{height:60px;padding:0 16px}#ob-public-first-paint-shell .ob-pfp-brand{max-width:130px;font-size:14px}#ob-public-first-paint-shell main{padding:24px 14px 52px}#ob-public-first-paint-shell .ob-pfp-profile{grid-template-columns:62px minmax(0,1fr);gap:12px;margin-bottom:18px}#ob-public-first-paint-shell .ob-pfp-avatar{width:62px;height:62px;border-radius:12px;font-size:22px}#ob-public-first-paint-shell .ob-pfp-profile p{font-size:12px}#ob-public-first-paint-shell .ob-pfp-rating{font-size:12px}#ob-public-first-paint-shell .ob-pfp-row{grid-template-columns:minmax(0,1fr);align-items:start}#ob-public-first-paint-shell .ob-pfp-card button{width:100%}}
</style>
<div id="ob-public-first-paint-shell" data-slug="${esc(slug)}" aria-live="polite">
  <nav class="ob-pfp-nav"><div class="ob-pfp-brand">${logo ? `<img src="${esc(logo)}" alt="">` : ''}<span>${esc(name)}</span></div><div class="ob-pfp-actions"><div class="ob-pfp-pill">${statusText}</div><button type="button" class="ob-pfp-login">Log In</button><div class="ob-pfp-menu" aria-hidden="true"><span></span><span></span><span></span></div></div></nav>
  <main>${hero}</main>
</div>`;
}

function injectPublicFirstPaintShell(html, expertResult, req, onDemandResult) {
  const shell = publicFirstPaintShell(expertResult, req, onDemandResult);
  if (!shell) return html;
  html = addHtmlClass(html, 'ob-public-first-paint');
  if (/<body([^>]*)>/i.test(html)) return html.replace(/<body([^>]*)>/i, (_match, attributes) => `<body${attributes}>\n${shell}`);
  return shell + html;
}

function websiteContent(expert) {
  const raw = expert && expert.website_content;
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (_) {
    return {};
  }
}

function expertFaviconUrl(expert, req, host, origin) {
  const wc = websiteContent(expert);
  const direct = wc.favicon_image || wc.logo_image || expert.logo_url || wc.profile_image || expert.avatar_url || '';
  const whitelabeled = whiteLabelAssetUrl(direct, origin);
  if (whitelabeled) return whitelabeled;
  return expertFaviconLookupUrl(expert,req,host,origin);
}

function expertFaviconLookupUrl(expert,req,host,origin) {
  const cleanPath = pathOnly(req).replace(/^\/+|\/+$/g, '');
  const slug = cleanExpertSlug(expert.slug || '');
  const qs = new URLSearchParams({
    host: normalizeDomain(host, true),
    path: cleanPath,
  });
  if (slug) qs.set('slug', slug);
  return `${origin}/api/experts/favicon?${qs.toString()}`;
}

function whiteLabelExpertShell(html) {
  return html
    .replace(/<div class="view-panel active" id="view-1">/g, '<div class="view-panel active" id="view-1" data-nosnippet>')
    .replace(/<div class="view-panel" id="view-2">/g, '<div class="view-panel" id="view-2" data-nosnippet>')
    .replace(/<div class="view-panel" id="view-3"/g, '<div class="view-panel" id="view-3" data-nosnippet')
    .replace(/<div class="view-panel" id="view-5">/g, '<div class="view-panel" id="view-5" data-nosnippet>')
    .replace(/<div class="view-panel" id="view-6">/g, '<div class="view-panel" id="view-6" data-nosnippet>')
    .replace(/<div class="view-panel" id="view-7">/g, '<div class="view-panel" id="view-7" data-nosnippet>')
    .replace(/Ownlybiz is your launchpad\./g, 'This website is your launchpad.')
    .replace(/Ownlybiz provides the tools\./g, 'This website provides the tools.')
    .replace(/Ownlybiz provides infrastructure only\./g, 'This website provides infrastructure only.')
    .replace(/Ownlybiz is a technology platform providing infrastructure for independent professionals\./g, 'This website provides technology infrastructure for independent professionals.')
    .replace(/Ownlybiz(?:, LLC\b| Inc\.)/g, 'the platform provider')
    .replace(/Ownlybiz is not a service provider, professional advisor, or employer\./g, 'The platform provider is not a service provider, professional advisor, or employer.')
    .replace(/Ownlybiz is not a service provider, employer, or franchisor\./g, 'The platform provider is not a service provider, employer, or franchisor.')
    .replace(/Ownlybiz is a technology platform only and is not a service provider\./g, 'This website uses technology infrastructure only and is not the service provider.')
    .replace(/Ownlybiz is a technology platform only\./g, 'This website uses independent technology infrastructure.')
    .replace(/Ownlybiz makes no representations regarding the quality, accuracy, or legality of any expert's services\./g, 'The platform provider makes no representations regarding the quality, accuracy, or legality of any expert services.')
    .replace(/Ownlybiz provides the platform only\./g, 'This website uses technology infrastructure only.')
    .replace(/on the Ownlybiz platform/g, 'through this website')
    .replace(/Verified sessions on the Ownlybiz platform/g, 'Verified sessions through this website')
    .replace(/professional advice from Ownlybiz/g, 'professional advice from the platform provider')
    .replace(/\s*&#183;\s*Powered by Own<span[^>]*>ly<\/span>/g, '')
    .replace(/\s*·\s*Powered by Own<span[^>]*>ly<\/span>/g, '')
    .replace(/\s*·\s*Powered by Ownlybiz/g, '')
    .replace(/\. Powered by Ownlybiz\./g, '.')
    .replace(/Powered by Ownlybiz/g, '');
}

function renderSubscriptionOfferContent(html, offer) {
  const written = commercialContent.resolvePosts([{$commercial:'featureAvailability',feature:'Written answers'}], offer)[0];
  html=html.replace(/<!--OB_WRITTEN_ANSWERS_START-->[\s\S]*?<!--OB_WRITTEN_ANSWERS_END-->/g,()=> '<!--OB_WRITTEN_ANSWERS_START-->'+esc(written)+'<!--OB_WRITTEN_ANSWERS_END-->');
  html=html.replace(/<!--OB_WEBSITE_ALLOWANCES_START-->[\s\S]*?<!--OB_WEBSITE_ALLOWANCES_END-->/,()=> '<!--OB_WEBSITE_ALLOWANCES_START-->'+esc(subscriptionPresentation.websiteSummary(offer))+'<!--OB_WEBSITE_ALLOWANCES_END-->');
  for (const [marker, kind] of [['HOME','home'],['PRICING','pricing']]) {
    const begin=`<!--OB_${marker}_OFFER_START-->`, end=`<!--OB_${marker}_OFFER_END-->`;
    const a=html.indexOf(begin), b=html.indexOf(end,a);
    var rendered=subscriptionPresentation.render(offer,kind,'monthly');
    if(subscriptionPresentation.mode(offer)==='legacy'&&!subscriptionPresentation.unavailable(offer)){
      const template=html.match(new RegExp('<template id="ob-legacy-'+kind+'-offer">([\\s\\S]*?)</template>'));
      if(template)rendered=template[1];
    }
    if(a>=0&&b>=0) html=html.slice(0,a+begin.length)+rendered+html.slice(b);
  }
  return html;
}

function renderSubscriptionOfferSource(html, offer) {
  offer = subscriptionPresentation.publicOffer(offer);
  // Only full documents receive executable environment bootstrap. Page fragments
  // share the pure content renderer and never receive script nodes. The word
  // boundary also prevents an authored <header> from matching the document head.
  return renderSubscriptionOfferContent(html, offer).replace(/<head\b([^>]*)>/i, (tag) => tag + '\n<script id="ob-public-offer-data">window.__OB_PUBLIC_OFFER__=' + safeScriptJson(offer) + ';</script>');
}


const PUBLIC_ROUTE_MEDIA = 'application/vnd.ownlybiz.public-route+json';
const CORE_PUBLIC_PATHS = ['/', '/how', '/features', '/pricing', '/experts', '/contact', '/blog', '/login', '/signup', ...Object.keys(PLATFORM_LEGAL_ROUTES)];
function inertPublicContent(content) {
  return content.replace(/ onclick="obSetPublicOfferInterval\('(monthly|annual)'\)"/g, ' data-ob-offer-interval="$1"')
    .replace(/ onclick="obLoadPublicOffer\(\)\.catch\(function\(\)\{\}\)"/g, ' data-ob-offer-retry')
    .replace(/ onclick="obOpenConsentManager\(\);return false;"/g, ' data-ob-cookie-preferences');
}
function readPublicRouteTemplates() {
  const data=JSON.parse(fs.readFileSync(path.join(process.cwd(),'data/public-route-templates.json'),'utf8'));
  if (data.version!==1 || !data.templates) throw new Error('Invalid public route templates');
  return data.templates;
}
function publicRoutePayload(routePath, templates, offer, robots) {
  const legal=platformLegalRoute(routePath), slug=blogSlugFromPath(routePath);
  const page=legal?'legal':routePath==='/'?'home':routePath.split('/')[1];
  let content=templates[page];
  if (typeof content!=='string') throw new Error('Missing public route');
  // Render every template from the same offer snapshot as the direct document.
  content=renderSubscriptionOfferContent(content,offer);
  let seo=platformMarketingSeo(routePath), schema=null, image='', type='website';
  if (legal) {
    content=injectPlatformLegal(content,legal,offer);
    seo={title:`${legal.title} - Ownlybiz`,description:`Ownlybiz ${legal.title} for platform users, independent experts, clients, privacy, payments, and acceptable use.`,canonicalPath:legal.canonicalPath||routePath};
  } else if (page==='blog') {
    const posts=commercialContent.resolvePosts(readBlogPosts(),offer);
    const post=slug?posts.find(item=>item.slug===slug):null;
    if (slug && !post) throw new Error('Unpublished article');
    content=injectBlogContent(content,post?renderBlogArticle(post,posts,offer):renderBlogHub(posts));
    seo={title:post?post.seoTitle||`${post.title} | Ownlybiz Blog`:'Ownlybiz Blog - Guides for Independent Experts',description:post?post.seoDescription||post.summary:'Useful Ownlybiz guides for independent experts building branded websites, paid chat, voice and video sessions, bookings, prepaid client credit, and eligible email workflows.',canonicalPath:post?`/blog/${encodeURIComponent(post.slug)}`:'/blog'};
    schema=blogJsonLd(post,posts);image=post?`https://ownlybiz.com${post.image}`:'';type=post?'article':'website';
  }
  content=inertPublicContent(content).replace(/class="mkt-page(?: active)?"/,'class="mkt-page active"');
  if (/<script\b|\son[a-z]+\s*=/i.test(content)) throw new Error('Executable public fragment');
  return {path:routePath,page,content,title:seo.title,description:seo.description,canonical:`https://ownlybiz.com${seo.canonicalPath}`,robots:['login','signup'].includes(page)?'noindex,nofollow':robots,image,type,twitterCard:image?'summary_large_image':'summary',schema};
}
function attachPublicApplication(html, publicPath, offer, robots) {
  if (!html.includes('<!--OB_PUBLIC_APPLICATION_DATA-->')) throw new Error('Public application document missing');
  const templates=readPublicRouteTemplates();
  const routes=Object.fromEntries(CORE_PUBLIC_PATHS.map(route=>[route,publicRoutePayload(route,templates,offer,robots)]));
  const current=routes[publicPath]||publicRoutePayload(publicPath,templates,offer,robots);
  html=html.replace(/<!--OB_PUBLIC_ROUTE_START-->[\s\S]*?<!--OB_PUBLIC_ROUTE_END-->/,()=>`<!--OB_PUBLIC_ROUTE_START-->${current.content}<!--OB_PUBLIC_ROUTE_END-->`);
  const data={version:1,current:publicPath,routes,articles:readBlogPosts().map(post=>'/blog/'+post.slug)};
  html=html.replace(/<a\b[^>]*class="mkt-nav-link(?: active)?"[^>]*>/g,tag=>{
    const href=tag.match(/href="([^"]+)"/)?.[1];
    const active=href===(current.page==='blog'?'/blog':publicPath);
    return tag.replace(/class="mkt-nav-link(?: active)?"/,'class="mkt-nav-link'+(active?' active':'')+'"').replace(/ aria-current="page"/g,'').replace(/>$/,active?' aria-current="page">':'>');
  });
  html=html.replace('<!--OB_PUBLIC_APPLICATION_DATA-->',()=>`<script id="ob-public-application-data" type="application/json">${safeScriptJson(data)}</script>`);
  return {html,current};
}

function protectNativeApplication(res) {
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Content-Security-Policy', "frame-ancestors 'self'");
}

module.exports = async function handler(req, res) {
  const host = publicSite.hostFromReq(req);
  const publicRouteRequest=String(req.headers && req.headers.accept || '').split(',').some(value=>value.trim()===PUBLIC_ROUTE_MEDIA);
  res.setHeader('Vary','Accept');
  // The fragment representation is deliberately limited to published platform
  // articles. Unsupported hosts, queries and routes never receive app markup.
  if (publicRouteRequest && !(publicPlatformRequest(req,host) && /^\/blog\/[a-z0-9]+(?:-[a-z0-9]+)*\/?$/.test(pathOnly(req)) && knownPublicPlatformPath(pathOnly(req)))) {
    res.setHeader('Content-Type',PUBLIC_ROUTE_MEDIA);res.setHeader('Cache-Control','no-store');res.status(404).send(JSON.stringify({version:1,error:'not_found'}));return;
  }
  const stagingNoindex = process.env.VERCEL_ENV === 'preview' || host === STAGING_NOINDEX_HOST;
  if (stagingNoindex) res.setHeader('X-Robots-Tag', 'noindex,nofollow');
  if (isLegacyCpanelPath(req)) {
    res.setHeader('Location', `https://${host || 'ownlybiz.com'}/`);
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    res.status(308).end();
    return;
  }

  if (await require('../lib/expert-checkout-policy').serve(req, res, host, expertResolver, failPublic)) return;

  // The complete application remains available at its established utility
  // routes. Neither tenant lookup nor public-page validation gates callbacks,
  // authentication, dashboards, group rooms, or session deep links.
  if (publicSite.isUtilityRequest(req, host) && !(publicPlatformRequest(req, host) && (knownPublicPlatformPath(pathOnly(req)) || invalidPublicPlatformPath(pathOnly(req))))) {
    protectNativeApplication(res);
    let html = readUtilityIndex();
    html = renderSubscriptionOfferSource(html, pathOnly(req)==='/signup' ? await readPublicSubscriptionOffer() : null);
    html = setMeta(html, 'name', 'robots', 'noindex,nofollow');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex,nofollow');
    res.status(200).send(html);
    return;
  }

  function failPublic(status) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', stagingNoindex ? 'noindex,nofollow' : 'noindex,follow');
    if (status === 503) res.setHeader('Retry-After', '30');
    const html = expertRender.expertErrorHtml(status);
    res.status(status).send(stagingNoindex ? setMeta(html, 'name', 'robots', 'noindex,nofollow') : html);
  }
  try { decodeURIComponent(pathOnly(req)); } catch (_) { failPublic(404); return; }
  if (/%(?:2f|5c|00)/i.test(pathOnly(req))) { failPublic(404); return; }

  const expertResult = await resolveExpert(req, host);
  if (expertResult.state === 'unavailable') { failPublic(503); return; }
  if (expertResult.state === 'not_found') {
    failPublic(expertResult.slug === 'liranprodtest' || expertResult.route && expertResult.route.slug === 'liranprodtest' ? 410 : 404);
    return;
  }
  const expert = expertResult && expertResult.expert;
  const route = expertResult && expertResult.route;
  const isExpert = !!expert;
  const origin = `https://${host || 'ownlybiz.com'}`;
  const canonical = origin + pathOnly(req);
  const iconRequestPath = pathOnly(req).toLowerCase();

  if (iconRequestPath === '/favicon.ico' || iconRequestPath === '/favicon.png' || iconRequestPath === '/apple-touch-icon.png') {
    const lookup = expert && new URL(expertFaviconLookupUrl(expert, req, host, origin));
    res.setHeader('Location', lookup ? lookup.pathname + lookup.search : '/favicon.svg');
    res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=3600');
    res.status(302).end();
    return;
  }

  const expertPage = isExpert ? publicSite.publicPageForRequest(req, route, expert) : null;
  if (isExpert && expertPage.kind === 'not_found') { failPublic(404); return; }

  if (isExpert && expert) {
    const primaryDomain = primaryDomainFromExpert(expert);
    if (shouldRedirectToPrimary(host, route, primaryDomain)) {
      const location = `https://${primaryDomain}${pathForPrimaryDomain(req, route)}${queryOnly(req)}`;
      res.setHeader('Location', location);
      if (!publicSite.allowIndexing(expert,host)) res.setHeader('X-Robots-Tag','noindex,nofollow');
      res.setHeader('Cache-Control', queryOnly(req) ? 'no-store' : 'public, s-maxage=300, stale-while-revalidate=3600');
      res.status(308).end();
      return;
    }
  }

  const platformPublic = !isExpert && publicPlatformRequest(req, host);
  const publicPath = normalizedPublicPath(pathOnly(req));
  const knownPlatformPublic = platformPublic && knownPublicPlatformPath(publicPath);
  if (host === 'www.ownlybiz.com' && knownPlatformPublic && ['GET', 'HEAD'].includes(String(req.method || 'GET').toUpperCase())) {
    res.setHeader('Location', `https://ownlybiz.com${pathOnly(req)}${queryOnly(req)}`);
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=3600');
    res.status(308).end();
    return;
  }
  // Public marketing routes use isolated documents. Unknown/private
  // query flows and all expert routes retain their original delivery contract.
  const cleanFeatures = knownPlatformPublic && publicPath === '/features';
  const cleanHome = knownPlatformPublic && publicPath === '/';
  const marketingPage = knownPlatformPublic && (platformLegalRoute(publicPath) ? 'legal' : publicPath.split('/')[1]);
  const cleanMarketingPath = marketingPage && MARKETING_INDEX_PATHS[marketingPage];
  let html;
  try { html = cleanHome ? fs.readFileSync(HOME_INDEX_PATH, 'utf8') : cleanFeatures ? fs.readFileSync(FEATURES_INDEX_PATH, 'utf8') : cleanMarketingPath ? fs.readFileSync(cleanMarketingPath, 'utf8') : isExpert ? readExpertIndex() : knownPlatformPublic ? readPlatformIndex() : readIndex(); }
  catch (_) { failPublic(503); return; }
  if (!isExpert && !knownPlatformPublic) protectNativeApplication(res);
  const subscriptionOffer = !isExpert ? await readPublicSubscriptionOffer() : null;
  if (!isExpert) html = renderSubscriptionOfferSource(html, subscriptionOffer);
  let statusCode = 200;
  if (isExpert) {
    const preloadOnDemand = expert.on_demand_public || null;
    html = injectPublicExpertPreload(html, expertResult, host, preloadOnDemand);
    const hostedOwnlybizCopy = route && (route.kind === 'subdomain' || route.kind === 'platform-path' || route.kind === 'query');
    const siteOrigin = publicSite.publicOrigin(expert, host);
    const canonicalFor = page => siteOrigin.replace(/\/+$/, '') + page.canonicalPath;
    const expertCanonical = canonicalFor(expertPage);
    const sensitiveQuery = [...new URLSearchParams(queryOnly(req)).keys()].some(key => !/^(?:utm_[a-z0-9_]+|gclid|dclid|fbclid|msclkid|gbraid|wbraid|expert|full)$/i.test(key));
    const robotsValue = stagingNoindex || hostedOwnlybizCopy || !publicSite.allowIndexing(expert,host) || sensitiveQuery
      ? 'noindex,nofollow'
      : 'index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1';
    const seo = expertRender.expertSeo(expert, expertPage, expertCanonical, siteOrigin);
    html = injectSeo(html, {
      title: seo.title,
      description: seo.description,
      canonical: expertCanonical,
      robots: robotsValue,
      image: whiteLabelAssetUrl(seo.image, origin),
    });
    html = injectJsonLd(html, seo.schema, 'ob-expert-schema');
    const pages = publicSite.publishedPublicPages(expert).map(page => ({...page, path:(route.kind === 'platform-path' || route.kind === 'query' ? '/' + expertResult.slug : '') + page.canonicalPath}));
    const metadata = {slug:expertResult.slug,robots:robotsValue,pages:pages.map(page => {
      const canonical = canonicalFor(page);
      const seo = expertRender.expertSeo(expert,page,canonical,siteOrigin);
      return {page:page.page,path:page.path,queryPath:route.kind === 'query' ? page.canonicalPath : undefined,canonical,title:seo.title,description:seo.description,schema:seo.schema};
    })};
    // Mark the JS handoff before any body can paint. Scriptless visitors retain
    // the readable server page; failed/slow application loads also recover it.
    html = html.replace(/<head([^>]*)>/i, (_match, attributes) => `<head${attributes}>\n<script id="ob-expert-site-metadata">window.__OB_EXPERT_SITE__=${safeScriptJson(metadata)};document.documentElement.classList.add('ob-public-hydrating');window.__obPublicHydrationTimeout=setTimeout(function(){document.documentElement.classList.remove('ob-public-hydrating');},8000);</script>`);
    html = addHtmlClass(html, 'ob-public-first-paint');
    html = html.replace(/<html\b/i, '<html data-ob-disabled-services="' + expertRender.disabledLiveChannels(expert).join(' ') + '"');
    const packageLink = expertPage.page === 'book' && new URLSearchParams(queryOnly(req)).has('session_package');
    const firstPaint = expertRender.renderExpertFirstPaint(expertResult, expertPage, pages, {packageLink});
    html = html.replace(/<body([^>]*)>/i, (_match, attributes) => `<body${attributes}>\n${firstPaint}`);
    html = setFavicon(html, expertFaviconUrl(expert, req, host, origin));
    res.setHeader('X-Robots-Tag', robotsValue);
  } else if (platformPublic && invalidPublicPlatformPath(publicPath)) {
    html = publicNotFoundHtml();
    statusCode = 404;
    res.setHeader('X-Robots-Tag', 'noindex,follow');
  } else if (platformPublic && platformLegalRoute(publicPath)) {
    const legal = platformLegalRoute(publicPath);
    const canonicalPath = legal.canonicalPath || publicPath;
    html = injectPlatformLegal(html, legal, subscriptionOffer);
    html = injectSeo(html, {
      title: `${legal.title} - Ownlybiz`,
      description: `Ownlybiz ${legal.title} for platform users, independent experts, clients, privacy, payments, and acceptable use.`,
      canonical: `https://ownlybiz.com${canonicalPath}`,
      robots: 'index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1',
      image: '',
    });
    res.setHeader('X-Robots-Tag', 'index,follow');
  } else if (isBlogPath(pathOnly(req))) {
    const posts = commercialContent.resolvePosts(readBlogPosts(), subscriptionOffer);
    const slug = blogSlugFromPath(pathOnly(req));
    const hasSlug = slug !== '';
    const invalidDepth = platformPublic && publicPath.split('/').filter(Boolean).length > 2;
    const post = !invalidDepth && hasSlug && slug ? posts.find((item) => item.slug === slug) : null;
    const knownBlogRoute = !invalidDepth && (!hasSlug || !!post);
    if (!knownBlogRoute) statusCode = 404;
    const rendered = post
      ? renderBlogArticle(post, posts, subscriptionOffer)
      : knownBlogRoute
        ? renderBlogHub(posts)
        : '<div class="ob-blog-loading"><h2>Guide not found</h2><p>The requested Ownlybiz guide is not published. Return to the blog hub for current resources.</p><p><a class="ob-blog-read" href="/blog">Back to all guides</a></p></div>';
    const title = post
      ? post.seoTitle || `${post.title} | Ownlybiz Blog`
      : knownBlogRoute
        ? 'Ownlybiz Blog - Guides for Independent Experts'
        : 'Guide not found | Ownlybiz Blog';
    const description = post
      ? post.seoDescription || post.summary
      : knownBlogRoute
        ? 'Useful Ownlybiz guides for independent experts building branded websites, paid chat, voice and video sessions, bookings, prepaid client credit, and eligible email workflows.'
        : 'The requested Ownlybiz guide is not published.';
    const canonicalPath = post ? `/blog/${encodeURIComponent(post.slug)}` : '/blog';
    html = injectBlogContent(html, rendered);
    if (platformPublic) html = activatePlatformPage(html, 'blog');
    html = injectSeo(html, {
      title,
      description,
      canonical: `https://ownlybiz.com${canonicalPath}`,
      robots: knownBlogRoute
        ? 'index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1'
        : 'noindex,follow',
      image: post ? `https://ownlybiz.com${post.image}` : '',
    });
    if (knownBlogRoute) html = injectJsonLd(html, blogJsonLd(post, posts), 'ob-blog-schema');
    if (post) html = setMeta(html, 'property', 'og:type', 'article');
    res.setHeader('X-Robots-Tag', knownBlogRoute ? 'index,follow' : 'noindex,follow');
  } else {
    const seo = platformMarketingSeo(pathOnly(req));
    if (knownPlatformPublic) html = activatePlatformPage(html, publicPath === '/' ? 'home' : publicPath.slice(1));
    html = injectSeo(html, {
      title: seo.title,
      description: seo.description,
      canonical: `https://ownlybiz.com${seo.canonicalPath}`,
      robots: 'index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1',
      image: '',
    });
  }

  if (knownPlatformPublic && statusCode === 200) {
    const identity = platformIdentityJsonLd(await readPublicPlatformSeo());
    if (identity) html = injectJsonLd(html, identity, 'ob-platform-schema');
  }

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  const hasPrivateQuery = !(knownPlatformPublic && publicPath==='/signup') && [...new URLSearchParams(queryOnly(req)).keys()].some(key => !/^(?:utm_[a-z0-9_]+|gclid|dclid|fbclid|msclkid|gbraid|wbraid|expert|full)$/i.test(key));
  const privateDelivery = hasPrivateQuery || req.headers && (req.headers.authorization || req.headers.cookie) || (!isExpert && !knownPlatformPublic && statusCode === 200);
  if (privateDelivery) {
    html = setMeta(html, 'name', 'robots', 'noindex,nofollow');
    res.setHeader('X-Robots-Tag', 'noindex,nofollow');
  }
  // Apply last: public legal/blog SEO and expert hydration must not re-enable
  // indexing on staging/preview. Production deployments on other hosts retain their policy.
  if (stagingNoindex) {
    html = setMeta(html, 'name', 'robots', 'noindex,nofollow');
    res.setHeader('X-Robots-Tag', 'noindex,nofollow');
  }
  if (knownPlatformPublic && statusCode === 200) {
    const robots=stagingNoindex || privateDelivery ? 'noindex,nofollow' : 'index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1';
    try {
      const application=attachPublicApplication(html,publicPath,subscriptionOffer,robots);
      html=setMeta(application.html,'name','robots',application.current.robots);
      if (publicPath==='/login' || publicPath==='/signup') res.setHeader('X-Robots-Tag','noindex,nofollow');
      if (publicRouteRequest) {
        res.setHeader('Content-Type',PUBLIC_ROUTE_MEDIA);res.setHeader('Cache-Control','no-store');
        res.status(200).send(JSON.stringify({version:1,route:application.current}));return;
      }
    } catch (_) { failPublic(503);return; }
  }
  // Dynamic expert HTML contains the selected live website type. Immutable assets and
  // generic marketing/content branches retain their separate cache policies above.
  res.setHeader('Cache-Control', 'no-store');
  res.status(statusCode).send(html);
};
