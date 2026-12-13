import { createHash } from 'node:crypto';
import { htmlTokens, elementRange } from './build-expert-shell.mjs';

const digest = value => createHash('sha256').update(value).digest('hex');
function uniqueSlice(source, start, end) {
  const a=source.indexOf(start), b=source.indexOf(end,a+start.length);
  if(a<0 || b<a || source.indexOf(start,a+start.length)>=0) throw new Error('Features extraction boundary changed: '+start);
  return source.slice(a,b);
}
function element(source,id) { const r=elementRange(source,id); return source.slice(r.start,r.end); }
function assert(condition,message) { if(!condition) throw new Error('Features shell: '+message); }

// Public platform documents register this before legacy SPA click listeners.
// Native default navigation keeps modifier clicks, target/download and browser
// back/forward semantics. Stopping propagation prevents inline showMktPage calls.
export const featuresDocumentNavigation = `(function(){
  'use strict';
  if(window.__obFeaturesDocumentNavigation) return;
  window.__obFeaturesDocumentNavigation=true;
  document.addEventListener('click',function(event){
    var link=event.target && event.target.closest ? event.target.closest('a[href]') : null;
    if(!link || event.defaultPrevented) return;
    var target;
    try { target=new URL(link.getAttribute('href'),location.href); } catch(e) { return; }
    if(target.origin!==location.origin || target.username || target.password) return;
    if(!/^(?:\\/|\\/(?:how|features|pricing|experts|contact|blog|terms|privacy)\\/?|\\/legal\\/(?:terms|privacy|independent-professional-terms|platform-policy)\\/?)$/.test(target.pathname) && !/^\\/blog\\/[a-z0-9]+(?:-[a-z0-9]+)*\\/?$/.test(target.pathname)) return;
    if([...target.searchParams.keys()].some(function(key){return !/^(?:utm_(?:source|medium|campaign|term|content|id|source_platform|creative_format|marketing_tactic)|gclid|dclid|fbclid|msclkid|gbraid|wbraid)$/.test(key);})) return;
    event.stopImmediatePropagation();
  },true);
})();\n`;

