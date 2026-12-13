import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const artifactDirectory=process.env.OWNLYBIZ_TEST_ARTIFACT_DIR || '/tmp';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.OWNLYBIZ_PLAYWRIGHT_PATH || 'playwright');
const source=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
function script(id){const match=source.match(new RegExp('<script id="'+id+'">([\\s\\S]*?)<\\/script>'));assert(match,id);return match[1];}
function style(id){const match=source.match(new RegExp('<style id="'+id+'">([\\s\\S]*?)<\\/style>'));assert(match,id);return match[1];}
const editorStart=source.indexOf('<div class="db-tab-panel" id="db-panel-website-editor">');
const editor=source.slice(editorStart,source.indexOf('\n    </main>',editorStart));
const css=style('ownlybiz-website-workspace-v2-style')+style('ownlybiz-launch-center-v1-css');
const wizard=script('ownlybiz-launch-center-v1');
assert.doesNotMatch(wizard,/MutationObserver|window\.fetch\s*=(?!=)|window\.dbNav\s*=(?!=)|wrapFetch|wrapDbNav/);
assert.doesNotMatch(wizard,/Publish website is locked|finish onboarding before publishing/);
const browser=await chromium.launch({headless:true,...(process.env.OWNLYBIZ_CHROME_PATH?{executablePath:process.env.OWNLYBIZ_CHROME_PATH}:{})});
const context=await browser.newContext({viewport:{width:1150,height:900}});
const outbound=[];
await context.route('**/*',route=>{if(route.request().isNavigationRequest()&&route.request().url().startsWith('http://localhost/'))return route.fulfill({contentType:'text/html',body:`<html><head><style>:root{--text:#241a15;--text-mid:#746459;--white:#fffdf8;--gray-200:#ddcfc1;--gray-400:#86796d;--gray-500:#71665a;--brown:#241a15;--lime:#c8ff3d;--font-body:Arial;--font-head:Arial;--font-mono:monospace}*{box-sizing:border-box}body{margin:0;padding:24px;background:#f7f1e8;font:16px Arial;color:var(--text)}.db-tab-panel{display:none}.db-tab-panel.active{display:block}.settings-field-input{padding:13px;border:1px solid var(--gray-200);border-radius:10px;background:var(--white);color:var(--text)}button{cursor:pointer}button:disabled{cursor:default;opacity:.6}${css}</style></head><body><div id="view-3" class="view-panel active"><div class="dashboard-layout"><h1 id="db-page-title">Dashboard</h1><nav hidden><button class="db-nav-item" data-ob-panel="overview">Dashboard</button><button class="db-nav-item" data-ob-panel="website-editor">Website</button><button class="db-nav-item" data-ob-panel="payments">Payments</button></nav><main><section id="db-panel-overview" class="db-tab-panel active"><div class="db-content"></div></section>${editor}</main></div></div></body></html>`});outbound.push(route.request().url());return route.abort();});
const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
async function setup({verified=true,published=false,title=''}={}){
 await page.goto('http://localhost/dash/alex-chen');
 await page.evaluate(({verified,published,title})=>{
  const clone=v=>JSON.parse(JSON.stringify(v));
  window.OWNLYBIZ_API_URL='http://localhost';window.OWNLYBIZ_IS_STAGING=true;window.__OB_TEST_HOOKS__={};window._dashSlug='alex-chen';window._myExpertSlug='alex-chen';
  sessionStorage.setItem('ob_t','launch-token');sessionStorage.setItem('ob_u',JSON.stringify({id:'expert1',role:'expert',name:'Alex Chen'}));
  window.qa={calls:[],toasts:[],navigation:[],components:{},verified,revision:1,slug:'alex-chen',published,approval:true,failSaveOnce:false,payments:false,domain:'',domainSsl:0,metaTitle:'',metaDescription:'',hours:[],provider:{ready:false},rates:{chat_pm:1,voice_pm:2,video_pm:3,chat_enabled:true,voice_enabled:true,video_enabled:true}};
  window.qa.doc={identity:{display_name:'Alex Chen',professional_title:title,short_intro:'',primary_specialty:''},design:{template_id:'ownly-practice-focus-v1',mode:'light',layout:'split',palette_id:'warm',tokens:{accent:'#C4622D',action:'#C8FF3D',status:'#637653'}}};
  const envelope=()=>({revision:'revision-'+qa.revision,document:clone(qa.doc),domain:{slug:qa.slug},publication:{published:qa.published,readiness:{ready:!!qa.doc.identity.professional_title && qa.verified && qa.approval,checks:[{id:'approval',ready:qa.approval,label:'Your expert profile needs approval'},{id:'email',ready:qa.verified,label:'Verify your email'},{id:'public_identity',ready:!!qa.doc.identity.professional_title,label:'Enter your professional title'}]}},capabilities:{editing:{status:'available'},publication:{status:'available'},custom_pages:{status:'available',plan:'scale',limit:8}},concurrency:{writes_enabled:true}});
  window.obResolveAuthToken=()=>sessionStorage.getItem('ob_t') || '';window.obSupportSessionActive=()=>false;window.obIsMiniSuiteRoute=()=>false;window.obPublicApplyAccepted=()=>true;window.obPublicExpertRenderCurrent=()=>true;
  window._applyExpertWebsite=()=>{};window.selectTheme=()=>{};window.obLoadContentPagesEditor=()=>{};window.obCollectWebsiteContentPages=()=>[];window.toast=(m,k)=>qa.toasts.push({m,k});window.confirm=()=>true;
  window.obExpertPublicUrl=slug=>'http://localhost/'+slug;
  window.OB_CLIENT_CONTEXT={capture:scope=>({scope,token:obResolveAuthToken(),role:'expert',principal:'expert1',principalKey:'expert1',signal:new AbortController().signal}),isCurrent:op=>op.token===obResolveAuthToken(),register:(key,hooks)=>{qa.components[key]=hooks;}};
  window.obPhase1OpenSetting=block=>qa.navigation.push({setting:block});window.OBEmailCenterV1={open:tab=>qa.navigation.push({email:tab})};
  window.dbNav=(el,panel)=>{qa.navigation.push({panel});document.querySelectorAll('.db-tab-panel').forEach(n=>n.classList.toggle('active',n.id==='db-panel-'+panel));window.dispatchEvent(new CustomEvent('ownlybiz:dashboard-panel-changed',{detail:{to:panel}}));return true;};
  const response=(value,status=200)=>({ok:status>=200&&status<300,status,headers:{get:()=> '"revision-'+qa.revision+'"'},json:async()=>clone(value)});
  window.fetch=async(url,options={})=>{
   const parsed=new URL(String(url),location.origin),path=parsed.pathname,method=options.method || 'GET',body=options.body?JSON.parse(options.body):null;qa.calls.push({path,method,body,published:qa.published});
   if(path==='/api/auth/me')return response({user:{id:'expert1',role:'expert',name:qa.doc.identity.display_name,is_verified:qa.verified?1:0},profile:{timezone:'UTC',slug:qa.slug,approval_status:'approved',title:qa.doc.identity.professional_title,website_published:qa.published?1:0,payments_enabled:qa.payments,domain_custom:qa.domain,domain_ssl:qa.domainSsl,meta_title:qa.metaTitle,meta_description:qa.metaDescription},availability:qa.hours});
   if(path==='/api/experts/rates')return qa.failOptional?response({},503):response({rates:qa.rates});
   if(path==='/api/experts/me/email-center/settings'){if(qa.holdEmail)return new Promise(resolve=>{qa.releaseEmail=()=>resolve(response({provider:{ready:true}}));});return qa.failOptional?response({},503):response({provider:qa.provider});}
   if(path==='/api/domains/me')return response({slug:qa.slug});
   if(path==='/api/domains/check-slug'){let slug=parsed.searchParams.get('slug');return response({slug,available:slug!=='taken-name',code:slug==='taken-name'?'expert_slug_taken':''});}
   if(path==='/api/domains/me/slug'){qa.slug=body.slug;qa.revision++;return response({slug:qa.slug,success:true});}
   if(path==='/api/website/me' && method==='GET')return response({website:envelope()});
   if(path==='/api/website/me' && method==='PATCH'){if(qa.failSaveOnce){qa.failSaveOnce=false;return response({error:'Temporary save failure. Please try again.'},503);}if(body.base_revision!=='revision-'+qa.revision)return response({error:'Revision conflict'},409);qa.doc=clone(body.changes);qa.revision++;return response({website:envelope()});}
   if(path==='/api/website/me/publication'){if(body.base_revision!=='revision-'+qa.revision)return response({error:'Revision conflict'},409);qa.published=true;qa.revision++;return response({website:envelope()});}
   if(path==='/api/legal/acceptance' || path==='/api/auth/resend-verification')return response({success:true});
   return response({error:'Unexpected fixture request'},404);
  };
  window.qa.originalFetch=window.fetch;window.qa.originalNav=window.dbNav;
 },{verified,published,title});
 await page.addScriptTag({content:fs.readFileSync(new URL('../assets/expert-timezone.js',import.meta.url),'utf8')});
 await page.addScriptTag({content:script('ownlybiz-rate-and-session-status-policy-20260827')});
 await page.addScriptTag({content:script('ownlybiz-expert-phase0-integrity-20260913')});
 await page.addScriptTag({content:script('ownlybiz-website-workspace-v2-runtime')});
 await page.evaluate(()=>{qa.originalFetch=fetch;qa.originalNav=dbNav;});
 await page.addScriptTag({content:wizard});
 await page.waitForSelector(published && title ? '[aria-label="Grow your practice"]' : '#ob-launch-name');
 assert.deepEqual(errors,[],'launch fixture loads every required production dependency');
}
try{
 await setup();
 assert.equal(await page.evaluate(()=>qa.originalFetch===fetch&&qa.originalNav===dbNav),true,'wizard owns no loader or navigation wrappers');
 assert.equal(await page.locator('[data-ob-launch-action=minimize]').count(),0);
 await page.locator('[data-ob-launch-action=continue]').click();assert.match(await page.locator('#ob-launch-feedback').innerText(),/professional title/);
 await page.locator('#ob-launch-title').fill('Career coach');
 await page.screenshot({path:path.join(artifactDirectory,'ownlybiz-launch-basics.png')});
 await page.evaluate(()=>{qa.failSaveOnce=true;});
 await page.locator('[data-ob-launch-action=continue]').click();await page.waitForFunction(()=>document.querySelector('#ob-launch-feedback')?.textContent.includes('Temporary save failure'));
 assert.equal(await page.locator('#ob-launch-title').inputValue(),'Career coach','failed save retains entered basics for retry');
 await page.locator('[data-ob-launch-action=continue]').click();await page.waitForSelector('#ob-launch-address-input');
 assert.equal(await page.locator('#ob-launch-address-input').inputValue(),'alex-chen');
 await page.locator('#ob-launch-address-input').fill('taken-name');await page.waitForFunction(()=>document.querySelector('#ob-launch-address-status').textContent.includes('already taken'));
 await page.locator('[data-ob-launch-action=continue]').click();await page.waitForFunction(()=>document.querySelector('#ob-launch-feedback')?.textContent.includes('taken'));
 assert.equal(await page.evaluate(()=>qa.published),false);
 await page.locator('#ob-launch-address-input').fill('alex-coaching');await page.waitForFunction(()=>document.querySelector('#ob-launch-address-status').textContent.includes('Available'));
 await page.setViewportSize({width:390,height:844});await page.screenshot({path:path.join(artifactDirectory,'ownlybiz-launch-address-mobile.png')});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await page.locator('[data-ob-launch-action=continue]').click();await page.waitForSelector('#ob-launch-legal-confirm');
 assert.equal(await page.evaluate(()=>location.pathname),'/dash/alex-coaching','renaming at the dashboard root updates the route');
 await page.locator('[data-ob-launch-action=publish]').click();assert.match(await page.locator('#ob-launch-feedback').innerText(),/acknowledgement/);
 await page.evaluate(()=>{qa.approval=false;ownlybizLaunchStatusRefresh(true);});
 await page.waitForFunction(()=>OBWebsiteWorkspace.launchState().readiness.checks.some(c=>c.id==='approval'&&!c.ready));
 await page.locator('#ob-launch-legal-confirm').check();await page.locator('[data-ob-launch-action=publish]').click();assert.match(await page.locator('#ob-launch-feedback').innerText(),/profile needs approval/);
 await page.evaluate(()=>{qa.approval=true;ownlybizLaunchStatusRefresh(true);});await page.waitForFunction(()=>OBWebsiteWorkspace.launchState().readiness.ready);
 await page.locator('#ob-launch-legal-confirm').check();await page.locator('[data-ob-launch-action=publish]').click();await page.waitForSelector('.ob-launch-success');
 assert.equal(await page.evaluate(()=>qa.published),true);assert.match(await page.locator('.ob-launch-success').innerText(),/alex-coaching/);
 assert.equal(await page.locator('.ob-launch-confetti').count(),1);
 assert.equal(await page.evaluate(()=>qa.calls.some(c=>/stripe|checkout/.test(c.path) || /rates/.test(c.path) && !c.published)),false,'optional setup reads never block or precede publication');
 assert.ok((await page.locator('[data-ob-launch-action=growth]').boundingBox()).height<65,'mobile continue stays a compact button');
 await page.screenshot({path:path.join(artifactDirectory,'ownlybiz-launch-success-mobile.png')});
 await page.locator('[data-ob-launch-action=growth]').click();await page.waitForSelector('[aria-label="Grow your practice"]');
 assert.equal(await page.locator('.ob-launch-success').count(),0,'congratulations are replaced by optional setup');
 await page.waitForSelector('[data-ob-growth-item=rates].done',{state:'attached'});
 assert.match(await page.locator('[data-ob-growth-item=stripe]').innerText(),/Needed to go online/);
 assert.equal(await page.locator('[data-ob-growth-item="email-center"].done').count(),0,'untested provider is not ready');
 assert.equal(await page.evaluate(()=>ownlybizLaunchStatusSnapshot().required.every(item=>item.state==='ready')),true);
 assert.equal(await page.evaluate(()=>ownlybizLaunchStatusSnapshot().optional.every(item=>item.required===false)),true);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await page.screenshot({path:path.join(artifactDirectory,'ownlybiz-growth-mobile.png')});
 await page.locator('[data-ob-launch-action=minimize]').click();await page.waitForSelector('.ob-launch-collapsed');
 await page.evaluate(()=>{qa.components['launch-wizard'].changed();qa.components['website-workspace-v2'].changed({role:'expert',token:obResolveAuthToken()});});
 await page.waitForSelector('.ob-launch-collapsed');assert.equal(await page.locator('.ob-launch-success').count(),0,'returning expert does not repeat congratulations');
 await page.locator('[data-ob-launch-action=expand]').click();await page.waitForSelector('.ob-growth-list');
 await page.locator('[data-ob-launch-action=stripe]').click();assert.equal(await page.evaluate(()=>qa.navigation.at(-1).panel),'payments');
 await page.evaluate(()=>{qa.payments=true;qa.provider={ready:true};qa.hours=[{is_active:1,start_time:'09:00',end_time:'17:00'}];qa.doc.identity.short_intro='I help people move forward.';qa.doc.identity.primary_specialty='Coaching';qa.domain='example.com';qa.domainSsl=0;qa.metaTitle='Practice';qa.metaDescription='Personal coaching';dbNav(null,'overview');});
 await page.waitForFunction(()=>ownlybizLaunchStatusSnapshot().optional.find(item=>item.id==='email-center').state==='ready');
 assert.equal(await page.locator('[data-ob-growth-item=stripe].done').count(),1,'returning from tool reloads authoritative Stripe readiness');
 assert.equal(await page.locator('[data-ob-growth-item=availability].done').count(),1);
 assert.equal(await page.locator('[data-ob-growth-item=domain].done').count(),0,'domain must be verified');
 assert.equal(await page.locator('[data-ob-growth-item=seo].done').count(),0,'search setup waits for verified domain');
 await page.locator('.ob-growth-completed summary').click();
 await page.locator('[data-ob-launch-action=availability]').click();assert.equal(await page.evaluate(()=>qa.navigation.at(-1).setting),'sblock-availability');
 await page.locator('[data-ob-launch-action=email-center]').click();assert.equal(await page.evaluate(()=>qa.navigation.at(-1).email),'settings');
 await page.evaluate(()=>dbNav(null,'overview'));await page.waitForSelector('[data-ob-launch-action=live]');
 const beforeLive=await page.evaluate(()=>qa.calls.filter(call=>call.method!=='GET').length);
 await page.locator('[data-ob-launch-action=live]').click();assert.equal(await page.evaluate(()=>qa.navigation.at(-1).panel),'live-session');
 assert.equal(await page.evaluate(()=>qa.calls.filter(call=>call.method!=='GET').length),beforeLive,'live-room link does not go online or acknowledge completion');
 await page.evaluate(()=>{qa.failOptional=true;dbNav(null,'overview');});await page.waitForSelector('[data-ob-launch-action=refresh]');
 assert.match(await page.locator('[aria-label="Grow your practice"]').innerText(),/Some setup statuses couldn’t be checked/);
 await page.locator('[data-ob-launch-action=minimize]').click();await page.waitForSelector('.ob-launch-collapsed');
 await page.evaluate(()=>{qa.failOptional=false;});
 // A new authentication lifecycle must show unfinished required setup, even if a previous wizard was minimized.
 await page.evaluate(()=>{qa.published=false;qa.doc.identity.professional_title='';qa.components['launch-wizard'].changed();qa.components['website-workspace-v2'].changed({role:'expert',token:obResolveAuthToken()});});await page.waitForSelector('#ob-launch-name');
 assert.equal(await page.locator('[data-ob-launch-action=minimize]').count(),0);
 await page.evaluate(()=>{sessionStorage.setItem('ob_t','rotated-token');qa.components['launch-wizard'].credentialRotated();qa.components['website-workspace-v2'].credentialRotated({role:'expert',token:obResolveAuthToken()});});
 await page.waitForSelector('#ob-launch-name');assert.equal(await page.locator('#ob-launch-feedback').isVisible(),false,'credential rotation resumes after all identity handlers scrub');
 await page.evaluate(()=>{qa.verified=false;ownlybizLaunchStatusRefresh(true);});await page.waitForSelector('[data-ob-launch-action=email]');
 await page.locator('#ob-launch-title').fill('Career coach');await page.locator('[data-ob-launch-action=continue]').click();assert.match(await page.locator('#ob-launch-feedback').innerText(),/Verify your email/);
 await page.evaluate(()=>{qa.published=true;qa.verified=true;qa.doc.identity.professional_title='Career coach';qa.holdEmail=true;ownlybizLaunchStatusRefresh(true);});
 await page.waitForFunction(()=>typeof qa.releaseEmail==='function');
 await page.evaluate(()=>{sessionStorage.removeItem('ob_t');qa.components['launch-wizard'].teardown();qa.releaseEmail();});
 assert.equal(await page.locator('#ob-launch-center-v1').count(),0,'late optional response cannot restore a logged-out expert');
 assert.deepEqual(errors,[]);assert.deepEqual(outbound,[]);
 await page.evaluate(()=>localStorage.removeItem('ob_growth_minimized_v1_expert1'));
 await setup({published:true,title:'Career coach'});
 await page.waitForSelector('.ob-launch-collapsed');
 assert.match(await page.locator('.ob-launch-collapsed').innerText(),/Your website is published/);
 assert.equal(await page.locator('.ob-growth-list').count(),0,'published expert starts with compact optional setup');
 await page.locator('[data-ob-launch-action=expand]').click();await page.waitForSelector('.ob-growth-list');
 assert.deepEqual(errors,[]);assert.deepEqual(outbound,[]);
 console.log(JSON.stringify({status:'PASS',externalRequests:0,checks:['native lifecycle ownership','required expanded wizard','clear missing basics feedback','canonical basics save and failed-save retry','taken address feedback','available address save and revision','root slug rename','mobile width','acknowledgement and actionable publication blockers','publish without Stripe/rates','celebration','post-publish optional checklist','saved readiness and unavailable status','native destinations','minimize and completed-account re-login','no live action on navigation','unfinished next authentication','credential rotation ordering','email gate','logout cleanup'],screenshots:[path.join(artifactDirectory,'ownlybiz-launch-basics.png'),path.join(artifactDirectory,'ownlybiz-launch-address-mobile.png'),path.join(artifactDirectory,'ownlybiz-launch-success-mobile.png'),path.join(artifactDirectory,'ownlybiz-growth-mobile.png')]}));
}finally{await browser.close();}
