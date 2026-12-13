// A signup instance belongs to one committed public navigation. Importing its
// dependencies never downloads the native dashboard/application document.
async function loadSignupModules() {
  return import('./signup-entry.mjs');
}
export function mountPublicSignup(scope, {url=new URL(location.href),load=loadSignupModules}={}) {
  // Removing a script element cannot retire code already executing in this document.
  // Enter signup in a fresh document before loading any password-form modules.
  const vendorIds=['ob-platform-google-tag','ob-platform-gtm','ob-platform-meta-pixel','ob-platform-tiktok-pixel','ob-platform-linkedin-insight'];
  if(vendorIds.some(id=>document.getElementById(id)) && location.pathname.replace(/\/+$/,'')==='/signup'){
    location.replace(location.href);
    return ()=>{};
  }
  let retired=false,handingOff=false,controller=null;
  const native=()=>{
    if (retired || handingOff) return;
    const destination=new URL(location.href);
    if (destination.origin!==url.origin || destination.pathname.replace(/\/+$/,'')!=='/signup') return;
    handingOff=true;destination.searchParams.set('native_signup','1');
    location.replace(destination.href);
  };
  async function start() {
    try {
      const {runtime,experience}=await load();
      if (retired) return;
      if (runtime.nativeRequired()) return native();
      runtime.applyRoute(url);
      controller=experience.create({scope,public:true,onNative:native});
      const result=await controller.start();
      if (!retired && result===false) native();
    } catch (_) {
      if (retired) return;
      controller?.leave();controller=null;
      const host=scope.querySelector('#ob-signup-experience');
      if (!host) return;
      host.replaceChildren();
      const heading=document.createElement('h1');heading.textContent='Signup could not finish opening';
      const message=document.createElement('p');message.textContent='Your signup has not been submitted. Reload the signup page to try again.';
      const link=document.createElement('a');link.textContent='Reload signup';
      const fallback=new URL(url.href);fallback.searchParams.set('native_signup','1');link.href=fallback.href;link.dataset.nativeNavigation='';
      host.append(heading,message,link);host.hidden=false;
    }
  }
  start();
  return ()=>{retired=true;controller?.leave();controller=null;};
}
