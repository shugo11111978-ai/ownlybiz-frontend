import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.OWNLYBIZ_PLAYWRIGHT_PATH||'playwright');
const source=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const asset=fs.readFileSync(new URL('../assets/expert-payment-upgrade.js',import.meta.url),'utf8');
const css=fs.readFileSync(new URL('../assets/expert-payment-upgrade.css',import.meta.url),'utf8');
const sha='a'.repeat(64),terms={version:'ownly-us-direct-fees-v1-r12',catalog_revision:12,basis_points:160,fixed_cents:0,currency:'usd',processing_included:false,rounding:'nearest_cent_half_up'};
const upgrade={id:'upgrade-fixture',revision:3,state:'invited',business_country:'US',previous_account_id:'acct_previous',pending_account_id:null,can_set_contact_email:true,creation_contact_email:null,terms,terms_digest:sha,acceptance_source:'admin_attested_expert_approval',accepted_at:1791200000,accepted_by_admin_id:'admin-fixture',readiness:null,created_at:1791200000,activated_at:null};
const model={version:'expert-payment-upgrade.v1',mode:'live',expert_id:'expert-fixture',eligible:true,upgrade,offer:{business_country:'US',terms,terms_digest:sha,catalog_revision:12},blockers:[],can_onboard:true,can_approve:false};
const clone=value=>JSON.parse(JSON.stringify(value));
const ready=()=>({...clone(model),upgrade:{...clone(upgrade),state:'ready',pending_account_id:'acct_pending',can_set_contact_email:false,creation_contact_email:'stripe@example.invalid',readiness:{ready:true,merchant_card_payments_status:'active',bank_payouts_status:'active',checked_at:1791200001}},can_approve:true,can_onboard:false});
const checks=[],errors=[],contexts=[];
assert.match(source,/window\.loadPaymentPanel = async function loadPaymentPanel\(\) \{\s*if\(window\.OB_PAYMENT_UPGRADE\) window\.OB_PAYMENT_UPGRADE\.loadExpert\(\);/);
assert.match(source,/OB_PAYMENT_UPGRADE\.mountAdmin\(\{[\s\S]*?token:detail\.owner\.token,signal:detail\.owner\.signal[\s\S]*?adminExpertDetailCurrent\(detail,content\)/);
assert.equal((source.match(/id="ob-expert-payment-upgrade"/g)||[]).length,1);
assert.equal((source.match(/id="ob-admin-payment-upgrade"/g)||[]).length,1);
assert.match(source,/id="ob-expert-stripe-processor"[\s\S]*?onclick="obOpenExpertStripeAction\(event\)"/);
assert.doesNotMatch(asset,/Luna|luna|window\.dbNav\s*=|root\.dbNav\s*=|setInterval|\.stripe_account_id\s*=/);
new vm.Script(asset);
const browser=await chromium.launch({executablePath: process.env.OWNLYBIZ_CHROME_PATH || undefined,headless:true});
async function fixture(role,data,{actualExpert=false,staging=false,api='https://ownlybiz-backend-production.up.railway.app',width=1280}={}){
  const context=await browser.newContext({viewport:{width,height:900}});contexts.push(context);
  await context.route('**/*',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html><head></head><body></body></html>'}));
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  await page.goto('https://ownlybiz.com/dash/fixture/payments?payment_upgrade_return=1');
  await page.setContent('<style>body{font:15px Arial;padding:22px;color:#392a21;background:#fffaf4}.pay-section,.admin-card{padding:22px;border:1px solid #cabeb4;border-radius:12px;margin:15px 0}button{padding:10px 15px}'+css+'</style><section id="db-panel-payments" class="active show-payment"><div id="ob-expert-stripe-processor"><button id="existing-stripe">Manage current Stripe account</button></div><div id="payment-history">Existing payment history</div><section id="ob-expert-payment-upgrade" class="pay-section" hidden></section></section><section id="admin-host" class="admin-card" hidden></section>');
  await page.evaluate(({data,role,staging,api,actualExpert})=>{
    window.OWNLYBIZ_IS_STAGING=staging;window.OWNLYBIZ_API_URL=api;window.__OB_TEST_HOOKS__={};
    window.__qa={data,role,requests:[],current:true,verifyCalls:0,navigations:[],fail:'',holdVerify:false,actualExpert};
    const q=window.__qa;q.copy=x=>JSON.parse(JSON.stringify(x));
    q.owner={role,token:'fixture-token',principal:JSON.stringify(['expert-fixture',role,'']),signal:new AbortController().signal};
    q.isCurrent=()=>q.current;
    q.request=async(path,opts={})=>{q.requests.push({path,method:opts.method||'GET',body:opts.body});if(q.fail)throw new Error(q.fail);return q.copy(opts.method==='POST'?(q.postResult||q.data):q.data);};
    q.verify=async()=>{q.verifyCalls++;if(q.holdVerify)await new Promise(r=>q.releaseVerify=r);return 'fixture-stepup';};
    window.OB_CLIENT_CONTEXT={capture:()=>q.owner,isCurrent:owner=>q.current&&owner===q.owner,register:(name,adapter)=>q.adapter=adapter};
    window.fetch=async(url,opts={})=>{const result=await q.request(new URL(url).pathname.replace(/^\/api/,''),{method:opts.method,body:opts.body?JSON.parse(opts.body):undefined});return {ok:true,json:async()=>result};};
    if(!actualExpert)document.getElementById('db-panel-payments').classList.remove('active');
  },{data,role,staging,api,actualExpert});
  await page.addScriptTag({content:asset});
  if(!actualExpert)await page.evaluate(role=>{const q=__qa;q.controller=__OB_TEST_HOOKS__.paymentUpgrade.mount({container:document.getElementById(role==='admin'?'admin-host':'ob-expert-payment-upgrade'),role,expertId:'expert-fixture',request:q.request,isCurrent:q.isCurrent,verify:q.verify,navigate:url=>q.navigations.push(url)});},role);
  await page.waitForTimeout(20);return page;
}
const item=(page,key)=>page.locator('[data-upgrade="'+key+'"]');
const writes=page=>page.evaluate(()=>__qa.requests.filter(row=>row.method==='POST'));
async function screenshot(page,name){
  if(!process.env.OWNLYBIZ_UPGRADE_QA_DIR)return;
  fs.mkdirSync(process.env.OWNLYBIZ_UPGRADE_QA_DIR,{recursive:true});
  await page.addStyleTag({content:[...source.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map(match=>match[1]).join('\n')});
  await page.evaluate(()=>document.body.classList.add('ownly-ready','ob-ui-light'));
  await page.screenshot({path:path.join(process.env.OWNLYBIZ_UPGRADE_QA_DIR,name+'.png'),fullPage:true,animations:'disabled'});
}
try{
  let page=await fixture('expert',{...clone(model),upgrade:null,eligible:false,can_onboard:false},{actualExpert:true});
  assert.equal(await page.locator('#ob-expert-payment-upgrade').isHidden(),true);assert.equal((await writes(page)).length,0);assert.equal(await page.locator('#existing-stripe').isVisible(),true);
  checks.push('No invitation: no upgrade action; existing Stripe and payment history remain; redirect query triggers no write');

  page=await fixture('expert',clone(model),{actualExpert:true});
  assert.equal(await item(page,'onboarding').isVisible(),true);assert.match(await page.locator('#ob-expert-payment-upgrade').innerText(),/Current payment setup stays active until final approval/);
  assert.match(await page.locator('#ob-expert-payment-upgrade').innerText(),/1\.6%[\s\S]*Stripe processing costs are charged separately[\s\S]*not your final net proceeds/);
  assert.equal(await item(page,'refresh').isDisabled(),true);assert.equal(await item(page,'approve').count(),0);
  await page.evaluate(()=>{__qa.current=false;__qa.adapter.teardown();});assert.equal(await page.locator('#ob-expert-payment-upgrade').isHidden(),true);
  checks.push('Actual expert owner lifecycle loads invited card, shows truthful fee terms and scrubs on identity change');

  page=await fixture('expert',clone(model));
  const onboarding={...clone(model),upgrade:{...clone(upgrade),revision:4,state:'onboarding',pending_account_id:'acct_pending',can_set_contact_email:false,creation_contact_email:'stripe@example.invalid'}};
  await page.evaluate(result=>__qa.postResult=result,{url:'https://connect.stripe.com/setup/fixture',status:onboarding});
  if(await item(page,'stripe-contact-email').count())await item(page,'stripe-contact-email').fill('stripe@example.invalid');await item(page,'onboarding').click();await page.waitForFunction(()=>__qa.navigations.length===1);
  let rows=await writes(page);assert.equal(rows.length,1);assert.equal(rows[0].path,'/experts/payment-upgrade/onboarding');assert.deepEqual(rows[0].body,{upgrade_id:upgrade.id,expected_revision:3,return_url:'https://ownlybiz.com/dash/fixture/payments',stripe_contact_email:'stripe@example.invalid'});
  assert.equal(await page.locator('#existing-stripe').innerText(),'Manage current Stripe account');assert.equal(await page.locator('#payment-history').innerText(),'Existing payment history');
  checks.push('Explicit onboarding alone creates one request; only verified Stripe URL navigates; current account is untouched');

  page=await fixture('expert',clone(model));await page.evaluate(result=>__qa.postResult=result,{url:'https://connect.stripe.com.evil.invalid/collect',status:onboarding});
  if(await item(page,'stripe-contact-email').count())await item(page,'stripe-contact-email').fill('stripe@example.invalid');await item(page,'onboarding').click();await page.waitForFunction(()=>document.querySelector('[data-upgrade="status"]').textContent.includes('could not be verified'));
  assert.equal(await page.evaluate(()=>__qa.navigations.length),0);assert.equal(await item(page,'onboarding').isDisabled(),true);assert.equal(await item(page,'reload').isEnabled(),true);
  checks.push('Untrusted onboarding URL is rejected; mutations remain disabled until explicit reload');

  page=await fixture('expert',ready());assert.equal(await item(page,'approve').count(),0);assert.equal((await writes(page)).length,0);
  await screenshot(page,'expert-ready-desktop');
  await page.evaluate(data=>__qa.postResult=data,ready());await item(page,'refresh').click();await page.waitForFunction(()=>document.querySelector('[data-upgrade="status"]').textContent.includes('Status updated'));
  rows=await writes(page);assert.equal(rows.length,1);assert.equal(rows[0].path,'/experts/payment-upgrade/refresh');assert.match(await page.locator('#ob-expert-payment-upgrade').innerText(),/Ready for final approval/);
  checks.push('READY and explicit status refresh never activate; expert has no final activation control');

  page=await fixture('admin',{...clone(model),upgrade:null,can_onboard:false});assert.equal(await item(page,'invite').isDisabled(),true);
  await item(page,'reason').fill('Expert approved these terms in prior discussion');await item(page,'consent').check();
  await page.evaluate(data=>__qa.postResult=data,clone(model));await item(page,'invite').click();await page.waitForFunction(()=>document.querySelector('[data-upgrade="status"]').textContent.includes('Invitation saved'));
  rows=await writes(page);assert.equal(rows.length,1);assert.deepEqual(rows[0].body,{business_country:'US',expected_terms_digest:sha,expert_approval_confirmed:true,reason:'Expert approved these terms in prior discussion'});
  assert.equal(rows[0].path,'/admin/experts/expert-fixture/payment-upgrade/invite');assert.match(await page.locator('#admin-host').innerText(),/acct_previous/);
  checks.push('Invitation requires admin attestation and reason tied to the loaded terms digest; no fabricated expert click');

  page=await fixture('admin',ready());assert.equal(await item(page,'approve').isDisabled(),true);assert.match(await page.locator('#admin-host').innerText(),/acct_previous[\s\S]*acct_pending/);
  await screenshot(page,'admin-final-review');
  await item(page,'reason').fill('Reviewed readiness and approved payment terms');await item(page,'final').check();
  const activated={...ready(),upgrade:{...ready().upgrade,state:'activated',revision:4,activated_at:1791200100},can_approve:false,can_onboard:false,dashboard_url:'https://dashboard.stripe.com/'};
  await page.evaluate(data=>__qa.postResult=data,activated);await item(page,'approve').click();await page.waitForFunction(()=>document.querySelector('[data-upgrade="status"]').textContent.includes('activated after final approval'));
  rows=await writes(page);assert.equal(rows.length,1);assert.equal(await page.evaluate(()=>__qa.verifyCalls),1);
  assert.deepEqual(rows[0].body,{upgrade_id:upgrade.id,expected_revision:3,expected_previous_account_id:'acct_previous',expected_pending_account_id:'acct_pending',expected_terms_digest:sha,reason:'Reviewed readiness and approved payment terms',payment_upgrade_confirm:'ACTIVATE PAYMENT UPGRADE',stripe_stepup_token:'fixture-stepup'});
  assert.equal(await page.locator('#existing-stripe').isVisible(),true);assert.equal(await item(page,'approve').count(),0);
  checks.push('Final activation requires explicit confirmation, passkey and exact old/new IDs, revision and accepted fee digest');

  page=await fixture('expert',activated,{width:390});
  await screenshot(page,'expert-activated-mobile');
  assert.equal(await page.getByRole('link',{name:'Open Stripe dashboard'}).getAttribute('href'),'https://dashboard.stripe.com/');
  assert.match(await page.locator('#ob-expert-payment-upgrade').innerText(),/Current upgraded payment account: acct_pending[\s\S]*select this account[\s\S]*Previous payment account: acct_previous/);
  assert.equal(await page.locator('#existing-stripe').isVisible(),true);assert.equal(await item(page,'onboarding').count(),0);assert.equal((await writes(page)).length,0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.evaluate(()=>__qa.postResult={url:'https://connect.stripe.com/express/previous-fixture',upgrade_id:'upgrade-fixture',account_id:'acct_previous'});
  await item(page,'previous-account-link').click();await page.waitForFunction(()=>__qa.navigations.length===1);
  rows=await writes(page);assert.equal(rows.length,1);assert.equal(rows[0].path,'/experts/payment-upgrade/previous-account-link');assert.deepEqual(rows[0].body,{upgrade_id:'upgrade-fixture'});
  assert.equal(await page.locator('#payment-history').innerText(),'Existing payment history');
  checks.push('Activated expert sees distinct current/previous accounts; explicit previous-account link validates saved identity; Ownlybiz history remains on mobile');

  page=await fixture('expert',activated);await page.evaluate(()=>__qa.postResult={url:'https://connect.stripe.com/express/wrong-account',upgrade_id:'upgrade-fixture',account_id:'acct_wrong'});await item(page,'previous-account-link').click();await page.waitForFunction(()=>document.querySelector('[data-upgrade="status"]').textContent.includes('could not be verified'));
  assert.equal(await page.evaluate(()=>__qa.navigations.length),0);checks.push('Previous-account response cannot navigate to another saved account identity');

  const blocked=ready();blocked.upgrade.readiness.bank_payouts_status='pending';blocked.blockers=[{code:'old_work',message:'One previous payment is still pending.'}];
  page=await fixture('admin',blocked);await item(page,'reason').fill('Reviewed');await item(page,'final').check();assert.equal(await item(page,'approve').isDisabled(),true);assert.match(await page.locator('#admin-host').innerText(),/One previous payment is still pending/);
  checks.push('Incomplete payout readiness fails closed even if a malformed response claims can_approve');

  page=await fixture('admin',ready());await item(page,'reason').fill('Reviewed');await item(page,'final').check();await page.evaluate(()=>__qa.holdVerify=true);await item(page,'approve').click();await page.waitForFunction(()=>__qa.verifyCalls===1);await page.evaluate(()=>{__qa.current=false;__qa.releaseVerify();});await page.waitForTimeout(30);assert.equal((await writes(page)).length,0);
  checks.push('Identity change during admin passkey verification prevents the approval POST');

  page=await fixture('admin',ready());await item(page,'reason').fill('Cancel at expert request');await page.locator('.ob-upgrade-cancel summary').click();await item(page,'cancel-confirm').check();
  await page.evaluate(data=>__qa.postResult=data,{...clone(model),upgrade:{...ready().upgrade,state:'cancelled',revision:4},can_onboard:false});await item(page,'cancel').click();await page.waitForFunction(()=>document.querySelector('[data-upgrade="status"]').textContent.includes('Upgrade cancelled'));
  rows=await writes(page);assert.equal(rows.length,1);assert.equal(rows[0].path,'/admin/experts/expert-fixture/payment-upgrade/cancel');assert.equal(rows[0].body.expected_revision,3);assert.equal(await page.locator('#existing-stripe').isVisible(),true);
  checks.push('Cancel has its own confirmation and revision; previous account controls and history are preserved');

  const newTerms={...terms,basis_points:190,catalog_revision:13,version:'ownly-us-direct-fees-v1-r13'},newDigest='b'.repeat(64);
  const cancelled={...clone(model),upgrade:{...clone(upgrade),state:'cancelled'},offer:{business_country:'US',terms:newTerms,terms_digest:newDigest,catalog_revision:13},eligible:true,can_onboard:false};
  page=await fixture('admin',cancelled);assert.match(await page.locator('#admin-host').innerText(),/1\.9%/);assert.doesNotMatch(await page.locator('#admin-host').innerText(),/1\.6%/);
  assert.equal(await item(page,'consent').isChecked(),false);await item(page,'reason').fill('Expert approved updated terms');await item(page,'consent').check();
  await page.evaluate(data=>__qa.postResult=data,{...clone(model),upgrade:{...clone(upgrade),id:'renewed-upgrade',terms:newTerms,terms_digest:newDigest},offer:cancelled.offer});
  await item(page,'invite').click();await page.waitForFunction(()=>document.querySelector('[data-upgrade="status"]').textContent.includes('Invitation saved'));
  rows=await writes(page);assert.equal(rows[0].body.expected_terms_digest,newDigest);checks.push('Re-inviting a cancelled upgrade displays current catalog terms and requires new consent bound to the new digest');

  page=await fixture('admin',ready());await item(page,'reason').fill('Reviewed');await item(page,'final').check();await page.evaluate(()=>__qa.fail='Upgrade changed in another session');await item(page,'approve').click();await page.waitForFunction(()=>document.querySelector('[data-upgrade="status"]').textContent.includes('Reload saved status'));assert.equal(await item(page,'approve').isDisabled(),true);assert.equal(await page.locator('#existing-stripe').isVisible(),true);
  checks.push('Stale/provider errors never claim activation and require reloading authoritative status');

  for(const settings of [{staging:true},{staging:null},{api:'https://victorious-wisdom-production-a6b0.up.railway.app'}]){page=await fixture('expert',clone(model),{actualExpert:true,...settings});assert.equal(await page.locator('#ob-expert-payment-upgrade').isHidden(),true);assert.equal(await page.evaluate(()=>__qa.requests.length),0);}
  page=await fixture('expert',{...clone(model),mode:'test'},{actualExpert:true});assert.equal(await item(page,'onboarding').count(),0);assert.equal(await item(page,'reload').isEnabled(),true);assert.equal((await writes(page)).length,0);
  page=await fixture('expert',{...clone(model),expert_id:'different-expert'},{actualExpert:true});assert.equal(await item(page,'onboarding').count(),0);assert.equal(await item(page,'reload').isEnabled(),true);
  checks.push('Staging mode/API and mismatched expert identity are rejected without exposing upgrade controls');
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({status:'PASS',checks,externalRequests:'all intercepted',realAccountWrites:0,browserErrors:errors}));
}finally{await Promise.all(contexts.map(context=>context.close()));await browser.close();}
