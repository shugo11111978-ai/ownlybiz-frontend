const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(
  process.env.OWNLYBIZ_PLAYWRIGHT_PATH ||
    'playwright'
);
const base = path.resolve(__dirname, '..');
const runtime = fs.readFileSync(path.join(base, 'assets/expert-tracking.js'), 'utf8');
const sandbox = fs.readFileSync(path.join(base, 'assets/expert-pixel-sandbox.js'), 'utf8');
const frameHeaders = JSON.parse(fs.readFileSync(path.join(base, 'vercel.json'), 'utf8')).routes.find(
  (r) => r.dest === '/assets/expert-pixel-frame.html'
).headers;
const frameHtml = fs.readFileSync(path.join(base, 'assets/expert-pixel-frame.html'), 'utf8');
const revision = 'et1-' + 'a'.repeat(64);
const connections = [
  ['ga4', 'G-TEST1234', 'analytics', 'native'],
  ['google_ads', 'AW-123456789', 'marketing', 'native'],
  ['meta', '123456789012345', 'marketing', 'native'],
  ['gtm', 'GTM-TEST1234', 'both', 'gtm'],
  ['tiktok', 'TESTPIXEL123456789012', 'marketing', 'native'],
  ['microsoft_uet', '12345678', 'marketing', 'native'],
].map(([provider, id, purpose, route]) => ({
  provider,
  id,
  purpose,
  route,
  ...(provider === 'google_ads' ? { label: 'TestLabel' } : {}),
}));
(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.OWNLYBIZ_CHROME_PATH || undefined,
  });
  let checks = 0;
  async function scenario(grants, run, opts = {}) {
    const context = await browser.newContext();
    const page = await context.newPage();
    const traffic = [],
      posts = [],
      errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    let outcomes = [],
      holdConsent = !!opts.holdConsent,
      release,
      receiptCount = 0;
    await page.route('**/*', async (route) => {
      const req = route.request(),
        u = new URL(req.url());
      traffic.push(req.url());
      if (u.pathname === '/assets/expert-pixel-frame.html')
        return route.fulfill({
          contentType: 'text/html',
          body: frameHtml,
          headers: opts.omitFrameCsp ? {} : frameHeaders,
        });
      if (u.pathname === '/assets/expert-tracking.js')
        return route.fulfill({ contentType: 'application/javascript', body: runtime });
      if (u.pathname === '/assets/expert-pixel-sandbox.js')
        return route.fulfill({ contentType: 'application/javascript', body: sandbox });
      if (u.hostname === 'api.test') {
        const body = req.postDataJSON();
        if (body) posts.push({ path: u.pathname, body });
        if (holdConsent && u.pathname.endsWith('/consent'))
          await new Promise((resolve) => {
            release = resolve;
          });
        const value = u.pathname.includes('/website/tracking/')
          ? { slug: u.pathname.split('/').pop(), revision, connections: opts.connections || connections }
          : u.pathname.endsWith('/consent')
            ? {
                receipt: 'receipt-test-' + ++receiptCount,
                expiresAt: Math.floor(Date.now() / 1000) + 3600,
                revision,
                analytics: body.analytics,
                marketing: body.marketing && !opts.serverGpc,
              }
            : u.pathname.endsWith('/outcomes')
              ? {
                  revision,
                  analytics: grants.analytics,
                  marketing: grants.marketing,
                  lease: 'test-lease',
                  events: outcomes,
                }
              : {};
        return route.fulfill({
          json: value,
          headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
        });
      }
      if (u.hostname !== new URL(opts.origin || 'https://site.test').hostname) {
        if (opts.blockVendor) return route.abort();
        return route.fulfill({
          contentType: 'application/javascript',
          body:
            u.hostname === 'bat.bing.com'
              ? 'window.UET=function(o){this.events=[];this.push=(...a)=>this.events.push(a);};'
              : '/* provider transport stub: no external events */',
        });
      }
      return route.fulfill({
        contentType: 'text/html',
        body:
          '<!doctype html><body><input value="private@example.com"><script>window.OWNLYBIZ_API_URL="https://api.test";window.testState=' +
          JSON.stringify({
            slug: 'alpha',
            eligible: true,
            publicContext: true,
            updatedAt: '2026-11-29T10:00:00Z',
            policyRevision: 'p1',
            ...grants,
          }) +
          ';window.obExpertTrackingState=()=>testState;window.testClient={token:"private-auth-token",role:"client",principal:"private-principal"};window.OB_CLIENT_CONTEXT={capture:()=>testClient,register:(scope,hooks)=>{window.contextHooks=hooks;}};localStorage.setItem("ob_token","private-auth-token");</script><script src="/assets/expert-tracking.js"></script>',
      });
    });
    await page.goto(
      (opts.origin || 'https://site.test') + '/alpha?email=private@example.com&token=secret#private'
    );
    await page.waitForTimeout(200);
    try {
      await run({
        page,
        traffic,
        posts,
        errors,
        setOutcomes: (v) => {
          outcomes = v;
        },
        setServerGpc(value) {
          opts.serverGpc = value;
        },
        releaseConsent() {
          holdConsent = false;
          release?.();
        },
      });
      assert.deepEqual(errors, []);
      checks++;
    } finally {
      await context.close();
    }
  }
  try {
    await scenario({ analytics: false, marketing: false }, async ({ page, traffic, posts }) => {
      assert.equal(await page.locator('iframe').count(), 0);
      assert(!traffic.some((u) => /google|facebook|tiktok|bing/.test(u)));
      assert(!posts.some((x) => x.path.endsWith('/consent')));
    });
    await scenario({ analytics: true, marketing: false }, async ({ page, traffic }) => {
      await page.waitForFunction(() => document.querySelectorAll('iframe').length === 1);
      assert(!traffic.some((u) => /facebook|tiktok|bing/.test(u)));
      const f = await (await page.locator('iframe[title*="ga4"]').elementHandle()).contentFrame();
      await f.waitForFunction(() => window.dataLayer);
      const dl = await f.evaluate(() => dataLayer.map((x) => Array.from(x)));
      assert(dl.some((x) => x[0] === 'event' && x[1] === 'page_view'));
      assert(!JSON.stringify(dl).includes('private'));
      assert.equal(
        await f.evaluate(() => {
          try {
            return parent.localStorage.getItem('ob_token');
          } catch (e) {
            return e.name;
          }
        }),
        'SecurityError'
      );
    });
    await scenario({ analytics: false, marketing: true }, async ({ page, traffic }) => {
      assert.equal(await page.locator('iframe').count(), 4);
      assert(!traffic.some((u) => u.includes('/gtm.js') || u.includes('id=G-')));
    });
    await scenario({ analytics: true, marketing: true }, async ({ page, posts, setOutcomes }) => {
      assert.equal(await page.locator('iframe').count(), 6);
      setOutcomes([
        {
          id: 'a'.repeat(64),
          name: 'purchase',
          service_type: 'written',
          transaction_id: 'b'.repeat(64),
          value: 2,
          currency: 'USD',
          destinations: ['ga4', 'meta'],
        },
      ]);
      await page.evaluate(() => OBExpertTracking.poll());
      await page.waitForTimeout(150);
      const ack = posts.filter((x) => x.path.endsWith('/ack'));
      assert.equal(ack.length, 2);
      assert(ack.every((x) => x.body.lease === 'test-lease'));
      await page.evaluate(() => OBExpertTracking.poll());
      await page.waitForTimeout(80);
      assert.equal(posts.filter((x) => x.path.endsWith('/ack')).length, 2);
      const frame = await (await page.locator('iframe[title*="ga4"]').elementHandle()).contentFrame();
      const dl = await frame.evaluate(() => dataLayer.map((x) => Array.from(x)));
      const event = dl.find((x) => x[0] === 'event' && x[1] === 'purchase');
      assert.equal(event[2].value, 2);
      assert(!JSON.stringify(dl).includes('test-lease'));
      assert(!JSON.stringify(dl).includes('private-auth-token'));
      await page.evaluate(() => {
        testState.analytics = false;
        testState.marketing = false;
        OBExpertTracking.refresh();
      });
      await page.waitForTimeout(80);
      assert.equal(await page.locator('iframe').count(), 0);
      assert(posts.some((x) => x.path.endsWith('/revoke')));
    });
    await scenario({ analytics: true, marketing: true }, async ({ page, posts }) => {
      await page.evaluate(() => {
        testState.publicContext = false;
        OBExpertTracking.refresh();
        OBExpertTracking.event('page_view');
      });
      await page.waitForTimeout(40);
      assert.equal(await page.locator('iframe').count(), 0);
      assert.equal(posts.filter((x) => x.path.endsWith('/ack')).length, 0);
    });
    await scenario({ analytics: true, marketing: false }, async ({ page }) => {
      await page.evaluate(() => {
        testState.slug = 'beta';
        OBExpertTracking.refresh();
      });
      await page.waitForTimeout(120);
      assert.equal(await page.locator('iframe').count(), 1);
      const f = await (await page.locator('iframe[title*="ga4"]').elementHandle()).contentFrame();
      assert.equal(
        await f.evaluate(() => {
          try {
            return parent.document.querySelector('input').value;
          } catch (e) {
            return e.name;
          }
        }),
        'SecurityError'
      );
    });
    await scenario(
      { analytics: true, marketing: true },
      async ({ page, posts, setOutcomes }) => {
        setOutcomes([
          { id: 'a'.repeat(64), name: 'purchase', value: 2, currency: 'USD', destinations: ['ga4'] },
        ]);
        await page.evaluate(() => OBExpertTracking.poll());
        await page.waitForTimeout(150);
        assert.equal(posts.filter((x) => x.path.endsWith('/ack')).length, 0);
      },
      { blockVendor: true }
    );
    await scenario({ analytics: true, marketing: true }, async ({ page, posts }) => {
      await page.evaluate(() =>
        OBExpertTracking.event('purchase', { value: 999, currency: 'USD', email: 'private@example.com' })
      );
      await page.waitForTimeout(40);
      assert.equal(posts.filter((x) => x.path.endsWith('/ack')).length, 0);
    });
    await scenario(
      { analytics: true, marketing: true },
      async ({ page, posts, releaseConsent }) => {
        assert(posts.some((x) => x.path.endsWith('/consent')));
        assert.equal(await page.locator('iframe').count(), 0);
        await page.evaluate(() => {
          testState.analytics = false;
          testState.marketing = false;
          OBExpertTracking.refresh();
        });
        releaseConsent();
        await page.waitForTimeout(200);
        assert.equal(await page.locator('iframe').count(), 0);
        assert(posts.some((x) => x.path.endsWith('/revoke')));
        assert.equal(
          await page.evaluate(() => sessionStorage.getItem('ob_expert_event_receipt_v1:alpha')),
          null
        );
      },
      { holdConsent: true }
    );
    await scenario({ analytics: true, marketing: true }, async ({ page, posts }) => {
      const old = await page.locator('iframe[title*="ga4"]').elementHandle();
      await page.evaluate(() => {
        testState.marketing = false;
        testState.updatedAt = 't2';
        OBExpertTracking.refresh();
      });
      await page.waitForFunction(() => document.querySelectorAll('iframe').length === 1);
      assert.equal(await old.evaluate((el) => el.isConnected), false);
      const f = await (await page.locator('iframe[title*="ga4"]').elementHandle()).contentFrame();
      await f.waitForFunction(() => window.dataLayer);
      const dl = await f.evaluate(() => dataLayer.map((x) => Array.from(x)));
      assert(dl.some((x) => x[0] === 'consent' && x[1] === 'update' && x[2].ad_storage === 'denied'));
      assert(
        !dl.some((x) => x[0] === 'event' && x[1] === 'page_view'),
        'retaining analytics must not count a second page'
      );
      assert(posts.some((x) => x.path.endsWith('/revoke')));
    });
    await scenario(
      { analytics: true, marketing: true },
      async ({ page, traffic }) => {
        assert.equal(await page.locator('iframe').count(), 1);
        assert(!traffic.some((u) => /facebook|tiktok|bat.bing|gtm.js/.test(u)));
      },
      { serverGpc: true }
    );
    await scenario({ analytics: true, marketing: false }, async ({ page, traffic }) => {
      const f = await (await page.locator('iframe[title*="ga4"]').elementHandle()).contentFrame();
      await f.waitForFunction(() => window.dataLayer);
      const surface = await f.evaluate(() => ({
        url: location.href,
        base: document.baseURI,
        referrer: document.referrer,
      }));
      assert.deepEqual(surface, {
        url: 'https://site.test/assets/expert-pixel-frame.html',
        base: 'https://site.test/assets/expert-pixel-frame.html',
        referrer: '',
      });
      await page.evaluate(() => {
        const now = Date.now;
        Date.now = () => now() + 65000;
        OBExpertTracking.refresh();
      });
      await page.waitForTimeout(150);
      assert(traffic.filter((u) => u.includes('/website/tracking/')).length >= 2);
      assert.equal(page.frames()[1], f);
      assert.equal(
        await f.evaluate(() => dataLayer.filter((x) => x[0] === 'event' && x[1] === 'page_view').length),
        1
      );
    });
    await scenario(
      { analytics: true, marketing: false },
      async ({ page, posts, releaseConsent }) => {
        await page.evaluate(() => {
          contextHooks.teardown();
          testState.publicContext = false;
          testClient = { role: 'client', token: 'new-client', principal: 'other' };
          contextHooks.changed();
        });
        releaseConsent();
        await page.waitForTimeout(150);
        assert.equal(await page.locator('iframe').count(), 0);
        assert(posts.some((x) => x.path.endsWith('/revoke')));
        assert(!posts.some((x) => x.path.endsWith('/outcomes')));
      },
      { holdConsent: true }
    );
    await scenario(
      { analytics: true, marketing: true },
      async ({ page, posts }) => {
        await page.evaluate(() => {
          OBExpertTracking.refresh();
          OBExpertTracking.refresh();
        });
        await page.waitForTimeout(50);
        assert.equal(await page.locator('iframe').count(), 0);
        assert(!posts.some((x) => x.path.endsWith('/consent')));
      },
      { connections: [] }
    );
    await scenario(
      { analytics: true, marketing: false },
      async ({ page, releaseConsent }) => {
        await page.evaluate(() => {
          OBExpertTracking.event('select_item', {
            service_type: 'voice',
            email: 'sensitive',
            topic: 'sensitive',
          });
        });
        releaseConsent();
        await page.waitForFunction(() => document.querySelectorAll('iframe').length === 1);
        const f = await (await page.locator('iframe[title*="ga4"]').elementHandle()).contentFrame();
        await f.waitForFunction(
          () => window.dataLayer && dataLayer.some((x) => x[0] === 'event' && x[1] === 'select_item')
        );
        const event = await f.evaluate(() =>
          Array.from(dataLayer.find((x) => x[0] === 'event' && x[1] === 'select_item'))
        );
        assert.equal(event[2].service_type, 'voice');
        assert(!JSON.stringify(event).includes('sensitive'));
      },
      { holdConsent: true }
    );
    await scenario({ analytics: true, marketing: false }, async ({ page, posts }) => {
      await page.evaluate(() => {
        const choice = { analytics: true, marketing: false, updated_at: testState.updatedAt };
        localStorage.setItem('ob_expert_privacy_v1:alpha', JSON.stringify(choice));
        testState.publicContext = false;
        OBExpertTracking.refresh();
        OBExpertTracking.bind('group', 'registration-1', 'alpha');
      });
      await page.waitForTimeout(100);
      assert(posts.some((x) => x.path.endsWith('/bind') && x.body.id === 'registration-1'));
      assert.equal(await page.locator('iframe').count(), 0);
      await page.evaluate(() => {
        localStorage.setItem(
          'ob_expert_privacy_v1:alpha',
          JSON.stringify({ analytics: false, marketing: false, updated_at: '2026-11-30T01:00:00Z' })
        );
        OBExpertTracking.bind('group', 'registration-2', 'alpha');
      });
      await page.waitForTimeout(80);
      assert(!posts.some((x) => x.path.endsWith('/bind') && x.body.id === 'registration-2'));
    });
    await scenario(
      { analytics: false, marketing: false },
      async ({ page, traffic }) => {
        const readiness = await page.evaluate(
          () =>
            new Promise((resolve) => {
              const node = document.createElement('iframe');
              let announced = false;
              const onMessage = (e) => {
                if (e.source === node.contentWindow && e.data?.type === 'ob:pixel:loaded') announced = true;
              };
              addEventListener('message', onMessage);
              node.onload = () =>
                setTimeout(() => {
                  removeEventListener('message', onMessage);
                  node.remove();
                  resolve(announced);
                }, 80);
              node.src = '/assets/expert-pixel-frame.html';
              document.body.appendChild(node);
            })
        );
        assert.equal(readiness, false, 'a regular, non-opaque document must not initialize a tag channel');
        assert(!traffic.some((u) => /googletagmanager|facebook.net|tiktok.com|bat.bing/.test(u)));
      },
      { omitFrameCsp: true }
    );
    await scenario({ analytics: true, marketing: false }, async ({ page, posts }) => {
      await page.evaluate(() => {
        localStorage.setItem(
          'ob_expert_privacy_v1:alpha',
          JSON.stringify({ analytics: true, marketing: false, updated_at: testState.updatedAt })
        );
        OBExpertTracking.bind('session', 'instant-prepaid');
        testState.publicContext = false;
        OBExpertTracking.refresh();
      });
      await page.waitForTimeout(100);
      assert(posts.some((x) => x.path.endsWith('/bind') && x.body.id === 'instant-prepaid'));
      assert.equal(await page.locator('iframe').count(), 0);
    });
    await scenario({ analytics: true, marketing: true }, async ({ page, posts, traffic, setServerGpc }) => {
      assert.equal(await page.locator('iframe').count(), 6);
      setServerGpc(true);
      traffic.length = 0;
      await page.reload();
      await page.waitForFunction(() => document.querySelectorAll('iframe').length === 1);
      assert(posts.some((x) => x.path.endsWith('/consent') && x.body.receipt));
      assert(!traffic.some((u) => /facebook|tiktok|bat.bing|gtm.js/.test(u)));
      assert.equal(
        await page.evaluate(() => localStorage.getItem('ob_expert_event_visitor_v1:alpha:marketing')),
        null
      );
    });
    await scenario({ analytics: false, marketing: false }, async ({ page }) => {
      const context = page.context();
      await context.route('https://client-expert.example/offer', (route) =>
        route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Independent website</title>' })
      );
      await context.route('https://site.test/offer', (route) =>
        route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Independent website</title>' })
      );
      for (const origin of ['https://client-expert.example', 'https://site.test']) {
        const wait = context.waitForEvent('page');
        await page.evaluate((url) => {
          window.testMessages = [];
          window.obExpertTrackingOpenTest(url, (m) => testMessages.push(m));
        }, origin + '/offer');
        const child = await wait;
        await child.waitForURL(origin+'/offer',{waitUntil:'domcontentloaded'});
        assert.deepEqual(
          await child.evaluate(() => [window.opener === null, location.hash, document.referrer]),
          [true, '', '']
        );
        assert.deepEqual(await page.evaluate(() => testMessages), [{ status: 'external' }]);
        await child.close();
      }
    });
    await scenario(
      { analytics: false, marketing: false },
      async ({ page }) => {
        const origin = 'https://ownlybiz-git-staging-shugo11111978-4289s-projects.vercel.app',
          context = page.context();
        await context.route(origin + '/alpha-preview', (route) =>
          route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Expert preview</title>' })
        );
        const wait = context.waitForEvent('page');
        await page.evaluate((url) => {
          window.statuses = [];
          window.testConnection = window.obExpertTrackingOpenTest(url, (s) => statuses.push(s));
        }, origin + '/alpha-preview');
        const child = await wait;
        await child.waitForURL(u=>u.origin===origin && u.pathname==='/alpha-preview' && u.hash.startsWith('#ob_tracking_test='),{waitUntil:'domcontentloaded'});
        assert.equal(await child.evaluate(() => Boolean(opener)), true);
        await child.evaluate(() => {
          const nonce = location.hash.split('=')[1];
          opener.postMessage(
            { type: 'ob:tracking:test', nonce: 'other', status: 'ready', provider: 'ga4' },
            location.origin
          );
          opener.postMessage(
            { type: 'ob:tracking:test', nonce, status: 'ready', provider: 'ga4' },
            location.origin
          );
        });
        await page.waitForFunction(() => statuses.length === 1);
        assert.deepEqual(await page.evaluate(() => statuses), [
          { status: 'ready', provider: 'ga4', event: '' },
        ]);
        await page.evaluate(() => testConnection.close());
        await child.close();
      },
      { origin: 'https://ownlybiz-git-staging-shugo11111978-4289s-projects.vercel.app' }
    );
    await scenario({analytics:true,marketing:false},async ({page,posts,setOutcomes})=>{
      await page.addInitScript(()=>{
        if (!location.pathname.startsWith('/group/')) return;
        Object.defineProperty(window,'obExpertTrackingState',{configurable:true,get(){return ()=>null;},set(){}});
      });
      await page.evaluate(()=>{
        localStorage.setItem('ob_expert_privacy_v1:alpha',JSON.stringify({
          updated_at:testState.updatedAt,analytics:true,marketing:false
        }));
      });
      await page.goto('https://site.test/group/room-a');
      await page.evaluate(()=>OBExpertTracking.bind('group','registration-1','alpha'));
      await page.waitForFunction(()=>JSON.parse(sessionStorage.getItem('ob_expert_bound_commerce_v1'))?.surface==='group:room-a');
      assert.equal(await page.locator('iframe').count(),0);
      const before=posts.length;
      setOutcomes([{id:'e'.repeat(32),name:'purchase',service_type:'group',value:1,currency:'USD',
        transaction_id:'f'.repeat(32),destinations:['ga4']}]);
      await page.reload();
      const el=page.locator('iframe[title*="ga4"]');
      await el.waitFor({state:'attached'});
      const frame=await (await el.elementHandle()).contentFrame();
      await frame.waitForFunction(()=>window.dataLayer?.some(x=>x[0]==='event'&&x[1]==='purchase'));
      assert(!posts.slice(before).some(p=>p.path.endsWith('/consent')||p.path.endsWith('/bind')));
      assert(!await frame.evaluate(()=>dataLayer.some(x=>x[0]==='event'&&x[1]==='page_view')));
      await page.goto('https://site.test/group/room-b');
      assert.equal(await page.locator('iframe').count(),0);
      assert.equal(await page.evaluate(()=>sessionStorage.getItem('ob_expert_bound_commerce_v1')),null);
    },{connections:[connections[0]]});
    for (const boundary of ['refusal','identity','other-session','other-expert']) {
      await scenario({analytics:true,marketing:false},async ({page,posts,setOutcomes})=>{
        const kind = boundary === 'refusal' ? 'topup' : 'session';
        const purchase = {id:'c'.repeat(32),name:'purchase',service_type:kind === 'topup' ? 'topup' : 'chat',
          transaction_id:'d'.repeat(32),value:1,currency:'USD',destinations:['ga4']};
        setOutcomes([purchase]);
        await page.evaluate(({kind,boundary})=>{
          localStorage.setItem('ob_expert_privacy_v1:alpha',JSON.stringify({
            updated_at:testState.updatedAt,analytics:true,marketing:false
          }));
          testState.publicContext=false;
          document.body.insertAdjacentHTML('afterbegin','<div id="view-5" class="active"><div id="screen-A5"></div></div>');
          window._obActiveSessId='my-session';
          if (boundary==='identity') {
            document.querySelector('#screen-A5').className='active';
            window._obClientReceiptAuthorityState={sid:'my-session'};
          }
          history.replaceState(null,'','/session/my-session?private=never-send#private-room');
          OBExpertTracking.refresh();
          OBExpertTracking.bind(kind,kind==='topup'?'credit-id':'my-session','alpha');
          OBExpertTracking.event('generate_lead',{private:'never-send'});
        },{kind,boundary});
        const frameElement=page.locator('iframe[title*="ga4"]');
        await frameElement.waitFor({state:'attached'});
        const frame=await (await frameElement.elementHandle()).contentFrame();
        await frame.waitForFunction(()=>window.dataLayer?.some(x=>x[0]==='event'&&x[1]==='purchase'));
        const events=await frame.evaluate(()=>dataLayer.filter(x=>x[0]==='event').map(x=>Array.from(x)));
        assert.deepEqual(events.map(x=>x[1]),['purchase']);
        assert.equal(events[0][2].page_location,'https://site.test/offer');
        assert.equal(events[0][2].page_title,'offer');
        assert.equal(events[0][2].transaction_id,purchase.transaction_id);
        assert(!JSON.stringify(events).includes('never-send'));
        await page.waitForTimeout(100);
        assert(posts.some(p=>p.path.endsWith('/ack')&&p.body.events?.some(e=>e.id===purchase.id)));
        const outcomesBefore=posts.filter(p=>p.path.endsWith('/outcomes')).length;
        await page.evaluate(boundary=>{
          if (boundary==='refusal') {
            localStorage.setItem('ob_expert_privacy_v1:alpha',JSON.stringify({analytics:false,marketing:false,updated_at:'refused'}));
            dispatchEvent(new StorageEvent('storage',{key:'ob_expert_privacy_v1:alpha'}));
          }
          if (boundary==='identity') {window.testClient={...testClient,principal:'new-client'};window.contextHooks.teardown();}
          if (boundary==='other-session') window._obActiveSessId='different-session';
          if (boundary==='other-expert') testState.slug='other-expert';
          OBExpertTracking.refresh();
        },boundary);
        await frameElement.waitFor({state:'detached'});
        assert.equal(posts.filter(p=>p.path.endsWith('/outcomes')).length,outcomesBefore);
        assert.equal(await page.evaluate(()=>sessionStorage.getItem('ob_expert_bound_commerce_v1')),null);
      },{connections:[connections[0]]});
    }
    console.log(
      JSON.stringify({
        status: 'PASS',
        checks,
        scope: 'isolated browser runtime, intercepted vendor SDKs; no real provider delivery',
      })
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
