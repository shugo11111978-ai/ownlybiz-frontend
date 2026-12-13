import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');

function range(start, end, from = 0) {
  const a = source.indexOf(start, from);
  const b = source.indexOf(end, a + start.length);
  assert(a >= 0 && b > a, `source boundary ${start}`);
  return source.slice(a, b);
}

const packs = range('  function creditPacksHtml(statusData){', '  window.obAiCreditPacksHtml=creditPacksHtml;');
assert.match(packs, /statusData&&statusData\.credits&&statusData\.credits\.packs/, 'pack selector uses the authenticated server catalog');
assert.match(packs, /statusData\.topup_eligible!==true/, 'pack selector requires the authoritative top-up eligibility decision');
assert.doesNotMatch(packs, /100|300|800|19|49|99/, 'pack quantities and prices are not hard-coded');

const websiteStrip = range('  function creditStripHtml(statusData){', '  function ensureAiCreditStrip(){');
assert.match(websiteStrip, /Add AI credits/);
assert.match(websiteStrip, /id="ob-ai-editor-status"/);
assert.match(websiteStrip, /AI credits are purchased separately during your trial/);

const websiteCreditLayout = range('  .ob-ai-website-credits {', '  .ob-ai-section-wand,');
assert.match(websiteCreditLayout, /flex-wrap:wrap;/,
  'the expanded credit disclosure wraps below the balance copy instead of compressing it');
assert.match(websiteCreditLayout, /\.ob-ai-website-credit-disclosure > summary \{[\s\S]*grid-template-columns:minmax\(0,1fr\) auto;/,
  'the Website credit disclosure keeps copy and its action in a stable two-column header');
assert.match(websiteCreditLayout, /#ob-ai-website-credits \.ob-ai-pack-row \{ display:grid; grid-template-columns:repeat\(3,minmax\(0,1fr\)\);/,
  'the Website credit packs use an equal desktop grid');

const checkout = range('  window.obAiBuyCredits = function(packId){', '  function confirmAiCreditsFromUrl(){');
assert.match(checkout, /window\.open\('about:blank','_blank'\)/, 'checkout opens separately to preserve the current draft DOM');
assert.match(checkout, /editorStatus\.topup_eligible!==true/, 'checkout does not open when the server denies top-ups');
assert.match(checkout, /credits\/checkout/);
assert.doesNotMatch(checkout, /publish|saveWebsite|saveCampaign/, 'checkout has no save or publish side effect');

const fieldBuy = range('  function renderCreditBuy(statusData){', '  window.obAiOpenFieldPrompt = function(targetId){');
assert.match(fieldBuy, /creditPacksHtml\(statusData \|\| editorStatus \|\| \{\}\)/,
  'field helper delegates insufficient-credit packs to the authoritative eligibility gate');
const pageBuy = range('  function renderAiBuy(statusData){', '  function pageAiPrompt(prompt){');
assert.match(pageBuy, /window\.obAiCreditPacksHtml\(statusData \|\| \{\}\)/,
  'custom-page helper delegates across its IIFE boundary to the exported authoritative pack renderer');
assert.match(pageBuy, /Not enough AI credits for this request\./,
  'custom-page generation has a visible insufficient-credit state');

const confirmation = range('  function confirmAiCreditsFromUrl(){', '  function safeSlug(value){');
assert.match(confirmation, /ai_credit.*cancelled/);
assert.match(confirmation, /credits\/confirm/);
assert.match(confirmation, /AI credits added to your account/);

const emailCenterStart = source.indexOf('<script id="ownlybiz-expert-email-center-parity-js">');
const emailCenter = source.slice(emailCenterStart, source.indexOf('</script>', emailCenterStart));
assert.match(emailCenter, /function emailAiCreditsHtml\(\)/, 'active Email Center renders the shared credit selector');
assert.match(emailCenter, /window\.obAiCreditPacksHtml/, 'Email Center reuses the server-pack renderer');
assert.match(emailCenter, /error\.data=d;error\.credit_status=d\.credit_status/, 'Email Center preserves structured AI credit errors');
assert.match(emailCenter, /this unsaved email draft stays here/);

const adminCatalog = range('  function creditCatalogStatusHtml(credit){', '  function ensureAdminAiPanel(){');
assert.match(adminCatalog, /Array\.isArray\(credit&&credit\.catalog_status\)/, 'Admin reads catalog status rows from the server');
assert.match(adminCatalog, /row\.status==='failed'&&row\.error/, 'catalog synchronization errors are visible only on failed rows');
assert.doesNotMatch(adminCatalog, /product_id|price_id|stripe_account_id/, 'catalog summary does not expose provider identifiers');

console.log('AI credit top-up UI: PASS');
