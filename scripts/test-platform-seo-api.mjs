import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

// Offline HTTP-handler tests only: no browser, payment/session workflow, real
// backend request, deployment or provider mutation is exercised by this suite.
const root = path.resolve(new URL('..', import.meta.url).pathname);
const raw = '<!doctype html><html lang="en"><head><title>Original</title></head><body><div id="raw-shell"></div><div class="mkt-page active" id="mkt-page-home"><h1>Home</h1><section class="legal-page" id="legal-page" aria-live="polite"></section></div><div class="mkt-page" id="mkt-page-pricing"><h1>Pricing</h1></div><div class="mkt-page" id="mkt-page-blog"><!--OB_BLOG_SSR-->\n        <div class="ob-blog-loading">Loading Ownlybiz guides...</div></div><div id="view-5">UNCHANGED SESSION MARKUP</div></body></html>';
const compact = raw.replace('id="raw-shell"', 'id="compact-shell"');
const publicSeo = { platform_schema_enabled: '1', platform_schema_name: 'Ownlybiz', platform_schema_url: 'https://ownlybiz.com/', platform_schema_logo_url: 'https://ownlybiz.com/favicon.svg', platform_schema_type: 'SoftwareApplication', platform_schema_description: 'Configured platform description', platform_schema_same_as: '', platform_schema_contact_email: '' };
const posts = [
  { slug: 'guide', title: 'A useful guide', date: '2026-06-14', dateModified: '2026-09-06', summary: 'Guide summary', image: '/assets/blog/guide.png', tags: ['Email'], sections: [{ heading: 'Steps', body: ['Original instruction.'] }], relatedFeatures: ['Email Center'] },
  { slug: 'unrelated', title: 'Unrelated guide', date: 'not-a-date', tags: ['Pricing'] },
  { slug: 'related', title: 'Related guide', date: '2026-02-31', tags: ['email'] },
];
const docs = Object.fromEntries(['terms', 'privacy', 'independent', 'platform'].map((key) => [key, { kicker: 'Original kicker', title: `${key} original title`, updated: 'Original update date', body: [['h2', 'Original section'], ['p', 'Unchanged legal content <&>.'], ['links', [['Official reference', 'https://example.com/reference'], ['Unsafe', 'javascript:alert(1)']]]] }]));

function createHandler(file, options = {}) {
  const calls = [];
  let sharedContext;
  const files = new Map([
    [path.join(root, 'index.html'), raw],
    [path.join(root, 'data', 'home-public.html'), raw.replace('id="raw-shell"','id="home-shell"')],
    [path.join(root, 'data', 'features-public.html'), compact],
    [path.join(root, 'data', 'ownlybiz-blog-posts.json'), JSON.stringify(posts)],
    [path.join(root, 'data', 'ownlybiz-platform-legal.json'), JSON.stringify(docs)],
    [path.join(root, 'data', 'ownlybiz-expert.html'), raw.replace('<html lang="en">', '<html lang="en" data-ob-expert-delivery="1">').replace('id="raw-shell"', 'id="expert-shell"')],
  ]);
  for (const page of ['how', 'pricing', 'experts', 'contact', 'blog', 'legal']) files.set(path.join(root, 'data', `${page}-public.html`), compact);
  if (options.missingMarketing) files.delete(path.join(root, 'data', `${options.missingMarketing}-public.html`));
  if (!options.missingCompact) files.set(path.join(root, 'data', 'ownlybiz-platform.html'), compact);
  if (options.missingHome) files.delete(path.join(root, 'data', 'home-public.html'));
  if (options.missingLegal) files.delete(path.join(root, 'data', 'ownlybiz-platform-legal.json'));
  const context = {
    module: { exports: {} },
    require(name) {
      if (name === 'path') return path;
      if (name.startsWith('.')) {
        function load(filename) {
          if(!path.extname(filename))filename+='.js';
          assert(filename.startsWith(root+path.sep),'offline dependency stays inside the repository');
          const module={exports:{}};
          const run=vm.runInContext('(function(module,require){'+readFileSync(filename,'utf8')+'\n})',sharedContext,{filename});
          run(module,child=>child.startsWith('.')?load(path.resolve(path.dirname(filename),child)):context.require(child));
          return module.exports;
        }
        return load(path.resolve(root,path.dirname(file),name));
      }
      assert.equal(name, 'fs');
      return { readFileSync(filename) { if (options.actualFiles) return readFileSync(filename, 'utf8'); if (!files.has(filename)) throw new Error('Missing fixture'); return files.get(filename); } };
    },
    process: { cwd: () => root, env: { NODE_ENV: 'test' } },
    URL, URLSearchParams, AbortController, clearTimeout,
    setTimeout: (callback, ms) => setTimeout(callback, options.fastTimers ? Math.min(ms, 2) : ms),
    Date: options.clock ? class extends Date { static now() { return options.clock.now; } } : Date,
    fetch: async (url, init) => {
      calls.push(url);
      if (String(url).endsWith('/api/billing/public-offer')) return {ok:!!options.offer,status:options.offer?200:503,json:async()=>options.offer};
      if (String(url).endsWith('/api/config')) {
        if (options.configError) throw new Error('Offline config failure');
        if (options.configTimeout) return new Promise((resolve, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))));
        return { ok: true, json: async () => ({ private_unrelated: 'MUST_NOT_LEAK', seo: options.configAbsent ? null : { ...publicSeo, ...options.seo, private_unrelated: 'MUST_NOT_LEAK' } }) };
      }
      if (options.expert && String(url).includes('/api/domains/lookup')) return { ok: true, status: 200, json: async () => ({ slug: options.expert.slug }) };
      return { ok: !!options.expert, status: options.expert ? 200 : 404, json: async () => options.expert };
    },
  };
  sharedContext=vm.createContext(context);
  vm.runInContext(readFileSync(path.join(root, file), 'utf8'), sharedContext, { filename: file });
  return { handler: context.module.exports, calls };
}

