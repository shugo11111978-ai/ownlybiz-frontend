import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.OWNLYBIZ_PLAYWRIGHT_PATH || 'playwright');
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
function section(start,end){const a=html.indexOf(start),b=html.indexOf(end,a+start.length);assert(a>=0&&b>a,start);return html.slice(a,b);}
const card=section('            <section class="ob-ww-address-card"','\n          <!-- PROFILE BASICS -->');
const domainCard=section('          <section class="ob-ww-surface" id="ob-ww-surface-domains"','          <section class="ob-ww-surface" id="ob-ww-surface-seo"').replace('aria-labelledby="ob-ww-heading-domains" hidden','aria-labelledby="ob-ww-heading-domains"');
const addressCss=section('.ob-ww-address-card{','.ob-ww-inline-field>span{');
const native=[
 section('function obExpertPublicUrl(expert,config,locationLike){','// ===== SIGNUP FUNNEL ====='),
 section('  function domainSlugField(){','  function number(value)'),
 section('  function nonProductionEnvironment(config,locationLike){','  function resolveApiBase('),
 section('  function resolvePublicPreviewUrl(locationLike,slug,config){','  function supportActive(){'),
 section('  function renderSummary(){','  function previewDocumentHtml('),
 section('  function requestJson(path,options,operation){','  function endpointUnavailable('),
 section('  function applyWebsiteEnvelope(envelope,etag){','  function applyLegacyEnvelope('),
 section('  function saveWebsiteWorkspace(){','  function updateAddressReview(){'),
 section('  function updateAddressReview(){','  function unpublishWebsite(){')
].join('\n');
// Exercise the active Website button and copy handler with the real shared URL helper.
const currentWebsiteNavigationStart=html.lastIndexOf('function _getMySlug() {');
const websiteNavigation=section('function obCopyExpertWebsiteLink(button){','// ===== SIGNUP FUNNEL =====')+'\n'+html.slice(currentWebsiteNavigationStart,html.indexOf('// === END v17 ===',currentWebsiteNavigationStart));
for(const scenario of [
 {origin:'https://ownlybiz.com',hostname:'ownlybiz.com',expected:'https://alex-chen.ownlybiz.com'},
 {origin:'https://www.ownlybiz.com',hostname:'www.ownlybiz.com',expert:{slug:'alex-chen',domain_custom:'practice.example',domain_ssl:1},expected:'https://practice.example'},
 {origin:'https://preview.vercel.app',hostname:'preview.vercel.app',staging:true,expected:'https://preview.vercel.app/alex-chen'}
]){
 const opened=[],copied=[],context={location:scenario,_myExpertSlug:'alex-chen',_currentExpert:scenario.expert||{},OWNLYBIZ_IS_STAGING:!!scenario.staging,open:url=>opened.push(url),navigator:{clipboard:{writeText:async url=>copied.push(url)}}};context.window=context;
 vm.runInNewContext(websiteNavigation,context);context._openMyWebsite();context.obCopyExpertWebsiteLink({});await Promise.resolve();
 assert.deepEqual(opened,[scenario.expected],'Website button uses the correct public destination');assert.deepEqual(copied,[scenario.expected],'copied URL matches the Website button');
}
let savedSlug='alex-chen',revision='rev-1',savedDocument={body:'Saved introduction'},published=false;
let heldAvailability,holdSlug='',holdWebsite=false,releaseWebsite;
const calls=[];
const envelope=()=>({revision,document:savedDocument,domain:{slug:savedSlug},publication:{published,readiness:{ready:true,checks:[]}},capabilities:{},concurrency:{}});
const server=http.createServer(async(req,res)=>{
 let body='';for await(const chunk of req)body+=chunk;const payload=body?JSON.parse(body):{};
 const url=new URL(req.url,'http://fixture');calls.push({method:req.method,path:url.pathname,slug:url.searchParams.get('slug'),body:payload});
 let status=200,result={};
 if(url.pathname==='/api/domains/check-slug'){
  const slug=url.searchParams.get('slug');if(slug===holdSlug)await new Promise(resolve=>heldAvailability=resolve);
  result={slug,available:!['taken-name','admin'].includes(slug),reason:slug==='admin'?'This address is reserved.':'This address is already in use.',code:slug==='admin'?'expert_slug_reserved':'expert_slug_taken'};
 }
 else if(url.pathname==='/api/domains/me/slug'&&req.method==='PUT'){
  if(payload.slug==='race-lost'){status=409;result={error:'This address was just taken. Choose another address.'};}
  else{savedSlug=payload.slug;revision='rev-address-'+savedSlug;result={success:true,slug:savedSlug};}
 }
 else if(url.pathname==='/api/domains/me') result={slug:savedSlug};
 else if(url.pathname==='/api/website/me'&&req.method==='PATCH'){
  if(payload.base_revision!==revision){status=409;result={code:'website_revision_conflict',error:'Stale revision'};}
  else{savedDocument=payload.changes;revision='rev-content';result={website:envelope()};}
 }
 else if(url.pathname==='/api/website/me/publication'){
  if(payload.base_revision!==revision){status=409;result={code:'website_revision_conflict',error:'Stale revision'};}
  else{published=true;revision='rev-live';result={website:envelope()};}
 }
 else if(url.pathname==='/api/website/me'){
  if(holdWebsite)await new Promise(resolve=>releaseWebsite=resolve);
  result={website:envelope()};
 }
 res.writeHead(status,{'content-type':url.pathname==='/'?'text/html':'application/json'});
 res.end(url.pathname==='/'?'<!doctype html><html><body></body></html>':JSON.stringify(result));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,...(process.env.OWNLYBIZ_CHROME_PATH ? {executablePath:process.env.OWNLYBIZ_CHROME_PATH} : {})});
