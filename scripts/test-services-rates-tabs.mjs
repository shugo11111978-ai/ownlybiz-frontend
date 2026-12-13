import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.OWNLYBIZ_PLAYWRIGHT_PATH||'playwright');
const rootDir=path.resolve(new URL('..',import.meta.url).pathname);
const origin='http://localhost:8998';
const output=process.env.OWNLYBIZ_QA_ARTIFACTS||path.resolve(rootDir,'../../qa-artifacts/services-rates-tabs-20261002/ui');
fs.mkdirSync(output,{recursive:true});
const source=fs.readFileSync(path.join(rootDir,'index.html'),'utf8').replaceAll('https://victorious-wisdom-production-a6b0.up.railway.app',origin).replace('window.OWNLYBIZ_IS_STAGING=true;','window.OWNLYBIZ_IS_STAGING=true;');
const expert={id:'synthetic-tabs-expert',role:'expert',name:'Synthetic Expert',email:'expert@example.test',slug:'synthetic-expert',expert_slug:'synthetic-expert',status:'active',email_verified:true,subscription_plan:'pro'};
const profile={...expert,expert_id:expert.id,title:'Synthetic QA practice',website_published:0,country:'US',timezone:'UTC',is_online:false,chat_pm:1,voice_pm:2,video_pm:3,chat_enabled:true,voice_enabled:true,video_enabled:true,chat_free_min:0,voice_free_min:0,video_free_min:0};
const token=user=>'header.'+Buffer.from(JSON.stringify({...user,exp:4102444800})).toString('base64url')+'.signature';
const tabs=[['rates','Per-minute rates'],['packages','Session packages'],['prepaid','Prepaid credit']];
const widths=process.env.OWNLYBIZ_QA_WIDTH?[Number(process.env.OWNLYBIZ_QA_WIDTH)]:[1440,390];
const themes=process.env.OWNLYBIZ_QA_THEME?[process.env.OWNLYBIZ_QA_THEME]:['light','dark'];
assert(widths.every(value=>[1440,390].includes(value)));assert(themes.every(value=>['light','dark'].includes(value)));
const report={safety:'All requests intercepted; synthetic expert data only; no real account or provider writes.',cases:[],screenshots:[]};
const browser=await chromium.launch({headless:true,executablePath:process.env.OWNLYBIZ_BROWSER_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',args:['--disable-background-networking']});
async function assertTab(page,key){
  assert.equal(await page.locator('#ob-services-rates-tabs').getAttribute('role'),'tablist');
  for(const [tab,label] of tabs){
    const button=page.locator('#ob-pricing-tab-'+tab),panel=page.locator('#ob-pricing-panel-'+tab);
    assert.equal(await button.getAttribute('role'),'tab');assert.equal(await button.innerText(),label);
    assert.equal(await button.getAttribute('aria-selected'),String(tab===key));assert.equal(await button.getAttribute('tabindex'),tab===key?'0':'-1');
    assert.equal(await button.getAttribute('aria-controls'),'ob-pricing-panel-'+tab);assert.equal(await panel.getAttribute('role'),'tabpanel');
    assert.equal(await panel.getAttribute('aria-labelledby'),'ob-pricing-tab-'+tab);assert.equal(await panel.isVisible(),tab===key,'only selected tabpanel is visible');
  }
  assert.equal(await page.locator('#pay-save-btn').isVisible(),key==='rates','rate save is only shown in its own tab');
  if(key==='rates')assert.equal(await page.locator('#pay-save-btn').innerText(),'Save rates');
}
async function captureContext(page,file,pricing=true){
  await page.evaluate(()=>{let node=document.getElementById('db-panel-payments');while(node){node.scrollTop=0;node=node.parentElement;}window.scrollTo(0,0);});
  if(pricing){const layout=await page.evaluate(()=>({tabs:document.getElementById('ob-services-rates-tabs').getBoundingClientRect().top,header:document.querySelector('#view-3 .db-topbar').getBoundingClientRect().bottom}));assert(layout.tabs>=layout.header-1,'entire tab labels sit below the fixed dashboard header');}
  await page.screenshot({path:file,fullPage:false});report.screenshots.push(file);
}
try{
  for(const width of widths)for(const theme of themes){
    const context=await browser.newContext({viewport:{width,height:1000},serviceWorkers:'block'});
    await context.addInitScript(value=>localStorage.setItem('ob_ui_theme',value),theme);
    await context.addInitScript(()=>{window.__OB_TEST_HOOKS__={};});
    const requests=[],errors=[],blocked=[];let draft=null;let activeUser=expert;let holdPackageSave=false,releasePackageSave=null,notifyPackageSaveStarted=null;
    let rates={...profile};let creditSettings={is_enabled:false,amounts:[10,20],no_expiration_ack:false};
    await context.routeWebSocket('**',socket=>socket.close());
    await context.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url());
      const json=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
      if(url.origin!==origin){blocked.push(url.hostname);return route.fulfill({status:204,body:''});}
      if(request.resourceType()==='document')return route.fulfill({contentType:'text/html',body:source});
      if(url.pathname.startsWith('/assets/')||url.pathname.startsWith('/data/')){
        const local=path.resolve(rootDir,'.'+decodeURIComponent(url.pathname));
        if(local.startsWith(rootDir+'/')&&fs.existsSync(local)&&fs.statSync(local).isFile())return route.fulfill({contentType:({'.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png'})[path.extname(local)]||'application/octet-stream',body:fs.readFileSync(local)});
      }
      const payload=request.postDataJSON();requests.push({method:request.method(),path:url.pathname,payload});
      if(url.pathname.startsWith('/api/session-packages/')){
        if(request.method()==='POST'&&url.pathname.endsWith('/me')){if(holdPackageSave)await new Promise(resolve=>{releasePackageSave=resolve;notifyPackageSaveStarted?.();});const {request_id,...fields}=payload;draft={...fields,id:'synthetic-draft-1',status:'draft',revision:1,created_at:1790899200,updated_at:1790899200};return json({package:draft,existing:false},201);}
        assert.equal(request.method(),'GET','package API only saves through explicit Save draft');
        if(url.pathname.endsWith('/sales/me'))return json({purchases:[]});
        if(url.pathname.endsWith('/refunds/sales'))return json({refunds:[],refunds_enabled:false});
        return json({packages:draft?[draft]:[],offers:[],capabilities:{drafts_enabled:true,purchasing_enabled:true,publication_enabled:true,seller_eligible:true,refunds_enabled:false},policy:{currency:'usd',title:{min:2,max:120},description:{max:2000},session_count:{min:1,max:20},duration_minutes:{min:15,max:120,step:15},channels:['chat','voice','video'],price_cents:{min:50,max:1000000}}});
      }
      if(url.pathname==='/api/credits/experts/me/settings'){
        if(request.method()==='PUT')creditSettings={...payload};else assert.equal(request.method(),'GET');
        return json({settings:creditSettings,promotions:[]});
      }
      if(url.pathname==='/api/experts/rates'){
        if(request.method()==='POST')rates={...rates,...payload};else assert.equal(request.method(),'GET');
        return json({success:true,rates});
      }
      if(url.pathname==='/api/auth/me')return json({success:true,user:activeUser,profile});
      if(url.pathname==='/api/billing/me')return json({subscription_plan:'pro',current_plan:'pro'});
      if(/\/api\/public\/subscription-offer/.test(url.pathname))return json({error:'No billing offer in isolated test'},503);
      if(!['GET','HEAD'].includes(request.method()))return json({error:'No real mutation in this isolated test'},405);
      return json({success:true,profile,expert:profile,user:activeUser,rates,stats:{},sessions:[],clients:[],bookings:[],reviews:[],messages:[],notifications:[],items:[],packages:[],entries:[],settings:{is_enabled:false},promotions:[],connected:false,connected_account_exists:false});
    });
    const writes=()=>requests.filter(item=>!['GET','HEAD'].includes(item.method)&&item.path!=='/api/analytics/pageview');
    const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
    await page.goto(origin+'/login',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.OB_CLIENT_CONTEXT&&window.OBServicesRatesTabs&&typeof window.dbNav==='function');
    await page.evaluate(({user,token})=>{window.OB_CLIENT_CONTEXT.install(token,user,'login');history.replaceState({},'','/dash/synthetic-expert/pricing');window._myExpertSlug='synthetic-expert';window._dashSlug='synthetic-expert';window.switchView(3);window.loadDashboard('synthetic-expert');window.dbNav(document.querySelector('.db-nav-item[data-ob-panel="pricing"]'),'pricing');},{user:expert,token:token(expert)});
    await page.locator('#ob-services-rates-tabs').waitFor({state:'visible'});
    await page.waitForFunction(()=>document.getElementById('ob-sp-save')&&!document.getElementById('ob-sp-save').disabled&&document.getElementById('ob-credit-enabled'));
    await assertTab(page,'rates');
    assert.equal(await page.locator('body').evaluate(el=>el.classList.contains('ob-ui-'+(localStorage.getItem('ob_ui_theme')))),true,'real dashboard theme is applied');
    assert.equal(await page.locator('#ob-sp-workspace').evaluate(el=>el.parentElement.id),'ob-pricing-panel-packages');
    assert.equal(await page.locator('#ob-credit-expert-panel').evaluate(el=>el.parentElement.id),'ob-pricing-panel-prepaid');
    const pricingPath='/dash/synthetic-expert/pricing';
    await page.evaluate(path=>{history.replaceState({},'',path+'?pricing_tab=packages');window.dispatchEvent(new Event('popstate'));},pricingPath);await assertTab(page,'packages');
    await page.locator('#ob-pricing-tab-rates').click();await page.evaluate(()=>window.dispatchEvent(new Event('popstate')));await assertTab(page,'rates');
    await page.evaluate(path=>{history.replaceState({},'',path+'?pricing_tab=prepaid');window.dispatchEvent(new Event('popstate'));},pricingPath);await assertTab(page,'prepaid');
    await page.evaluate(path=>{history.replaceState({},'',path+'?pricing_tab=arbitrary');window.dispatchEvent(new Event('popstate'));},pricingPath);await assertTab(page,'prepaid');
    await page.evaluate(()=>{history.replaceState({},'','/dash/synthetic-expert/payments?pricing_tab=packages');window.dispatchEvent(new Event('popstate'));});
    await page.waitForFunction(()=>document.getElementById('db-panel-payments').classList.contains('show-payment'));
    assert.equal(await page.locator('#ob-pricing-tab-prepaid').getAttribute('aria-selected'),'true','query outside pricing does not select a pricing tab');
    await page.evaluate(path=>{history.replaceState({},'',path);window.dispatchEvent(new Event('popstate'));},pricingPath);
    await page.locator('#ob-services-rates-tabs').waitFor({state:'visible'});
    const actionResults=await page.evaluate(()=>{
      const actions=window.__OB_TEST_HOOKS__.expertPhase1Ux;
      const untrusted={id:'open-session-packages',pricingTab:'prepaid',href:'https://untrusted.example/'};
      return {validated:actions.validatedAssistantAction(untrusted),opened:actions.openAssistantAction(untrusted),unknown:actions.openAssistantAction('model-invented-action')};
    });
    assert.equal(actionResults.validated.pricingTab,'packages');assert.equal(actionResults.opened,true);assert.equal(actionResults.unknown,false);await assertTab(page,'packages');
    assert.equal(await page.evaluate(()=>window.__OB_TEST_HOOKS__.expertPhase1Ux.openAssistantAction('open-prepaid-credit')),true);await assertTab(page,'prepaid');
    assert.equal(await page.evaluate(()=>window.__OB_TEST_HOOKS__.expertPhase1Ux.openAssistantAction('open-pricing')),true);await assertTab(page,'rates');
    await page.waitForFunction(()=>!document.getElementById('ob-sp-save').disabled);
    const startUrl=page.url(),startWrites=writes().length;
    await page.locator('#rate-chat').fill('7.25');
    const rateRef=await page.locator('#rate-chat').elementHandle();
    await page.locator('#ob-pricing-tab-packages').click();await assertTab(page,'packages');
    await page.locator('#ob-sp-title').fill('Repeat-session support');await page.locator('#ob-sp-description').fill('A calm series of useful conversations.');await page.locator('#ob-sp-count').fill('4');await page.locator('#ob-sp-duration').selectOption('45');await page.locator('#ob-sp-price').fill('225.00');
    const draftRef=await page.locator('#ob-sp-title').elementHandle();
    await page.locator('#ob-pricing-tab-prepaid').click();await assertTab(page,'prepaid');
    await page.locator('#ob-credit-enabled').check();await page.locator('#ob-credit-ack').check();await page.locator('#ob-credit-amount-drill > summary').click();await page.locator('#ob-credit-amounts [data-amount="50"]').click();
    const prepaidRef=await page.locator('#ob-credit-enabled').elementHandle();
    await page.locator('#ob-pricing-tab-prepaid').focus();await page.keyboard.press('ArrowRight');await assertTab(page,'rates');assert.equal(await page.locator('#rate-chat').inputValue(),'7.25');
    await page.keyboard.press('End');await assertTab(page,'prepaid');assert(await page.locator('#ob-credit-enabled').isChecked());assert(await page.locator('#ob-credit-ack').isChecked());assert.match(await page.locator('#ob-credit-amount-summary').innerText(),/50/);
    await page.keyboard.press('Home');await assertTab(page,'rates');await page.keyboard.press('ArrowLeft');await assertTab(page,'prepaid');await page.keyboard.press('ArrowLeft');await assertTab(page,'packages');
    assert.equal(await page.locator('#ob-sp-title').inputValue(),'Repeat-session support');
    assert.equal(await rateRef.evaluate(el=>el===document.getElementById('rate-chat')),true);assert.equal(await draftRef.evaluate(el=>el===document.getElementById('ob-sp-title')),true);assert.equal(await prepaidRef.evaluate(el=>el===document.getElementById('ob-credit-enabled')),true,'tab changes preserve existing form nodes');
    assert.equal(page.url(),startUrl,'subtab changes do not alter browser route');assert.equal(writes().length,startWrites,'tab changes never save data');
    for(const [key] of tabs){
      await page.locator('#ob-pricing-tab-'+key).click();await assertTab(page,key);
      assert(await page.locator('#ob-pricing-panel-'+key).evaluate(el=>el.scrollWidth-el.clientWidth<=1),'selected panel has no horizontal overflow');
      assert(await page.locator('#ob-services-rates-tabs').evaluate(el=>el.scrollWidth-el.clientWidth<=1),'tabs fit mobile viewport');
      const screenshot=path.join(output,key+'-'+width+'-'+theme+'.png');await captureContext(page,screenshot);
    }
    await page.locator('#ob-pricing-tab-rates').click();await page.locator('#pay-save-btn').click();
    await page.waitForFunction(()=>!document.getElementById('pay-save-btn').disabled&&document.getElementById('pay-save-btn').textContent==='Save rates');
    assert.equal(writes().at(-1).path,'/api/experts/rates');assert.equal(writes().at(-1).payload.chat_pm,7.25,'rate save retains original API contract');
    await page.locator('#ob-pricing-tab-packages').click();holdPackageSave=true;
    const packageSaveStarted=new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('Explicit package save request did not arrive.')),10000);notifyPackageSaveStarted=()=>{clearTimeout(timer);resolve();};});
    await page.locator('#ob-sp-save').click();await packageSaveStarted;await page.waitForFunction(()=>document.getElementById('ob-sp-save').disabled);
    await page.locator('#ob-pricing-tab-rates').click();await assertTab(page,'rates');
    await page.evaluate(()=>window.dbNav(document.querySelector('.db-nav-item[data-ob-panel="payments"]'),'payments'));
    if(!await page.locator('#ob-pricing-panel-packages').isVisible()){
      const state=await page.evaluate(()=>({path:location.pathname,activeView:document.querySelector('.view-panel.active')?.id,panelClass:document.getElementById('db-panel-payments').className,selected:document.getElementById('db-panel-payments').dataset.obPricingTab,packagesHidden:document.getElementById('ob-pricing-panel-packages').hidden,status:document.getElementById('ob-sp-status')?.textContent}));
      fs.writeFileSync(path.join(output,'pending-save-leave-failure.json'),JSON.stringify({width,theme,state,hasHeldRequest:!!releasePackageSave,writes:writes(),errors},null,2));
    }
    await assertTab(page,'packages');assert.equal(await page.locator('#db-panel-payments').evaluate(el=>el.classList.contains('show-pricing')),true,'cannot abandon pending package save');assert.match(await page.locator('#ob-sp-status').innerText(),/Wait for this request to finish/,'blocked leave reveals package status');
    assert.equal(typeof releasePackageSave,'function');holdPackageSave=false;releasePackageSave();await page.locator('#ob-sp-status').filter({hasText:'Draft saved.'}).waitFor();assert.equal(writes().at(-1).path,'/api/session-packages/me');
    await page.locator('#ob-pricing-tab-prepaid').click();await page.getByRole('button',{name:'Save prepaid credit',exact:true}).click();await page.locator('#ob-credit-settings-status').filter({hasText:'Saved.'}).waitFor();assert.equal(writes().at(-1).path,'/api/credits/experts/me/settings');assert.equal(creditSettings.is_enabled,true);assert(creditSettings.amounts.includes(50));
    await page.evaluate(()=>window.dbNav(document.querySelector('.db-nav-item[data-ob-panel="payments"]'),'payments'));
    assert.equal(await page.locator('#ob-services-rates-tabs').isVisible(),false);for(const [key] of tabs)assert.equal(await page.locator('#ob-pricing-panel-'+key).isVisible(),false,'pricing panel hidden on Payments');assert(await page.locator('#ob-expert-stripe-processor').isVisible());assert.equal(await page.locator('#pay-save-btn').isVisible(),false,'Payments has no unrelated save rates action');
    const paymentsShot=path.join(output,'payments-unchanged-'+width+'-'+theme+'.png');await captureContext(page,paymentsShot,false);
    await page.evaluate(()=>window.dbNav(document.querySelector('.db-nav-item[data-ob-panel="pricing"]'),'pricing'));await assertTab(page,'prepaid');
    activeUser={...expert,id:'synthetic-second-expert',slug:'second-expert',expert_slug:'second-expert'};
    await page.evaluate(({user,token})=>window.OB_CLIENT_CONTEXT.install(token,user,'login'),{user:activeUser,token:token(activeUser)});await assertTab(page,'rates');
    assert.deepEqual(errors,[],'native shell has no page errors');
    report.cases.push({width,theme,passed:true,checks:['default rates','safe pricing query restoration','closed Personal Assistant pricing destinations','one visible accessible tabpanel','native keyboard navigation','draft/rate/prepaid node and value preservation','no tab-triggered writes','separate save endpoints','pending hidden package save blocks leave and reveals status','unchanged Payments','remembered same-user selection','identity reset','no overflow'],explicitWrites:writes(),blockedHosts:[...new Set(blocked)]});
    await context.close();
  }
  fs.writeFileSync(path.join(output,'services-rates-tabs-report.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:true,cases:report.cases.map(({explicitWrites,...summary})=>summary),screenshots:report.screenshots},null,2));
}finally{await browser.close();}
