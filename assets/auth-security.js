/* Shared security transport. Call sites opt in; this module never replaces fetch. */
(function(root){
  'use strict';
  var transport=root.fetch.bind(root), cached=null, cachedAt=0, cachedBase='', loading=null;
  function abortError(){return new DOMException('Request cancelled','AbortError');}
  function check(signal){if(signal&&signal.aborted)throw abortError();}
  function base(){return String(root.OWNLYBIZ_API_URL||root.OWNLY_API||'https://ownlybiz-backend-production.up.railway.app').replace(/\/+$/,'');}
  function untilAbort(promise,signal){
    if(!signal)return promise;
    return new Promise(function(resolve,reject){
      function abort(){reject(abortError());}
      if(signal.aborted){abort();return;}
      signal.addEventListener('abort',abort,{once:true});
      promise.then(resolve,reject).finally(function(){signal.removeEventListener('abort',abort);});
    });
  }
  async function request(input,init){
    init=init||{};check(init.signal);
    var controller=new AbortController(), signal=init.signal;
    function abort(){controller.abort();}
    if(signal)signal.addEventListener('abort',abort,{once:true});
    var timer=setTimeout(abort,30000);
    try{
      var response=await transport(input,Object.assign({},init,{signal:controller.signal}));
      // Read the body while the bound still owns the request.
      var body=await response.text();check(signal);
      return new Response(body,{status:response.status,statusText:response.statusText,headers:response.headers});
    }finally{clearTimeout(timer);if(signal)signal.removeEventListener('abort',abort);}
  }
  async function config(force,signal){
    check(signal);var target=base();
    if(!force&&cached&&cachedBase===target&&Date.now()-cachedAt<60000)return cached;
    var response=await request(target+'/api/security/config',{cache:'no-store',credentials:'omit',signal:signal});
    if(!response.ok)throw new Error('Security settings could not load. Please try again.');
    var data=await response.json();check(signal);
    if(!data||!data.security||!Array.isArray(data.security.turnstile_actions))throw new Error('Security settings could not be verified. Please try again.');
    cached=data.security;cachedBase=target;cachedAt=Date.now();return cached;
  }
  function loadTurnstile(signal){
    check(signal);
    if(root.turnstile)return Promise.resolve();
    if(!loading)loading=new Promise(function(resolve,reject){
      var script=document.createElement('script'),timer=setTimeout(function(){finish(new Error('Security check timed out. Please retry.'));},15000);
      function finish(error){clearTimeout(timer);script.onload=script.onerror=null;if(error){script.remove();loading=null;reject(error);}else resolve();}
      script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';script.async=true;script.defer=true;
      script.onload=function(){root.turnstile?finish():finish(new Error('Security check could not load.'));};
      script.onerror=function(){finish(new Error('Security check could not load. Please try again.'));};document.head.appendChild(script);
    });
    return untilAbort(loading,signal);
  }
  async function challenge(action,cfg,signal){
    check(signal);
    if(cfg.turnstile_actions.indexOf(action)<0)return '';
    if(!cfg.turnstile_configured||!cfg.turnstile_site_key)throw new Error('Security check is temporarily unavailable. Please try again later.');
    await loadTurnstile(signal);check(signal);
    return new Promise(function(resolve,reject){
      var modal=document.createElement('div'),done=false,widget=null,timer,previous=document.activeElement;
      modal.className='ob-auth-security';modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');modal.setAttribute('aria-label','Security check');
      modal.style.cssText='position:fixed;inset:0;z-index:1000000;display:grid;place-items:center;background:rgba(25,22,20,.55);padding:20px';
      modal.innerHTML='<div style="background:#fffdf9;color:#292524;border-radius:16px;padding:24px;max-width:100%"><h2>Security check</h2><p>Complete this check to continue.</p><div data-challenge></div><button type="button" style="min-height:44px;margin-top:16px">Cancel</button></div>';
      function finish(error,value){if(done)return;done=true;clearTimeout(timer);if(signal)signal.removeEventListener('abort',abort);if(widget!==null)try{root.turnstile.remove(widget);}catch(ignore){}modal.remove();if(previous&&previous.isConnected)previous.focus();error?reject(error):resolve(value||'');}
      function abort(){finish(abortError());}
      modal.querySelector('button').onclick=function(){finish(new Error('Security check cancelled.'));};
      modal.addEventListener('keydown',function(event){if(event.key==='Escape'){event.preventDefault();finish(new Error('Security check cancelled.'));}});
      document.body.appendChild(modal);if(signal)signal.addEventListener('abort',abort,{once:true});
      timer=setTimeout(function(){finish(new Error('Security check timed out. Please retry.'));},120000);
      try{widget=root.turnstile.render(modal.querySelector('[data-challenge]'),{sitekey:cfg.turnstile_site_key,action:action,callback:function(token){finish(null,token);},'error-callback':function(){finish(new Error('Security check failed. Please retry.'));},'expired-callback':function(){finish(new Error('Security check expired. Please retry.'));}});}catch(error){finish(new Error('Security check could not load. Please retry.'));}
      modal.querySelector('button').focus();
    });
  }
  async function payload(action,body,signal){
    var cfg=await config(false,signal),token=await challenge(action,cfg,signal);check(signal);
    var next=Object.assign({},body||{});if(token){next.turnstile_token=token;next.security_action=action;}return next;
  }
  async function secureRequest(input,init,action){
    init=Object.assign({},init||{});check(init.signal);
    if(action){var body=typeof init.body==='string'?JSON.parse(init.body):init.body;init.body=JSON.stringify(await payload(action,body,init.signal));}
    check(init.signal);return request(input,init);
  }
  root.OBAuthSecurity=Object.freeze({config:config,payload:payload,request:request,secureRequest:secureRequest});
  root.obSecurityPayload=payload;
})(window);