export function buildFeaturesShell(source) {
  const files=new Map();
  const resource=(contents,extension) => {
    const name='assets/ownlybiz-public/'+digest(contents)+'.'+extension;
    files.set(name,contents);return '/'+name;
  };
  let feature=element(source,'mkt-page-features');
  assert((feature.match(/<h1\b/gi)||[]).length===1,'requires exactly one authored H1');
  assert(!/<!--OB_[A-Z_]+(?:START|END)-->/.test(feature.replace(/<!--OB_WRITTEN_ANSWERS_(?:START|END)-->/g,'')),'new offer placeholders require explicit server rendering');
  feature=feature.replace('class="mkt-page"','class="mkt-page active"');
  let nav=element(source,'mkt-nav');
  nav=nav.replace(/class="mkt-nav-link active"/g,'class="mkt-nav-link"')
    .replace(/class="mkt-nav-link" href="\/features"/,'class="mkt-nav-link active" href="/features" aria-current="page"');
  function documentLinks(markup) {
    return markup.replace(/<button([^>]*?) onclick="switchView\(2\)"([^>]*)>([\s\S]*?)<\/button>/g,'<a$1 href="/signup"$2>$3</a>')
      .replace(/href="#" onclick="showMktPage\('login'\);return false;"/g,'href="/login"')
      .replace(/ onclick="showMktPage\('[a-z]+'\);?(?:return false;)?"/g,'');
  }
  feature=documentLinks(feature);nav=documentLinks(nav);
  nav=nav.replace(' onclick="toggleMktMenu()"','');
  assert(!/\son[a-z]+\s*=|href="#"/.test(nav+feature),'unresolved application navigation');
  // Exact static cascade, separated from page content. Keep all styles for this
  // first isolation so unrelated style cleanup cannot change the approved UI.
  const styleTokens=htmlTokens(source).filter(t=>t.type==='raw'&&/^<style\b/i.test(t.value));
  const css=styleTokens.map(t=>{
    const m=t.value.match(/^<style\b([^>]*)>([\s\S]*?)<\/style\s*>$/i);
    assert(m&&!/\b(?:media|disabled|scoped)\b/i.test(m[1]),'stylesheet attributes require explicit preservation');
    assert(!/@import\b/i.test(m[2]),'CSS import order needs explicit handling');
    return m[2];
  }).join('\n');
  const cssUrl=resource(css,'css');
  const fontTags=htmlTokens(source).filter(t=>t.type==='tag'&&/^<link\b/.test(t.value)&&/https:\/\/fonts\.(?:googleapis|gstatic)\.com\//.test(t.value)).map(t=>t.value).join('\n');
  const api=source.match(/window\.OWNLYBIZ_API_URL='(https:\/\/[^']+)'/)?.[1];
  const staging=source.match(/window\.OWNLYBIZ_IS_STAGING=(true|false);/)?.[1] || 'false';
  assert(api,'environment API constant missing');
  const bootstrap=`window.OWNLYBIZ_API_URL=${JSON.stringify(api)};window._OB_BACKEND=window.OWNLYBIZ_API_URL;window.OWNLYBIZ_IS_STAGING=${staging};window.obPlatformRouteRoots={how:1,features:1,pricing:1,experts:1,contact:1,blog:1,legal:1,terms:1,privacy:1};`;
  // Storage helpers and their callers belong to the same generated consent module.
  const consentBody=uniqueSlice(source,'  var expertSessionChoices = Object.create(null);','  function requestRows(items, mode){');
  const bootMarkers=[...source.matchAll(/^([\t ]*function boot\(\)\{\n)[\t ]*renderLegalPage\(\);\n/gm)];
  assert(bootMarkers.length===1,'requires exactly one legal and consent boot function');
  const boot=bootMarkers[0];
  const consentBoot=uniqueSlice(source,boot[0],'})();\n</script>').replace(boot[0],boot[1]);
  const consent=`(function(){\n'use strict';\nif(document.documentElement.getAttribute('data-ob-marketing-public')!=='1'||window.__obFeaturesPublicConsent) return;\nwindow.__obFeaturesPublicConsent=true;\nvar CONSENT_KEY='ob_privacy_consent_v1';\nvar API=String(window.OWNLYBIZ_API_URL).replace(/\\/+$/,'')+'/api';\n// The handler stamps only eligible public platform documents.\nfunction dedicatedExpertHost(){return false;}\nfunction expertPrivacyScope(){return '';}\nfunction expertSiteContext(){return false;}\n${consentBody}${consentBoot}})();\n`;
  const consentUrl=resource(consent,'js');
  // Preserve the existing internal pageview and the platform GA configuration
  // bridge. The expert/direct-provider loader is deliberately outside this
  // platform document; provider activation remains owned by the unchanged tracker.
  const analyticsCommon=uniqueSlice(source,'\t  function gaId(value){','  function setMeta(name, content){');
  const platformGa=uniqueSlice(source,'\t  function loadGa4(id, scope){','\t    if(!analyticsAllowed()){')+'\t    return;\n\t  }\n';
  const analyticsFlush=uniqueSlice(source,'\t  window.obLoadGa4 = loadGa4;','  function visitorId(){');
  const analyticsBody=uniqueSlice(source,'  function visitorId(){','  window.obApplyExpertSeoAndAnalytics = function(data,options){')
    .replace('\t      if(cfg && cfg.seo) applyPlatformSeo(cfg.seo);\n','');
  const analytics=`(function(){
'use strict';
if(document.documentElement.getAttribute('data-ob-marketing-public')!=='1'||window.__obFeaturesPublicAnalytics)return;
window.__obFeaturesPublicAnalytics=true;
var API=String(window.OWNLYBIZ_API_URL).replace(/\\/+$/,'')+'/api';
function publicSlug(){return '';}
function isExpertRoute(){return false;}
${analyticsCommon}${platformGa}${analyticsFlush}${analyticsBody}
document.addEventListener('ob:public-route',function(){trackPageview();});
function boot(){loadPlatformConfig();trackPageview();}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
})();\n`;
  const analyticsUrl=resource(analytics,'js');
  const menu=`(function(){
'use strict';
if(document.documentElement.getAttribute('data-ob-marketing-public')!=='1')return;
function boot(){
 var menu=document.getElementById('mkt-menu'),button=document.getElementById('mkt-hamburger');
 function setOpen(open){menu.classList.toggle('mobile-open',open);button.classList.toggle('open',open);button.setAttribute('aria-expanded',String(open));}
 button.addEventListener('click',function(){setOpen(button.getAttribute('aria-expanded')!=='true');});
 document.addEventListener('keydown',function(event){if(event.key==='Escape'&&button.getAttribute('aria-expanded')==='true'){setOpen(false);button.focus();}});
 window.addEventListener('pageshow',function(){setOpen(false);});
 document.addEventListener('ob:public-route',function(){setOpen(false);});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
})();\n`;
  const menuUrl=resource(menu,'js');
  const navigationUrl=resource(featuresDocumentNavigation,'js');
  const html=`<!doctype html>
<html lang="en" data-ob-features-public="1" data-ob-marketing-public="1"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<title>Ownlybiz Features - Websites, Payments, Sessions, and Email</title>
<meta name="theme-color" content="#0B0908"><link rel="icon" href="/favicon.svg" type="image/svg+xml">
${fontTags}
<link rel="stylesheet" href="${cssUrl}">
<link rel="stylesheet" href="/assets/platform-consent.css">
<script id="ob-features-runtime">${bootstrap}</script>
<script defer src="${consentUrl}"></script>
<script defer src="/assets/platform-tracking.js"></script>
<script defer src="${analyticsUrl}"></script>
<script defer src="${menuUrl}"></script>
<script type="module" src="/assets/marketing-campaign-links.mjs"></script>
</head><body class="ownly-ready"><div class="view-panel active" id="view-1">
${nav}
${feature}
</div></body></html>\n`;
  assert(Buffer.byteLength(html)<25000,'HTML budget');
  assert((html.match(/<h1\b/gi)||[]).length===1,'final H1 count');
  files.set('data/features-public.html',html);
  return {html,files,navigationUrl,manifest:{version:1,sourceSha256:digest(source),htmlSha256:digest(html),htmlBytes:Buffer.byteLength(html),styleBlocks:styleTokens.length,cssBytes:Buffer.byteLength(css),cssUrl,consentUrl,consentBodySha256:digest(consentBody),consentBootSha256:digest(consentBoot),analyticsUrl,analyticsBodySha256:digest(analyticsBody),menuUrl,navigationUrl}};
}
