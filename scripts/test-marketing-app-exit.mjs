import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(match => match[1]);
const routers = scripts.filter(source => source.includes('/* URL routing infrastructure 2026-04-26 */'));
assert.equal(routers.length, 1);
const router = routers[0];
new vm.Script(router);
assert(html.indexOf('<script src="/assets/platform-tracking.js"></script>') >= 0);
assert(html.indexOf('<script src="/assets/platform-tracking.js"></script>') < html.indexOf('/* URL routing infrastructure 2026-04-26 */'), 'tracking capture listener retains its earlier registration');
const helperStart = router.indexOf('  function publicMarketingDocumentHref(href){');
const helperEnd = router.indexOf('  function routeForHref(href){', helperStart);
const listenerStart = router.indexOf("  document.addEventListener('click', function(event){");
const listenerEnd = router.indexOf("  if(document.readyState === 'loading')", listenerStart);
assert(helperStart >= 0 && helperEnd > helperStart && listenerStart > helperEnd && listenerEnd > listenerStart);
const nativeRouting = router.slice(helperStart, helperEnd) + router.slice(listenerStart, listenerEnd);
const exit = html.match(/<a href="([^"]+)"[^>]*>← Exit signup<\/a>/);
assert(exit, 'exercise the actual visible Exit signup href');
assert.equal(exit[1], '/');

function harness(current = 'https://ownlybiz.com/signup?plan=starter&interval=annual&entry=pricing', options = {}) {
  let listener;
  const legacy = {lookups:[], applies:[]};
  const location = new URL(current);
  vm.runInNewContext(nativeRouting, {
    URL, URLSearchParams, location, window:{__OB_EXPERT_DELIVERY__:!!options.expertDelivery},
    document:{addEventListener(type, callback, capture){assert.equal(type,'click');assert.equal(capture,true);listener=callback;}},
    routeForHref(href){legacy.lookups.push(href);return {};},
    expertDeliveryNeedsDocument(){return !!options.expertDelivery;},
    pushAndApply(href){legacy.applies.push(href);}
  });
  return {
    legacy,
    click(href, options = {}) {
      const result = {prevented:0, stopped:0};
      const anchor = {target:options.target || '',hasAttribute:name=>name==='download' && !!options.download,getAttribute:()=>href};
      listener({target:{closest:()=>options.noAnchor?null:anchor},defaultPrevented:!!options.defaultPrevented,metaKey:!!options.metaKey,ctrlKey:!!options.ctrlKey,shiftKey:!!options.shiftKey,altKey:!!options.altKey,preventDefault(){result.prevented++;},stopImmediatePropagation(){result.stopped++;}});
      return result;
    }
  };
}

// Reproduce the held failure at its real owner: the universal app click router.
// The exit must leave default navigation intact and never push an SPA route.
const signup = harness();
assert.deepEqual(signup.click(exit[1]), {prevented:0,stopped:1});
assert.deepEqual(signup.legacy, {lookups:[],applies:[]});
for (const current of ['https://ownlybiz.com/login?resume=signup','https://ownlybiz.com/','https://ownlybiz.com/how','https://ownlybiz.com/blog/current-guide','https://held-example.vercel.app/signup?plan=pro&interval=monthly','https://www.ownlybiz.com/login','http://localhost:4173/signup']) {
  for (const href of ['/', '/how/', '/features', '/pricing?utm_source=search', '/experts', '/contact', '/blog/current-guide/#guide-section-1', '/legal/privacy', '/terms/', '/privacy']) {
    const app=harness(current);
    assert.deepEqual(app.click(href), {prevented:0,stopped:1}, current+' -> '+href);
    assert.equal(app.legacy.applies.length,0);
  }
}
for (const modifiers of [{metaKey:true},{ctrlKey:true},{shiftKey:true},{altKey:true},{target:'_blank'},{download:true}]) {
  const app=harness();assert.deepEqual(app.click('/how',modifiers),{prevented:0,stopped:1});assert.equal(app.legacy.applies.length,0);
}
assert.deepEqual(harness().click('/',{defaultPrevented:true}),{prevented:0,stopped:0});
assert.deepEqual(harness().click('/',{noAnchor:true}),{prevented:0,stopped:0});
assert.deepEqual(harness().click('#section'),{prevented:0,stopped:0},'hash-only application actions retain their handlers');
assert.deepEqual(harness().click('https://other.example/how'),{prevented:0,stopped:0});
assert.deepEqual(harness().click('https://user:pass@ownlybiz.com/how'),{prevented:0,stopped:0});
assert.deepEqual(harness().click('https://ownlybiz.com/how'),{prevented:0,stopped:1},'same-origin absolute links use native documents');

// These source contexts and private/application targets remain under the
// existing SPA/expert route owner. No new broad tenant capture is installed.
for (const current of ['https://reader.ownlybiz.com/login','https://custom-expert.example/signup','https://ownlybiz.com/reader-name','https://ownlybiz.com/dash/reader-name','https://ownlybiz.com/admin','https://ownlybiz.com/group/room','https://ownlybiz.com/signup?expert=reader-name','https://notvercel.app.example/login']) {
  const app=harness(current);app.click('/how');assert.deepEqual(app.legacy.applies,['/how'],current);
}
const expert=harness('https://held-example.vercel.app/login',{expertDelivery:true});
assert.deepEqual(expert.click('/how'),{prevented:0,stopped:0});assert.deepEqual(expert.legacy.lookups,['/how']);
for (const target of ['/signup?plan=pro&interval=annual', '/login?resume=signup', '/admin', '/dash/reader-name', '/reader-name', '/features?expert=reader-name', '/pricing?checkout=private', '/blog/guide/deeper']) {
  const app=harness();assert.deepEqual(app.click(target),{prevented:1,stopped:1});assert.deepEqual(app.legacy.applies,[target],target);
}
console.log(JSON.stringify({status:'PASS',scope:'actual app Exit signup and login/public header native handoff; modifier/target/hash defaults; strict host/source/target/private/expert boundaries',networkRequests:0}));