const page=await browser.newPage({viewport:{width:1000,height:780}}),errors=[];
page.on('pageerror',error=>errors.push(error.message));
try{
 await page.goto(origin);
 await page.setContent(`<style>:root{--ob-ww-text:#faf7f2;--ob-ww-muted:#b7aaa0;--ob-ww-line:#4d463f;--ob-ww-raised:#211e1a;--ob-ww-surface:#151310;--ob-ww-lime:#c8ff3d;--font-body:Arial,sans-serif;--font-mono:monospace}body{background:#151310;color:#faf7f2;font:14px Arial,sans-serif;margin:30px}.ob-ww-button{background:transparent;border:1px solid #746a5e;border-radius:9px;color:inherit;cursor:pointer;font-weight:700;padding:13px 16px}.ob-ww-button.coral{background:#ff6b47;border-color:#ff6b47;color:#1a1410}.ob-ww-button:disabled{opacity:.45;cursor:default}input,textarea{box-sizing:border-box}#draft{width:100%;height:70px;padding:12px}${addressCss}</style><main>${card}<label for="draft">Unsaved website introduction</label><textarea id="draft">Saved introduction</textarea>${domainCard}<div id="ob-ww-summary-grid"></div></main>`);
 await page.evaluate(({origin})=>{
  window.root=window;window.qa={current:true,opened:[],notices:[]};window.OWNLYBIZ_API_URL=origin;
  window.state={document:{body:'Saved introduction'},revision:'rev-1',publication:{published:false,readiness:{ready:true,checks:[]}},domain:{slug:'alex-chen'},legacyProfile:{},selectedPreset:'practice-focus',generation:0,editVersion:0,loading:false,saving:false,dirty:false,writeAvailable:true,publishAvailable:true};
  window.slugSaving=false;window.domainSnapshot={slug:'alex-chen',custom_domain:'',verified:false};window.domainGeneration=0;window.domainLoadPending=null;window.domainStatusPending=null;
  window.addressCheckSequence=0;window.addressCheckTimer=null;window.addressCheckController=null;window.addressAvailability={slug:'',available:false,checking:false};
  window.byId=id=>document.getElementById(id);window.list=x=>Array.from(x);window.clean=x=>String(x??'').trim();window.writeText=(node,text)=>{node.textContent=text;};window.clear=node=>{if(node)node.replaceChildren();};window.toast=()=>{};
  window.apiBase=()=>origin;window.token=()=> 'fixture-token';window.captureIdentity=window.capture=()=>({token:'fixture-token',role:'expert'});window.identityCurrent=window.current=()=>qa.current;window.adminViewing=()=>false;
  window.normalizeBase=value=>String(value||'').replace(/\/+$/,'');window.safeSlug=slug=>slug;
  window.bool=(value,fallback)=>value===undefined?fallback:!!value;window.clone=value=>JSON.parse(JSON.stringify(value));window.normalizeDocument=value=>clone(value);window.etagRevision=value=>value;
  window.presetById=()=>({name:'Practice focus',family:'Warm',variant:'Default'});window.escapeHtml=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('\"','&quot;');window.inferPreset=()=> 'practice-focus';window.recomputeAvailability=()=>{};window.renderDomainState=()=>applyDomainSnapshot(state.domain,false);window.updateHeader=()=>updateAddressReview();
  window.collectDocument=()=>({body:byId('draft').value});window.renderDesignValidation=()=>'';window.commitDocumentLocally=()=>{};window.updateTemplateSelection=()=>{};
  window.fillEditor=doc=>{byId('draft').value=doc.body;};window.notify=(message,tone)=>qa.notices.push({message,tone});window.readinessState=()=>({ready:true,checks:[]});window.openSurface=window.openWebsiteSurface=name=>qa.opened.push(name);
 },{origin});
 await page.addScriptTag({content:native});
 await page.evaluate(()=>{
  window.OBDomainSettings={saveSlug:saveDomainSlug,checkSlug:checkAddressAvailability,addressState:()=>({...addressAvailability,draft:addressDraft(),confirmed:domainSnapshot.slug,saving:slugSaving,restricted:false})};
  window.OBWebsiteWorkspace={refreshAddress:refreshWorkspaceAddress};bindDomainSlugField();applyDomainSnapshot(domainSnapshot,true);updateAddressReview();
  byId('ob-ww-address-save').addEventListener('click',()=>saveDomainSlug(byId('ob-ww-address-input').value));
  byId('ob-ww-address-publish').addEventListener('click',()=>publishWebsite(true));
  byId('draft').addEventListener('input',()=>{state.dirty=true;state.editVersion++;});
 });
 const address=page.locator('#ob-ww-address-input'),status=page.locator('#ob-ww-address-status');
 assert.equal(await address.inputValue(),'alex-chen');assert.equal(await page.locator('[data-ob-address-prefix]').first().innerText(),'https://');assert.equal(await page.locator('[data-ob-address-suffix]').first().innerText(),'.ownlybiz.com');assert(await page.locator('#ob-ww-address-environment-note').isVisible());assert.match(await status.innerText(),/Your saved address/);
 assert.equal(await page.locator('#settings-slug-input').inputValue(),'alex-chen');assert.equal(await page.locator('#settings-live-domain').innerText(),'alex-chen.ownlybiz.com');assert.match(await page.locator('#slug-status').innerText(),/https:\/\/alex-chen\.ownlybiz\.com/);assert(await page.locator('#domain-address-environment-note').isVisible());
 await page.evaluate(()=>renderSummary());assert.match(await page.locator('#ob-ww-summary-grid').innerText(),/alex-chen\.ownlybiz\.com/);assert.doesNotMatch(await page.locator('#ob-ww-summary-grid').innerText(),/127\.0\.0\.1/);
 await page.locator('#settings-slug-input').fill('domain-choice');await page.waitForFunction(()=>addressAvailability.available&&addressAvailability.slug==='domain-choice');assert.match(await page.locator('#slug-status').innerText(),/Available — https:\/\/domain-choice\.ownlybiz\.com/);assert.equal(await address.inputValue(),'domain-choice');await page.evaluate(()=>applyDomainSnapshot({slug:'alex-chen'},true));
 const previewUrls=await page.evaluate(()=>{
  const savedRoot=root,savedDomain=state.domain,savedPublication=state.publication;const results=[];
  root={location:{origin:'https://ownlybiz.com',hostname:'ownlybiz.com'},obExpertPublicUrl};state.domain={slug:'alex-chen'};state.publication={published:true,public_url:'https://ownlybiz.com/alex-chen'};results.push(publicPreviewUrl());renderSummary();results.push(byId('ob-ww-summary-grid').textContent.includes('alex-chen.ownlybiz.com'));
  state.domain={slug:'alex-chen',custom_domain:'practice.example',verified:true};state.publication.public_url='https://practice.example';results.push(publicWebsiteAddress(),publicPreviewUrl());renderSummary();results.push(byId('ob-ww-summary-grid').textContent.includes('practice.example'));
  state.domain.verified=false;results.push(publicWebsiteAddress());
  root={location:{origin:'https://preview.vercel.app',hostname:'preview.vercel.app'},OWNLYBIZ_IS_STAGING:true,obExpertPublicUrl};results.push(publicWebsiteAddress(),publicPreviewUrl());
  root=savedRoot;state.domain=savedDomain;state.publication=savedPublication;renderSummary();return results;
 });
 assert.deepEqual(previewUrls,['https://alex-chen.ownlybiz.com',true,'https://practice.example','https://practice.example',true,'https://alex-chen.ownlybiz.com','https://alex-chen.ownlybiz.com','https://preview.vercel.app/alex-chen']);
 const legacyCheckStart=calls.length;
 assert.equal(await page.evaluate(async()=>{applyDomainSnapshot({slug:'zz'},true);const available=await checkAddressAvailability('zz');const saved=await saveDomainSlug('zz');applyDomainSnapshot({slug:'alex-chen'},true);return available&&saved;}),true,'existing short labels do not force a rename');
 assert.equal(calls.length,legacyCheckStart,'legacy same-address confirmation performs no request');
 assert.equal(await page.evaluate(()=>checkAddressAvailability('alex-chen')),true);assert.equal(calls.length,legacyCheckStart,'own saved address makes no availability request');
 assert.equal(await page.evaluate(()=>publishWebsite()),false);assert.equal(calls.filter(c=>c.path.includes('publication')).length,0,'header/legacy action lands in address review');assert.equal(await page.evaluate(()=>qa.opened.at(-1)),'overview');
 await address.fill('Bad Name');assert.match(await status.innerText(),/3–63 lowercase/);assert(await page.locator('#ob-ww-address-publish').isDisabled());
 await address.fill('taken-name');await page.waitForFunction(()=>document.getElementById('ob-ww-address-status').textContent.includes('already taken'));assert(await page.locator('#ob-ww-address-publish').isDisabled());
 await address.fill('admin');await page.waitForFunction(()=>document.getElementById('ob-ww-address-status').textContent.includes('reserved'));
 holdSlug='slow-name';await address.fill(holdSlug);await page.waitForFunction(()=>addressAvailability.checking&&addressAvailability.slug==='slow-name');
 while(!heldAvailability) await new Promise(resolve=>setTimeout(resolve,5));
 await address.fill('quick-name');await page.waitForFunction(()=>addressAvailability.available&&addressAvailability.slug==='quick-name');heldAvailability();
 assert.equal(await address.inputValue(),'quick-name');assert.match(await status.innerText(),/Available/);
 await address.fill('race-lost');await page.waitForFunction(()=>addressAvailability.available&&addressAvailability.slug==='race-lost');await page.locator('#ob-ww-address-save').click();await page.waitForFunction(()=>!slugSaving);assert.match(await status.innerText(),/just taken/);assert.equal(savedSlug,'alex-chen');
 await address.fill('alex-coaching');await page.waitForFunction(()=>addressAvailability.available&&addressAvailability.slug==='alex-coaching');
 await page.locator('#draft').fill('My unsaved introduction');await page.locator('#draft').focus();holdWebsite=true;
 const saving=page.evaluate(()=>saveDomainSlug('alex-coaching'));
 while(!releaseWebsite) await new Promise(resolve=>setTimeout(resolve,5));
 await page.locator('#draft').fill('My newer unsaved introduction');releaseWebsite();holdWebsite=false;
 assert.equal(await saving,true);assert.equal(await page.locator('#draft').inputValue(),'My newer unsaved introduction');assert.equal(await page.evaluate(()=>document.activeElement.id),'draft','address revision refresh preserves editor focus');assert.equal(await page.evaluate(()=>state.dirty),true);
 assert.equal(await page.evaluate(()=>state.revision),'rev-address-alex-coaching');assert.equal(await page.evaluate(()=>state.legacyProfile.slug),'alex-coaching','legacy publication callbacks receive the confirmed slug');
 await page.screenshot({path:'/tmp/ownlybiz-address-desktop.png'});
 await page.setViewportSize({width:390,height:844});await page.screenshot({path:'/tmp/ownlybiz-address-mobile.png'});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'mobile address card fits viewport');
 const beforePublish=calls.length;await page.locator('#ob-ww-address-publish').click();await page.waitForFunction(()=>state.publication.published);
 const publishCalls=calls.slice(beforePublish);assert.deepEqual(publishCalls.map(c=>[c.method,c.path]),[['PATCH','/api/website/me'],['POST','/api/website/me/publication']]);
 assert.equal(publishCalls[0].body.base_revision,'rev-address-alex-coaching');assert.equal(publishCalls[0].body.changes.body,'My newer unsaved introduction');assert.equal(publishCalls[1].body.base_revision,'rev-content');
 const urls=await page.evaluate(()=>{
  const prod={origin:'https://ownlybiz.com',hostname:'ownlybiz.com'},stage={origin:'https://preview.vercel.app',hostname:'preview.vercel.app'};
  return [obExpertPublicUrl('alex',{},prod),obExpertPublicUrl({slug:'alex',primary_domain:{custom_domain:'practice.example',verified:true}}, {},prod),obExpertPublicUrl({slug:'alex',primary_domain:{custom_domain:'practice.example',verified:false}}, {},prod),obExpertPublicUrl({slug:'alex',primary_domain:{custom_domain:'practice.example',verified:true}}, {OWNLYBIZ_IS_STAGING:true},stage),obExpertPublicUrl('luna',{_currentExpert:{slug:'luna',domain_custom:'lunapsychics.com',domain_ssl:1}},prod),obExpertPublicUrl('zz',{},prod),obExpertPublicUrl('a-',{},prod),obExpertPublicUrl('alex',{_currentExpert:{slug:'other',domain_custom:'other.example',domain_ssl:1}},prod)];
 });
 assert.deepEqual(urls,['https://alex.ownlybiz.com','https://practice.example','https://alex.ownlybiz.com','https://preview.vercel.app/alex','https://lunapsychics.com','https://zz.ownlybiz.com','','https://alex.ownlybiz.com']);
 // The review action also saves a changed address directly before publication.
 published=false;revision='rev-republish';
 await page.evaluate(()=>{state.publication.published=false;state.revision='rev-republish';updateAddressReview();});
 await address.fill('direct-publish');await page.waitForFunction(()=>addressAvailability.available&&addressAvailability.slug==='direct-publish');
 await page.locator('#draft').fill('Content saved with a new address');
 const directStart=calls.length;await page.locator('#ob-ww-address-publish').click();await page.waitForFunction(()=>state.publication.published);
 const direct=calls.slice(directStart);assert.deepEqual(direct.map(c=>[c.method,c.path]),[['GET','/api/domains/check-slug'],['PUT','/api/domains/me/slug'],['GET','/api/domains/me'],['GET','/api/website/me'],['PATCH','/api/website/me'],['POST','/api/website/me/publication']]);
 assert.equal(direct[4].body.base_revision,'rev-address-direct-publish');
 // Teardown fences an old availability response from the next account.
 holdSlug='identity-name';heldAvailability=null;await address.fill(holdSlug);
 while(!heldAvailability) await new Promise(resolve=>setTimeout(resolve,5));
 await page.evaluate(()=>{qa.current=false;clearDomainSnapshot();});heldAvailability();
 await page.waitForTimeout(30);assert.equal(await address.inputValue(),'');assert.equal(await page.evaluate(()=>addressAvailability.available),false);
 assert.deepEqual(errors,[]);console.log(JSON.stringify({status:'PASS',checks:['existing address skips check','publish action reviews address','exact validation','taken/reserved errors','stale availability ignored','save race preserves draft','revision refresh preserves newest draft and focus','save/publish use fresh revisions','mobile layout','production/subdomain/custom/staging URLs','native Domains editor and confirmed URL','canonical Overview public address','Website button and copy targets','legacy publication URL normalization'],screenshots:['/tmp/ownlybiz-address-desktop.png','/tmp/ownlybiz-address-mobile.png']}));
}finally{heldAvailability?.();releaseWebsite?.();await browser.close();await new Promise(resolve=>server.close(resolve));}
