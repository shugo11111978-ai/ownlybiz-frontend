import {mountPublicPage} from './public-pages.mjs';
import {normalizePath,eligiblePublicUrl,ordinaryLinkClick,validRoute,ROUTE_MEDIA} from './public-route-contract.mjs';

function requiresFreshPasswordDocument(path) {
  return ['/login','/signup'].includes(path) && ['ob-platform-google-tag','ob-platform-gtm','ob-platform-meta-pixel','ob-platform-tiktok-pixel','ob-platform-linkedin-insight'].some(id=>document.getElementById(id));
}

// This router owns only documents explicitly stamped by the public HTTP handler.
// It calls native history/fetch methods; it never installs global wrappers.
function boot() {
  if (document.documentElement.getAttribute('data-ob-marketing-public')!=='1') return;
  const node=document.getElementById('ob-public-application-data'),root=document.getElementById('ob-public-route');
  if (!node || !root) return;
  const data=JSON.parse(node.textContent);
  if (data.version!==1 || !data.routes || !Array.isArray(data.articles)) return;
  const routes=new Map(Object.entries(data.routes)),paths=new Set([...routes.keys(),...data.articles]);
  let currentPath=normalizePath(location.pathname),currentSearch=location.search,cleanup=()=>{},mounted=false,pending=null,generation=0;
  let current=routes.get(currentPath);
  // Direct article HTML is already server rendered; only its controller name is
  // needed until a future explicit article navigation requests the JSON contract.
  if (!current && data.articles.includes(currentPath)) current={path:currentPath,page:'blog'};
  if (!current) return;
  const status=document.createElement('div');status.id='ob-public-route-status';status.setAttribute('role','status');status.hidden=true;document.body.append(status);
  function unmount() {
    const release=cleanup;cleanup=()=>{};mounted=false;root.inert=true;release();
  }
  function mount(route,url=new URL(location.href)) {
    cleanup=mountPublicPage(root,route,{url,navigate:target=>{
      const eligible=eligiblePublicUrl(target.href,location.href,paths);
      if (eligible) return navigate(eligible);
      native(target,false);
    }});mounted=true;root.inert=false;
  }
  const native=(url,pop,replace=false)=>pop?location.reload():replace?location.replace(url.href):location.assign(url.href);
  function busy(value) { root.setAttribute('aria-busy',String(value));status.hidden=!value;status.textContent=value?'Opening guide…':''; }
  function updateMeta(attribute,key,value) {
    let meta=document.head.querySelector(`meta[${attribute}="${key}"]`);
    if (!meta) {meta=document.createElement('meta');meta.setAttribute(attribute,key);document.head.append(meta);}
    meta.content=value;
  }
  function metadata(route) {
    document.title=route.title;
    updateMeta('name','description',route.description);updateMeta('name','robots',route.robots);
    for (const [key,value] of Object.entries({'og:title':route.title,'og:description':route.description,'og:url':route.canonical,'og:image':route.image,'og:type':route.type})) updateMeta('property',key,value);
    updateMeta('name','twitter:card',route.twitterCard);updateMeta('name','twitter:title',route.title);updateMeta('name','twitter:description',route.description);updateMeta('name','twitter:image',route.image);
    let canonical=document.head.querySelector('link[rel="canonical"]');if (!canonical) {canonical=document.createElement('link');canonical.rel='canonical';document.head.append(canonical);}canonical.href=route.canonical;
    document.getElementById('ob-blog-schema')?.remove();
    if (route.schema) {const schema=document.createElement('script');schema.id='ob-blog-schema';schema.type='application/ld+json';schema.textContent=JSON.stringify(route.schema);document.head.append(schema);}
  }
  function activeNavigation(route) {
    for (const link of document.querySelectorAll('#mkt-nav a[href]')) {
      const path=normalizePath(new URL(link.href,location.href).pathname);
      const active=path===(route.page==='home'?'/':route.page==='blog'?'/blog':route.path);
      link.classList.toggle('active',active);if (active) link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
    }
    document.body.classList.toggle('ob-legal-route',route.page==='legal');
    document.body.classList.toggle('ob-signup-route',route.page==='signup');
  }
  function saveScroll() {
    if (!mounted || normalizePath(location.pathname)!==currentPath) return;
    const state=history.state||{};
    history.replaceState({...state,obPublic:true,scroll:[window.scrollX,window.scrollY]},'',location.href);
  }
  function position(url,pop,state) {
    let target=null;
    if (url.hash) {try {target=document.getElementById(decodeURIComponent(url.hash.slice(1)));} catch (_) {}}
    const focus=target||root.querySelector('h1,h2')||root;
    if (!focus.hasAttribute('tabindex')) focus.setAttribute('tabindex','-1');
    focus.focus({preventScroll:true});
    if (pop && Array.isArray(state?.scroll)) window.scrollTo({left:state.scroll[0],top:state.scroll[1],behavior:'instant'});
    else if (target) target.scrollIntoView({behavior:'instant',block:'start'});
    else window.scrollTo({left:0,top:0,behavior:'instant'});
  }
  function fragment(route) {
    if (!validRoute(route,route.path)) throw new Error('Invalid public route');
    const template=document.createElement('template');template.innerHTML=route.content;
    if (template.content.querySelector('script,iframe,object,embed,base,meta,link')) throw new Error('Invalid public fragment');
    for (const element of template.content.querySelectorAll('*')) for (const attr of element.attributes) {
      if (/^on/i.test(attr.name) || ((attr.name==='href'||attr.name==='src') && /^\s*javascript:/i.test(attr.value))) throw new Error('Invalid public action');
    }
    return template.content;
  }
  async function navigate(url,{pop=false,state=null}={}) {
    const id=++generation;pending?.abort();pending=new AbortController();const signal=pending.signal;
    const path=normalizePath(url.pathname);
    // Retire previously loaded marketing code before inserting a password form.
    if (requiresFreshPasswordDocument(path)) {unmount();native(url,pop);return;}
    let committed=false;
    try {
      if (path===currentPath && url.search===currentSearch && pop) {if (!mounted) mount(current,url);position(url,true,state);busy(false);return;}
      if (!pop) saveScroll();
      // Accepted departure ends outgoing auth/form/media ownership immediately,
      // before the first article await or any history-return continuation.
      // The persistent header remains usable while old content is inert.
      unmount();
      let route=routes.get(path);
      if (!route) {
        busy(true);
        const response=await fetch(url.pathname+url.search,{headers:{Accept:ROUTE_MEDIA},credentials:'same-origin',cache:'no-store',signal});
        if (!response.ok || response.redirected || new URL(response.url).origin!==location.origin || normalizePath(new URL(response.url).pathname)!==path || response.headers.get('Content-Type')?.split(';')[0]!==ROUTE_MEDIA) throw new Error('Invalid route response');
        const payload=await response.json();
        if (payload.version!==1 || !validRoute(payload.route,path)) throw new Error('Invalid route contract');
        route=payload.route;
      }
      if (signal.aborted || id!==generation) return;
      const content=fragment(route);
      root.replaceChildren(content);
      // Controllers (especially signup) must observe their committed destination
      // and query, never the URL of the page they just replaced.
      if (!pop) {history.pushState({obPublic:true,scroll:[0,0]},'',url.pathname+url.search+url.hash);committed=true;}
      currentPath=path;currentSearch=url.search;current=route;metadata(route);activeNavigation(route);
      mount(route,url);busy(false);
      document.dispatchEvent(new Event('ob:marketing-links-ready'));
      document.dispatchEvent(new CustomEvent('ob:public-route',{detail:{path,page:route.page}}));
      position(url,pop,state);
    } catch (_) {
      if (signal.aborted || id!==generation) return;
      busy(false);native(url,pop,committed);
    }
  }
  try {mount(current);} catch (_) {
    // A broken initial controller never starts an automatic reload loop.
    status.hidden=false;status.textContent='This page could not finish opening. Reload to try again.';
    return;
  }
  activeNavigation(current);
  const offer=window.__OB_PUBLIC_OFFER__,ui=window.OB_SUBSCRIPTION_OFFER;
  const signup=document.querySelector('#mkt-nav-actions .btn');
  if (signup && ui) {
    const available=ui.valid(offer) && !ui.unavailable(offer) && offer.signup_available===true;
    signup.textContent=available?(offer.signup_requires_approval===true?'Apply to join':'Start Free Trial'):'Review current plans';
    signup.href=available?'/signup':'/pricing';
  }
  history.scrollRestoration='manual';saveScroll();
  let scrollFrame=0;
  window.addEventListener('scroll',()=>{if (!scrollFrame) scrollFrame=requestAnimationFrame(()=>{scrollFrame=0;saveScroll();});},{passive:true});
  document.addEventListener('click',event=>{
    const link=event.target.closest?.('a[href]');if (!link || !ordinaryLinkClick(event,link)) return;
    const href=link.getAttribute('href');if (!href || href.startsWith('#')) return;
    const url=eligiblePublicUrl(href,location.href,paths);if (!url) return;
    if (url.pathname===location.pathname && url.search===location.search && url.hash) return;
    event.preventDefault();navigate(url);
  });
  window.addEventListener('popstate',event=>{
    const url=eligiblePublicUrl(location.href,location.href,paths);
    if (!url) {++generation;pending?.abort();unmount();location.reload();return;}
    navigate(url,{pop:true,state:event.state});
  });
  window.addEventListener('pagehide',()=>{++generation;pending?.abort();unmount();busy(false);});
  window.addEventListener('pageshow',event=>{
    if (!event.persisted) return;
    const url=eligiblePublicUrl(location.href,location.href,paths);
    if (!url) {location.reload();return;}
    // BFcache can preserve a document during an unfinished popstate fetch.
    // Reconcile the actual restored URL rather than reviving the old controller.
    navigate(url,{pop:true,state:history.state});
  });
  document.dispatchEvent(new Event('ob:marketing-links-ready'));
}
if (document.readyState==='loading') document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
