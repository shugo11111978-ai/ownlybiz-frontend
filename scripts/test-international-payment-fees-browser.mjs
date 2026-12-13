import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url), {chromium}=require(process.env.OWNLYBIZ_PLAYWRIGHT_PATH||'playwright');
const script=fs.readFileSync(new URL('../assets/international-payment-fees.js',import.meta.url),'utf8');
const css=fs.readFileSync(new URL('../assets/international-payment-fees.css',import.meta.url),'utf8');
const dashboardSource=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const origin='http://localhost:8977';
const config={status:'preview',features:{international_fee_preview:true},base_policy:{basis_points:450,fixed_cents:30,currency:'usd',quoted_scope:'standard_us_domestic_card',processing_included:true},international_policy:{version:'ownly-international-fees-v1-r0',catalog_revision:0,international_card_basis_points:150,payment_conversion_basis_points:100,currency:'usd',processing_country:'US'},version:'ownly-international-payments-2026-10-v1',charging_enabled:false,processing_country:'US',currency:'usd',scope:'us_processing_estimate',excluded_costs:['connect','payout','cross_border_payout']};
const html='<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style></head><body><section id="view-3" class="view active" style="padding:16px"><main id="db-panel-payments" class="db-tab-panel active show-payment" style="width:100%"><section id="ob-international-payment-fees" class="pay-section" data-group="payment" hidden></section></main></section></body></html>';
const browser=await chromium.launch({headless:true,executablePath:process.env.OWNLYBIZ_BROWSER_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',args:['--disable-background-networking']});
const report=[];
const contrastChecks=[];
async function buttonAppearance(page){
 return page.locator('[data-international-fee="submit"]').evaluate(button=>{
  function rgb(value){const parts=value.match(/[\d.]+/g).map(Number);return [...parts.slice(0,3),parts[3]===undefined?1:parts[3]];}
  function over(color,background){return color.slice(0,3).map((value,index)=>value*color[3]+background[index]*(1-color[3]));}
  function background(node){const nodes=[];for(let n=node;n;n=n.parentElement)nodes.unshift(n);return nodes.reduce((base,n)=>over(rgb(getComputedStyle(n).backgroundColor),base),[255,255,255]);}
  function luminance(color){return color.map(v=>v/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[0.2126,0.7152,0.0722][i],0);}
  function contrast(a,b){const left=luminance(a),right=luminance(b);return(Math.max(left,right)+0.05)/(Math.min(left,right)+0.05);}
  const style=getComputedStyle(button),bg=background(button),surface=background(button.parentElement);
  let visibleOpacity=1;for(let n=button;n;n=n.parentElement)visibleOpacity*=Number(getComputedStyle(n).opacity);
  return{ratio:contrast(over(rgb(style.color),bg),bg),color:style.color,background:style.backgroundColor,opacity:style.opacity,visibleOpacity,cursor:style.cursor,height:button.getBoundingClientRect().height,
   focusVisible:button.matches(':focus-visible'),outlineWidth:parseFloat(style.outlineWidth),outlineStyle:style.outlineStyle,outlineContrast:contrast(over(rgb(style.outlineColor),surface),surface),theme:document.body.classList.contains('ob-ui-dark')?'dark':'light'};
 });
}
async function setup(options={}){
 const context=await browser.newContext({viewport:{width:options.width||1000,height:1000},serviceWorkers:'block'}), requests=[];
 let release=null, pendingResolve=null, pending=new Promise(resolve=>pendingResolve=resolve), mode=options.mode||'normal';
 await context.route('**/*',async route=>{
  const r=route.request(),url=new URL(r.url());
  if(url.origin!==origin){assert(['font','image','stylesheet','media'].includes(r.resourceType()),'unexpected cross-origin '+r.resourceType()+' request: '+url.origin);return route.abort('blockedbyclient');}
  if(r.resourceType()==='document')return route.fulfill({contentType:'text/html',body:html});
  assert.equal(url.pathname,'/api/experts/payments/international-preview');assert.equal(r.headers().authorization,'Bearer synthetic-'+(options.principal||'expert-a'));
  requests.push({method:r.method(),body:r.postDataJSON()});
  if(r.method()==='GET')return route.fulfill({status:options.unavailable?404:200,contentType:'application/json',body:JSON.stringify(options.config||config)});
  assert.equal(r.method(),'POST');const input=r.postDataJSON();assert.deepEqual(Object.keys(input).sort(),['amount_cents','card_country','conversion_required']);
  if(mode==='delay')await new Promise(resolve=>{release=resolve;pendingResolve();});
  const base=Math.min(input.amount_cents,Math.floor((input.amount_cents*450+5000)/10000)+30),foreign=input.card_country==='US'?0:Math.round(input.amount_cents*0.015),fx=input.conversion_required?Math.round(input.amount_cents*0.01):0;
  const result={...config,...input,base_fee_cents:base,international_card_fee_cents:foreign,conversion_fee_cents:fx,total_fee_cents:base+foreign+fx,expert_net_cents:input.amount_cents-base-foreign-fx};
  if(mode==='tamper')result.expert_net_cents++;
  if(mode==='stalePolicy')result.international_policy={...config.international_policy,version:'ownly-international-fees-v1-r1',catalog_revision:1};
  await route.fulfill({status:mode==='error'?503:200,contentType:'application/json',body:JSON.stringify(result)}).catch(()=>{});
 });
 const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto(origin+'/dash/expert-a/payments');
 // Parse styles from the canonical page, not invented color tokens. Scripts stay
 // inert and all fonts/resources are intercepted. This catches marketing CSS
 // leaking into the real dashboard's light/dark cascade.
 await page.evaluate(source=>{
  const doc=new DOMParser().parseFromString(source,'text/html');
  for(const original of doc.querySelectorAll('style')){const style=document.createElement('style');style.textContent=original.textContent;document.head.append(style);}
 },dashboardSource);
 await page.evaluate(options=>{
  window.OWNLYBIZ_IS_STAGING=options.production?false:true;window.OWNLYBIZ_API_URL=options.badApi||location.origin;
  window._adminViewingExpertId=options.admin?'someone':null;window.obSupportSessionActive=()=>!!options.support;
  window.previewIdentity={principal:options.principal||'expert-a',token:'synthetic-'+(options.principal||'expert-a'),role:options.role||'expert'};window.previewListeners={};
  window.OB_CLIENT_CONTEXT={capture:()=>({...window.previewIdentity}),isCurrent:o=>o.principal===window.previewIdentity.principal&&o.token===window.previewIdentity.token&&o.role===window.previewIdentity.role,register:(name,handler)=>window.previewListeners[name]=handler};
  document.body.className='ownly-ready '+(options.theme==='dark'?'ob-ui-dark':'ob-ui-light');
 },options);
 await page.addScriptTag({content:script});
 await page.waitForFunction(()=>getComputedStyle(document.body).opacity==='1');
 return {page,context,requests,errors,setMode:value=>mode=value,pending:()=>pending,release:()=>release&&release()};
}
try{
 for(const settings of [{production:true},{badApi:'https://victorious-wisdom-production-a6b0.up.railway.app'},{role:'client'},{role:'admin'},{admin:true},{support:true}]){
  const h=await setup(settings);await h.page.evaluate(()=>new Promise(requestAnimationFrame));assert.equal(h.requests.length,0);assert.equal(await h.page.locator('#ob-international-payment-fees').isVisible(),false);await h.context.close();
 }
 report.push('Production, untrusted API, client, admin and support sessions make no preview request.');
 for(const options of [{unavailable:true},{config:{...config,charging_enabled:true}},{config:{...config,features:{}}}]){
  const h=await setup(options);await h.page.waitForFunction(()=>!document.querySelector('[data-international-fee="form"]'));await h.page.evaluate(()=>new Promise(resolve=>setTimeout(resolve,50)));assert.equal(await h.page.locator('#ob-international-payment-fees').isVisible(),false);assert.equal(h.requests.filter(r=>r.method==='POST').length,0);await h.context.close();
 }
 report.push('Unavailable/unadvertised/charging-enabled config stays hidden.');
 for(const width of [1100,390])for(const theme of ['light','dark']){
  const h=await setup({width,theme}),p=h.page;await p.locator('#ob-ifp-country').waitFor({state:'visible'});
  assert.equal(await p.getByLabel('Card issuing country',{exact:true}).count(),1,'country select has an exact accessible label without option text');
  assert.equal(await p.getByLabel('Example client payment (USD)',{exact:true}).count(),1);
  assert.equal(await p.getByLabel('Include a currency-conversion cost assumption',{exact:true}).count(),1);
  await p.waitForFunction(()=>{for(let n=document.querySelector('[data-international-fee="submit"]');n;n=n.parentElement)if(getComputedStyle(n).opacity!=='1')return false;return true;});
  const button=p.getByRole('button',{name:'Calculate estimate'}),normal=await buttonAppearance(p);
  assert(normal.ratio>=4.5,'default button text meets 4.5:1 contrast in canonical dashboard CSS');assert(normal.height>=44);assert.equal(normal.theme,theme);assert.equal(normal.visibleOpacity,1,'fixture uses the real completed-boot visible state');
  assert.equal(await button.getAttribute('class'),'ob-ifp-submit','marketing button classes are not inherited');
  await button.hover();const hover=await buttonAppearance(p);assert(hover.ratio>=4.5,'hover button text remains readable');assert.notEqual(hover.background,normal.background,'hover has visible feedback');
  await p.mouse.move(0,0);await p.getByLabel('Example client payment (USD)',{exact:true}).focus();await p.keyboard.press('Tab');
  assert.equal(await p.getByLabel('Card issuing country',{exact:true}).evaluate(el=>el===document.activeElement),true);
  await p.keyboard.press('Tab');assert.equal(await p.getByLabel('Include a currency-conversion cost assumption',{exact:true}).evaluate(el=>el===document.activeElement),true);
  await p.keyboard.press('Tab');const focused=await buttonAppearance(p);assert(focused.focusVisible);assert(focused.outlineWidth>=3);assert.equal(focused.outlineStyle,'solid');assert(focused.outlineContrast>=3,'keyboard focus ring contrasts against dashboard surface');
  assert.match(await p.locator('#ob-international-payment-fees').innerText(),/does not enable international payments or overseas expert accounts/);
  assert.match(await p.locator('[data-international-fee="base"]').innerText(),/4.50%.*0.30 USD/);assert.equal(await p.locator('#ob-ifp-country option').count(),249);
  await p.getByRole('button',{name:'Calculate estimate'}).click();await p.getByText('$95.20 USD',{exact:true}).waitFor();
  await p.getByLabel('Card issuing country',{exact:true}).selectOption('GB');assert.equal(await p.locator('[data-international-fee="results"]').isVisible(),false);
  await p.getByLabel('Include a currency-conversion cost assumption',{exact:true}).check();await p.getByRole('button',{name:'Calculate estimate'}).click();await p.getByText('$92.70 USD',{exact:true}).waitFor();
  assert.equal(await p.locator('[data-international-fee="results"]').innerText().then(text=>text.includes('$1.50 USD')),true);
  if(process.env.OWNLYBIZ_QA_ARTIFACTS){fs.mkdirSync(process.env.OWNLYBIZ_QA_ARTIFACTS,{recursive:true});await p.screenshot({path:process.env.OWNLYBIZ_QA_ARTIFACTS+'/international-fee-'+width+'-'+theme+'.png',fullPage:true});}
  await p.locator('#ob-ifp-amount').fill('100.001');await p.getByRole('button',{name:'Calculate estimate'}).click();assert.equal(h.requests.filter(r=>r.method==='POST').length,2);assert.match(await p.getByRole('alert').innerText(),/Enter an amount/);
  await p.locator('#ob-ifp-amount').fill('100');h.setMode('tamper');await p.getByRole('button',{name:'Calculate estimate'}).click();await p.getByRole('alert').filter({hasText:'could not verify'}).waitFor();assert.equal(await p.locator('[data-international-fee="results"]').isVisible(),false);
  h.setMode('stalePolicy');await p.getByRole('button',{name:'Calculate estimate'}).click();await p.getByRole('alert').filter({hasText:'reload this page'}).waitFor();assert.equal(await p.locator('[data-international-fee="results"]').isVisible(),false);
  h.setMode('error');await p.getByRole('button',{name:'Calculate estimate'}).click();await p.getByRole('alert').filter({hasText:'could not verify'}).waitFor();assert.equal(await p.getByRole('button',{name:'Calculate estimate'}).isEnabled(),true);
  h.setMode('delay');await button.click();await h.pending();assert.equal(await p.getByRole('button',{name:'Calculating…'}).isDisabled(),true);
  const disabled=await buttonAppearance(p);assert(disabled.ratio>=4.5,'busy text remains readable');assert.equal(disabled.opacity,'1');assert.equal(disabled.cursor,'wait');h.release();await p.getByText('$92.70 USD',{exact:true}).waitFor();assert.equal(await button.isEnabled(),true);
  contrastChecks.push({width,theme,normal:normal.ratio,hover:hover.ratio,focus:focused.outlineContrast,disabled:disabled.ratio});
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no mobile horizontal overflow');assert.deepEqual(h.errors,[]);
  await h.context.close();
 }
 report.push('Canonical dashboard CSS, desktop/mobile light/dark: exact accessible labels, keyboard focus, readable default/hover/busy button states, US unchanged quote, foreign-card/FX rows and error/retry.');
 for(const change of ['edit','logout','navigation']){
  const h=await setup({mode:'delay'}),p=h.page;await p.locator('#ob-ifp-amount').waitFor({state:'visible'});await p.getByRole('button',{name:'Calculate estimate'}).click();await h.pending();
  await p.locator('[data-international-fee="form"]').evaluate(form=>form.dispatchEvent(new Event('submit',{cancelable:true,bubbles:true})));assert.equal(h.requests.filter(r=>r.method==='POST').length,1,'duplicate submit blocked');
  if(change==='edit')await p.locator('#ob-ifp-amount').fill('200');
  if(change==='logout')await p.evaluate(()=>{window.previewIdentity={principal:'client-b',token:'synthetic-client-b',role:'client'};window.previewListeners['international-payment-fee-preview'].teardown();window.previewListeners['international-payment-fee-preview'].changed();});
  if(change==='navigation')await p.evaluate(()=>{history.replaceState({},'','/dash/expert-a/pricing');dispatchEvent(new PopStateEvent('popstate'));});
  h.release();await p.evaluate(()=>new Promise(resolve=>setTimeout(resolve,50)));
  assert.equal(await p.getByText('$95.20 USD',{exact:true}).count(),0,'stale quote is never painted');
  if(change!=='edit')assert.equal(await p.locator('#ob-international-payment-fees').isVisible(),false);
  assert.deepEqual(h.errors,[]);await h.context.close();
 }
 report.push('Duplicate-submit protection and stale response cancellation after editing, logout and navigation.');
 console.log(JSON.stringify({status:'PASS',cases:report,contrastChecks,safety:'Synthetic intercepted requests only. No Stripe or hosted application calls. Unexpected cross-origin fetch/XHR fails loudly.'}));
}finally{await browser.close();}
