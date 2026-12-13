import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)(process.env.OWNLYBIZ_PLAYWRIGHT_PATH || 'playwright');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const platform = readFileSync(new URL('../assets/platform-tracking.js', import.meta.url), 'utf8');
const firstPaint = readFileSync(new URL('../lib/expert-render.js', import.meta.url), 'utf8');
function inline(marker) {
  return [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].find(match => match[0].includes(marker))[1];
}
const footer = html.match(/<footer class="expert-cookie-footer">[\s\S]*?<\/footer>/)[0];
const expiry = Math.floor(Date.now()/1000)+300;
const required = {effective_mode:'automatic',policy_revision:'a'.repeat(64),opt_in_required:true};
const disabled = {...required,effective_mode:'off',opt_in_required:false};
const regional = {...required,opt_in_required:false, region_token:expiry+'.'+'A'.repeat(43), expires_at:expiry};
const approved = {analytics:true, marketing:false, updated_at:'2026-11-20T00:00:00Z'};
const rejected = {...approved, analytics:false};
const browser = await chromium.launch({headless:true,...(process.env.OWNLYBIZ_CHROME_PATH && {executablePath:process.env.OWNLYBIZ_CHROME_PATH})});
assert.match(firstPaint, /<footer>[^`]*onclick="if\(window\.obOpenConsentManager\)[^`]*?>Cookie preferences<\/a>[^`]*?<\/footer>/);
let checks = 0;

async function scenario({url='https://alba.ownlybiz.com/', geo=required, flag=1, choice, legacy, delayed=false, platformPage=false}, check) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const errors = [], requests = [], pageviews = [];
  let deliver;
  const release = new Promise(resolve => { deliver=resolve; });
  const profile = {slug:'alba',name:'Alba',ga4_id:'G-ALBA1234',privacy_cookie_banner_enabled:flag};
  const platformHost = new URL(url).host === 'ownlybiz.com';
  const setup = `
    const adminNavigation={panels:{}};
    window.OWNLYBIZ_API_URL='https://api.test';
    window.obPlatformRouteRoots={'':1,'pricing':1,'signup':1,'session':1,'reviews':1};
    window.obIsPlatformRouteRoot=v=>!!window.obPlatformRouteRoots[v];
    window.OBSearchIndexing={publicAllowed:()=>true};
    window._currentExpert=${platformPage ? '{}' : JSON.stringify(profile)};
    window._currentExpertSlug=${platformPage ? "''" : "'alba'"};
    window.__OB_PRELOADED_EXPERT__={host:location.hostname,slug:'alba',expert:window._currentExpert};
    ${choice ? "localStorage.setItem('ob_expert_privacy_v1:alba',"+JSON.stringify(JSON.stringify(choice))+");" : ''}
    ${legacy ? "localStorage.setItem('ob_privacy_consent_v1',"+JSON.stringify(JSON.stringify(legacy))+");" : ''}
  `;
  const styles = '<style>.privacy-consent{display:none}.privacy-consent.active{display:block}</style>';
  const contents = '<!doctype html><head>'+styles+'</head><body><main id="view-4" class="'+(platformPage ? '' : 'active')+'">'+footer+'</main>'+
    [setup,inline('Legal pages + privacy/GDPR manager'),platform,inline('SEO + analytics production patch')].map(s=>'<script>'+s+'</script>').join('');
  page.on('pageerror',e=>errors.push(String(e)));
  await ctx.route('**/*',async route=>{
    const r=route.request(), path=new URL(r.url()).pathname;
    requests.push(r.url());
    if(r.isNavigationRequest()) return route.fulfill({body:contents,contentType:'text/html'});
    if(path==='/api/expert-privacy-region'){
      assert.equal(new URL(r.url()).searchParams.get('expert'),'alba');
      if(delayed) await release;
      return geo === 'failure' ? route.abort() : route.fulfill({json:geo});
    }
    if(path==='/api/analytics/pageview'){
      pageviews.push(JSON.parse(r.postData()));
      return route.fulfill({json:{success:true}});
    }
    if(r.url().includes('googletagmanager.com')) return route.fulfill({body:'',contentType:'text/javascript'});
    return route.fulfill({json:{}});
  });
  try {
    await page.goto(url);
    await page.waitForFunction(()=>typeof window.obTrackPageview === 'function');
    await page.waitForTimeout(75);
    const footerOpen = ()=>page.getByRole('button',{name:'Cookie preferences',exact:true}).click();
    const nav = async path=>{
      await page.evaluate(path=>{history.pushState({},'',path);window.obTrackPageview();},path);
      await page.waitForTimeout(65);
    };
    const hasBanner = ()=>page.locator('#privacy-consent').isVisible();
    await check({page,pageviews,requests,footerOpen,nav,hasBanner,deliver});
    assert.deepEqual(errors,[]);
    if(!platformPage) assert(!requests.some(url=>url.includes('/api/tracking/') || url.includes('/tracking-location') || url.includes('facebook.')), 'expert context cannot activate platform vendors');
    if(!platformHost) assert.equal(await page.evaluate(()=>localStorage.getItem('ob_tracking_analytics_client_id_v1')), null);
    checks++;
  } finally {deliver(); await ctx.close();}
}

try {
  for(const url of ['https://alba.ownlybiz.com/','https://expert.example/reviews']){
    await scenario({url},async({page,hasBanner,pageviews,footerOpen,nav})=>{
      assert(await hasBanner());
      assert.equal(pageviews.length,0);
      await page.locator('#consent-necessary').click();
      await nav('/about');
      assert.equal(pageviews.length,0);
      await footerOpen();
      await page.locator('#consent-analytics').check();
      await page.locator('#consent-accept').click();
      await page.waitForTimeout(65);
      assert.equal(pageviews.at(-1).privacy_mode,'consented');
      assert(pageviews.at(-1).visitor_id);
      await footerOpen();
      await page.locator('#consent-necessary').click();
      const count=pageviews.length;
      assert(await page.evaluate(()=>window['ga-disable-G-ALBA1234']));
      await nav('/contact');
      assert.equal(pageviews.length,count);
    });
    await scenario({url,geo:regional},async({page,requests,pageviews,hasBanner,nav,footerOpen})=>{
      assert(!await hasBanner());
      assert.equal(pageviews.length,1);
      assert.deepEqual(Object.keys(pageviews[0]).sort(),['expert_slug','host','path','privacy_mode','region_token']);
      assert.equal(pageviews[0].privacy_mode,'regional');
      assert(!requests.some(u=>u.includes('googletagmanager.com')));
      assert.equal(await page.evaluate(()=>Object.keys(localStorage).length),0);
      await footerOpen();
      await page.locator('#consent-necessary').click();
      await nav('/reviews');
      assert.equal(pageviews.length,1);
    });
  }
  for(const geo of ['failure', {}, {opt_in_required:false}, {...regional,expires_at:1}]){
    await scenario({geo},async({pageviews,hasBanner})=>{assert(await hasBanner());assert.equal(pageviews.length,0);});
  }
  await scenario({legacy:rejected,geo:regional},async({pageviews,requests,hasBanner})=>{
    assert.equal(pageviews.length,0);assert(!await hasBanner());assert.equal(requests.filter(u=>u.includes('expert-privacy-region')).length,1);
  });
  await scenario({legacy:approved},async({pageviews,hasBanner})=>{assert(!await hasBanner());assert.equal(pageviews[0].privacy_mode,'consented');});
  await scenario({legacy:approved,url:'https://ownlybiz.com/alba'},async({pageviews,hasBanner})=>{assert(await hasBanner());assert.equal(pageviews.length,0);});
  await scenario({flag:1,choice:approved,geo:disabled},async({page,hasBanner,requests,pageviews,footerOpen})=>{
    assert(!await hasBanner());await footerOpen(); assert(await hasBanner());
    assert(await page.locator('#consent-analytics').isDisabled()); assert(!requests.some(u=>u.includes('googletagmanager')));
    assert.equal(pageviews.length,0);
  });
  await scenario({flag:0,geo:required},async({page,hasBanner})=>{
    assert(await hasBanner()); assert(await page.locator('#consent-analytics').isEnabled());
  });
  for(const geo of ['failure', {opt_in_required:true}, {...required,policy_revision:'invalid'}]){
    await scenario({choice:approved,geo},async({page,requests,pageviews,footerOpen})=>{
      await footerOpen(); assert(await page.locator('#consent-analytics').isDisabled());
      assert.equal(await page.evaluate(()=>window.obHasAnalyticsConsent()),false);
      assert(!requests.some(u=>u.includes('googletagmanager'))); assert.equal(pageviews.length,0);
    });
  }
  await scenario({choice:approved,geo:required,delayed:true},async({page,requests,pageviews,deliver})=>{
    assert.equal(pageviews.length,0); assert(!requests.some(u=>u.includes('googletagmanager')));
    deliver(); await page.waitForFunction(()=>window.obHasAnalyticsConsent());
    await page.waitForTimeout(70); assert.equal(pageviews.length,1);
  });
  await scenario({geo:regional,delayed:true},async({page,pageviews,deliver,footerOpen,nav})=>{
    await footerOpen();await page.locator('#consent-necessary').click();deliver();
    await nav('/services');
    assert.equal(pageviews.length,0);
  });
  await scenario({url:'https://expert.example/session',geo:regional,choice:approved},async({pageviews,requests})=>{
    assert.equal(pageviews.length,0);assert(!requests.some(u=>u.includes('expert-privacy-region') || u.includes('googletagmanager.com')));
  });
  await scenario({url:'https://ownlybiz.com/signup',platformPage:true},async({page,requests})=>{
    await page.locator('.privacy-consent--platform.active').waitFor();
    assert(!requests.some(u=>u.includes('expert-privacy-region')));
  });
  console.log('Passed '+checks+' expert regional privacy browser scenarios (all requests intercepted).');
} finally {await browser.close();}
