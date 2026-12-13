import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium, webkit } = require(process.env.OWNLYBIZ_PLAYWRIGHT_PATH || 'playwright');
const rootDir = path.resolve(new URL('..', import.meta.url).pathname);
// The legacy host detector recognizes localhost as a platform host. A numeric
// loopback would invoke custom-domain lookup and leave this fixture loading.
const origin = 'http://localhost:8998';
const output = process.env.OWNLYBIZ_QA_ARTIFACTS || path.resolve(rootDir, '../../qa-artifacts/services-rates-tabs-20261002/full-shell');
fs.mkdirSync(output, { recursive: true });
const commerce=process.env.OWNLYBIZ_PACKAGE_COMMERCE_QA==='true';
const saveQa=process.env.OWNLYBIZ_PACKAGE_SAVE_QA==='true';
const browserEngine=process.env.OWNLYBIZ_BROWSER_ENGINE || 'chromium';
assert(['chromium','webkit'].includes(browserEngine));
const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8')
  .replaceAll('https://victorious-wisdom-production-a6b0.up.railway.app', origin)
  .replace('window.OWNLYBIZ_IS_STAGING=true;', 'window.OWNLYBIZ_IS_STAGING=true;')
  .replace('window.OWNLYBIZ_SESSION_PACKAGES_ENABLED = true;', 'window.OWNLYBIZ_SESSION_PACKAGES_ENABLED = '+commerce+';');
