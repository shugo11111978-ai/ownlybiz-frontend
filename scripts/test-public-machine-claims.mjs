import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

// Exercise the public response metadata without network, build artifacts or writes.
// Article descriptions remain editorial content; the platform feature list must
// not present separately authorized capabilities as ordinary plan inclusions.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const publicSite = require('../lib/expert-public.js');
const source = fs.readFileSync(path.join(root, 'api/seo-shell.js'), 'utf8');
const shell = '<!doctype html><html><head><title>Ownlybiz</title></head><body>'
  + ['home', 'features', 'blog'].map(page => `<div class="mkt-page${page === 'home' ? ' active' : ''}" id="mkt-page-${page}">${page === 'blog' ? '<!--OB_BLOG_SSR-->\n        <div class="ob-blog-loading">Loading Ownlybiz guides...</div>' : ''}</div>`).join('')
  + '</body></html>';
const article = {
  slug: 'format-guide', title: 'Choosing session formats', date: '2026-09-29',
  summary: 'Compare suitable formats.', seoDescription: 'Written formats require separately granted account access.',
  image: '/assets/blog/format-guide.png', tags: [], sections: [], relatedFeatures: [],
};
const files = new Map([
  [path.join(root, 'index.html'), shell],
  [path.join(root, 'data/ownlybiz-platform.html'), shell],
  [path.join(root, 'data/ownlybiz-blog-posts.json'), JSON.stringify([article])],
]);
const calls = [];
const context = {
  module: { exports: {} },
  require(name) {
    if (name === 'fs') return { readFileSync(filename) { assert.ok(files.has(filename), `Unexpected file read: ${filename}`); return files.get(filename); } };
    if (name === 'path') return path;
    if (name === '../lib/expert-public') return { ...publicSite, createExpertResolver: () => ({ resolve(req, host) {
      const route = publicSite.routeFromRequest(req, host);
      assert.equal(route.kind, 'platform', 'Metadata fixtures stay within the platform boundary');
      return { state: 'platform', route, slug: '' };
    } }) };
    assert.ok(['../lib/expert-render', '../assets/subscription-offer'].includes(name), `Unexpected dependency: ${name}`);
    return require(path.join(root, 'api', name));
  },
  process: { cwd: () => root, env: { NODE_ENV: 'test' } },
  URL, URLSearchParams, AbortController, setTimeout, clearTimeout,
  async fetch(url) {
    calls.push(url);
    assert.match(url, /\/api\/(?:config|billing\/public-offer)$/);
    return { ok: true, json: async () => url.endsWith('/api/config') ? { seo: {
      platform_schema_enabled: '1', platform_schema_name: 'Ownlybiz',
      platform_schema_url: 'https://ownlybiz.com/', platform_schema_type: 'SoftwareApplication',
      platform_schema_description: 'Software infrastructure for independent experts.',
    } } : { available: false, signup_available: false, offer_version: 'subscription_v2', reason: 'catalog_unavailable' } };
  },
};
vm.runInNewContext(source, context, { filename: 'api/seo-shell.js' });

async function response(url) {
  const result = { headers: {}, status: 0, body: '' };
  await context.module.exports({ url, method: 'GET', headers: { host: 'ownlybiz.com' } }, {
    setHeader(key, value) { result.headers[key] = value; },
    status(code) { result.status = code; return this; },
    send(body) { result.body = body; },
  });
  assert.equal(result.status, 200);
  return result.body;
}
function description(html, key = 'description', attr = 'name') {
  const match = html.match(new RegExp(`<meta ${attr}="${key}" content="([^"]*)"`));
  assert.ok(match, `${key} is present`);
  return match[1];
}
for (const route of ['/features', '/blog']) {
  const html = await response(route);
  const copy = description(html);
  assert.match(copy, /Ownlybiz/);
  assert.match(copy, /prepaid client credit/);
  assert.match(copy, /eligible/);
  assert.doesNotMatch(copy, /written|reply assistant|automatic ai|packages|Luna|lunapsychics/i);
  assert.equal(description(html, 'og:description', 'property'), copy, 'Open Graph uses the same plan claims');
  assert.equal(description(html, 'twitter:description'), copy, 'Twitter uses the same plan claims');
  assert.ok(html.includes(`rel="canonical" href="https://ownlybiz.com${route}"`));
  const schema = JSON.parse(html.match(/<script id="ob-platform-schema" type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.deepEqual(schema['@graph'].map(item => item['@type']), ['Organization', 'WebSite', 'SoftwareApplication']);
  for (const entity of schema['@graph']) {
    assert.equal(entity.name, 'Ownlybiz');
    assert.equal(entity.url, 'https://ownlybiz.com/');
  }
}
const articleHtml = await response('/blog/format-guide');
assert.equal(description(articleHtml), article.seoDescription, 'Article-specific qualified descriptions are preserved');
assert.ok(calls.every(url => url.startsWith('https://victorious-wisdom-production-a6b0.up.railway.app/api/')), 'Only stubbed platform lookups are attempted');
console.log('PASS public machine claims: current-plan feature and blog metadata, social parity, Ownlybiz identity, article-specific descriptions; zero network or writes.');
