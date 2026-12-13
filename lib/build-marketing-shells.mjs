import { createHash } from 'node:crypto';
import vm from 'node:vm';
import { elementRange } from './build-expert-shell.mjs';

const digest = value => createHash('sha256').update(value).digest('hex');
function element(source, id) { const range = elementRange(source, id); return source.slice(range.start, range.end); }
function assert(condition, message) { if (!condition) throw new Error('Marketing shell: ' + message); }

// The original application and isolated Contact document share authored markup.
export function marketingContact(source) {
  const body = source.match(/function ensureMarketingContact\(\)\{([\s\S]*?)\n  \}/)?.[1];
  const literal = body?.match(/page\.innerHTML=('(?:\\.|[^'\\])*');/);
  assert(literal, 'Contact literal not found');
  const html = vm.runInNewContext(literal[1], Object.create(null), {timeout:1000, contextCodeGeneration:{strings:false, wasm:false}});
  return `<div class="mkt-page" id="mkt-page-contact" role="main">${html}</div>\n`;
}

// Only public markup and its explicit interactions are delivered. The original
// application is still the source for authenticated, expert and utility routes.
export function buildMarketingShells(source, features) {
  const files = new Map(), documents = {};
  const titles = {how:'How Ownlybiz Works', pricing:'Ownlybiz Pricing', experts:'Ownlybiz Expert Types', contact:'Contact Ownlybiz', blog:'Ownlybiz Blog', legal:'Ownlybiz Policies'};
  for (const [page, title] of Object.entries(titles)) {
    let content = page === 'legal'
      ? '<div class="mkt-page" id="mkt-page-home" role="main"><section class="legal-page" id="legal-page" aria-live="polite"></section></div>'
      : page === 'contact' ? marketingContact(source).trimEnd() : element(source, 'mkt-page-' + page);
    content = content.replace('class="mkt-page"', 'class="mkt-page active"')
      .replace(/<button([^>]*?) onclick="switchView\(2\)"([^>]*)>([\s\S]*?)<\/button>/g, '<a$1 href="/signup"$2>$3</a>')
      .replace(/ onclick="(?:showMktPage\('[a-z]+'\)|switchView\(2\));?(?:return false;)?"/g, '')
      .replace(' onclick="submitPlatformContact()"', ' type="button"');
    // The current dark palette aliases brown/cream to text/background. Keep
    // the authored How copy, but use semantic hero colors as Expert Types does.
    if (page === 'how') content = content
      .replace('background:var(--brown);padding:80px 40px;text-align:center;', 'background:var(--bg-soft);padding:80px 40px;text-align:center;')
      .replace('font-size:48px;color:var(--cream);margin:16px 0;', 'font-size:48px;color:var(--text);margin:16px 0;')
      .replace('font-size:18px;color:rgba(246,241,233,.6);max-width:600px;', 'font-size:18px;color:var(--text-mid);max-width:600px;');
    assert(!/\son[a-z]+\s*=|href="#"/.test(content), page + ' contains an unresolved application action');
    if (!['pricing', 'legal'].includes(page)) assert((content.match(/<h1\b/g) || []).length === 1, page + ' heading');
    let html = features.html.replace(element(features.html, 'mkt-page-features'), content)
      .replace('data-ob-features-public="1"', `data-ob-${page}-public="1"`)
      .replace('<title>Ownlybiz Features - Websites, Payments, Sessions, and Email</title>', `<title>${title}</title>`)
      .replace('class="mkt-nav-link active" href="/features" aria-current="page"', 'class="mkt-nav-link" href="/features"')
      .replace(`class="mkt-nav-link" href="/${page}"`, `class="mkt-nav-link active" href="/${page}" aria-current="page"`);
    if (page === 'pricing') html = html.replace('</head>', [
      '<link rel="stylesheet" href="/assets/subscription-offer.css">',
      '<link rel="stylesheet" href="/assets/international-payment-fees.css">',
      '<script defer src="/assets/international-direct-payment-terms.js"></script>',
      '<script defer src="/assets/payment-country-policy.js"></script>',
      '<script defer src="/assets/subscription-offer.js"></script>',
      '</head>'
    ].join('\n'));
    if (page === 'contact') html = html.replace('</head>', '<script defer src="/assets/support-submission.js"></script>\n</head>');
    if (page === 'pricing' || page === 'contact') html = html.replace('</head>', '<script defer src="/assets/marketing-public.js"></script>\n</head>');
    assert(Buffer.byteLength(html) < 40000, page + ' HTML budget');
    assert(!/id="view-[2-7]"/.test(html), page + ' includes an application panel');
    assert((html.match(/id="mkt-page-[a-z]+"/g) || []).length === 1, page + ' includes another marketing panel');
    const file = `data/${page}-public.html`;
    files.set(file, html);
    documents[page] = {file, htmlSha256:digest(html), htmlBytes:Buffer.byteLength(html)};
  }
  const manifest = {version:1, sourceSha256:digest(source), documents};
  files.set('data/marketing-public-build.json', JSON.stringify(manifest, null, 2) + '\n');
  return {files, manifest};
}