assert(!html.includes('https://victorious-wisdom-production-a6b0.up.railway.app'));
const user = { id: 'synthetic-expert', role: 'expert', name: 'Synthetic Expert', email: 'expert@example.test', slug: 'synthetic-expert', expert_slug: 'synthetic-expert', status: 'active', email_verified: true };
const baseProfile = { ...user, expert_id: 'synthetic-expert', title: 'Synthetic QA practice', subscription_plan: 'pro', website_published: 0, country: 'US', timezone: 'UTC', is_online: false, chat_pm: 1, voice_pm: 2, video_pm: 3, chat_enabled: true, voice_enabled: true, video_enabled: true, chat_free_min: 0, voice_free_min: 0, video_free_min: 0 };
const rgb=hex=>'rgb('+hex.slice(1).match(/../g).map(part=>parseInt(part,16)).join(', ')+')';
async function expandOffer(page,selector){const details=page.locator(selector+' .ob-pc-offer-details').first();await details.waitFor({state:'attached'});if(!await details.evaluate(el=>el.open))await details.locator(':scope > summary').click();}
const token = `header.${Buffer.from(JSON.stringify({ id: user.id, role: 'expert', exp: 4102444800 })).toString('base64url')}.signature`;
const browser = await (browserEngine==='webkit'?webkit.launch({headless:true}):chromium.launch({ headless: true, executablePath: process.env.OWNLYBIZ_BROWSER_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--disable-background-networking'] }));
const results = [];
try {
  for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) for(const dark of (commerce?[false,true]:[false])) {
    const theme=dark?'dark':'light';
    const tokens=dark?{background:'#161917',surface:'#202722',text:'#F4F6EF',accent:'#D2EE9B',action:'#D2EE9B',status:'#D2EE9B'}:{background:'#F4F6EF',surface:'#FFFEFA',text:'#142012',accent:'#416132',action:'#416132',status:'#416132'};
    const profile={...baseProfile,theme_color:tokens.action,website_content:JSON.stringify({site_mode:theme,design_tokens:tokens})};
    const context = await browser.newContext({ viewport, serviceWorkers: 'block' });
    const requests = [], blocked = [], errors = [];
    let activeUser=user;
    let draft=null;
    const terms={title:'Four focused consultations',description:'An ongoing series for your next decisions.',session_count:4,duration_minutes:45,channel:'video',price_cents:30001,currency:'usd',expires:false,cancellation_policy:'credit_returned_before_start',overtime:false};
    const offer={...terms,id:'offer-synthetic-1',expert_id:user.id,expert_slug:user.slug,status:'active',distribution:{visibility:'listed',placements:['home','services','book'],revision:1}};
    const purchase={id:'purchase-synthetic-1',expert_id:user.id,expert_slug:user.slug,offer_id:offer.id,status:'paid',terms,counts:{available:4,reserved:0,consumed:0,refund_pending:0,refunded:0,frozen:0},refunds_enabled:false};
    await context.routeWebSocket('**', socket => socket.close());
    await context.route('**/*', async route => {
      const request = route.request(), url = new URL(request.url());
      if (url.origin !== origin) { blocked.push({ method: request.method(), host: url.hostname }); return route.fulfill({ status: 204, body: '' }); }
      if (request.resourceType() === 'document') return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
      if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/data/')) {
        const local = path.resolve(rootDir, '.' + decodeURIComponent(url.pathname));
        if (local.startsWith(rootDir + '/') && fs.existsSync(local) && fs.statSync(local).isFile()) {
          const types = { '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp' };
          return route.fulfill({ contentType: types[path.extname(local)] || 'application/octet-stream', body: fs.readFileSync(local) });
        }
      }
      if (url.pathname.startsWith('/api/session-packages/')) {
        requests.push({ method: request.method(), path: url.pathname });
        if(saveQa&&request.method()==='POST'&&url.pathname==='/api/session-packages/me') {
          const value=request.postDataJSON();assert(!draft,'create only once');
          draft={...value,id:'draft-synthetic-1',expert_id:user.id,status:'draft',revision:1};
          return route.fulfill({contentType:'application/json',body:JSON.stringify({package:draft})});
        }
        if(saveQa&&request.method()==='PUT'&&url.pathname==='/api/session-packages/me/draft-synthetic-1') {
          const value=request.postDataJSON();assert.equal(value.expected_revision,draft.revision);
          draft={...draft,...value,revision:draft.revision+1};
          return route.fulfill({contentType:'application/json',body:JSON.stringify({package:draft})});
        }
        assert.equal(request.method(), 'GET', 'full-shell smoke never writes');
        let payload={ packages: draft?[draft]:[], offers:[], capabilities: { drafts_enabled: true, purchasing_enabled: commerce, publication_enabled: commerce,seller_eligible:commerce,refunds_enabled:false }, policy: {} };
        if(url.pathname.endsWith('/offers'))payload={offers:[offer],purchasing_enabled:true};
        if(url.pathname.endsWith('/purchases/me'))payload={purchases:[purchase]};
        if(url.pathname.endsWith('/sales/me'))payload={purchases:[]};
        if(url.pathname.endsWith('/refunds/me')||url.pathname.endsWith('/refunds/sales'))payload={refunds:[],refunds_enabled:false};
        return route.fulfill({ contentType: 'application/json', body: JSON.stringify(payload) });
      }
      if (!['GET', 'HEAD'].includes(request.method())) { blocked.push({ method: request.method(), path: url.pathname }); return route.fulfill({ status: 405, contentType: 'application/json', body: '{"error":"Synthetic read-only shell fixture"}' }); }
      let body = { success: true, profile, expert: profile, user, rates: profile, stats: {}, sessions: [], clients: [], bookings: [], reviews: [], messages: [], notifications: [], items: [], packages: [], entries: [], settings: { is_enabled: false }, promotions: [], connected: false, connected_account_exists: false };
      if (url.pathname === '/api/auth/me') body = { success: true, user:activeUser, profile:activeUser.role==='expert'?profile:undefined };
      if (/\/credits\/.*summary/.test(url.pathname)) body = { success: true, balance: 0, transactions: [] };
      if (/\/api\/public\/subscription-offer/.test(url.pathname)) return route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"No offer in isolated draft test"}' });
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
    });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(origin + '/login', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.OB_CLIENT_CONTEXT && typeof window.dbNav === 'function');
    assert.equal(await page.locator('#ob-sp-workspace').count(), 0, 'logged-out full shell has no draft workspace');
    // Exercise the real auth identity install and native dashboard navigation,
    // not a replacement shell. No real login endpoint or account is used.
    await page.evaluate(({ token, user }) => {
      window.OB_CLIENT_CONTEXT.install(token, user, 'login');
      history.replaceState({}, '', '/dash/synthetic-expert/pricing');
      window._myExpertSlug = 'synthetic-expert'; window._dashSlug = 'synthetic-expert';
      window.switchView(3);
      window.loadDashboard('synthetic-expert');
      window.dbNav(document.querySelector('.db-nav-item[data-ob-panel="pricing"]'), 'pricing');
    }, { token, user });
    await page.locator('#ob-pricing-tab-packages').click();
    try { await page.waitForFunction(() => document.getElementById('ob-sp-save') && !document.getElementById('ob-sp-save').disabled, { timeout: 20000 }); }
    catch (error) {
      const diagnostic = await page.evaluate(() => ({ path: location.pathname, flags: [window.OWNLYBIZ_IS_STAGING, window.OWNLYBIZ_SESSION_PACKAGE_DRAFTS_ENABLED], status: document.getElementById('ob-sp-status')?.textContent, panel: document.getElementById('db-panel-payments')?.className, identity: window.OB_CLIENT_CONTEXT && { role: window.OB_CLIENT_CONTEXT.capture().role, hasToken: !!window.OB_CLIENT_CONTEXT.token() }, body: document.body.className }));
      fs.writeFileSync(path.join(output, 'full-shell-diagnostic.json'), JSON.stringify({ diagnostic, errors, requests, blocked }, null, 2));
      throw error;
    }
    assert(requests.length > 0);
    assert.equal(await page.locator('#ob-sp-workspace').isVisible(), true);
    if(commerce){assert.equal(await page.locator('#ob-sp-refunds').isVisible(),true);assert.match(await page.locator('#ob-sp-refunds-list').innerText(),/No refund requests/);assert.equal(await page.locator('[data-ob-sp-refund-decision]').count(),0);}
    await page.locator('#ob-sp-title').fill('Four focused coaching sessions');
    await page.locator('#ob-sp-description').fill('A practical series to work through decisions and review progress.');
    await page.locator('#ob-sp-count').fill('4');
    await page.locator('#ob-sp-duration').selectOption('45');
    await page.locator('#ob-sp-price').fill('300.01');
    if(saveQa){
      await page.evaluate(()=>{window.__draftSaveEvents=[];['pointerdown','mousedown','change','blur','focus','mouseup','click','submit','invalid'].forEach(type=>document.addEventListener(type,event=>{if(event.target.closest?.('#ob-sp-workspace'))window.__draftSaveEvents.push({type,id:event.target.id,target:event.target.tagName,prevented:event.defaultPrevented});},true));});
      await page.locator('#ob-sp-save').click();
      try{await page.waitForFunction(()=>document.getElementById('ob-sp-edit-state')?.textContent==='Saved · revision 1',null,{timeout:3000});}
      catch(error){
        const diagnostic=await page.evaluate(()=>({events:window.__draftSaveEvents,active:document.activeElement?.id,status:document.getElementById('ob-sp-status')?.textContent,editState:document.getElementById('ob-sp-edit-state')?.textContent,saveDisabled:document.getElementById('ob-sp-save')?.disabled,invalid:Array.from(document.querySelectorAll('#ob-sp-form :invalid')).map(el=>({id:el.id,message:el.validationMessage,value:el.value}))}));
        fs.writeFileSync(path.join(output,'first-click-create-failure-'+browserEngine+'-'+viewport.width+'-'+theme+'.json'),JSON.stringify({diagnostic,requests,errors},null,2));throw error;
      }
      for(const [field,value] of [['title','First-click title edit'],['description','Saved from the currently focused description.'],['price','375.25']]){
        const revision=draft.revision;
        await page.locator('#ob-sp-'+field).fill(value);
        await page.locator('#ob-sp-save').scrollIntoViewIfNeeded();
        const box=await page.locator('#ob-sp-save').boundingBox();
        await page.mouse.click(box.x+box.width/2,box.y+box.height/2);
        try{await page.waitForFunction(expected=>document.getElementById('ob-sp-edit-state')?.textContent==='Saved · revision '+expected,revision+1,{timeout:3000});}
        catch(error){
          const diagnostic=await page.evaluate(()=>({active:document.activeElement?.id,status:document.getElementById('ob-sp-status')?.textContent,editState:document.getElementById('ob-sp-edit-state')?.textContent,saveDisabled:document.getElementById('ob-sp-save')?.disabled,invalid:Array.from(document.querySelectorAll('#ob-sp-form :invalid')).map(el=>({id:el.id,message:el.validationMessage,value:el.value}))}));
          fs.writeFileSync(path.join(output,'first-click-failure-'+browserEngine+'-'+viewport.width+'-'+theme+'.json'),JSON.stringify({field,diagnostic,requests,errors},null,2));throw error;
        }
        assert.equal(requests.filter(r=>r.method==='PUT').length,revision,'one pointer click sends exactly one draft update');
      }
      assert.equal(draft.price_cents,37525);
      // Keep the native unsaved-navigation checks below meaningful after saving.
      await page.locator('#ob-sp-title').fill('Four focused coaching sessions');
      results.push({browserEngine,viewport,theme,firstClickSave:true,draftRevision:draft.revision});
    }
    const image = path.join(output, 'full-native-shell-' + viewport.width + '-'+theme+'.png');
    await page.locator('#ob-sp-workspace').screenshot({ path: image });
    const overflow = await page.evaluate(() => { const el = document.getElementById('ob-sp-workspace'); return el.scrollWidth - el.clientWidth; });
    assert(overflow <= 1, 'native module has no horizontal overflow: ' + overflow);
    page.once('dialog', dialog => dialog.dismiss());
    await page.evaluate(() => window.dbNav(document.querySelector('.db-nav-item[data-ob-panel="payments"]'), 'payments'));
    assert.equal(await page.locator('#db-panel-payments').evaluate(el => el.classList.contains('show-pricing')), true, 'actual dbNav keeps the shared pricing panel when leave is cancelled');
    assert.equal(await page.locator('#ob-sp-title').inputValue(), 'Four focused coaching sessions');
    page.once('dialog', dialog => dialog.accept());
    await page.evaluate(() => window.dbNav(document.querySelector('.db-nav-item[data-ob-panel="payments"]'), 'payments'));
    assert.equal(await page.locator('#ob-sp-workspace').count(), 0, 'Payments & Payouts has no draft editor');
    if(commerce){
      activeUser={id:'synthetic-client',role:'client',name:'Synthetic Client',email:'client@example.test'};
      const clientToken='header.'+Buffer.from(JSON.stringify({...activeUser,exp:4102444800})).toString('base64url')+'.signature';
      await page.evaluate(({user,token,profile})=>{
        window.OB_CLIENT_CONTEXT.install(token,user,'login');history.replaceState({},'','/synthetic-expert/services');
        window._currentExpert=profile;window._currentExpertId=profile.id;window._currentExpertSlug=profile.slug;
        window.switchView(4);window.obApplyPublicExpertPayload({...profile,website_published:1},profile.slug,{expert:{...profile,website_published:1}});window.showExpertPage('services');
      },{user:activeUser,token:clientToken,profile});
      await page.waitForSelector('#ob-pc-catalog:not([hidden])');
      await expandOffer(page,'#ob-pc-catalog');
      await page.locator('#ob-pc-catalog [data-ob-pc-buy]').waitFor({state:'visible'});
      assert(await page.locator('#ob-pc-catalog [data-ob-pc-buy]').isVisible());
      const catalogShot=path.join(output,'full-native-services-'+viewport.width+'-'+theme+'.png');await page.locator('#ob-pc-catalog').screenshot({path:catalogShot});
      await page.evaluate(()=>window.showExpertPage('home'));await expandOffer(page,'#ob-pc-home-catalog');await page.locator('#ob-pc-home-catalog [data-ob-pc-buy]').waitFor({state:'visible'});
      const homeShot=path.join(output,'full-native-package-landing-'+viewport.width+'-'+theme+'.png');await page.locator('#ob-pc-home-catalog').screenshot({path:homeShot});
      await page.evaluate(()=>window.showExpertPage('book'));
      await page.evaluate(()=>{if(typeof window.obRefreshBookSelectorCards==='function')window.obRefreshBookSelectorCards();});
      try { await page.waitForSelector('#ep-book.ob-book-od-ready #ob-book-later-selector-row',{state:'visible',timeout:10000}); }
      catch(error){
        const diagnostic=await page.evaluate(()=>({bookSelector:typeof window.obRefreshBookSelectorCards,customDomainPending:window._customDomainPending,rootCount:document.querySelectorAll('#view-4 #ep-book').length,expert:window._currentExpert,bookClass:document.getElementById('ep-book')?.className,gridCount:document.querySelectorAll('#stype-grid').length,styleCount:document.querySelectorAll('#ob-expert-booking-selector-20260608-css').length,scriptType:document.getElementById('ob-expert-booking-selector-20260608-js')?.type,scriptParent:document.getElementById('ob-expert-booking-selector-20260608-js')?.parentElement.tagName}));
        fs.writeFileSync(path.join(output,'book-selector-diagnostic.json'),JSON.stringify({diagnostic,errors,requests,blocked},null,2));throw error;
      }
      await page.locator('#ob-pc-book-catalog .ob-pc-offer-summary').waitFor({state:'visible'});
      assert.equal(await page.locator('#ob-pc-book-catalog').evaluate(el=>!!(document.getElementById('booking-main-layout').compareDocumentPosition(el)&Node.DOCUMENT_POSITION_FOLLOWING)),true,'package choices appear below every ordinary booking option');
      assert(await page.locator('#ob-pc-book-catalog h2').evaluate(el=>parseFloat(getComputedStyle(el).fontSize)<=24),'full website heading styles do not make package title oversized');
      assert(await page.locator('#ob-pc-book-catalog').evaluate(el=>el.scrollWidth-el.clientWidth<=1),'native Book package section has no horizontal overflow');
      const bookShot=path.join(output,'full-native-package-book-'+viewport.width+'-'+theme+'.png');await page.locator('#ep-book').screenshot({path:bookShot});
      await expandOffer(page,'#ob-pc-book-catalog');
      const packageColors=await page.locator('#ob-pc-book-catalog .ob-pc-offer').evaluate(el=>({card:getComputedStyle(el).backgroundColor,text:getComputedStyle(el.querySelector('.ob-pc-offer-title')).color,action:getComputedStyle(el.querySelector('[data-ob-pc-buy]')).backgroundColor,actionText:getComputedStyle(el.querySelector('[data-ob-pc-buy]')).color}));
      assert.deepEqual(packageColors,{card:rgb(tokens.surface),text:rgb(tokens.text),action:rgb(tokens.action),actionText:dark?'rgb(11, 9, 8)':'rgb(255, 253, 248)'},'actual website shell preserves expert palette and action-label contrast');
      const expandedShot=path.join(output,'full-native-package-book-expanded-'+viewport.width+'-'+theme+'.png');await page.locator('#ob-pc-book-catalog').screenshot({path:expandedShot});
      await page.evaluate(()=>{window.showExpertPage('account');window.switchClientTab('packages');});await page.waitForSelector('.ob-pc-purchase');
      assert(await page.locator('#client-packages-tab').isVisible());assert(await page.locator('.ob-pc-purchase').isVisible());assert.match(await page.locator('.ob-pc-purchase').innerText(),/Available\s+4/);
      const accountShot=path.join(output,'full-native-packages-account-'+viewport.width+'-'+theme+'.png');await page.locator('#client-packages-list').screenshot({path:accountShot});
      const packageSession={id:'session-synthetic-1',credit_mode:'session_package',status:'active',channel:'video',session_package_purchase_id:purchase.id,session_package_unit_id:'unit-synthetic-1',session_package_duration_minutes:45,started_at:Math.floor(Date.now()/1000)-60,session_package_deadline:Math.floor(Date.now()/1000)+2640};
      const display=await page.evaluate(session=>{window._obClientSessionSnapshot=session;window._obActiveSessId=session.id;window._clientTimerFn(session.started_at);return {rate:document.getElementById('a4-session-rate').textContent,cost:document.getElementById('paid-cost-val').textContent,timer:document.getElementById('paid-timer').textContent,expert:window.obRenderPackageExpertSession(session)};},packageSession);
      assert.match(display.rate,/Remaining.*no additional payment/);assert.equal(display.cost,'Covered by package');assert.match(display.timer,/43:5\d|44:00/);assert.equal(display.expert,true);
      const transition=await page.evaluate(session=>{
        window._obSelectedPaymentMode='session_package';window.obCreditRememberSessionMode(session);document.getElementById('receipt-total').textContent='$99.00';
        var ended={...session,status:'ended',total_charged:0,card_charged:0,credit_applied:0,payment_status:'paid',duration_secs:60,ended_at:Math.floor(Date.now()/1000)};
        window.obCreditEnhanceReceipt(ended);var enhancedTotal=document.getElementById('receipt-total').textContent;
        window.obApplyAuthoritativeClientEnded({session:ended,session_id:session.id});
        var terminalMode=window._obActiveSessionCreditMode,selectedMode=window._obSelectedPaymentMode;
        window._obSelectedPaymentMode='minute';var minute=window.obCreditCurrentSessionRequestMode();window._obSelectedPaymentMode='prepaid';var prepaid=window.obCreditCurrentSessionRequestMode();
        return {enhancedTotal,terminalMode,selectedMode,minute,prepaid,receiptTotal:document.getElementById('receipt-total').textContent};
      },packageSession);
      assert.equal(transition.enhancedTotal,'$0.00');assert.equal(transition.terminalMode,'minute');assert.equal(transition.selectedMode,'minute');assert.equal(transition.minute,'minute');assert.equal(transition.prepaid,'prepaid');assert.equal(transition.receiptTotal,'$0.00');
      results.push({viewport,theme,commerce:true,catalogScreenshot:catalogShot,landingScreenshot:homeShot,bookScreenshot:bookShot,expandedScreenshot:expandedShot,packageColors,accountScreenshot:accountShot,nativePackageTimer:display,packageReceiptToOrdinarySession:transition});
    }
    assert.deepEqual(errors, [], 'full dashboard shell has no page errors');
    results.push({ viewport, theme, passed: true, requests, blocked, shellPageErrors: errors, screenshot: image, moduleOverflow: overflow });
    await context.close();
  }
  fs.writeFileSync(path.join(output, commerce?'full-native-commerce-shell-results.json':'full-native-shell-results.json'), JSON.stringify({ passed: true, safety: 'Full index and local assets; all external requests blocked and all API requests synthetic. No real account or provider writes.', results }, null, 2));
  console.log(JSON.stringify({ passed: true, results }, null, 2));
} finally { await browser.close(); }