async function request(url, options = {}, file = 'api/seo-shell.js') {
  const { handler, calls } = options.instance || createHandler(file, options);
  const result = { headers: {}, code: 0, body: '', calls };
  const res = {
    setHeader(key, value) { result.headers[key] = value; },
    status(code) { result.code = code; return this; },
    send(body) { result.body = body; },
    json(body) { result.body = JSON.stringify(body); },
    end() {},
  };
  await handler({ url, method: options.method || 'GET', headers: { host: options.host || 'ownlybiz.com' } }, res);
  return result;
}

for (const host of ['ownlybiz.com', 'preview.vercel.app', 'localhost']) {
  const page = await request('/pricing/?utm_source=test', { host });
  assert.equal(page.code, 200);
  assert.match(page.body, /id="compact-shell"/);
  assert.match(page.body, /<div class="mkt-page active" id="mkt-page-pricing">/);
  assert.match(page.body, /rel="canonical" href="https:\/\/ownlybiz.com\/pricing"/);
  assert.match(page.body, /id="ob-platform-schema"/);
  assert.match(page.body, /https:\/\/ownlybiz.com\/#organization/);
  assert.equal(page.calls.filter(url=>url.endsWith('/api/config')).length,1,'one optional public config lookup');
  assert.equal(page.calls.filter(url=>url.endsWith('/api/billing/public-offer')).length,1,'fresh subscription authority lookup');
  assert.match(page.body, /Configured platform description/);
  assert.doesNotMatch(page.body, /MUST_NOT_LEAK/);
}

for (const url of ['/', '/how', '/features/', '/pricing', '/experts', '/contact', '/blog', '/blog/guide', '/legal/terms', '/legal/privacy', '/legal/independent-professional-terms', '/legal/platform-policy', '/terms', '/privacy']) {
  const requested = `${url}?utm_source=test%20source&gclid=abc`;
  const redirect = await request(requested, { host: 'www.ownlybiz.com' });
  assert.equal(redirect.code, 308);
  assert.equal(redirect.headers.Location, `https://ownlybiz.com${requested}`);
  assert.equal(redirect.body, '');
  assert.equal(redirect.calls.length, 0, 'www redirects do not fetch schema config');
}
assert.equal((await request('/pricing', { host: 'www.ownlybiz.com', method: 'HEAD' })).code, 308);
const postRequest = await request('/pricing', { host: 'www.ownlybiz.com', method: 'POST' });
assert.equal(postRequest.code, 200, 'new canonical redirect only applies to GET/HEAD');
assert.match(postRequest.body, /id="raw-shell"/);
assert.equal(postRequest.calls.filter(url=>url.endsWith('/api/config')).length,0,'non-GET/HEAD requests keep original delivery without SEO config lookup');

for (const url of ['/signup', '/login', '/checkout', '/billing', '/session/test', '/dash/test', '/admin', '/reset-password', '/pricing?session_id=callback', '/?token=callback', '/?checkout_session_id=callback', '/?unknown=1']) {
 for (const host of ['ownlybiz.com', 'www.ownlybiz.com']) {
  const page = await request(url, { host });
  assert.equal(page.code, 200, `${url} keeps original status`);
  assert.match(page.body, /id="raw-shell"/, `${url} keeps original shell`);
  assert.match(page.body, /UNCHANGED SESSION MARKUP/);
  assert.doesNotMatch(page.body, /id="ob-platform-schema"/);
  assert.ok(page.calls.every((url) => !url.endsWith('/api/config')), 'protected routes do not fetch SEO config');
 }
}
for (const url of ['/pricing?UTM_SOURCE=case', '/pricing?state=auth', '/pricing?payment_intent=pi_example', '/pricing?redirect_status=succeeded', '/pricing?expert=exampleexpert', '/blog/missing', '/potential-expert-slug']) {
  const page = await request(url, { host: 'www.ownlybiz.com' });
  assert.notEqual(page.code, 308, url);
  assert.ok(page.calls.every((url) => !url.endsWith('/api/config')));
}
const missingExpert = await request('/potential-expert-slug');
assert.equal(missingExpert.code, 404, 'definitively missing expert has a real 404');
assert.doesNotMatch(missingExpert.body, /id="raw-shell"/);
assert.equal((await request('/?expert=missingexpert')).code, 404);

const expert = { slug: 'exampleexpert', name: 'Independent Expert', title: 'Consultant', website_published: 1 };
for (const [url, host] of [['/exampleexpert/book', 'ownlybiz.com'], ['/book', 'exampleexpert.ownlybiz.com'], ['/book', 'example-expert.com'], ['/?expert=exampleexpert', 'ownlybiz.com']]) {
  const page = await request(url, { host, expert });
  assert.equal(page.code, 200);
  assert.match(page.body, /id="expert-shell"/);
  assert.doesNotMatch(page.body, /id="ob-platform-schema"/);
  assert.match(page.body, /UNCHANGED SESSION MARKUP/);
}
function expertMetadata(html) {
  const script=html.match(/<script id="ob-expert-site-metadata">([\s\S]*?)<\/script>/);
  assert.ok(script,'expert metadata payload present');
  const context={window:{},document:{documentElement:{classList:{add(){},remove(){}}}},setTimeout(){return 1;}};
  vm.runInNewContext(script[1],context,{timeout:1000});
  return JSON.parse(JSON.stringify(context.window.__OB_EXPERT_SITE__));
}
const queryExpert={...expert,website_content:{ai_pages:[{slug:'guide',title:'A published guide',meta_title:'Custom Guide | Independent Expert',published:true,sections:[{title:'Useful advice',body:'A complete authored explanation.'}]}]}};
for(const queryPath of ['/','/about','/guide']) {
  const page=await request(`${queryPath}?expert=exampleexpert`,{expert:queryExpert});
  assert.equal(page.code,200,'query tenant public route remains supported');
  assert.equal(page.headers.Location,undefined,'query selection is not redirected');
  const metadata=expertMetadata(page.body);
  for(const path of ['/','/about','/book','/guide']) {
    assert.ok(page.body.includes(`href="/exampleexpert${path}"`),`query SSR preserves tenant link: ${path}`);
    const descriptor=metadata.pages.find(item=>item.path===`/exampleexpert${path}`);
    assert.ok(descriptor,`hydrated query route metadata prefix: ${path}`);
    assert.equal(descriptor.canonical,`https://exampleexpert.ownlybiz.com${path}`);
  }
}
const queryCallback=await request('/book?expert=exampleexpert&checkout_session_id=callback',{expert:queryExpert});
assert.equal(queryCallback.code,200);
assert.equal(queryCallback.headers.Location,undefined,'payment callback query is not redirected or stripped');
assert.equal(queryCallback.headers['Cache-Control'],'no-store');
assert.match(queryCallback.headers['X-Robots-Tag'],/noindex/);
assert.match(queryCallback.body,/data-page="book"/);
const metadataFromQuery=expertMetadata((await request('/about?expert=exampleexpert',{expert:queryExpert})).body);
const runtimeSource=readFileSync(path.join(root,'index.html'),'utf8');
const applySeoSource=runtimeSource.slice(runtimeSource.indexOf('function applyExpertSeo(data){'),runtimeSource.indexOf('window.obApplyExpertSeo = applyExpertSeo;'));
assert.ok(applySeoSource.startsWith('function applyExpertSeo(data){'),'actual runtime metadata function found');
const indexingPolicySource=readFileSync(path.join(root,'assets/search-indexing-policy.js'),'utf8');
function runtimeExpertSeo(pathname,search,{data=queryExpert,hostname='ownlybiz.com',site=metadataFromQuery}={}) {
  const output={};
  const context={URLSearchParams,isExpertRoute:()=>true,location:{pathname,search,hostname,origin:'https://'+hostname},window:{__OB_EXPERT_SITE__:site},document:{title:'',getElementById:()=>({remove(){output.schemaRemoved=true;}})},expertTitle:()=> 'Fallback identity',expertDescription:()=> 'Fallback description',setMeta:(key,value)=>{output[key]=value;},setProp:(key,value)=>{output[key]=value;},setCanonical:value=>{output.canonical=value;},setJsonLd:(_id,value)=>{output.schema=value;},loadGa4:()=>{}};
  vm.runInNewContext(indexingPolicySource,context,{filename:'assets/search-indexing-policy.js'});
  vm.runInNewContext(applySeoSource+'\nthis.apply=applyExpertSeo;',context);
  context.apply(data);
  return {...output,title:context.document.title};
}
for(const [pathname,search,pageKey] of [['/about','?expert=exampleexpert','about'],['/guide','?expert=exampleexpert','ai-guide'],['/exampleexpert/about','','about'],['/exampleexpert/guide','','ai-guide']]) {
  const metadata=runtimeExpertSeo(pathname,search);
  const expected=metadataFromQuery.pages.find(page=>page.page===pageKey);
  assert.equal(metadata.title,expected.title,'initial query and post-navigation title parity');
  assert.equal(metadata.description,expected.description);
  assert.equal(metadata.canonical,expected.canonical);
  assert.equal(metadata['og:url'],expected.canonical);
  assert.deepEqual(JSON.parse(JSON.stringify(metadata.schema)),expected.schema);
}
const wrongQueryTenant=runtimeExpertSeo('/about','?expert=anotherexpert');
assert.equal(wrongQueryTenant.title,'Fallback identity','query fallback cannot borrow metadata for a different tenant');
assert.match(wrongQueryTenant.robots,/noindex/);
assert.equal(wrongQueryTenant.schemaRemoved,true);
// The real indexing policy allows only an opted-in, verified custom domain.
const customDomainExpert={...queryExpert,allow_indexing:true,primary_domain:{custom_domain:'expert.example',verified:true,active:true}};
const publicCustom=runtimeExpertSeo('/about','',{data:customDomainExpert,hostname:'expert.example',site:null});
assert.equal(publicCustom.robots,'index,follow','verified opted-in custom domain is indexable');
assert.equal(publicCustom.canonical,'https://expert.example/about');
assert.equal(runtimeExpertSeo('/about','',{data:{...customDomainExpert,allow_indexing:false},hostname:'expert.example',site:null}).robots,'noindex,nofollow','expert opt-out remains private');
assert.equal(runtimeExpertSeo('/about','',{data:customDomainExpert,hostname:'another.example',site:null}).robots,'noindex,nofollow','an unrelated domain cannot inherit indexing permission');
assert.equal(runtimeExpertSeo('/about','',{data:{...customDomainExpert,primary_domain:{...customDomainExpert.primary_domain,verified:false}},hostname:'expert.example',site:null}).robots,'noindex,nofollow','unverified domain remains private');

const pricedContentPage = await request('/exampleexpert', {
  expert: {
    ...expert,
    website_content: {
      ai_pages: [{ slug: 'one-dollar-reading', title: '$1 Reading', nav_label: '$1 Reading', published: true, show_in_nav: true }],
    },
  },
});
assert.match(pricedContentPage.body, /"nav_label":"\$1 Reading"/, 'expert-authored dollar copy survives public preload injection exactly');
assert.match(pricedContentPage.body, /"title":"\$1 Reading"/, 'public preload preserves replacement-pattern text in every field');
const verifiedDomainExpert={...expert,allow_indexing:true,primary_domain:{custom_domain:'example-expert.com',verified:true,active:true}};
const redirected = await request('/exampleexpert/book', { expert: verifiedDomainExpert });
assert.equal(redirected.code, 308);
assert.equal(redirected.headers.Location, 'https://example-expert.com/book');
for(const primary_domain of [{custom_domain:'example-expert.com'}, {...verifiedDomainExpert.primary_domain,verified:false}, {...verifiedDomainExpert.primary_domain,active:false}]){
  const unverified=await request('/exampleexpert/book',{expert:{...expert,primary_domain}});
  assert.equal(unverified.code,200,'unverified or inactive domain retains the published tenant route');
  assert.equal(unverified.headers.Location,undefined,'unverified or inactive domain must not receive a redirect');
  assert.match(unverified.headers['X-Robots-Tag'],/noindex/);
}

for (const [url, canonical] of [['/legal/terms', '/legal/terms'], ['/privacy', '/legal/privacy'], ['/legal/privacy/', '/legal/privacy'], ['/legal/independent-professional-terms', '/legal/independent-professional-terms'], ['/legal/platform-policy', '/legal/platform-policy']]) {
  const page = await request(url);
  assert.equal(page.code, 200);
  assert.ok(page.body.includes(`rel="canonical" href="https://ownlybiz.com${canonical}"`));
  assert.match(page.body, /Unchanged legal content &lt;&amp;&gt;\./);
  assert.match(page.body, /class="legal-page active"/);
  assert.match(page.body, /class="ob-legal-route"/);
  assert.doesNotMatch(page.body, /javascript:alert/);
}
const missingLegalDocument = await request('/legal/privacy', { missingMarketing:'legal' });
assert.equal(missingLegalDocument.code,503,'missing isolated legal template fails closed');
assert.doesNotMatch(missingLegalDocument.body, /id="raw-shell"/);

const article = await request('/blog/guide');
assert.equal(article.code, 200);
assert.match(article.body, /<h1>A useful guide<\/h1>/);
assert.match(article.body, /"mainEntityOfPage":"https:\/\/ownlybiz.com\/blog\/guide"/);
assert.match(article.body, /"datePublished":"2026-06-14"/);
assert.match(article.body, /"dateModified":"2026-09-06"/);
assert.match(article.body, /property="og:type" content="article"/);
assert.match(article.body, /class="ob-blog-feature-chip" href="\/features"/);
assert.doesNotMatch(article.body, /Email campaign angle/);
assert.ok(article.body.indexOf('Related guide') < article.body.indexOf('Unrelated guide'));
for (const url of ['/blog/missing', '/blog/guide/extra', '/blog/%E0%A4%A', '/features/missing', '/legal/missing']) {
  const page = await request(url);
  assert.equal(page.code, 404, url);
  assert.equal(page.headers['X-Robots-Tag'], 'noindex,follow');
  assert.doesNotMatch(page.body, /"@type":"(?:Article|CollectionPage|Organization)"/);
}

const sitemap = await request('/sitemap.xml', {}, 'api/sitemap.js');
for (const pathname of ['/', '/how', '/features', '/pricing', '/experts', '/contact', '/blog', '/legal/terms', '/legal/privacy', '/legal/independent-professional-terms', '/legal/platform-policy']) {
  assert.ok(sitemap.body.includes(`<loc>https://ownlybiz.com${pathname}</loc>`));
}
assert.match(sitemap.body, /<lastmod>2026-09-06<\/lastmod>/);
assert.doesNotMatch(sitemap.body, /not-a-date|2026-02-31|<lastmod>2026-04-26/);
const sitemapDatedUrls=[...sitemap.body.matchAll(/<url>\s*<loc>([^<]+)<\/loc>\s*<lastmod>([^<]+)<\/lastmod>/g)].map(match=>[match[1],match[2]]);
assert.deepEqual(sitemapDatedUrls,[['https://ownlybiz.com/tools/consultation-pricing-calculator','2026-10-09'],['https://ownlybiz.com/solutions/pay-per-minute-consulting','2026-10-09'],['https://ownlybiz.com/blog/guide','2026-09-06']],'only maintained tool/solution dates and valid authored article date appear; no invented request-day dates');
const expertSitemap = await request('/sitemap.xml', { host: 'example-expert.com', expert:verifiedDomainExpert }, 'api/sitemap.js');
assert.match(expertSitemap.body, /<loc>https:\/\/example-expert.com\/<\/loc>/);
assert.doesNotMatch(expertSitemap.body, /<loc>https:\/\/ownlybiz.com/);
for(const privateExpert of [expert,{...verifiedDomainExpert,allow_indexing:false}]){
  const privateSitemap=await request('/sitemap.xml',{host:'example-expert.com',expert:privateExpert},'api/sitemap.js');
  assert.equal(privateSitemap.code,200);assert.doesNotMatch(privateSitemap.body,/<loc>/);
  assert.match(privateSitemap.headers['X-Robots-Tag'],/noindex/);
}

for (const platform_schema_enabled of ['0', 'false', false, 0, 'off', '']) {
  const response = await request('/', { seo: { platform_schema_enabled } });
  assert.equal(response.code, 200);
  assert.doesNotMatch(response.body, /id="ob-platform-schema"/);
}
for (const options of [{ configError: true }, { configAbsent: true }, { configTimeout: true, fastTimers: true }]) {
  const instance = createHandler('api/seo-shell.js', options);
  const first = await request('/', { instance });
  const second = await request('/pricing', { instance });
  assert.equal(first.code, 200);
  assert.equal(second.code, 200);
  assert.doesNotMatch(first.body, /id="ob-platform-schema"/);
  assert.doesNotMatch(second.body, /id="ob-platform-schema"/);
  assert.equal(instance.calls.filter(url=>url.endsWith('/api/config')).length, 1, 'failed optional config requests are cached');
}
const clock = { now: 1_000_000 };
const cached = createHandler('api/seo-shell.js', { clock });
await Promise.all([request('/', { instance: cached }), request('/pricing', { instance: cached })]);
assert.equal(cached.calls.filter(url=>url.endsWith('/api/config')).length, 1, 'concurrent requests share one config lookup');
clock.now += 299_999;
await request('/', { instance: cached });
assert.equal(cached.calls.filter(url=>url.endsWith('/api/config')).length, 1);
clock.now += 2;
await request('/', { instance: cached });
assert.equal(cached.calls.filter(url=>url.endsWith('/api/config')).length, 2, 'config is refreshed after five minutes');
const social = await request('/', { seo: { platform_schema_same_as: 'https://example.com/one\nhttps://example.com/two,javascript:alert(1)' } });
assert.match(social.body, /"sameAs":\["https:\/\/example.com\/one","https:\/\/example.com\/two"\]/);
assert.doesNotMatch(social.body, /javascript:alert/);

for(const artifact of ['ownlybiz-platform.html','home-public.html','features-public.html','how-public.html','pricing-public.html','experts-public.html','contact-public.html','blog-public.html','legal-public.html','ownlybiz-platform-legal.json'])assert(existsSync(path.join(root,'data',artifact)),'generated fixture required: '+artifact);
{
  for (const [url, page] of [['/', 'home'], ['/how', 'how'], ['/features', 'features'], ['/pricing', 'pricing'], ['/experts', 'experts'], ['/contact', 'contact'], ['/blog', 'blog']]) {
    const response = await request(url, { actualFiles: true });
    assert.equal(response.code, 200, url);
    assert.match(response.body, new RegExp(`<div class="mkt-page active" id="mkt-page-${page}"[^>]*>`), `${url} selects its actual SSR page`);
    assert.equal((response.body.match(/<div class="mkt-page active" id="mkt-page-/g) || []).length, 1, `${url} has exactly one active marketing page`);
    assert.ok(Buffer.byteLength(response.body) < 2_000_000, `${url} generated response is below the HTML crawl ceiling`);
    assert.equal(response.calls.filter(url=>url.endsWith('/api/config')).length,1);
    assert.equal(response.calls.filter(url=>url.endsWith('/api/billing/public-offer')).length,1);
    assert.match(response.body, /data-ob-marketing-public="1"/, `${url} uses a public document`);
    assert.equal((response.body.match(/id="mkt-page-[a-z]+"/g) || []).length, 1, `${url} contains only its public page`);
    assert.doesNotMatch(response.body, /id="view-[2-7]"|ownlybiz-universal-url-routing|window\.OwnlyAPI|window\.showMktPage/, `${url} has no application shell`);
    assert.ok((response.body.match(/<script\b/g) || []).length <= 18, `${url} has a bounded public script set`);
    if(url==='/'){
      assert.match(response.body,/data-ob-home-public="1"/);
      assert.equal((response.body.match(/<h1\b/g)||[]).length,1,'isolated home has one page heading');
      assert.doesNotMatch(response.body,/id="(?:view-[2-7]|mkt-page-(?:pricing|how|features|experts|login))"/,'home does not include hidden application or other marketing panels');
      assert.match(response.body,/id="ob-home-trial-form"/);
      assert.match(response.body,/href="\/tools\/consultation-pricing-calculator"/);
    }
  }
  const privacy = await request('/legal/privacy', { actualFiles: true });
  assert.match(privacy.body, /<section class="legal-page active"[^>]*>/);
  assert.match(privacy.body, /<h1>Privacy Policy<\/h1>/);
  assert.match(privacy.body, /data-ob-legal-public="1"/);
  assert.doesNotMatch(privacy.body, /id="view-[2-7]"|window\.OwnlyAPI|window\.showMktPage/);
  assert.match(privacy.body, /onclick="obOpenConsentManager\(\);return false;"/, 'legal cookie control uses shared public consent helper');
  const legalDocs = JSON.parse(readFileSync(path.join(root, 'data', 'ownlybiz-platform-legal.json'), 'utf8'));
  const escapedParagraph = legalDocs.privacy.body.find((row) => row[0] === 'p')[1].replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  assert.ok(privacy.body.includes(`<p>${escapedParagraph}</p>`), 'generated legal paragraph is served unchanged');
  const published = JSON.parse(readFileSync(path.join(root, 'data', 'ownlybiz-blog-posts.json'), 'utf8'));
  for (const post of published) {
    const redirect = await request(`/blog/${post.slug}?utm_medium=organic`, { actualFiles: true, host: 'www.ownlybiz.com' });
    assert.equal(redirect.code, 308);
    assert.equal(redirect.headers.Location, `https://ownlybiz.com/blog/${post.slug}?utm_medium=organic`);
    assert.equal(redirect.calls.length, 0);
    const response = await request(`/blog/${post.slug}`, { actualFiles: true });
    assert.equal(response.code, 200);
    assert.equal((response.body.match(/id="ob-blog-schema"/g) || []).length, 1);
    assert.match(response.body, /<div class="mkt-page active" id="mkt-page-blog"[^>]*>/);
    assert.ok(Buffer.byteLength(response.body) < 2_000_000);
    assert.match(response.body, /data-ob-blog-public="1"/, 'article shares isolated blog template');
    assert.equal((response.body.match(/id="mkt-page-[a-z]+"/g) || []).length, 1);
    assert.doesNotMatch(response.body, /id="view-[2-7]"|window\.OwnlyAPI|window\.showMktPage/);
  }
  console.log('PASS generated artifacts: 7 active marketing pages, unchanged legal SSR, all published article responses below 2 MB');
}
console.log('PASS platform SEO API: metadata, SSR, compact gating, sitemap dates, safe 404s and expert/utility isolation (offline only)');

const dynamicOffer={available:true,signup_available:true,offer_version:'subscription_v2',catalog_revision:77,currency:'usd',
  software_trial:{calendar_months:0,payment_method_required:true,repeat_trial:false},payout_scope:{business_countries:['US']},
  payment_fee_policy:{currency:'usd',processing_included:true,quoted_scope:'standard_us_domestic_card',basis_points:325,fixed_cents:45},
  plans:['starter','pro','scale'].map((id,i)=>({id,name:id,monthly_price:41+i*60,annual_price:411+i*600,currency:'usd',offer_version:'subscription_v2',
    features:['Expert website','Additional website pages'],quantities:{extra_pages:7,one_to_one_call_minutes:120,creation_ai_credits:0},trial_quantities:{creation_ai_credits:0,group_participant_minutes:0}})),comparison_rows:[]};
for(const url of ['/pricing','/features','/blog/ownlybiz-transparent-platform-fees-expert-keep-rate','/blog/expert-business-tool-stack-vs-ownlybiz','/legal/independent-professional-terms']){
  const response=await request(url,{actualFiles:true,offer:dynamicOffer});
  const markup=response.body.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
  assert.equal(response.code,200);assert.equal(response.headers['Cache-Control'],'no-store','a published commercial change is not hidden by a stale CDN document');
  const unresolved=markup.indexOf('[object Object]');
  assert(unresolved<0,'typed descriptors are resolved before markup: '+url+' '+markup.slice(Math.max(0,unresolved-90),unresolved+120));
  if(url.includes('/blog/'))assert(/3\.25%/.test(markup),'article uses the published fee: '+url);
  if(url==='/pricing'){assert(/\$41<sub>/.test(markup));assert(/No software trial is included/.test(markup));assert(!/Group credits per month · initial trial/.test(markup));}
  if(url==='/features')assert(/Written answers: not included in the current published plans/.test(markup),'features reflects current capability catalog rather than stale authored exclusions');
  if(url.includes('/legal/'))assert(/Current subscription catalog revision 77/.test(markup));
}
const indexResponse=await request('/blog/index.json',{actualFiles:true,offer:dynamicOffer},'api/blog-index.js');
assert.equal(indexResponse.headers['Cache-Control'],'no-store');assert.doesNotMatch(indexResponse.body,/\$commercial|\[object Object\]/);
const llmsResponse=await request('/llms.txt',{actualFiles:true,offer:dynamicOffer},'api/llms.js');
assert.match(llmsResponse.body,/3\.25% \+ \$0\.45/);assert.match(llmsResponse.body,/starter: \$41\/month/);assert.doesNotMatch(llmsResponse.body,/Starter supports up to 20|Pro and Scale include promotions/);
const unavailableGuide=await request('/blog/ownlybiz-transparent-platform-fees-expert-keep-rate',{actualFiles:true});
assert(/Current pricing and plan details could not be confirmed/.test(unavailableGuide.body));assert(!/\[object Object\]/.test(unavailableGuide.body.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'')));
console.log('PASS published-catalog surfaces: SSR, pricing, website summary, legal revision, article JSON/metadata/FAQ, LLM text and unavailable fallback');

const writtenOffer=structuredClone(dynamicOffer);writtenOffer.plans[1].features.push('Written answers');
const writtenFeatures=await request('/features',{actualFiles:true,offer:writtenOffer});
assert.match(writtenFeatures.body,/Written answers: included in the published pro plan/);
const unavailableFeatures=await request('/features',{actualFiles:true});
assert.match(unavailableFeatures.body,/Current pricing and plan details could not be confirmed/);
const privateHome=await request('/?signup_intent=private',{actualFiles:true});
assert.doesNotMatch(privateHome.body,/data-ob-home-public="1"/,'private query retains application shell');

const missingHome=await request('/',{missingHome:true});
assert.equal(missingHome.code,503,'missing isolated home artifact fails closed');
assert.equal(missingHome.headers['Retry-After'],'30');
assert.doesNotMatch(missingHome.body,/id="raw-shell"/);

for (const page of ['how', 'pricing', 'experts', 'contact', 'blog']) {
  const missing = await request('/' + page, {missingMarketing:page});
  assert.equal(missing.code, 503, `${page} missing document fails closed`);
  const privatePage = await request('/' + page + '?expert=private');
  assert.doesNotMatch(privatePage.body, /data-ob-marketing-public="1"/, `${page} expert query cannot select public document`);
}
