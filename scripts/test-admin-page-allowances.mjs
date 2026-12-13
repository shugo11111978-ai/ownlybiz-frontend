import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.OWNLYBIZ_PLAYWRIGHT_PATH || 'playwright');
const browser = await chromium.launch({ executablePath: process.env.OWNLYBIZ_CHROME_PATH || undefined, headless: true });
const page = await browser.newPage();
await page.route('**/*', (route) => route.abort());

async function mount(override = null) {
  await page.setContent('<div id="access"></div>');
  await page.addScriptTag({ path: path.resolve('assets/admin-expert-access.js') });
  await page.evaluate((override) => {
    const value = override ? override.value : 'unlimited';
    const effectiveQuantity = (value, source = 'plan') => ({ value, decision: value, limit_mode: value === 'unlimited' ? 'unlimited' : 'limited', source });
    const fixture = {
      state: { expert_id: 'page-fixture', revision: 4, redesign_cohort: true, access_plan: null, feature_overrides: {}, quantity_overrides: override ? { extra_pages: override } : {} },
      catalog: {
        plans: ['starter', 'pro', 'scale'],
        features: { promotions: { label: 'Promotions' } },
        quantities: {
          extra_pages: { label: 'Additional website pages', min: 0, max: 1000, configurable: true, supports_unlimited: true, configurable_unlimited: true },
          one_to_one_call_minutes: { label: '1:1 monthly minutes', min: 0, max: 100000, configurable: true, supports_unlimited: true },
        },
      },
      effective: { plan_id: 'pro', plan_source: 'subscription', account_blockers: [], features: { promotions: { enabled: true, decision: true, source: 'plan' } }, quantities: { extra_pages: effectiveQuantity(value, override ? 'admin_override' : 'plan'), one_to_one_call_minutes: effectiveQuantity('unlimited') } },
      billing: { has_subscription: false },
    };
    window.requests = [];
    window.OB_ADMIN_EXPERT_ACCESS.mount({
      container: document.getElementById('access'), expertId: 'page-fixture', isCurrent: () => true,
      request: async (url, options) => {
        window.requests.push({ url, options });
        if (!options) return structuredClone(fixture);
        if (!url.endsWith('/preview')) throw new Error('This fixture only allows read and preview');
        const response = structuredClone(fixture);
        response.state = { ...response.state, ...options.body };
        for (const id of Object.keys(response.catalog.quantities)) {
          const custom = options.body.quantity_overrides[id];
          response.effective.quantities[id] = effectiveQuantity(custom ? custom.value : 'unlimited', custom ? 'admin_override' : 'plan');
        }
        return response;
      },
    });
  }, override);
  await page.locator('[data-access="plan"]').waitFor();
  await page.getByText('Custom allowances', { exact: true }).click();
}

async function preview(value) {
  await page.locator('[data-quantity="extra_pages"]').fill(value);
  await page.locator('[data-access="reason"]').fill('Local page allowance regression');
  await page.locator('[data-access="preview"]').click();
}

try {
  await mount();
  assert.equal(await page.locator('[data-quantity="extra_pages"]').inputValue(), '');
  assert.equal(await page.locator('[data-quantity="one_to_one_call_minutes"]').getAttribute('type'), 'number', 'media override input remains numeric');
  assert.match(await page.locator('tr', { has: page.locator('[data-quantity="extra_pages"]') }).textContent(), /Unlimited additional pages/);
  await preview('0');
  await page.waitForFunction(() => !document.querySelector('[data-access="save"]').disabled);
  let requests = await page.evaluate(() => window.requests);
  assert.equal(requests.at(-1).options.body.quantity_overrides.extra_pages.value, 0, 'zero remains an explicit finite override');

  await mount({ value: 10, expires_at: null });
  await preview('unlimited');
  await page.waitForFunction(() => !document.querySelector('[data-access="save"]').disabled);
  requests = await page.evaluate(() => window.requests);
  assert.equal(requests.at(-1).options.body.quantity_overrides.extra_pages.value, 'unlimited');
  assert.match(await page.locator('[data-access="review"]').textContent(), /Unlimited additional pages/);

  const expiredGrant = { value: 'unlimited', expires_at: 1700000042 };
  await mount(expiredGrant);
  assert.equal(await page.locator('[data-quantity="extra_pages"]').inputValue(), 'unlimited', 'unlimited grants round-trip through the editable field');
  await page.locator('[data-feature="promotions"]').selectOption('disable');
  await preview('unlimited');
  requests = await page.evaluate(() => window.requests);
  assert.deepEqual(requests.at(-1).options.body.quantity_overrides.extra_pages, expiredGrant, 'editing another setting cannot erase or renew a saved grant');

  await mount({ value: 'unlimited', expires_at: null });
  await preview('');
  requests = await page.evaluate(() => window.requests);
  assert.equal(Object.hasOwn(requests.at(-1).options.body.quantity_overrides, 'extra_pages'), false, 'empty explicitly returns to the plan default');

  for (const value of ['Unlimited', '1001', '-1', '1.5', ' ']) {
    await mount();
    await preview(value);
    assert.match(await page.locator('[data-access="status"]').textContent(), /Check the limit/);
    assert.equal((await page.evaluate(() => window.requests)).length, 1, 'invalid input makes no preview request');
  }
  console.log('PASS: admin page defaults, finite zero, explicit unlimited, unchanged expiry preservation, reset and invalid-input guards; media overrides unchanged.');
} finally {
  await browser.close();
}
