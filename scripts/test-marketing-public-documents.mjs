import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {buildFeaturesShell, featuresDocumentNavigation} from '../lib/build-features-shell.mjs';
import {buildMarketingShells} from '../lib/build-marketing-shells.mjs';
import {campaignLink} from '../assets/marketing-campaign-links.mjs';

const read = name => fs.readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const source = read('index.html');
const features = buildFeaturesShell(source), marketing = buildMarketingShells(source, features);
const allowedScripts = new Set([features.manifest.consentUrl, features.manifest.analyticsUrl, features.manifest.menuUrl,
  '/assets/platform-tracking.js', '/assets/marketing-campaign-links.mjs', '/assets/marketing-public.js','/assets/support-submission.js',
  '/assets/international-direct-payment-terms.js', '/assets/payment-country-policy.js', '/assets/subscription-offer.js']);
for (const page of ['how', 'pricing', 'experts', 'contact', 'blog', 'legal']) {
  const html = marketing.files.get(`data/${page}-public.html`);
  assert(html.includes(`data-ob-${page}-public="1"`) && html.includes('data-ob-marketing-public="1"'));
  assert.equal((html.match(/id="mkt-page-/g) || []).length, 1);
  assert(!/id="view-[2-7]"|\son[a-z]+\s*=|href="#"/.test(html), page + ' has no hidden app panels or app callbacks');
  for (const [, src] of html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)) assert(allowedScripts.has(src), page + ' unexpected script ' + src);
  if (page !== 'legal') assert(html.includes(`href="/${page}" aria-current="page"`));
  for (const route of ['/', '/how', '/features', '/pricing', '/experts', '/contact', '/blog', '/login', '/signup']) assert(html.includes(`href="${route}"`), page + ' nav ' + route);
  for (const [, body] of html.matchAll(/<script\b(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g)) new vm.Script(body);
}
const blog = marketing.files.get('data/blog-public.html');
const how = marketing.files.get('data/how-public.html');
assert.match(how, /background:var\(--bg-soft\);padding:80px 40px;text-align:center;/);
assert.match(how, /font-size:48px;color:var\(--text\);margin:16px 0;/);
assert.match(how, /font-size:18px;color:var\(--text-mid\);max-width:600px;/);
assert(blog.includes('<!--OB_BLOG_SSR-->'));
assert(!blog.includes('obRenderBlogRoute'), 'server article markup is not replaced by an application fetch');
const contact = marketing.files.get('data/contact-public.html');
for (const field of ['name','email','subject','message','status','btn']) assert(contact.includes(`id="mkt-contact-${field}"`));
assert.match(contact, /id="mkt-contact-btn" type="button"/);
assert.match(features.files.get(features.manifest.cssUrl.slice(1)), /#mkt-page-contact .*grid-template-columns:minmax\(0,1fr\)/, 'existing mobile contact layout is preserved');
assert.equal(campaignLink('/signup?plan=pro&interval=annual', 'https://ownlybiz.com/contact?utm_source=search'), '/signup?plan=pro&interval=annual&utm_source=search');

// Native navigation leaves defaults/modifiers/target/download/hash/history to
// the browser, while excluding private query routes and foreign origins.
let navigate;
vm.runInNewContext(featuresDocumentNavigation, {window:{}, URL, location:{href:'https://ownlybiz.com/pricing',origin:'https://ownlybiz.com'},document:{addEventListener(type,handler,capture){assert.equal(type,'click');assert.equal(capture,true);navigate=handler;}}});
function click(href, extra={}) {
  let stopped = false;
  navigate({target:{closest:()=>({getAttribute:()=>href})},stopImmediatePropagation(){stopped=true;},preventDefault(){assert.fail('native default must remain intact');},...extra});
  return stopped;
}
for (const href of ['/', '/how/', '/features', '/pricing?utm_campaign=example', '/experts', '/contact/', '/blog', '/blog/a-guide/#guide-section-1', 'https://ownlybiz.com/blog/a-guide', '/legal/privacy/', '/terms']) {
  assert(click(href), href);
  assert(click(href, {metaKey:true}), 'modifier default remains native');
}
for (const href of ['/signup?plan=pro', '/login', '/dash', '/admin', '/a-real-expert', '/blog/guide?expert=someone', '/features?session=private', 'https://different.example/features', 'https://user:pass@ownlybiz.com/features', '/blog/guide/deeper']) assert.equal(click(href), false, href);
assert.equal(click('/features', {defaultPrevented:true}), false);

// Execute the public pricing runtime with the real renderer/dependency order
// and a deliberately nonproduction offer to catch hardcoded prices/plan URLs.
const offer = {available:true,signup_available:true,offer_version:'subscription_v2',catalog_revision:77,currency:'usd',
  software_trial:{calendar_months:2,payment_method_required:true,repeat_trial:false},
  payment_fee_policy:{currency:'usd',processing_included:true,quoted_scope:'standard_us_domestic_card',basis_points:325,fixed_cents:45},
  plans:['starter','pro','scale'].map((id,i)=>({id,name:id,currency:'usd',offer_version:'subscription_v2',monthly_price:41+i*60,annual_price:411+i*600,features:['Expert website'],quantities:{},trial_quantities:{}})),comparison_rows:[]};
const pricing = {innerHTML:''}, events=[];
const pricingContext = {window:{__OB_PUBLIC_OFFER__:offer},document:{documentElement:{getAttribute:()=> '1'},getElementById:id=>id==='mkt-page-pricing'?pricing:null,dispatchEvent:event=>events.push(event.type)},Event:class{constructor(type){this.type=type;}}};
const pricingHtml = marketing.files.get('data/pricing-public.html');
const modules = ['/assets/international-direct-payment-terms.js','/assets/payment-country-policy.js','/assets/subscription-offer.js','/assets/marketing-public.js'];
assert.deepEqual([...pricingHtml.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map(match=>match[1]).filter(src=>modules.includes(src)), modules);
for (const module of modules) vm.runInNewContext(read(module.slice(1)), pricingContext, {filename:module});
assert.equal(pricingContext.window.OB_SUBSCRIPTION_OFFER.valid(offer),true);
pricingContext.window.obSetPublicOfferInterval('annual');
assert.match(pricing.innerHTML, /\$411<sub>/);assert.match(pricing.innerHTML, /href="\/signup\?plan=pro&interval=annual/);
assert.match(pricing.innerHTML, /<details><summary>/, 'FAQ remains native and keyboard operable');
pricingContext.window.obSetPublicOfferInterval('monthly');
assert.match(pricing.innerHTML, /\$41<sub>/);assert.match(pricing.innerHTML, /href="\/signup\?plan=pro&interval=monthly/);
assert.equal(events.length,2, 'rerender refreshes campaign links');
pricingContext.window.__OB_PUBLIC_OFFER__ = null;
pricingContext.window.obSetPublicOfferInterval('annual');assert.doesNotMatch(pricing.innerHTML, /href="\/signup|\$411/);

// Contact uses only the existing public endpoint. Exercise success, validation,
// rate rejection and network failure with a stub: no real message is sent.
function contactRuntime(result={ok:true,data:{success:true,ticket_id:'fixture-123',message:'Synthetic accepted'}}) {
  let handler;
  const calls=[], status={textContent:'',style:{}}, button={disabled:false,addEventListener(type,fn){assert.equal(type,'click');handler=fn;}};
  const nodes={'mkt-contact-btn':button,'mkt-contact-status':status};
  for (const field of ['name','email','subject','message']) nodes['mkt-contact-'+field]={value:''};
  const runtime={OWNLYBIZ_API_URL:'https://public-api.example/',crypto:globalThis.crypto,TextEncoder,document:{documentElement:{getAttribute:()=> '1'},getElementById:id=>nodes[id] || null},fetch:async(url,init)=>{calls.push({url,init});if(result.error)throw new Error(result.error);return {ok:result.ok,json:async()=>result.data};}};
  runtime.window=runtime;
  vm.runInNewContext(read('assets/support-submission.js')+'\n'+read('assets/marketing-public.js'), runtime);
  function fill(){nodes['mkt-contact-name'].value=' Example ';nodes['mkt-contact-email'].value=' example@example.test ';nodes['mkt-contact-message'].value=' Synthetic fixture ';}
  return {calls,status,button,nodes,fill,submit:()=>handler()};
}
const empty=contactRuntime();await empty.submit();assert.equal(empty.calls.length,0);assert.match(empty.status.textContent,/Please add your name, email, and message/);
const sent=contactRuntime();sent.fill();const pending=sent.submit();assert.equal(sent.button.disabled,true);await sent.submit();await pending;assert.equal(sent.calls.length,1,'disabled button rejects duplicate action');
assert.equal(sent.calls[0].url,'https://public-api.example/api/marketing/contact');
assert.equal(sent.calls[0].init.method,'POST');assert.deepEqual(JSON.parse(sent.calls[0].init.body),{name:'Example',email:'example@example.test',subject:'',message:'Synthetic fixture',human_requested:true});
assert.equal(sent.status.textContent,'Synthetic accepted');assert.equal(sent.nodes['mkt-contact-message'].value,'');assert.equal(sent.button.disabled,false);
for (const result of [{ok:false,data:{error:'Please try again later'}},{error:'Network error'}]) {
  const failed=contactRuntime(result);failed.fill();await failed.submit();assert.equal(failed.button.disabled,false);assert.equal(failed.nodes['mkt-contact-message'].value,' Synthetic fixture ');assert.equal(failed.status.textContent,result.error || result.data.error);
}
console.log(JSON.stringify({status:'PASS',scope:'isolated marketing templates, native navigation boundary, authoritative pricing intervals/plan URLs/FAQ, contact validation/success/rejection/network/duplicate handling',networkRequests:0,documents:marketing.manifest.documents}));
