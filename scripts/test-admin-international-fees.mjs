import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{chromium}=require(process.env.OWNLYBIZ_PLAYWRIGHT_PATH||'playwright');
const source=fs.readFileSync(new URL('../assets/admin-commercial-catalog.js',import.meta.url),'utf8');
const css=fs.readFileSync(new URL('../assets/admin-commercial-catalog.css',import.meta.url),'utf8');
const dashboardSource=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const browser=await chromium.launch({executablePath:process.env.OWNLYBIZ_BROWSER_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--disable-background-networking']});
const checks=[];
const alertContrast=[];
async function mount(options={}){
 const context=await browser.newContext({viewport:{width:options.width||1100,height:1000},serviceWorkers:'block'});
 await context.route('**/*',route=>{const request=route.request();if(new URL(request.url()).origin!=='https://fixture.invalid'){assert(['font','image','stylesheet','media'].includes(request.resourceType()),'unexpected cross-origin '+request.resourceType());return route.abort('blockedbyclient');}assert.equal(request.resourceType(),'document');return route.fulfill({contentType:'text/html',body:'<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style></head><body><main id="view-6" class="view active" style="padding:16px"><section id="catalog"></section></main></body></html>'});});
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('https://fixture.invalid/admin');await page.addScriptTag({content:source});
 await page.evaluate(source=>{const doc=new DOMParser().parseFromString(source,'text/html');for(const original of doc.querySelectorAll('style')){const style=document.createElement('style');style.textContent=original.textContent;document.head.append(style);}},dashboardSource);
 await page.evaluate(options=>{
  window.OWNLYBIZ_IS_STAGING=options.stage===undefined?true:options.stage;document.body.className='ownly-ready '+(options.theme==='light'?'ob-ui-light':'ob-ui-dark');
  let catalog={mode:options.mode||'test',currency:'usd',revision:0,plans:Object.fromEntries(['starter','pro','scale'].map(id=>[id,{monthly_cents:3900,annual_cents:39000}])),payment_fee:{basis_points:450,fixed_cents:30},international_payment_fee:{version:'ownly-international-fees-v1-r0',catalog_revision:0,international_card_basis_points:150,payment_conversion_basis_points:100,currency:'usd',processing_country:'US'}};
  if(options.badPolicy)catalog.international_payment_fee.processing_country='GB';
  const qa=window.__qa={requests:[],current:true,uncertain:!!options.uncertain,failPreview:false};
  function model(){return{catalog:structuredClone(catalog),publish_mode:catalog.mode,admission_enabled:false,features:{international_fee_controls:options.advertised!==false},limits:{subscription_max_cents:10000000,subscription_min_cents:100,basis_points_max:10000,fixed_cents_max:100000,international_basis_points_max:10000}};}
  function proposed(body){const c=structuredClone(catalog);for(const [key,value]of Object.entries(body.changes)){if(key==='plans'){for(const [id,p]of Object.entries(value))Object.assign(c.plans[id],p);}else Object.assign(c[key],value);}c.revision++;c.international_payment_fee={...c.international_payment_fee,catalog_revision:c.revision,version:'ownly-international-fees-v1-r'+c.revision};return c;}
  window.OB_ADMIN_COMMERCIAL_CATALOG.mount({container:document.getElementById('catalog'),isCurrent:()=>qa.current,request:async(path,request)=>{
   qa.requests.push({path,...structuredClone(request)});
   if(path.endsWith('/history'))return{history:[{new_revision:catalog.revision,actor_user_id:'synthetic-admin',reason:'Reviewed staging adjustments'}]};
   if(path.endsWith('/preview')){if(qa.failPreview){const error=new Error('Catalog revision changed.');error.status=409;throw error;}const next=proposed(request.body),changes=[];for(const [key,values]of Object.entries(request.body.changes))for(const [name,value]of Object.entries(values))changes.push({path:key+'.'+name,before:catalog[key][name],after:value});if(options.badPreview)next.international_payment_fee.version='tampered';return{preview_hash:'synthetic-exact-hash',proposed:next,changes,publish_mode:catalog.mode,admission_enabled:false};}
   if(path.endsWith('/publish')){if(qa.uncertain){qa.uncertain=false;const error=new Error('Synthetic timeout');error.status=503;throw error;}catalog=proposed(request.body);return model();}
   return model();
  }});
 },options);
 await page.waitForFunction(()=>getComputedStyle(document.body).opacity==='1');
 return{page,context,errors};
}
const international='[data-catalog-field="international_payment_fee.international_card_basis_points"]',fx='[data-catalog-field="international_payment_fee.payment_conversion_basis_points"]';
async function review(page){await page.locator('[data-catalog=reason]').fill('Reviewed staging adjustments');await page.locator('[data-catalog=preview]').click();}
try{
 for(const options of [{stage:false},{stage:'true'},{mode:'live'},{advertised:false}]){
  const h=await mount(options);await h.page.locator('[data-catalog=reason]').waitFor();assert.equal(await h.page.locator(international).count(),0);assert.equal(await h.page.locator('[data-catalog-field="payment_fee.basis_points"]').inputValue(),'4.50');
  await review(h.page);await h.page.getByText('Preview ready. Publish to activate these reviewed amounts.',{exact:true}).waitFor();assert.deepEqual(await h.page.evaluate(()=>__qa.requests.at(-1).body.changes),{});await h.context.close();
 }
 checks.push('Production/live/unadvertised models retain US controls without international inputs or draft changes.');
 for(const width of [1100,390])for(const theme of ['light','dark']){
  const h=await mount({width,theme}),p=h.page;await p.locator(international).waitFor();assert.equal(await p.locator(international).inputValue(),'1.50');assert.equal(await p.locator(fx).inputValue(),'1.00');
  assert.match(await p.locator('[data-catalog=international]').innerText(),/base fixed charge is applied only once/);assert.match(await p.locator('[data-catalog=international]').innerText(),/do not enable countries/);
  await p.locator(international).fill('2.25');await p.locator(fx).fill('0.50');await review(p);await p.getByText('Preview ready. Publish to activate these reviewed amounts.',{exact:true}).waitFor();
  const body=await p.evaluate(()=>__qa.requests.at(-1).body);assert.deepEqual(body,{expected_revision:0,changes:{international_payment_fee:{international_card_basis_points:225,payment_conversion_basis_points:50}}});
  const text=await p.locator('[data-catalog=review]').innerText();assert.match(text,/1\.50% → 2\.25%/);assert.match(text,/Proposed: \$7\.55 total fee; \$92\.45 before excluded costs/);assert.match(text,/Current: \$4\.80 total fee; \$95\.20 before excluded costs/);assert.match(text,/below the staging reference/);assert.match(text,/adjustments govern staging estimates only/);assert.match(text,/not the Ownlybiz service fee for international direct payments/);assert.match(text,/does not change country admission, verified payment routing or actual payment collection/);assert.doesNotMatch(text,/International charging remains disabled/);
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'responsive pricing does not overflow');
  if(process.env.OWNLYBIZ_QA_ARTIFACTS){fs.mkdirSync(process.env.OWNLYBIZ_QA_ARTIFACTS,{recursive:true});await p.screenshot({path:process.env.OWNLYBIZ_QA_ARTIFACTS+'/admin-international-'+width+'-'+theme+'.png',fullPage:true});}
  await p.locator('[data-catalog=publish]').click();await p.getByText('Pricing published. Revision 1 is active for future offers.',{exact:true}).waitFor();assert.equal(await p.locator(international).inputValue(),'2.25');assert.match(await p.locator('[data-catalog=international]').innerText(),/ownly-international-fees-v1-r1/);
  await p.locator('summary').click();await p.locator('[data-catalog=history]').click();await p.locator('[data-catalog=history-list]').getByText('Revision 1',{exact:true}).waitFor();assert.match(await p.locator('[data-catalog=history-list]').innerText(),/Reviewed staging adjustments/);
  const publications=await p.evaluate(()=>__qa.requests.filter(x=>x.path.endsWith('/publish')));assert.equal(publications.length,1);assert.equal(publications[0].body.reason,'Reviewed staging adjustments');assert.equal(publications[0].body.preview_hash,'synthetic-exact-hash');assert.deepEqual(publications[0].body.changes,body.changes);
  await p.locator(international).fill('-1');await review(p);const alert=p.locator('[data-catalog=status][role=alert]');await alert.waitFor();
  const appearance=await alert.evaluate(node=>{
   function rgb(value){const p=value.match(/[\d.]+/g).map(Number);return[...p.slice(0,3),p[3]===undefined?1:p[3]];}
   function over(color,bg){return color.slice(0,3).map((value,i)=>value*color[3]+bg[i]*(1-color[3]));}
   const ancestors=[];for(let n=node;n;n=n.parentElement)ancestors.unshift(n);const bg=ancestors.reduce((base,n)=>over(rgb(getComputedStyle(n).backgroundColor),base),[255,255,255]);
   function lum(color){return color.map(v=>v/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[0.2126,0.7152,0.0722][i],0);}
   const style=getComputedStyle(node),fg=over(rgb(style.color),bg),a=lum(fg),b=lum(bg);
   return{ratio:(Math.max(a,b)+0.05)/(Math.min(a,b)+0.05),color:style.color,token:style.getPropertyValue('--status-danger-text').trim(),opacity:ancestors.reduce((value,n)=>value*Number(getComputedStyle(n).opacity),1)};
  });
  assert(appearance.ratio>=4.5,'admin error text readable against real '+theme+' card');assert.equal(appearance.opacity,1);assert.equal(appearance.token,theme==='light'?'#8e2525':'#ffb4b4');alertContrast.push({width,theme,...appearance});
  if(process.env.OWNLYBIZ_QA_ARTIFACTS)await alert.screenshot({path:process.env.OWNLYBIZ_QA_ARTIFACTS+'/admin-international-alert-'+width+'-'+theme+'.png'});
  assert.deepEqual(h.errors,[]);await h.context.close();
 }
 checks.push('Desktop/mobile light/dark: versioned two-field preview, $100 current/proposed US/foreign/FX totals, reference warning, exact reason/hash publication and history.');
 {
  const h=await mount(),p=h.page;await p.locator(international).waitFor();
  for(const value of ['-1','100.01','1.001','NaN']){await p.locator(international).fill(value);const before=await p.evaluate(()=>__qa.requests.length);await review(p);await p.locator('[data-catalog=status][role=alert]').waitFor();assert.equal(await p.evaluate(()=>__qa.requests.length),before);assert.equal(await p.locator('[data-catalog=publish]').isEnabled(),false);}
  await p.locator(international).fill('100');await review(p);await p.getByText('Preview ready. Publish to activate these reviewed amounts.',{exact:true}).waitFor();assert.match(await p.locator('[data-catalog=review]').innerText(),/reach or exceed 100%/);assert.match(await p.locator('[data-catalog=review]').innerText(),/exceeds the \$100 payment/);
  await p.locator(international).fill('0');assert.equal(await p.locator('[data-catalog=publish]').isEnabled(),false);assert.equal(await p.locator('[data-catalog=review]').innerText(),'');await review(p);await p.getByText('Preview ready. Publish to activate these reviewed amounts.',{exact:true}).waitFor();assert.match(await p.locator('[data-catalog=review]').innerText(),/below the staging reference/);await h.context.close();
 }
 checks.push('Strict percentage bounds/decimals; 100% and below-reference warnings; editing invalidates exact review; zero is permitted.');
 {
  const h=await mount({uncertain:true}),p=h.page;await p.locator(international).waitFor();await p.locator(international).fill('2');await review(p);await p.getByText('Preview ready. Publish to activate these reviewed amounts.',{exact:true}).waitFor();await p.locator('[data-catalog=publish]').click();await p.getByRole('button',{name:'Retry same publication'}).waitFor();assert.equal(await p.locator(international).isDisabled(),true);await p.getByRole('button',{name:'Retry same publication'}).click();await p.getByText('Pricing published. Revision 1 is active for future offers.',{exact:true}).waitFor();const calls=await p.evaluate(()=>__qa.requests.filter(x=>x.path.endsWith('/publish')));assert.equal(calls.length,2);assert.deepEqual(calls[0].body,calls[1].body);await h.context.close();
 }
 for(const options of [{badPolicy:true},{badPreview:true}]){const h=await mount(options),p=h.page;if(options.badPreview){await p.locator(international).waitFor();await review(p);}await p.locator('[data-catalog=status][role=alert]').waitFor();assert.equal(await p.locator('[data-catalog=publish]:enabled').count(),0);await h.context.close();}
 checks.push('Uncertain publication reuses original operation/hash/body; invalid advertised config or preview cannot publish.');
 console.log(JSON.stringify({status:'PASS',checks,alertContrast,safety:'Only synthetic in-page request stubs. No provider or application settings published. Canonical admin styles; unexpected cross-origin API calls fail.'}));
}finally{await browser.close();}
