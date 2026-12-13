import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {htmlTokens,elementRange} from '../lib/build-expert-shell.mjs';
const require=createRequire(import.meta.url),{chromium}=require(process.env.OWNLYBIZ_PLAYWRIGHT_PATH);
const source=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const fleet=fs.readFileSync(new URL('../assets/media-fleet-admin.js',import.meta.url),'utf8');
const tokens=htmlTokens(source),styles=tokens.filter(t=>t.type==='raw'&&/^<style\b/i.test(t.value)).map(t=>t.value).join('\n');
const range=elementRange(source,'view-6'),markup=source.slice(range.start,range.end).replace('class="view-panel"','class="view-panel active"');
assert.match(markup,/id="view-6"/);assert.match(markup,/class="view-panel active"/);
const supernav=source.slice(source.indexOf("var NAV_ID = 'ob-admin-nav';"),source.indexOf('window.obLogout = function()'));
assert(supernav.includes('function buildNav()'));
const nativeNav=source.slice(source.indexOf('function adminNav(el, panel)'),source.indexOf('// ===== ADMIN REVENUE CHART ====='));
const mobile=tokens.find(t=>t.type==='raw'&&t.value.startsWith('<script id="ownlybiz-admin-mobile-responsive-20260812-js">')).value.replace(/^<script[^>]*>/,'').replace(/<\/script>$/,'');
// Exact production banner/style functions, ending before request lifecycle. No policy or markup rewrite.
const alertRuntime=fleet.slice(0,fleet.indexOf('  async function checkAlerts()'))+`styles();renderAlerts({capacity_alerts:[{id:'synthetic-warning',severity:'warning',title:'Reserved bandwidth estimate exceeds the warning threshold',message:'Estimated media transfer is approaching the warning threshold. Review video capacity.'}]},false);})();`;
const cssRule='.admin-topbar{padding:20px 32px;border-bottom:1px solid rgba(196,98,45,.15);display:flex;justify-content:space-between;align-items:center;background:#1a1612;position:sticky;top:0;z-index:10;}';
assert.equal(styles.split(cssRule).length,2);
const browser=await chromium.launch({headless:true,executablePath:process.env.OWNLYBIZ_CHROME_PATH,args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost']});
const results=[],blockedRequests=[];
try{
 for(const [width,baseline] of [[1512,true],[1512,false],[1024,false],[900,false],[768,false],[767,false],[390,false]]){
  const context=await browser.newContext({viewport:{width,height:982},serviceWorkers:'block'});
  try{
   await context.route('**/*',route=>{blockedRequests.push({url:route.request().url(),method:route.request().method()});return route.abort();});
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(5000);
   await page.route('https://ownlybiz.com/admin/dashboard',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html><head>'+(baseline?styles.replace(cssRule,cssRule.replace('top:0;','top:50px;')):styles)+'</head><body class="ownly-ready ob-ui-light"><div id="views-container">'+markup+'</div></body></html>'}));
   await page.goto('https://ownlybiz.com/admin/dashboard',{waitUntil:'load'});
   await page.evaluate(()=>sessionStorage.setItem('ob_u',JSON.stringify({id:'synthetic-admin',name:'Fixture Admin',role:'admin'})));
   await page.addScriptTag({content:'(function(){'+supernav+'buildNav();})();'});
   await page.addScriptTag({content:'function buildAdminChart(){}\n'+nativeNav});
   await page.addScriptTag({content:mobile});
   await page.addScriptTag({content:alertRuntime});
   const geometry=await page.evaluate(()=>{
    const topbar=document.querySelector('#view-6 .admin-topbar'),title=document.querySelector('#ob-media-capacity-banner strong'),banner=document.getElementById('ob-media-capacity-banner');
    const t=topbar.getBoundingClientRect(),r=title.getBoundingClientRect(),b=banner.getBoundingClientRect(),hit=document.elementFromPoint(r.x+Math.min(20,r.width/2),r.y+r.height/2);
    return {headerTop:t.top,headerBottom:t.bottom,bannerTop:b.top,titleTop:r.top,titleBottom:r.bottom,titleHit:!!hit&&banner.contains(hit),scrollX:scrollX,scrollY:scrollY,overflow:document.documentElement.scrollWidth>innerWidth,top:getComputedStyle(topbar).top,margin:getComputedStyle(topbar).marginBottom};
   });
   if(baseline){assert.equal(geometry.titleHit,false,'negative control reproduces original desktop warning occlusion');}
   else{
    assert(geometry.titleTop>=geometry.headerBottom,'warning title clears the sticky header at '+width);
    assert.equal(geometry.titleHit,true,'warning title is actually visible at '+width);assert.equal(geometry.overflow,false,'no horizontal overflow at '+width);
    assert.equal(await page.locator('#admin-tab-bar').count(),0);
    if(width<=900){await page.locator('#ob-admin-mobile-menu').click();assert.equal(await page.locator('#ob-admin-mobile-menu').getAttribute('aria-expanded'),'true');await page.locator('.ob-admin-mobile-close').click();assert.equal(await page.locator('#ob-admin-mobile-menu').getAttribute('aria-expanded'),'false');}
    if(width===1512||width===390)await page.screenshot({path:path.join(process.env.OWNLYBIZ_TEST_ARTIFACT_DIR,'admin-topbar-'+width+'.png')});
    await page.locator('#ob-media-capacity-banner button').click();assert.equal(await page.locator('#admin-panel-platform-settings').getAttribute('class'),'admin-tab-panel active','warning action retains destination');
   }
   assert.deepEqual(errors,[]);results.push({width,baseline,...geometry});
  }finally{await context.close();}
 }
}finally{await browser.close();}
assert.equal(blockedRequests.some(r=>new URL(r.url).pathname.startsWith('/api/')||r.method!=='GET'),false,'layout fixture attempts no API requests or writes');
fs.writeFileSync(path.join(process.env.OWNLYBIZ_TEST_ARTIFACT_DIR,'admin-topbar-responsive.geometry.json'),JSON.stringify({status:'PASS',results,blockedRequests},null,2)+'\n',{flag:'wx'});
console.log('ADMIN_TOPBAR_RESPONSIVE_PASS');
