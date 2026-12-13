import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.OWNLYBIZ_PLAYWRIGHT_PATH||'playwright');
const repo=path.resolve(new URL('..',import.meta.url).pathname);
const asset=fs.readFileSync(path.join(repo,'assets/session-packages-client.js'),'utf8');
const css=fs.readFileSync(path.join(repo,'assets/session-packages-client.css'),'utf8');
const api='https://victorious-wisdom-production-a6b0.up.railway.app';
const origin='http://127.0.0.1:8998';
const expert={id:'expert-synthetic-1',slug:'synthetic-expert'};
const terms={expert_id:expert.id,expert_slug:expert.slug,status:'active',title:'Career clarity',description:'Five focused conversations to work through your next career move.',session_count:5,duration_minutes:45,channel:'video',currency:'usd',price_cents:25000,expires:false,cancellation_policy:'credit_returned_before_start',overtime:false};
const offer=(id,distribution,patch={})=>({...terms,id,distribution,...patch});
const distribution=placements=>({visibility:'listed',placements,revision:1});
const evidence=process.env.OWNLYBIZ_PACKAGE_PLACEMENT_EVIDENCE||path.resolve(repo,'../../qa-artifacts/package-refinement-20261001/ui');
fs.mkdirSync(evidence,{recursive:true});
const report={cases:[],screenshots:[],providerRequests:0};
const palette=({dark=false,theme='green'}={})=>({background:dark?'#161917':'#f4f6ef',surface:dark?'#202722':'#fffefa',text:dark?'#f4f6ef':'#142012',muted:dark?'#c1cdc3':'#586453',border:dark?'#455247':'#dce3d6',accent:theme==='coral'?'#a94328':'#416132',action:dark?'#d2ee9b':theme==='coral'?'#a94328':'#416132',actionText:dark?'#142012':'#ffffff'});
const rgb=hex=>'rgb('+hex.slice(1).match(/../g).map(part=>parseInt(part,16)).join(', ')+')';
async function openOffer(page,section){const details=page.locator(section+' .ob-pc-offer-details').first();await details.waitFor({state:'attached'});if(!await details.evaluate(el=>el.open))await details.locator(':scope > summary').click();return details;}
async function assertBelowLive(page,section){assert(await page.locator(section).evaluate(el=>{const live=document.getElementById('booking-main-layout');return !!(live.compareDocumentPosition(el)&Node.DOCUMENT_POSITION_FOLLOWING)&&el.getBoundingClientRect().top>=live.getBoundingClientRect().bottom;}),'all package content follows the complete live/schedule selector');}
async function expireCatalogAndRefresh(page){await page.evaluate(()=>{const previousNow=Date.now;Date.now=()=>previousNow()+11000;OBSessionPackagesClient.refreshPublic();});}
function fixture({dark=false,theme='green'}={}){return `<!doctype html><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Package placement QA</title><style>
body{margin:0;background:${palette({dark,theme}).background};color:${palette({dark,theme}).text};font:16px/1.5 system-ui}main{max-width:720px;margin:auto;padding:32px 22px}nav{display:flex;gap:16px;border-bottom:1px solid #8885;padding:16px 0;margin-bottom:28px}nav button{font:inherit;background:none;color:inherit;border:0;padding:8px;cursor:pointer}.expert-page{display:none}.expert-page.active{display:block}.book-inner>h1{font-size:clamp(32px,5vw,56px);line-height:1.1;margin:24px 0 12px}.book-inner-sub{margin:0 0 24px}#view-4{--ob-site-bg:${palette({dark,theme}).background};--ob-site-surface:${palette({dark,theme}).surface};--ob-site-text:${palette({dark,theme}).text};--ob-site-muted:${palette({dark,theme}).muted};--ob-site-border:${palette({dark,theme}).border};--ob-site-accent-readable:${palette({dark,theme}).accent};--ob-site-action:${palette({dark,theme}).action};--ob-site-action-text:${palette({dark,theme}).actionText};--font-body:system-ui}#booking-main-layout{border:1px solid #8885;padding:18px;border-radius:16px}#stype-grid{display:grid;gap:12px}#stype-grid button{font:inherit;background:var(--ob-site-surface);color:inherit;border:1px solid var(--ob-site-border);border-radius:10px;text-align:left;min-height:58px;padding:14px}#view-4 h2{font-size:72px;text-align:center}#view-4 h3{font-size:48px}#login{position:fixed;inset:20%;background:white;color:#222;padding:30px;border:1px solid #888}#login[hidden]{display:none}
${css}</style><main id="view-4" class="active"><header><strong>Jordan · Career consultant</strong><nav><button data-page="home">Home</button><button data-page="services">Services</button><button data-page="book">Book a session</button></nav></header><section id="ep-home" class="expert-page"><div class="services-preview-inner"><h1>Build your next chapter</h1></div></section><section id="ep-services" class="expert-page"><div class="services-full-inner"><h1>Ways to work together</h1></div></section><section id="ep-book" class="expert-page active"><div class="book-page"><div class="book-inner"><h1>Book a session</h1><p class="book-inner-sub">Connect now or reserve time for later.</p><div id="booking-main-layout"><div id="stype-grid"><button>Live chat · Start</button><button>Voice call · Start</button><button>Video call · Start</button><button id="ob-book-later-selector-row">Book a live session · Schedule</button></div></div></div></div></section><section id="ep-account" class="expert-page"><button id="client-packages-tab" hidden>Packages</button><div id="client-packages-list"></div></section></main><section id="login" hidden><h2>Sign in to continue</h2></section><script>
window.OWNLYBIZ_IS_STAGING=true;window.OWNLYBIZ_SESSION_PACKAGES_ENABLED=true;window.OWNLYBIZ_API_URL=${JSON.stringify(api)};window._currentExpert=${JSON.stringify(expert)};
var operation=null,contextHandlers;
window.OB_CLIENT_CONTEXT={capture:()=>operation||{},isCurrent:op=>op===operation,register:(key,handlers)=>contextHandlers=handlers};
window.obRequireClientViewer=()=>true;window.showClientLoginModal=()=>document.getElementById('login').hidden=false;
window.loginClient=async()=>{operation={role:'client',token:'synthetic-client-token',principal:'synthetic-client'};document.getElementById('login').hidden=true;await OBSessionPackagesClient.resumeAfterAuth(operation);};
window.showExpertPage=page=>{document.querySelectorAll('.expert-page').forEach(el=>el.classList.toggle('active',el.id==='ep-'+page));document.dispatchEvent(new CustomEvent('ownlybiz:expert-page-changed'));};
document.querySelectorAll('[data-page]').forEach(button=>button.addEventListener('click',()=>showExpertPage(button.dataset.page)));
</script><script src="/assets/session-packages-client.js"></script>`;}
const browser=await chromium.launch({headless:true,executablePath:process.env.OWNLYBIZ_BROWSER_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',args:['--disable-background-networking']});
async function setup({offers,query='',width=1440,dark=false,theme,siteOrigin=origin,sitePath='/synthetic-expert/book'}={}){
  const context=await browser.newContext({viewport:{width,height:1000},serviceWorkers:'block'});
  const db={offers,requests:[],checkoutDelay:0,detailFail:false};const errors=[];
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    const headers={'access-control-allow-origin':siteOrigin,'access-control-allow-headers':'content-type,authorization','access-control-allow-methods':'GET,POST,OPTIONS'};
    const json=(data,status=200)=>route.fulfill({status,headers,contentType:'application/json',body:JSON.stringify(data)});
    if(url.origin===siteOrigin)return route.fulfill({contentType:url.pathname.endsWith('.js')?'text/javascript':'text/html',body:url.pathname.endsWith('.js')?asset:fixture({dark,theme})});
    if(url.origin==='https://checkout.stripe.com')return route.fulfill({contentType:'text/html',body:'Synthetic checkout, no provider request.'});
    assert.equal(url.origin,api,'no external provider request');
    if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
    db.requests.push({method:req.method(),path:url.pathname,body:req.postDataJSON()});
    if(url.pathname.endsWith('/offers'))return json({offers:db.offers.filter(item=>item.status==='active'&&item.distribution?.visibility!=='unlisted'),purchasing_enabled:true});
    if(req.method()==='GET'&&url.pathname.includes('/offers/')){
      if(db.detailStatus)return json({error:'Package access is unavailable'},db.detailStatus);
      if(db.detailFail)return json({error:'Synthetic temporary failure'},503);
      if(db.failNextDetail===url.pathname.split('/').pop()){db.failNextDetail='';await new Promise(resolve=>setTimeout(resolve,300));return json({error:'Package unavailable'},404);}
      const item=db.offers.find(item=>item.id===url.pathname.split('/').pop()&&item.status==='active');
      return item?json({offer:item,purchasing_enabled:true}):json({error:'Package unavailable'},404);
    }
    if(url.pathname.endsWith('/checkout')){if(db.checkoutDelay)await new Promise(resolve=>setTimeout(resolve,db.checkoutDelay));return json({purchase_id:'purchase-synthetic-1',stripe_mode:'test',checkout_url:'https://checkout.stripe.com/c/pay/cs_test_synthetic'});}
    throw new Error('Unexpected fixture request: '+url.pathname);
  });
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(siteOrigin+sitePath+query);
  await page.waitForFunction(()=>document.getElementById('ob-pc-book-catalog'));
  return {page,context,db,errors};
}
const postCount=db=>db.requests.filter(item=>item.method==='POST').length;
try{
  for(const width of [1440,390])for(const dark of [false,true]){
    const t=await setup({width,dark,offers:[offer('offer-book-only',distribution(['book'])),offer('offer-home-only',distribution(['home']),{title:'One decision, one session',session_count:1,channel:'voice',duration_minutes:30,price_cents:6000}),offer('offer-hidden-1',{...distribution(['home','services','book']),visibility:'unlisted'}),offer('offer-legacy-1',undefined,{title:'Legacy placement'})]});
    await t.page.locator('#ob-pc-book-catalog [data-ob-pc-buy]').waitFor({state:'attached'});
    assert.equal(await t.page.locator('#ob-pc-book-catalog .ob-pc-offer').count(),1);
    assert.equal(await t.page.locator('#ob-pc-home-catalog .ob-pc-offer').count(),2);
    assert.equal(await t.page.locator('#ob-pc-catalog .ob-pc-offer').count(),1);
    assert.equal(await t.page.locator('[data-ob-pc-offer="offer-hidden-1"]').count(),0);
    assert.equal(postCount(t.db),0,'page viewing does not create checkout');
    const collapsed=t.page.locator('#ob-pc-book-catalog .ob-pc-offer-details');
    assert.equal(await collapsed.evaluate(el=>el.open),false,'listed packages are initially collapsed');
    assert.equal(await t.page.locator('#ob-pc-book-catalog [data-ob-pc-buy]').isVisible(),false,'buy action stays inside expanded package');
    assert.match(await t.page.locator('#ob-pc-book-catalog').innerText(),/5[^\n]*45[^\n]*[Vv]ideo[\s\S]*250\.00 USD/);
    assert(await t.page.locator('#ob-pc-book-catalog h2').evaluate(el=>parseFloat(getComputedStyle(el).fontSize)<=24),'site typography cannot enlarge section heading');
    assert(await t.page.locator('#ob-pc-book-catalog .ob-pc-offer-title').evaluate(el=>parseFloat(getComputedStyle(el).fontSize)<=20),'compact offer title');
    const compactBox=await t.page.locator('#ob-pc-book-catalog .ob-pc-offer').boundingBox();assert(compactBox.height<=(width<500?190:160),'collapsed card stays compact');
    await assertBelowLive(t.page,'#ob-pc-book-catalog');
    assert(await t.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no horizontal overflow');
    const screenshot=path.join(evidence,`book-${width}-${dark?'dark':'light'}.png`);await t.page.screenshot({path:screenshot,fullPage:true});report.screenshots.push(screenshot);
    await collapsed.locator(':scope > summary').focus();await t.page.keyboard.press('Enter');assert.equal(await collapsed.evaluate(el=>el.open),true,'native Enter expands package');
    assert.match(await collapsed.innerText(),/No expiry|Credits do not expire/i);
    const colors=await t.page.locator('#ob-pc-book-catalog .ob-pc-offer').evaluate(el=>({card:getComputedStyle(el).backgroundColor,text:getComputedStyle(el.querySelector('.ob-pc-offer-title')).color,action:getComputedStyle(el.querySelector('[data-ob-pc-buy]')).backgroundColor,actionText:getComputedStyle(el.querySelector('[data-ob-pc-buy]')).color}));
    const expected=palette({dark});assert.deepEqual(colors,{card:rgb(expected.surface),text:rgb(expected.text),action:rgb(expected.action),actionText:rgb(expected.actionText)},'package uses actual expert action palette, including dark label on pale action');
    const buyBox=await t.page.locator('#ob-pc-book-catalog [data-ob-pc-buy]').boundingBox();assert(buyBox.height>=44,'Buy remains touch-friendly');if(width>500)assert(buyBox.width<compactBox.width*.6,'desktop Buy is not a dominating full-width banner');
    await t.page.evaluate(()=>OBSessionPackagesClient.refreshPublic());assert.equal(await collapsed.evaluate(el=>el.open),true,'refresh preserves user expansion');
    t.db.offers[0].description='Refreshed offer details stay expanded.';await expireCatalogAndRefresh(t.page);
    await t.page.locator('#ob-pc-book-catalog .ob-pc-description').filter({hasText:'Refreshed offer details stay expanded.'}).waitFor();assert.equal(await collapsed.evaluate(el=>el.open),true,'expired-cache server refresh preserves expansion');
    await collapsed.locator(':scope > summary').focus();await t.page.keyboard.press('Space');assert.equal(await collapsed.evaluate(el=>el.open),false,'native Space collapses package');
    await t.page.evaluate(()=>{const live=document.getElementById('booking-main-layout');live.parentElement.appendChild(live);OBSessionPackagesClient.refreshPublic();});await assertBelowLive(t.page,'#ob-pc-book-catalog');
    for(const [pageName,section] of [['home','#ob-pc-home-catalog'],['services','#ob-pc-catalog']]){await t.page.evaluate(page=>showExpertPage(page),pageName);await openOffer(t.page,section);assert.equal(await t.page.locator(section+' [data-ob-pc-buy]').first().evaluate(el=>getComputedStyle(el).backgroundColor),rgb(expected.action),'all public placements inherit action color');}
    assert.deepEqual(t.errors,[]);await t.context.close();
  }
  report.cases.push('Desktop/mobile, light/dark: compact native expandable rows below all live/schedule options; Enter/Space, refresh preservation and order repair; expert surface/text/action colors including pale buttons; exact placements, hidden exclusion and no automatic checkout.');
  for(const width of [1440,390])for(const dark of [false,true]){
    const t=await setup({width,dark,query:'?session_package=offer-selected-1',offers:[offer('offer-selected-1',distribution(['book'])),offer('offer-other-1',distribution(['book']))]});
    await t.page.locator('#ob-pc-linked-catalog [data-ob-pc-buy]').waitFor();
    assert.equal(await t.page.locator('#booking-main-layout').isVisible(),false);
    assert.equal(await t.page.locator('#ob-pc-book-catalog').isVisible(),false);
    assert.equal(await t.page.locator('[data-ob-pc-buy]:visible').count(),1,'only the shared package is offered');
    assert(await t.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const shot=path.join(evidence,`package-${width}-${dark?'dark':'light'}.png`);await t.page.screenshot({path:shot,fullPage:true});report.screenshots.push(shot);
    await t.page.getByRole('button',{name:'View all session options'}).click();
    assert.equal(await t.page.locator('#booking-main-layout').isVisible(),true);
    assert.equal(await t.page.locator('#ob-pc-book-catalog .ob-pc-offer').count(),2);
    assert.equal(postCount(t.db),0);assert.deepEqual(t.errors,[]);await t.context.close();
  }
  report.cases.push('Dedicated linked-package page: desktop/mobile light/dark, one offer only, no booking choices, no overflow, explicit return restores all options without purchase.');
  for(const siteOrigin of [origin,'https://expert.ownlybiz.com','https://practice.example.test']){
    const t=await setup({siteOrigin,sitePath:siteOrigin===origin?'/synthetic-expert/book':'/book',query:'?session_package=offer-hidden-1',offers:[offer('offer-hidden-1',{visibility:'unlisted',placements:['book'],revision:2})]});
    await t.page.locator('#ob-pc-linked-catalog [data-ob-pc-buy]').waitFor();
    assert.equal(await t.page.locator('#booking-main-layout').isVisible(),false,'shared package is a dedicated view without live-session choices');
    assert.equal(await t.page.locator('.book-inner>h1').isVisible(),false,'regular booking heading is not part of package page');
    assert.equal(await t.page.getByRole('heading',{name:'Package details',level:1}).count(),1);
    assert.equal(await t.page.locator('#ob-pc-linked-catalog .ob-pc-offer-details').evaluate(el=>el.open),true,'direct linked package starts expanded');
    assert.equal(await t.page.locator('#ob-pc-book-catalog').isVisible(),false);
    assert.equal(await t.page.locator('#ob-pc-home-catalog [data-ob-pc-buy]').count(),0);
    assert.equal(postCount(t.db),0);await t.page.locator('#ob-pc-linked-catalog [data-ob-pc-buy]').click();
    await t.page.locator('#login').waitFor({state:'visible'});assert.equal(postCount(t.db),0);
    await t.page.evaluate(()=>loginClient());await t.page.waitForURL('https://checkout.stripe.com/**');assert.equal(postCount(t.db),1);assert.deepEqual(t.errors,[]);await t.context.close();
  }
  report.cases.push('Unlisted direct links on staging-style, subdomain and custom-domain paths show offer; explicit Buy then login revalidates exact offer and opens one test-mode checkout.');
  for(const failure of ['unavailable','forbidden','temporary-error']){
    const t=await setup({query:'?session_package=offer-hidden-1',offers:[offer('offer-hidden-1',{visibility:'unlisted',placements:[],revision:1})]});
    await t.page.locator('#ob-pc-linked-catalog [data-ob-pc-buy]').waitFor();
    if(failure==='unavailable')t.db.offers[0].status='archived';else if(failure==='forbidden')t.db.detailStatus=403;else t.db.detailFail=true;
    await expireCatalogAndRefresh(t.page);
    if(failure!=='temporary-error')await t.page.getByRole('heading',{name:'Package unavailable'}).waitFor();else await t.page.getByRole('button',{name:'Try again',exact:true}).waitFor();
    assert.equal(await t.page.locator('#ob-pc-linked-catalog [data-ob-pc-buy]').count(),0,'failed fresh lookup removes stale linked Buy action');assert.equal(postCount(t.db),0);await t.context.close();
  }
  report.cases.push('An initially available direct-linked package is removed from purchasing after a refreshed 403, 404 or 503; no stale Buy control remains.');
  for(const query of ['?session_package=missing-offer-1','?session_package=bad','?session_package=offer-hidden-1&session_package=offer-other-1','?session_package=']){
    const t=await setup({query,offers:[]});await t.page.getByRole('heading',{name:'Package unavailable'}).waitFor();assert.equal(postCount(t.db),0);await t.page.getByRole('button',{name:'View all session options'}).click();assert(!new URL(t.page.url()).searchParams.has('session_package'));assert.equal(await t.page.locator('#ob-pc-linked-catalog').isVisible(),false);assert.equal(await t.page.locator('#booking-main-layout').isVisible(),true,'return restores normal booking');await t.context.close();
  }
  report.cases.push('Missing, malformed, duplicate and empty link IDs never substitute another offer or create checkout; clear recovery to regular session options.');
  {
    const t=await setup({query:'?session_package=offer-foreign-1',offers:[offer('offer-foreign-1',{visibility:'unlisted',placements:[],revision:1},{expert_id:'another-expert-1'})]});await t.page.getByRole('heading',{name:'Package unavailable'}).waitFor();assert.equal(await t.page.locator('[data-ob-pc-buy]').count(),0);await t.context.close();
  }
  report.cases.push('Foreign expert offer returned by malformed API response is rejected.');
  {
    const t=await setup({query:'?session_package=offer-hidden-1',offers:[offer('offer-hidden-1',{visibility:'unlisted',placements:[],revision:1}),offer('offer-book-other',distribution(['book']))]});await t.page.locator('#ob-pc-linked-catalog [data-ob-pc-buy]').waitFor();await t.page.locator('#ob-pc-linked-catalog [data-ob-pc-buy]').click();
    await t.page.evaluate(()=>{history.pushState({},'',location.pathname+'?session_package=offer-book-other');});
    await t.page.evaluate(()=>loginClient());assert.equal(postCount(t.db),0);await t.context.close();
  }
  report.cases.push('Changing shared offer A to B during login invalidates A and makes no checkout request.');
  {
    const t=await setup({query:'?session_package=offer-hidden-1',offers:[offer('offer-hidden-1',{visibility:'unlisted',placements:[],revision:1}),offer('offer-book-other',distribution(['book']))]});await t.page.locator('#ob-pc-linked-catalog [data-ob-pc-buy]').waitFor();assert.equal(await t.page.locator('#ob-pc-book-catalog').isVisible(),false,'other packages are not on the dedicated page');await t.page.getByRole('button',{name:'View all session options'}).click();await assertBelowLive(t.page,'#ob-pc-book-catalog');await openOffer(t.page,'#ob-pc-book-catalog');await t.page.locator('#ob-pc-book-catalog [data-ob-pc-buy]').click();assert.equal(new URL(t.page.url()).searchParams.get('session_package'),null);await t.page.evaluate(()=>loginClient());await t.page.waitForURL('https://checkout.stripe.com/**');assert.equal(t.db.requests.find(item=>item.method==='POST').path,'/api/session-packages/offers/offer-book-other/checkout');await t.context.close();
  }
  report.cases.push('Explicitly choosing an alternative listed package updates selection and buys that exact offer.');
  {
    const t=await setup({query:'?session_package=offer-hidden-1',offers:[offer('offer-hidden-1',{visibility:'unlisted',placements:[],revision:1})]});await t.page.locator('#ob-pc-linked-catalog [data-ob-pc-buy]').waitFor();t.db.checkoutDelay=350;await t.page.locator('#ob-pc-linked-catalog [data-ob-pc-buy]').click();
    const login=t.page.evaluate(()=>loginClient());await t.page.waitForFunction(()=>document.getElementById('ob-pc-linked-catalog-status').textContent.includes('Confirm the total'));
    await t.page.evaluate(()=>history.pushState({},'',location.pathname+'?session_package=offer-changed-1'));await login;assert.equal(new URL(t.page.url()).searchParams.get('session_package'),'offer-changed-1');assert.equal(postCount(t.db),1);await t.context.close();
  }
  report.cases.push('A late checkout response after switching links cannot redirect away from the current package.');
  {
    const t=await setup({query:'?session_package=offer-hidden-1',offers:[offer('offer-hidden-1',{visibility:'unlisted',placements:[],revision:1}),offer('offer-book-other',distribution(['book']))]});
    await t.page.locator('#ob-pc-linked-catalog [data-ob-pc-buy]').waitFor();await t.page.locator('#ob-pc-linked-catalog [data-ob-pc-buy]').click();
    t.db.failNextDetail='offer-hidden-1';t.db.checkoutDelay=600;
    const firstLogin=t.page.evaluate(()=>loginClient());await t.page.waitForFunction(()=>document.getElementById('ob-pc-linked-catalog-status').textContent.includes('Your account is ready'));
    await t.page.getByRole('button',{name:'View all session options'}).click();await openOffer(t.page,'#ob-pc-book-catalog');await t.page.locator('#ob-pc-book-catalog [data-ob-pc-buy]').click();await firstLogin;
    await t.page.waitForURL('https://checkout.stripe.com/**');assert.equal(postCount(t.db),1);assert.equal(t.db.requests.find(item=>item.method==='POST').path,'/api/session-packages/offers/offer-book-other/checkout');await t.context.close();
  }
  report.cases.push('A stale unavailable lookup for offer A cannot clear the newer explicit checkout intent for B.');
  fs.writeFileSync(path.join(evidence,'placement-report.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
}finally{await browser.close();}
