(function(){
 'use strict';
 if(window.__obReaderPresenceInstalled)return;window.__obReaderPresenceInstalled=true;
 var pending=null,timer=null;
 async function pulse(){
  if(pending||document.visibilityState!=='visible'||!/^\/mini-suite(?:\/|$)/.test(location.pathname))return;
  var token=sessionStorage.getItem('ob_mini_suite_token')||'',path=location.pathname,base=String(window.OWNLYBIZ_API_URL||window._OB_BACKEND||'').replace(/\/$/,'');
  if(!token||!base)return;
  try{var claims=JSON.parse(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));if(!claims.membership_id||claims.recovery_only)return;}catch(_){return;}
  var controller=new AbortController();pending=controller;var timeout=setTimeout(function(){controller.abort();},8000);
  try{var response=await fetch(base+'/api/reader-operations/presence',{method:'POST',cache:'no-store',credentials:'omit',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:'{}',signal:controller.signal});
   if(path!==location.pathname||token!==sessionStorage.getItem('ob_mini_suite_token'))return;
   var data=response.ok?await response.json():null;
   if(data&&Number.isSafeInteger(data.presence_expires_at))window.dispatchEvent(new CustomEvent('ob-reader-presence',{detail:{expiresAt:data.presence_expires_at,onlinePreference:data.online_preference===true}}));
  }catch(_){/* Lease expiry, not an optimistic browser flag, governs availability. */}
  finally{clearTimeout(timeout);if(pending===controller)pending=null;}
 }
 function start(){clearInterval(timer);timer=setInterval(pulse,25000);pulse();}
 window.addEventListener('pageshow',start);window.addEventListener('popstate',pulse);document.addEventListener('visibilitychange',pulse);
 window.addEventListener('pagehide',function(){clearInterval(timer);timer=null;if(pending)pending.abort();});
 start();
})();
