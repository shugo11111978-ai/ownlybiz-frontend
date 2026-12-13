import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.OWNLYBIZ_PLAYWRIGHT_PATH || 'playwright');
const rootDir = path.resolve(new URL('..', import.meta.url).pathname);
const source = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
const asset = fs.readFileSync(path.join(rootDir, 'assets/session-package-drafts.js'), 'utf8');
const css = fs.readFileSync(path.join(rootDir, 'assets/session-package-drafts.css'), 'utf8');
const origin = 'http://127.0.0.1:8998';
const artifacts = process.env.OWNLYBIZ_QA_ARTIFACTS || path.resolve(rootDir, '../../qa-artifacts/services-rates-tabs-20261002/drafts');
fs.mkdirSync(artifacts, { recursive: true });
function range(start, end) { const a = source.indexOf(start); const b = source.indexOf(end, a); assert(a >= 0 && b > a, start); return source.slice(a, b); }
const auth = range('    window.obIsExpiredAuthToken =', '    window.obPublicLoaderCanFetchProfile =');
const payments = range('<div class="db-tab-panel" id="db-panel-payments">', '<!-- ========== ANALYTICS PANEL ========== -->').replace('class="db-tab-panel"', 'class="db-tab-panel active show-pricing"');
const legacyCleanup = range('  function hideLegacyPackageSurfaces(){', '  function enabledAmountsFromDom(){');
const publicUrlHelper = range('function obExpertPublicUrl(', '// ===== SIGNUP FUNNEL =====');
const baseCss = range('<style>\n', '</style>').slice('<style>'.length);
const markupWithoutScripts = source.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
const nativeStyles = [...markupWithoutScripts.matchAll(/<style(?:\s[^>]*)?>([\s\S]*?)<\/style>/g)].map(match => match[1]).join('\n');
const jwt = role => `header.${Buffer.from(JSON.stringify({ id: 'synthetic-' + role, role, exp: 4102444800 })).toString('base64url')}.signature`;
const token = jwt('expert');
const policy = { currency: 'usd', title: { min: 2, max: 120 }, description: { max: 2000 }, session_count: { min: 1, max: 20 }, duration_minutes: { min: 15, max: 120, step: 15 }, channels: ['chat', 'voice', 'video'], price_cents: { min: 50, max: 1000000 } };
const caps = { drafts_enabled: true, purchasing_enabled: false, publication_enabled: false };
const user = { id: 'synthetic-expert', role: 'expert', name: 'Synthetic Expert', email: 'expert@example.test', slug: 'synthetic-expert' };
const browser = await chromium.launch({ headless: true, executablePath: process.env.OWNLYBIZ_BROWSER_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--disable-background-networking'] });
const report = { safety: 'All HTTP requests intercepted; synthetic identities and in-memory draft records only.', cases: [], screenshots: [] };

function fixture(options = {}) {
  return `<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${baseCss}\n${nativeStyles}\n${css}
  body.ownly-ready{opacity:1!important;margin:0!important;padding:20px!important;background:#0b0908!important}#view-3{display:block!important}#db-panel-payments>.db-content{max-width:1160px;padding:0;margin:0 auto}#db-panel-payments .pay-section:not(#ob-sp-workspace){display:none!important}.db-tab-panel.active{display:block!important}
  </style></head><body class="ownly-ready ob-ui-dark"><div id="view-3" class="view-panel active">${payments}</div><script>
  window.OWNLYBIZ_IS_STAGING=${options.staging !== false};window.OWNLYBIZ_SESSION_PACKAGE_DRAFTS_ENABLED=${options.flag !== false};window.OWNLYBIZ_SESSION_PACKAGES_ENABLED=${options.commerce===true};window.OWNLYBIZ_API_URL=${JSON.stringify(options.apiBase || origin)};window.__OB_TEST_HOOKS__={};
  window._currentExpert=${JSON.stringify({ slug: 'synthetic-expert', ...options.profile })};${publicUrlHelper}
  ${options.loggedOut ? '' : `sessionStorage.setItem('ob_t',${JSON.stringify(token)});sessionStorage.setItem('ob_u',${JSON.stringify(JSON.stringify(user))});`}
  ${auth}
  ${legacyCleanup}
  hideLegacyPackageSurfaces();
  document.getElementById('ob-pricing-panel-packages').hidden=false;
  </script><script src="/assets/session-package-drafts.js"></script></body></html>`;
}

async function setup(options = {}) {
  const pageOrigin = options.siteOrigin || origin;
  const context = await browser.newContext({ viewport: options.viewport || { width: 1440, height: 1000 }, serviceWorkers: 'block' });
  const db = { records: [], offers:structuredClone(options.offers || []), distributionDelay:0, abortDistributionOnce:false, invalidDistributionResponse:false, refunds:[{id:'refund-synthetic-1',purchase_id:'purchase-synthetic-1',unit_ids:['unit-synthetic-1'],amount_cents:7501,reason:'Plans changed.',status:'requested'}], requests: [], creates: new Map(), error: '', abortCreateOnce: false, invalidJsonCreateOnce: false, saveDelay: 0, quoteError:'',quoteOverrides:{},quoteDelay:0,quoteRevision:1,decisionError:'',abortDecisionOnce:false,decisionCount:0,feeReturnState:'processing' };
  function refundEconomics(){return {currency:'usd',customer_refund_cents:7501,allocated_application_fee_cents:345,processing_fee_retained_cents:220,ownlybiz_fee_return_cents:125,expert_net_debit_cents:7376,fee_return_status:'waiting_customer',explanation:'Synthetic server quote: client receives the full unused value.'};}
  const errors = [];
  await context.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin !== pageOrigin && url.origin !== options.apiBase) return route.fulfill({ status: 204, body: '' });
    const headers = { 'access-control-allow-origin': pageOrigin, 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,POST,PUT,OPTIONS' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (url.pathname === '/assets/session-package-drafts.js') return route.fulfill({ contentType: 'text/javascript', body: asset });
    if (url.pathname.startsWith('/dash/')) return route.fulfill({ contentType: 'text/html', body: fixture(options) });
    if (!url.pathname.startsWith('/api/session-packages/')) return route.fulfill({ status: 404, body: '{}' });
    const payload = req.postDataJSON();
    db.requests.push({ method: req.method(), path: url.pathname, payload });
    function json(status, data) { return route.fulfill({ status, headers, contentType: 'application/json', body: JSON.stringify(data) }); }
    if (db.error === 'get' && req.method() === 'GET') return json(503, { error: 'Synthetic load failure' });
    if(url.pathname.endsWith('/refunds/sales'))return json(200,{refunds:db.refunds,refunds_enabled:options.refundsEnabled!==false});
    if(url.pathname.includes('/refunds/')&&url.pathname.endsWith('/quote')){
      if(db.quoteDelay)await new Promise(resolve=>setTimeout(resolve,db.quoteDelay));
      if(db.quoteError)return json(503,{error:'Synthetic quote unavailable'});
      return json(200,{quote:{...refundEconomics(),refund_id:db.refunds[0].id,quote_token:'synthetic-quote-'+db.quoteRevision,expires_at:Math.floor(Date.now()/1000)+300,...db.quoteOverrides}});
    }
    if(url.pathname.endsWith('/sales/me'))return json(200,{purchases:[{id:'purchase-synthetic-1',client_name:'Synthetic Client',status:'paid',terms:{title:'Four consultation appointments',price_cents:30001,session_count:4,duration_minutes:45,channel:'video'},counts:{available:3,reserved:0,consumed:1,refund_pending:0,refunded:0,frozen:0},units:[{ordinal:1,status:'consumed'},{ordinal:2,status:'available'}],financial:{gross_paid_cents:30001,platform_fee_cents:1380,net_before_refunds_cents:28621,customer_refunded_cents:0,financial_source:'package_purchase',payout_status:'managed_in_stripe'},refunded_amount_cents:0}]});
    if(url.pathname.includes('/refunds/')&&url.pathname.endsWith('/decision')){
      if(db.decisionError)return json(409,{error:'Synthetic quote changed',code:db.decisionError});
      const refund=db.refunds[0];
      if(payload.decision==='approve'&&payload.quote_token!=='synthetic-quote-'+db.quoteRevision)return json(409,{code:'session_package_refund_quote_changed'});
      if(refund.status!=='requested')return json(409,{error:'Already handled'});
      db.decisionCount++;refund.status=payload.decision==='approve'?'succeeded':'declined';
      refund.financial={...refundEconomics(),fee_return_status:db.feeReturnState,fee_returned_cents:0};
      if(db.abortDecisionOnce){db.abortDecisionOnce=false;return route.abort('failed');}
      return json(200,{refund});
    }
    if (req.method() === 'GET') return json(200, { packages: db.records, offers:db.offers, capabilities: options.capabilities || (options.commerce?{...caps,publication_enabled:true,purchasing_enabled:true,seller_eligible:true,refunds_enabled:options.refundsEnabled!==false}:caps), policy });
    if (db.error === 'conflict') return json(409, { error: 'Revision conflict', code: 'session_package_revision_conflict' });
    if (db.saveDelay) await new Promise(resolve => setTimeout(resolve, db.saveDelay));
    if(url.pathname.includes('/offers/')&&url.pathname.endsWith('/distribution')){
      if(db.distributionDelay)await new Promise(resolve=>setTimeout(resolve,db.distributionDelay));
      const offer=db.offers.find(item=>item.id===url.pathname.split('/')[4]);
      if(!offer||offer.distribution.revision!==payload.expected_revision)return json(409,{error:'This offer changed elsewhere.',code:'session_package_distribution_revision_conflict'});
      if(payload.visibility==='listed'&&!payload.placements.length)return json(400,{error:'Select a website page.'});
      offer.distribution={visibility:payload.visibility,placements:payload.placements,revision:offer.distribution.revision+1};
      if(db.abortDistributionOnce){db.abortDistributionOnce=false;return route.abort('failed');}
      return json(200,{offer:db.invalidDistributionResponse?{...offer,price_cents:offer.price_cents+1}:offer});
    }
    if(url.pathname.includes('/offers/')&&url.pathname.endsWith('/archive')){const offer=db.offers.find(item=>item.id===url.pathname.split('/')[4]);offer.status='archived';return json(200,{offer});}
    if(url.pathname.endsWith('/publish')){const record=db.records.find(item=>item.id===url.pathname.split('/')[4]);db.offers.forEach(item=>item.status='archived');const offer={...record,id:'offer-synthetic-'+(db.offers.length+1),expert_slug:'synthetic-expert',draft_id:record.id,source_revision:record.revision,status:'active',expires:false,distribution:{...payload.distribution,revision:1}};db.offers.push(offer);return json(200,{offer});}
    if (req.method() === 'POST' && url.pathname.endsWith('/me')) {
      const old = db.creates.get(payload.request_id);
      if (old) return json(200, { package: old, existing: true });
      const { request_id, ...fields } = payload;
      const record = { ...fields, id: 'synthetic-draft-' + (db.records.length + 1), status: 'draft', revision: 1, created_at: 1790800000, updated_at: 1790800000 };
      db.records.push(record); db.creates.set(request_id, record);
      if (db.abortCreateOnce) { db.abortCreateOnce = false; return route.abort('failed'); }
      if (db.invalidJsonCreateOnce) { db.invalidJsonCreateOnce = false; return route.fulfill({ status: 201, contentType: 'application/json', body: '{invalid' }); }
      return json(201, { package: record, existing: false });
    }
    const id = url.pathname.split('/')[4];
    const record = db.records.find(item => item.id === id);
    if (!record) return json(404, { error: 'Not found' });
    if (record.revision !== payload.expected_revision) return json(409, { code: 'session_package_revision_conflict' });
    if (url.pathname.endsWith('/archive')) Object.assign(record, { status: 'archived', revision: record.revision + 1 });
    else { const { expected_revision, ...fields } = payload; Object.assign(record, fields, { revision: record.revision + 1 }); }
    return json(200, { package: record });
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(pageOrigin + '/dash/synthetic-expert/pricing');
  return { context, page, db, errors };
}
async function ready(page) { await page.waitForFunction(() => document.getElementById('ob-sp-save') && !document.getElementById('ob-sp-save').disabled); assert.equal(await page.locator('#ob-sp-workspace').evaluate(el=>el.parentElement.id),'ob-pricing-panel-packages','package editor mounts in its native subtab host'); }
async function enter(page, title = 'Four focused coaching sessions') {
  await page.locator('#ob-sp-title').fill(title);
  await page.locator('#ob-sp-description').fill('A practical series to work through decisions and review progress.');
  await page.locator('#ob-sp-count').fill('4');
  await page.locator('#ob-sp-duration').selectOption('45');
  await page.locator('#ob-sp-channel').selectOption('video');
  await page.locator('#ob-sp-price').fill('300.01');
}
async function status(page, text) { await page.waitForFunction(value => document.getElementById('ob-sp-status')?.textContent.includes(value), text); }
async function screenshot(page, name, selector = '#ob-sp-workspace') { const target = path.join(artifacts, name + '.png'); await page.locator(selector).screenshot({ path: target }); report.screenshots.push(target); }

try {
  for (const [name, options] of [['production-with-loopback-api', { staging: false }], ['flag-off', { flag: false }], ['staging-with-production-api', { apiBase: 'https://victorious-wisdom-production-a6b0.up.railway.app' }], ['unapproved-api', { apiBase: 'https://example.test' }]]) {
    const run = await setup(options);
    assert.equal(await run.page.locator('#ob-sp-workspace').count(), 0, name);
    assert.equal(run.db.requests.length, 0, name + ': no credentialed request');
    assert.deepEqual(run.errors, []);
    report.cases.push(name + ' hidden/no API requests'); await run.context.close();
  }
  {
    const run = await setup({ commerce: true }); const { page, db } = run;
    await ready(page); await enter(page, 'First-click save regression');
    await page.locator('#ob-sp-save').click(); await status(page, 'Draft saved.');
    for (const [field, value] of [['title', 'First title edit'], ['description', 'Description saved directly from its focused field.'], ['price', '375.25']]) {
      const revision = db.records[0].revision;
      await page.locator('#ob-sp-' + field).fill(value);
      await page.locator('#ob-sp-save').scrollIntoViewIfNeeded();
      const box = await page.locator('#ob-sp-save').boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForFunction(expected => document.getElementById('ob-sp-edit-state')?.textContent === 'Saved · revision ' + expected, revision + 1, { timeout: 3000 });
      assert.equal(db.requests.filter(request => request.method === 'PUT').length, revision, 'one explicit pointer click sends one draft update');
    }
    assert.equal(db.records[0].price_cents, 37525);
    assert.deepEqual(run.errors, []); report.cases.push('A single native pointer click saves directly from each focused draft field.'); await run.context.close();
  }
  {
    const live = await setup({ staging: false, commerce: true, siteOrigin: 'https://ownlybiz.com', apiBase: 'https://victorious-wisdom-production-a6b0.up.railway.app' });
    live.page.on('dialog', dialog => dialog.accept());
    await ready(live.page); await enter(live.page); await live.page.locator('#ob-sp-save').click(); await status(live.page, 'Draft saved.');
    await live.page.locator('#ob-sp-publish').click(); await status(live.page, 'Offer published.');
    assert.equal(live.db.offers.length, 1); assert.doesNotMatch(await live.page.locator('#ob-sp-workspace').innerText(), /staging|test mode/i);
    assert.deepEqual(live.db.requests.find(row => row.path.endsWith('/publish')).payload.distribution, { visibility: 'listed', placements: ['book'] }, 'new publication explicitly defaults to Book a session');
    assert.equal(await live.page.locator('[data-ob-sp-share-link]').inputValue(), 'https://synthetic-expert.ownlybiz.com/book?session_package=offer-synthetic-1');
    assert.equal(await live.page.locator('#ob-sp-publish').isDisabled(),true,'the published source revision cannot be published again');
    live.db.offers[0].distribution={visibility:'listed',placements:['home','services'],revision:2};
    await live.page.locator('#ob-sp-reload').click();await status(live.page,'Saved drafts and published offers loaded.');
    assert.equal(await live.page.locator('#ob-sp-publish').isDisabled(),true,'legacy/custom placement cannot cause duplicate publication conflict after reload');
    assert.match(await live.page.locator('#ob-sp-publish-note').innerText(),/already published.*Edit its website visibility/);
    assert.equal(live.db.requests.filter(row=>row.path.endsWith('/publish')).length,1);
    assert.deepEqual(live.db.offers[0].distribution.placements,['home','services'],'publication defaults never overwrite existing placement');
    assert.deepEqual(live.errors, []); report.cases.push('Production exact API: create and publish with authoritative capabilities, no staging-only copy. Fully intercepted.'); await live.context.close();
  }
  {
    const oldOffer = { id:'offer-distribution-1',expert_slug:'synthetic-expert',title:'A clear consultation series',description:'Practical recurring appointments.',session_count:3,duration_minutes:30,channel:'video',price_cents:15000,currency:'usd',status:'active',distribution:{visibility:'listed',placements:['home','services'],revision:1} };
    const run = await setup({ commerce:true, offers:[oldOffer] }); const { page, db } = run; page.on('dialog', dialog => dialog.accept()); await ready(page);
    const card = page.locator('[data-ob-sp-offer="offer-distribution-1"]'), save = card.locator('[data-ob-sp-save-distribution]');
    assert.equal(await card.locator('[data-ob-sp-placement="home"]').isChecked(), true);
    assert.equal(await card.locator('[data-ob-sp-placement="services"]').isChecked(), true);
    assert.equal(await card.locator('[data-ob-sp-placement="book"]').isChecked(), false, 'existing placement retained');
    assert.equal(await save.isDisabled(), true);
    const link = origin + '/synthetic-expert/book?session_package=offer-distribution-1';
    assert.equal(await card.locator('[data-ob-sp-share-link]').inputValue(), link);
    assert.equal(await card.getByRole('link', { name:/Preview package/ }).getAttribute('href'), link);
    await card.locator('[data-ob-sp-visibility]').uncheck();
    assert.equal(db.requests.filter(row => row.path.endsWith('/distribution')).length, 0, 'toggle never autosaves');
    assert.equal(await card.locator('[data-ob-sp-placement="home"]').isDisabled(), true);
    assert.equal(await card.locator('[data-ob-sp-stop-offer]').isDisabled(), true, 'unsaved visibility is not silently replaced by stop-sales');
    await save.click(); await card.getByText('Saved as unlisted.', { exact:false }).waitFor();
    assert.deepEqual(db.offers[0].distribution, { visibility:'unlisted', placements:['home','services'], revision:2 });
    assert.equal(db.offers[0].status,'active','hiding does not stop sales');
    assert.equal(await card.locator('[data-ob-sp-share-link]').inputValue(), link, 'unlisted remains shareable');
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable:true,value:{ writeText:async value => { window.syntheticCopiedLink=value; } } }));
    await card.locator('[data-ob-sp-copy-offer]').click(); await page.waitForFunction(value => window.syntheticCopiedLink === value, link);
    await page.evaluate(() => Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw Error('Synthetic denial');}}}));
    await card.locator('[data-ob-sp-copy-offer]').click(); await card.getByText('Select and copy the package link', { exact:false }).waitFor();
    assert.deepEqual(await card.locator('[data-ob-sp-share-link]').evaluate(input => [input.readOnly,input.selectionStart,input.selectionEnd]),[true,0,link.length]);
    await card.locator('[data-ob-sp-visibility]').check();
    await card.locator('[data-ob-sp-placement="home"]').uncheck(); await card.locator('[data-ob-sp-placement="services"]').uncheck();
    assert.equal(await save.isDisabled(),true,'listed offer needs a page');
    await card.locator('[data-ob-sp-placement="book"]').check();
    db.distributionDelay=180; await save.click(); assert.equal(await card.locator('[data-ob-sp-visibility]').isDisabled(),true,'in-flight fields locked');
    await card.getByText('Saved. Listed on: Book a session.',{exact:true}).waitFor(); db.distributionDelay=0;
    assert.equal(db.offers[0].distribution.revision,3);
    await card.locator('[data-ob-sp-placement="home"]').check(); db.offers[0].distribution.revision=4;
    await save.click(); await card.getByText('This offer changed elsewhere.',{exact:false}).waitFor();
    assert.equal(await card.locator('[data-ob-sp-placement="home"]').isChecked(),true,'conflict retains selections');
    assert.equal(await save.isDisabled(),true);
    await card.locator('[data-ob-sp-reset-distribution]').click(); await card.getByText('Latest saved settings loaded.',{exact:true}).waitFor();
    assert.equal(await card.locator('[data-ob-sp-placement="home"]').isChecked(),false,'explicit reload gets server snapshot');
    await card.locator('[data-ob-sp-visibility]').uncheck(); db.abortDistributionOnce=true;
    await save.click(); await card.getByText('The save result is unknown.',{exact:false}).waitFor();
    assert.equal(await save.isDisabled(),true,'ambiguous write cannot be blindly retried');
    await card.locator('[data-ob-sp-reset-distribution]').click(); await card.getByText('Latest saved settings loaded.',{exact:true}).waitFor();
    assert.equal(await card.locator('[data-ob-sp-visibility]').isChecked(),false,'reconciles succeeded-but-response-lost update');
    await card.locator('[data-ob-sp-visibility]').check(); db.invalidDistributionResponse=true;
    await save.click(); await card.getByText('The save result is unknown.',{exact:false}).waitFor();
    assert.equal(await save.isDisabled(),true,'a changed financial term in a visibility response cannot be accepted');
    assert.match(await card.locator('.ob-sp-meta').innerText(),/150\.00/,'displayed immutable price remains unchanged');
    db.invalidDistributionResponse=false;
    await card.locator('[data-ob-sp-reset-distribution]').click(); await card.getByText('Latest saved settings loaded.',{exact:true}).waitFor();
    await screenshot(page,'desktop-package-visibility-and-sharing');
    await page.setViewportSize({width:390,height:844}); await page.evaluate(()=>{document.body.classList.remove('ob-ui-dark');document.body.classList.add('ob-ui-light');});
    assert(await page.locator('#ob-sp-workspace').evaluate(node=>node.scrollWidth-node.clientWidth)<=1,'mobile distribution controls do not overflow');
    await screenshot(page,'mobile-package-visibility-and-sharing','[data-ob-sp-offer="offer-distribution-1"]');
    assert.deepEqual(run.errors,[]); report.cases.push('Website distribution: explicit saves, legacy placements, stable listed/unlisted link, clipboard fallback, empty-selection validation, locked loading, conflict and ambiguous-write recovery, mobile/light mode.'); await run.context.close();
  }
  {
    const run=await setup({commerce:true}); const {page,db}=run;page.on('dialog',dialog=>dialog.accept());await ready(page);await enter(page,'An unlisted package');
    await page.locator('#ob-sp-publish-settings [data-ob-sp-visibility]').uncheck();
    await page.locator('#ob-sp-save').click();await status(page,'Draft saved.');
    assert.equal(await page.locator('#ob-sp-publish-settings [data-ob-sp-visibility]').isChecked(),false,'saving draft preserves separate publish choices');
    assert.equal(db.records[0].distribution,undefined,'publish choices do not silently modify draft schema');
    await page.locator('#ob-sp-publish').click();await status(page,'Offer published.');
    assert.deepEqual(db.offers[0].distribution,{visibility:'unlisted',placements:['book'],revision:1});
    assert.match(await page.locator('#ob-sp-offers').innerText(),/Unlisted · link only/);
    assert.deepEqual(run.errors,[]);report.cases.push('Prepublication visibility applies only at explicit publish; remains through draft save.');await run.context.close();
  }
  {
    const offer={id:'offer-downgraded-1',expert_slug:'synthetic-expert',title:'Existing repeat sessions',description:'Existing published terms.',session_count:2,duration_minutes:30,channel:'chat',price_cents:5000,currency:'usd',status:'active',distribution:{visibility:'listed',placements:['home'],revision:1}};
    const run=await setup({commerce:true,offers:[offer],capabilities:{...caps,seller_eligible:false}});await ready(run.page);
    await run.page.locator('[data-ob-sp-offer] [data-ob-sp-visibility]').uncheck();await run.page.locator('[data-ob-sp-save-distribution]').click();
    await run.page.getByText('Saved as unlisted.',{exact:false}).waitFor();assert.equal(run.db.offers[0].distribution.visibility,'unlisted');
    assert.equal(run.db.requests.filter(row=>row.path.endsWith('/publish')).length,0);assert.deepEqual(run.errors,[]);report.cases.push('Downgraded seller can hide existing offer without publication eligibility or payment changes.');await run.context.close();
  }
  const disabled = await setup({ capabilities: { ...caps, drafts_enabled: false } });
  await status(disabled.page, 'not enabled');
  assert.equal(await disabled.page.locator('#ob-sp-body').isVisible(), false);
  assert.equal(await disabled.page.locator('#ob-sp-new').isDisabled(), true);
  report.cases.push('backend capability fails closed'); await disabled.context.close();

  const run = await setup(); const { page, db } = run;
  await ready(page);
  assert.equal(await page.locator('#ob-sp-title').inputValue(), '');
  assert.equal(await page.locator('#ob-sp-price').inputValue(), '');
  assert.equal(await page.locator('#ob-sp-workspace a').count(), 0, 'no public or checkout links');
  await enter(page);
  assert.equal(await page.locator('#ob-sp-preview-details').textContent(), '4 sessions × 45 minutes · Video');
  assert.equal(await page.locator('#ob-sp-preview-price').textContent(), '$300.01 USD total');
  await page.locator('#ob-sp-save').click(); await status(page, 'Draft saved.');
  assert.equal(db.records.length, 1); assert.equal(db.records[0].price_cents, 30001);
  assert.equal(db.records[0].revision, 1);
  await page.evaluate(() => hideLegacyPackageSurfaces());
  assert.equal(await page.locator('#ob-sp-workspace').isVisible(), true, 'native legacy retirement does not hide draft workspace');
  await screenshot(page, 'desktop-saved-draft');
  await page.locator('#ob-sp-reload').click(); await status(page, 'Drafts loaded');
  assert.equal(await page.locator('#ob-sp-title').inputValue(), db.records[0].title);
  await page.locator('#ob-sp-title').fill('Edited focused series');
  await page.locator('#ob-sp-save').click(); await status(page, 'Draft saved.');
  assert.equal(db.records[0].revision, 2);
  assert.equal(db.records[0].title, 'Edited focused series');
  await page.locator('#ob-sp-title').fill('Unsaved title survives conflict');
  db.error = 'conflict';
  await page.locator('#ob-sp-save').click(); await status(page, 'changed elsewhere');
  assert.equal(await page.locator('#ob-sp-title').inputValue(), 'Unsaved title survives conflict');
  assert.equal(await page.locator('#ob-sp-save').isDisabled(), true);
  await screenshot(page, 'desktop-conflict-preserves-input');
  db.error = '';
  page.once('dialog', dialog => dialog.dismiss());
  assert.equal(await page.evaluate(() => window.dispatchEvent(new CustomEvent('ownlybiz:before-dashboard-panel-change', { cancelable: true, detail: { from: 'payments', to: 'overview' } }))), false, 'shared pricing panel cancel prevents navigation');
  assert.equal(await page.locator('#ob-sp-title').inputValue(), 'Unsaved title survives conflict');
  page.once('dialog', dialog => dialog.accept());
  await page.locator('#ob-sp-reload').click(); await status(page, 'Drafts loaded');
  assert.equal(await page.locator('#ob-sp-title').inputValue(), 'Edited focused series');
  page.once('dialog', dialog => dialog.accept());
  await page.locator('#ob-sp-archive').click(); await status(page, 'Draft archived');
  assert.equal(db.records[0].status, 'archived');
  assert.equal(await page.locator('#ob-sp-title').isDisabled(), true);
  await page.locator('#ob-sp-new').click();
  await enter(page, '<img src=x onerror=alert(1)>');
  await page.locator('#ob-sp-description').fill('<script>alert("synthetic")</script> & useful details');
  assert.equal(await page.locator('#ob-sp-preview-card img, #ob-sp-preview-card script').count(), 0);
  await page.locator('#ob-sp-save').click(); await status(page, 'Draft saved.');
  assert.equal(await page.locator('#ob-sp-list img, #ob-sp-list script').count(), 0);
  await page.locator('#ob-sp-new').click(); await enter(page, 'Unknown save recovery');
  db.abortCreateOnce = true;
  await page.locator('#ob-sp-save').click(); await status(page, 'could not be confirmed');
  const firstRequest = db.requests.at(-1).payload;
  assert.equal(await page.locator('#ob-sp-title').isDisabled(), true);
  assert.equal(await page.locator('#ob-sp-title').inputValue(), 'Unknown save recovery');
  await page.locator('#ob-sp-save').click(); await status(page, 'Draft saved.');
  assert.equal(db.requests.at(-1).payload.request_id, firstRequest.request_id, 'ambiguous-create retry retains the idempotency key');
  assert.equal(db.records.filter(record => record.title === 'Unknown save recovery').length, 1);
  await page.locator('#ob-sp-new').click(); await enter(page, 'Invalid JSON recovery');
  db.invalidJsonCreateOnce = true;
  await page.locator('#ob-sp-save').click(); await status(page, 'could not be confirmed');
  const invalidJsonRequest = db.requests.at(-1).payload;
  await page.locator('#ob-sp-save').click(); await status(page, 'Draft saved.');
  assert.equal(db.requests.at(-1).payload.request_id, invalidJsonRequest.request_id);
  assert.equal(db.records.filter(record => record.title === 'Invalid JSON recovery').length, 1);
  await page.locator('#ob-sp-new').click(); await enter(page, 'Slow save');
  db.saveDelay = 350;
  const countBefore = db.requests.filter(req => req.method === 'POST' && req.path.endsWith('/me')).length;
  await page.evaluate(() => { const form = document.getElementById('ob-sp-form'); form.dispatchEvent(new Event('submit', { cancelable: true })); form.dispatchEvent(new Event('submit', { cancelable: true })); });
  await status(page, 'Draft saved.');
  assert.equal(db.requests.filter(req => req.method === 'POST' && req.path.endsWith('/me')).length, countBefore + 1);
  db.saveDelay = 0; db.error = 'get';
  await page.locator('#ob-sp-reload').click(); await status(page, 'Synthetic load failure');
  assert.equal(await page.locator('#ob-sp-save').isDisabled(), true);
  db.error = ''; await page.locator('#ob-sp-reload').click(); await ready(page);
  await page.locator('#ob-sp-new').click(); await enter(page, 'Credential rotation during write');
  db.saveDelay = 350;
  await page.locator('#ob-sp-save').click();
  await page.waitForFunction(() => document.getElementById('ob-sp-workspace')?.getAttribute('aria-busy') === 'true');
  await page.evaluate(({ token, user }) => window.OB_CLIENT_CONTEXT.install(token, user, 'credential_rotated'), { token: token.replace('signature', 'rotated-signature'), user });
  await ready(page);
  assert.equal(await page.locator('#ob-sp-title').inputValue(), '', 'credential rotation scrubs the pending editor before reloading');
  await new Promise(resolve => setTimeout(resolve, 450));
  assert.equal(await page.locator('#ob-sp-title').inputValue(), '', 'old request response cannot repopulate rotated editor');
  db.saveDelay = 0;
  const beforeLogout = db.requests.length;
  await page.evaluate(() => window.OB_CLIENT_CONTEXT.install('', null, 'logout'));
  assert.equal(await page.locator('#ob-sp-workspace').count(), 0);
  assert.equal(db.requests.length, beforeLogout);
  assert.deepEqual(run.errors, []);
  report.cases.push('native payments markup + authoritative identity: create/edit/reload/archive; legacy cleanup compatibility; escaped content; conflict and cancellation preserve inputs; ambiguous/invalidJSON committed create retry stable key; duplicate submission blocked; credential rotation during pending write discards stale response; load failure locks writes; logout scrubs private content');
  await run.context.close();

  const mobile = await setup({ viewport: { width: 390, height: 844 }, loggedOut: true });
  assert.equal(mobile.db.requests.length, 0);
  assert.equal(await mobile.page.locator('#ob-sp-workspace').count(), 0);
  await mobile.page.evaluate(({ token, user }) => window.OB_CLIENT_CONTEXT.install(token, user, 'login'), { token, user });
  await ready(mobile.page); await enter(mobile.page);
  await mobile.page.locator('#ob-sp-save').click(); await status(mobile.page, 'Draft saved.');
  const overflow = await mobile.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert(overflow <= 1, 'mobile document has no horizontal overflow: ' + overflow);
  await screenshot(mobile.page, 'mobile-saved-draft');
  assert.deepEqual(mobile.errors, []);
  report.cases.push('mobile390 login-to-mount via actual OB_CLIENT_CONTEXT; save; no overflow/page errors');
  await mobile.context.close();
  for(const width of [1440,390]){
    const commerce=await setup({commerce:true,viewport:{width,height:1000}}),p=commerce.page;
    p.on('dialog',dialog=>dialog.accept());await ready(p);await enter(p,'A repeat-session offer');
    assert(await p.locator('#ob-sp-publish').isDisabled());await p.locator('#ob-sp-save').click();await status(p,'Draft saved.');
    await p.locator('#ob-sp-publish').click();await status(p,'Offer published.');assert.equal(commerce.db.offers.length,1);
    await p.locator('#ob-sp-title').fill('A refined repeat-session offer');assert(await p.locator('#ob-sp-publish').isDisabled());
    await p.locator('#ob-sp-save').click();await status(p,'Draft saved.');await p.locator('#ob-sp-publish').click();await status(p,'Offer published.');
    assert.equal(commerce.db.offers[0].status,'archived');assert.equal(commerce.db.offers[1].status,'active');
    await p.locator('[data-ob-sp-stop-offer]').click();await status(p,'New sales stopped');assert.equal(commerce.db.offers[1].status,'archived');
    assert.equal(await p.locator('[data-ob-sp-refund-decision="approve"]').count(),0,'approval hidden without quote');
    await p.locator('[data-ob-sp-refund-quote]').click();await p.waitForFunction(()=>document.querySelector('[data-ob-sp-refund-decision="approve"]')?.disabled===false);
    const costText=await p.locator('.ob-sp-refund-economics').innerText();assert.match(costText,/Client refund — no fee deducted\s*\$75\.01/);assert.match(costText,/Expected processing cost borne by you\s*\$2\.20/);assert.match(costText,/Expected Ownlybiz fee return to you\s*\$1\.25/);assert.match(costText,/Expected net refund debit after fee return\s*\$73\.76/);assert.doesNotMatch(await p.locator('#ob-sp-refunds').innerText(),/synthetic-quote-1/);
    await screenshot(p,'expert-refund-quote-'+width,'#ob-sp-refunds');
    await p.locator('[data-ob-sp-refund-decision="approve"]').click();await p.waitForFunction(()=>document.getElementById('ob-sp-refund-status').textContent.includes('succeeded'));assert.equal(commerce.db.refunds[0].status,'succeeded');
    assert.deepEqual(commerce.db.requests.find(req=>req.path.endsWith('/decision')).payload,{decision:'approve',quote_token:'synthetic-quote-1'});assert.equal(commerce.db.decisionCount,1);
    assert.match(await p.locator('.ob-sp-refund-customer-state').innerText(),/Succeeded/);assert.match(await p.locator('.ob-sp-fee-return-state').innerText(),/In progress/);assert.match(await p.locator('.ob-sp-refund-economics').innerText(),/Ownlybiz fee return confirmed\s*\$0\.00/);assert.equal(await p.locator('[data-ob-sp-refund-decision="approve"]').count(),0);
    await p.locator('#ob-sp-refunds-reload').click();await p.waitForFunction(()=>document.getElementById('ob-sp-refunds-reload').disabled===false);assert.equal(commerce.db.decisionCount,1,'refresh cannot resend approval');
    assert.match(await p.locator('#ob-sp-sales-list').innerText(),/Synthetic Client/);assert.match(await p.locator('#ob-sp-sales-list').innerText(),/Payment fee\s+\$13\.80/);assert.doesNotMatch(await p.locator('#ob-sp-sales-list').innerText(),/Platform fee|processing included/);assert.match(await p.locator('#ob-sp-sales-list').innerText(),/Available 3.*Used 1/);
    assert.match(await p.locator('#ob-sp-sales-list').innerText(),/Refunds recorded/);assert.match(await p.locator('#ob-sp-sales-list').innerText(),/historical ledger total/);assert.doesNotMatch(await p.locator('#ob-sp-sales-list').innerText(),/Refunded to client/);
    await screenshot(p,'expert-package-management-'+width);assert.deepEqual(commerce.errors,[]);assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    report.cases.push(width+'px publication requires saved clean draft; immutable revision replacement; stop sales; expert unused-session refund approval; no overflow/errors');await commerce.context.close();
  }
  const economics=await setup({commerce:true}),ep=economics.page,edb=economics.db;
  ep.on('dialog',dialog=>dialog.accept());await ready(ep);
  const quoteReady=()=>ep.waitForFunction(()=>document.querySelector('[data-ob-sp-refund-decision="approve"]')?.disabled===false);
  const refundMessage=text=>ep.waitForFunction(value=>document.querySelector('[data-ob-sp-refund-message]')?.textContent.includes(value),text);
  edb.quoteError='unavailable';await ep.locator('[data-ob-sp-refund-quote]').click();await refundMessage('No approval was sent');
  assert.equal(await ep.locator('[data-ob-sp-refund-decision="approve"]').count(),0);edb.quoteError='';
  for(const overrides of [{customer_refund_cents:7500},{expert_net_debit_cents:7596},{refund_id:'someone-else'},{quote_token:''},{expires_at:Math.floor(Date.now()/1000)-1}]){
    edb.quoteOverrides=overrides;await ep.locator('[data-ob-sp-refund-quote]').click();await refundMessage('could not be verified');assert.equal(await ep.locator('[data-ob-sp-refund-decision="approve"]').count(),0);
  }
  assert.equal(edb.requests.filter(req=>req.path.endsWith('/decision')).length,0,'failed quote review never sends decision');edb.quoteOverrides={};
  edb.quoteOverrides={expires_at:Math.floor(Date.now()/1000)+2};await ep.locator('[data-ob-sp-refund-quote]').click();await quoteReady();await refundMessage('quote expired');assert.equal(await ep.locator('[data-ob-sp-refund-decision="approve"]').count(),0,'expiry removes the approval action');edb.quoteOverrides={};
  for(const code of ['session_package_refund_quote_changed','session_package_refund_quote_expired']){
    await ep.locator('[data-ob-sp-refund-quote]').click();await quoteReady();edb.decisionError=code;
    await ep.locator('[data-ob-sp-refund-decision="approve"]').click();await ep.waitForFunction(()=>document.getElementById('ob-sp-refund-status').textContent.includes('Review a new cost quote'));
    assert.equal(edb.decisionCount,0);assert.equal(await ep.locator('[data-ob-sp-refund-decision="approve"]').count(),0);edb.decisionError='';
  }
  edb.quoteOverrides={explanation:'<img src=x onerror=alert(1)> Server explanation'};await ep.locator('[data-ob-sp-refund-quote]').click();await quoteReady();
  assert.equal(await ep.locator('.ob-sp-refund-economics img').count(),0);assert.match(await ep.locator('.ob-sp-refund-economics').innerText(),/<img src=x/);
  edb.abortDecisionOnce=true;await ep.locator('[data-ob-sp-refund-decision="approve"]').click();await ep.waitForFunction(()=>document.getElementById('ob-sp-refund-status').textContent.includes('Do not submit a second refund'));
  assert.equal(edb.decisionCount,1,'ambiguous response is not replayed');assert.match(await ep.locator('.ob-sp-refund-customer-state').innerText(),/Succeeded/);assert.equal(await ep.locator('[data-ob-sp-refund-decision="approve"]').count(),0);
  const decisionRequests=edb.requests.filter(req=>req.path.endsWith('/decision')).length;
  edb.refunds[0].financial.fee_return_status='manual_review';await ep.locator('#ob-sp-refunds-reload').click();await ep.waitForFunction(()=>document.querySelector('.ob-sp-fee-return-state')?.textContent.includes('Needs review'));
  assert.match(await ep.locator('.ob-sp-refund-customer-state').innerText(),/Succeeded/);assert.match(await ep.locator('.ob-sp-refund-economics').innerText(),/remain provisional/);assert.match(await ep.locator('.ob-sp-refund-economics').innerText(),/contact support/);assert.match(await ep.locator('.ob-sp-refund-economics').innerText(),/Expected net refund debit/);
  await screenshot(ep,'expert-refund-fee-manual-review','#ob-sp-refunds');
  edb.refunds[0].financial.fee_return_status='succeeded';edb.refunds[0].financial.fee_returned_cents=125;await ep.locator('#ob-sp-refunds-reload').click();await ep.waitForFunction(()=>document.querySelector('.ob-sp-fee-return-state')?.textContent.includes('Confirmed'));
  assert.match(await ep.locator('.ob-sp-refund-economics').innerText(),/Ownlybiz fee return confirmed\s*\$1\.25/);assert.doesNotMatch(await ep.locator('.ob-sp-refund-economics').innerText(),/Expected net refund debit/);
  edb.refunds[0].status='manual_review';edb.refunds[0].customer_status='manual_review';edb.refunds[0].customer_issue='bank_refund_requires_review';edb.refunds[0].financial.fee_return_status='manual_review';await ep.locator('#ob-sp-refunds-reload').click();await ep.waitForFunction(()=>document.querySelector('.ob-sp-refund-customer-state')?.textContent.includes('Needs review'));
  assert.match(await ep.locator('.ob-sp-refund-summary').innerText(),/bank refund requires review/);assert.match(await ep.locator('.ob-sp-refund-summary').innerText(),/contact support/);assert.doesNotMatch(await ep.locator('.ob-sp-refund-summary').innerText(),/Reconciliation runs automatically/);assert.match(await ep.locator('.ob-sp-refund-economics').innerText(),/Ownlybiz fee return confirmed\s*\$1\.25/);assert.doesNotMatch(await ep.locator('.ob-sp-refund-economics').innerText(),/A succeeded client refund/);assert.equal(edb.requests.filter(req=>req.path.endsWith('/decision')).length,decisionRequests);
  assert.deepEqual(economics.errors,[]);await economics.context.close();
  const decline=await setup({commerce:true});decline.page.on('dialog',dialog=>dialog.accept());await ready(decline.page);
  await decline.page.locator('[data-ob-sp-refund-decision="decline"]').click();await decline.page.waitForFunction(()=>document.getElementById('ob-sp-refund-status').textContent.includes('declined'));
  assert.deepEqual(decline.db.requests.find(req=>req.path.endsWith('/decision')).payload,{decision:'decline'});assert.equal(decline.db.requests.filter(req=>req.path.endsWith('/quote')).length,0);await decline.context.close();
  const pausedRefunds=await setup({commerce:true,refundsEnabled:false});await ready(pausedRefunds.page);
  assert.equal(await pausedRefunds.page.locator('#ob-sp-refunds').isVisible(),true);assert.equal(await pausedRefunds.page.locator('[data-ob-sp-refund-quote],[data-ob-sp-refund-decision]').count(),0);
  pausedRefunds.db.refunds[0].status='succeeded';pausedRefunds.db.refunds[0].financial={currency:'usd',customer_refund_cents:7501,allocated_application_fee_cents:345,processing_fee_retained_cents:220,ownlybiz_fee_return_cents:125,expert_net_debit_cents:7376,fee_return_status:'processing',fee_returned_cents:0};
  await pausedRefunds.page.locator('#ob-sp-refunds-reload').click();await pausedRefunds.page.waitForFunction(()=>document.querySelector('.ob-sp-refund-customer-state')?.textContent.includes('Succeeded'));
  assert.match(await pausedRefunds.page.locator('.ob-sp-fee-return-state').innerText(),/In progress/);assert.equal(pausedRefunds.db.requests.filter(req=>req.method==='POST').length,0);await pausedRefunds.context.close();
  const rotation=await setup({commerce:true});await ready(rotation.page);rotation.db.quoteDelay=350;rotation.db.quoteOverrides={explanation:'STALE EXPERT QUOTE'};
  await rotation.page.locator('[data-ob-sp-refund-quote]').click();await rotation.page.waitForFunction(()=>document.getElementById('ob-sp-workspace').getAttribute('aria-busy')==='true');
  await rotation.page.evaluate(({token,user})=>window.OB_CLIENT_CONTEXT.install(token,user,'credential_rotated'),{token:token.replace('signature','quote-rotated'),user});await ready(rotation.page);await new Promise(resolve=>setTimeout(resolve,450));
  assert.equal(await rotation.page.locator('[data-ob-sp-refund-decision="approve"]').count(),0);assert.doesNotMatch(await rotation.page.locator('#ob-sp-refunds').innerText(),/STALE EXPERT QUOTE/);assert.deepEqual(rotation.errors,[]);await rotation.context.close();
  report.cases.push('Refund economics: absent/invalid/expired quotes fail closed, no double-added processing, opaque token approval, 409 forces new review, ambiguous approval response reconciled via GET only, client success separate from fee pending/manual-review/confirmed, bank review preserves confirmed fee movement, history survives new-refund action pause, quote explanation escaped, decline without quote, stale credential quote scrubbed.');
  fs.writeFileSync(path.join(artifacts, 'browser-results.json'), JSON.stringify({ ...report, passed: true }, null, 2));
  console.log(JSON.stringify({ passed: true, cases: report.cases, artifacts }, null, 2));
} finally { await browser.close(); }
