import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {fileURLToPath, pathToFileURL} from 'node:url';

const {chromium} = createRequire(import.meta.url)(process.env.OWNLYBIZ_PLAYWRIGHT_PATH || 'playwright');
const source = process.argv[2] ? path.resolve(process.argv[2]) : fileURLToPath(new URL('../', import.meta.url));
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'ownlybiz-marketing-consent-'));
const origin = 'https://ownlybiz.com';
const types = {'.js':'text/javascript', '.mjs':'text/javascript', '.css':'text/css', '.svg':'image/svg+xml'};
let browser;
try {
  fs.cpSync(source, work, {recursive:true});
  execFileSync(process.execPath, ['build-public-shell.mjs'], {cwd:work, stdio:'pipe'});
  const {loadFixtureHandler, requestFixture, publicFixtures} = await import(pathToFileURL(path.join(work,'scripts/public-application-fixture.mjs')));
  const {handler} = loadFixtureHandler({origin});
  browser = await chromium.launch({headless:true, executablePath:process.env.OWNLYBIZ_CHROME_PATH});

  for (const [pathname,mode] of [['/','opt_in'],['/features','opt_in'],['/','opt_out']]) {
    const context = await browser.newContext({serviceWorkers:'block'});
    try {
      const page = await context.newPage();
      const errors = [], pageviews = [];
      page.on('pageerror', error => errors.push(error.message));
      await context.routeWebSocket('**/*', socket => socket.close());
      await context.route('**/*', async route => {
        const req = route.request(), url = new URL(req.url());
        const endpoint = url.pathname;
        const headers = {'Access-Control-Allow-Origin':origin, 'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type'};
        if (req.method() === 'OPTIONS') return route.fulfill({status:204, headers});
        if (endpoint.startsWith('/api/')) {
          let json;
          if (endpoint === '/api/config') json = {...publicFixtures.get(endpoint),privacy:{cookie_banner_enabled:'1'}};
          else if (endpoint === '/api/tracking-location') json = {location_token:'fixture-uk'};
          else if (endpoint === '/api/tracking/policy') json = {decision:{mode,regional_defaults:{analytics:mode==='opt_out',marketing:false},rule:'fixture',country:mode==='opt_in'?'GB':'US',state:mode==='opt_in'?'':'NY',location_verified:true,revision:'test-policy',expires_at:Math.floor(Date.now()/1000)+600}};
          else if (endpoint === '/api/analytics/pageview') {
            if(req.method()==='POST') pageviews.push(req.postDataJSON());
            return route.fulfill({status:204,headers});
          } else json = publicFixtures.get(endpoint) || {success:true};
          return route.fulfill({json,headers});
        }
        if (url.origin !== origin) return route.abort();
        if (req.isNavigationRequest()) {
          const response = await requestFixture(handler, endpoint);
          return route.fulfill({status:response.status, headers:response.headers, body:response.body});
        }
        if (endpoint.startsWith('/assets/')) {
          const file = path.join(work,endpoint);
          if (fs.existsSync(file) && fs.statSync(file).isFile()) return route.fulfill({path:file, contentType:types[path.extname(file)] || 'application/octet-stream'});
        }
        return route.abort();
      });
      await page.goto(origin+pathname, {waitUntil:'domcontentloaded'});
      const banner = page.locator('#privacy-consent.privacy-consent--platform');
      try {
        await banner.waitFor({state:'visible',timeout:6000});
      } catch (error) {
        throw new Error('Fresh UK visitor on '+pathname+' did not receive the banner. Browser errors: '+errors.join(', '),{cause:error});
      }
      await page.waitForFunction(expected => window.OBPlatformTracking?.getConsentPolicy()?.mode === expected,mode);
      assert.equal(await page.evaluate(() => window.obPrivacyExpertSlug()), '');
      assert.equal(await page.evaluate(() => window.obExpertPageviewPermission()), null);
      if(mode==='opt_in') assert.equal(await banner.locator('#consent-analytics').isChecked(),false);
      assert.equal(pageviews.length,mode==='opt_in'?0:1,'only verified opt-out regions can count a fresh visit');
      if(mode==='opt_out') assert.equal(pageviews[0].privacy_mode,'cookieless');
      if (pathname === '/') {
        const beforeRefusal=pageviews.length;
        await banner.locator('#consent-necessary').click();
        await page.reload({waitUntil:'domcontentloaded'});
        await page.waitForFunction(expected => window.OBPlatformTracking?.getConsentPolicy()?.mode === expected,mode);
        await page.waitForTimeout(1200); // Includes the delayed first-visit prompt.
        assert.equal(await banner.isVisible(), false, 'a saved refusal suppresses the automatic prompt');
        assert.equal(pageviews.length,beforeRefusal,'Necessary only must suppress pageviews on reload in both regions');
        await page.locator('[data-ob-cookie-preferences]').click();
        await banner.waitFor({state:'visible'});
        assert.equal(await banner.locator('#consent-analytics').isChecked(), false);
        await banner.locator('#consent-analytics').check();
        await banner.locator('#consent-accept').click();
        const consentedPageview = page.waitForRequest(req =>
          new URL(req.url()).pathname === '/api/analytics/pageview' && req.method() === 'POST' && req.postDataJSON()?.privacy_mode === 'consented',
          {timeout:6000});
        await Promise.all([consentedPageview, page.reload({waitUntil:'domcontentloaded'})]);
        assert.equal(await page.evaluate(() => window.obHasAnalyticsConsent()), true);
      }
      assert.deepEqual(errors, [], 'generated platform document runtime');
      console.log('PASS generated marketing consent '+mode+' '+pathname);
    } finally { await context.close(); }
  }
} finally {
  if (browser) await browser.close();
  fs.rmSync(work,{recursive:true,force:true});
}
