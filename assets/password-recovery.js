(function(){
  'use strict';
  // Capture the reset secret before analytics or other application scripts run.
  // Keep it in this closure only; navigation retains public expert identity.
  var resetRoute = /^\/reset-password(?:\/|\.html)?$/.test(location.pathname || '');
  var resetToken = '', resetContext = '', resetSlug = '', expertReset = false, resetStarted = false;
  var activeDialog = null, disposeDialog = null;
  function platformHost(){ return /^(?:ownlybiz\.com|www\.ownlybiz\.com|localhost|127\.0\.0\.1)$/.test(location.hostname || '') || /\.vercel\.app$/.test(location.hostname || ''); }
  function validSlug(value){ return /^[a-z0-9][a-z0-9_-]{0,99}$/i.test(String(value || '')); }
  if(resetRoute){
    var params = new URLSearchParams(location.hash ? location.hash.slice(1) : location.search || '');
    resetContext = params.get('context') || '';
    resetToken = params.get('token') || '';
    // URL expert hints are not authority. Context is verified by the server.
    expertReset = false;
    var policy = document.createElement('meta'); policy.name = 'referrer'; policy.content = 'no-referrer'; document.head.appendChild(policy);
    history.replaceState(history.state, '', '/reset-password');
  }
  function apiBase(){
    // Runtime backend ownership is shared with sign-in and the full application.
    if(resetRoute){
      var target=window.OB_OPS_TARGET_POLICY && window.OB_OPS_TARGET_POLICY.target;
      if(!target || !target.api_base) throw new Error('Password recovery is temporarily unavailable.');
      return target.api_base;
    }
    return String((window.OB_OPS_TARGET_POLICY && window.OB_OPS_TARGET_POLICY.target && window.OB_OPS_TARGET_POLICY.target.api_base) || window.OWNLYBIZ_API_URL || window.OWNLY_API || 'https://ownlybiz-backend-production.up.railway.app').replace(/\/+$/, '');
  }

  function contextSlug(){
    var context = window.OB_CLIENT_CONTEXT?.expertContext?.() || {};
    if(context.expert_id && !context.expert_slug) return '';
    var slug = context.expert_slug || '';
    if(!slug){
      var first = (location.pathname || '').split('/').filter(Boolean)[0] || '';
      if(validSlug(first) && !(window.obPlatformRouteRoots || {})[first.toLowerCase()]) slug = first;
    }
    return validSlug(slug) ? slug : '';
  }
  function website(data){
    try { return typeof data.website_content === 'string' ? JSON.parse(data.website_content) : (data.website_content || {}); }
    catch(e){ return {}; }
  }
  function brand(data, platform){
    data = data || {}; var content = website(data);
    var accent = data.theme_color || (content.design_tokens || {}).accent || '';
    var color = /^#[0-9a-f]{6}$/i.test(accent) ? accent : '#57534e';
    var image = content.logo_image || data.logo_url || '';
    try { var url = new URL(image, location.origin); image = image && url.protocol === 'https:' && !url.username && !url.password ? url.href : ''; } catch(e){ image = ''; }
    return { name: platform ? 'Ownlybiz' : String(content.profile_name || content.name || content.site_name || content.brand_name || data.name || data.display_name || 'Your expert'), color: platform ? '#C4622D' : color, logo: platform ? '/favicon.svg' : image };
  }
  function applyBrand(root, value){
    root.style.setProperty('--recovery-accent', value.color);
    var rgb=value.color.slice(1).match(/../g).map(function(x){var n=parseInt(x,16)/255;return n<=.04045?n/12.92:Math.pow((n+.055)/1.055,2.4);});
    root.style.setProperty('--recovery-button-text',(.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2])>.179?'#171717':'#ffffff');
    var name = root.querySelector('[data-recovery-brand]'), logo = root.querySelector('[data-recovery-logo]');
    if(name) name.textContent = value.name;
    if(logo){ logo.hidden = !value.logo; if(value.logo){ logo.src = value.logo; logo.alt = value.name; logo.referrerPolicy = 'no-referrer'; } }
  }
  function currentBrand(slug){
    var current = window._currentExpert || {};
    return current.slug === slug || window._currentExpertSlug === slug ? Object.assign({}, window._websiteData || {}, current) : {};
  }
  async function boundedFetch(url, init, milliseconds){
    if(init && init.signal && init.signal.aborted) throw new DOMException('Request cancelled','AbortError');
    var controller = new AbortController(), timer, ownerSignal=init && init.signal;
    function abort(){controller.abort();}
    if(ownerSignal)ownerSignal.addEventListener('abort',abort,{once:true});
    var timedOut = new Promise(function(_resolve,reject){ timer=setTimeout(function(){controller.abort();reject(new Error('The request timed out. Please check your connection and try again.'));},milliseconds); });
    try {
      var action=/\/api\/auth\/forgot-password$/.test(url)?'password_reset':'';
      var request=window.OBAuthSecurity.secureRequest(url,Object.assign({},init,{signal:controller.signal}),action).then(async function(response){
        var data;try{data=await response.json();}catch(error){return {ok:response.ok,status:response.status,json:async function(){throw new Error('The server response could not be read.');}};}
        return {ok:response.ok,status:response.status,json:async function(){return data;}};
      });
      return await Promise.race([request,timedOut]);
    }
    finally { clearTimeout(timer); if(ownerSignal)ownerSignal.removeEventListener('abort',abort); }
  }
  async function resolveScope(slug, platform){
    if(platform) return {slug:'',root:false};
    if(platformHost()){
      if(!validSlug(slug)) throw new Error('Please reopen your expert’s website to recover your account.');
      return {slug:slug,root:false};
    }
    var sub=String(location.hostname||'').toLowerCase().match(/^([a-z0-9-]+)\.ownlybiz\.com$/), resolved='';
    if(sub && sub[1]!=='www') resolved=sub[1];
    else {
      var response=await boundedFetch(apiBase()+'/api/domains/lookup?domain='+encodeURIComponent(location.hostname),{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'},15000);
      if(!response.ok) throw new Error('Your expert’s website could not be verified. Please try again.');
      var data=await response.json();resolved=data.slug||data.expert_slug||(data.expert&&data.expert.slug)||'';
    }
    if(!validSlug(resolved) || (slug && slug!==resolved)) throw new Error('This link belongs to a different expert. Open the link from the correct expert’s website.');
    return {slug:resolved,root:true};
  }
  async function loadBrand(root, slug, platform){
    applyBrand(root, brand(platform ? {} : currentBrand(slug), platform));
    var scope=await resolveScope(slug,platform);
    if(platform) return scope;
    var response = await boundedFetch(apiBase() + '/api/experts/' + encodeURIComponent(scope.slug), { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' },15000);
    if(!response.ok) throw new Error('Your expert’s page could not load. Please try again from their website.');
    var data = await response.json();
    data = data.expert || data;
    if(!data || (data.slug && data.slug !== scope.slug)) throw new Error('Your expert’s page could not load.');
    if(root.isConnected) applyBrand(root, brand(data, false));
    return scope;
  }
  function styles(){
    if(document.getElementById('ob-password-recovery-style')) return;
    var style = document.createElement('style'); style.id = 'ob-password-recovery-style';
    style.textContent = '.ob-recovery-overlay{position:fixed;inset:0;z-index:999999;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(25,22,20,.56);overflow:auto}.ob-recovery-card{--recovery-accent:#57534e;box-sizing:border-box;width:100%;max-width:440px;background:#fffdf9;color:#292524;border:1px solid #e7e5e4;border-radius:20px;padding:28px;box-shadow:0 22px 70px rgba(0,0,0,.18);font-family:var(--font-body,Arial,sans-serif);max-height:calc(100dvh - 40px);overflow:auto}.ob-recovery-card *{box-sizing:border-box}.ob-recovery-brand{display:flex;align-items:center;gap:10px;margin-bottom:24px;font-weight:700;font-size:15px}.ob-recovery-brand img{width:40px;height:40px;object-fit:contain;border-radius:8px}.ob-recovery-card h1,.ob-recovery-card h2{font:600 28px/1.2 var(--font-head,Georgia,serif);margin:0 0 12px}.ob-recovery-card p{font-size:14px;line-height:1.6;color:#57534e;margin:0 0 20px}.ob-recovery-card label{display:block;font-size:13px;font-weight:600;margin:16px 0 7px}.ob-recovery-card input:not([type=checkbox]){width:100%;padding:13px 14px;border:1px solid #a8a29e;border-radius:10px;background:white;color:#292524;font:inherit;font-size:16px}.ob-recovery-card button{font:600 14px var(--font-body,Arial,sans-serif);cursor:pointer;min-height:44px;border-radius:10px;padding:12px 14px}.ob-recovery-submit{display:block;width:100%;margin-top:20px;border:0;background:var(--recovery-accent);color:var(--recovery-button-text,#fff)}.ob-recovery-back{display:block;width:100%;margin-top:10px;background:transparent;color:#44403c;border:1px solid #d6d3d1}.ob-recovery-card button:disabled{opacity:.6;cursor:wait}.ob-recovery-card :focus-visible{outline:3px solid var(--recovery-accent);outline-offset:3px}.ob-recovery-card [data-recovery-message]{margin:16px 0 0;padding:12px;border-radius:8px;background:#f5f5f4}.ob-recovery-card [data-recovery-message][data-error=true]{color:#991b1b;background:#fef2f2}.ob-recovery-page{min-height:100dvh;display:flex;align-items:center;justify-content:center;padding:24px;background:#f5f5f4}.ob-recovery-card .ob-recovery-show{display:flex;gap:8px;align-items:center;font-weight:400}.ob-recovery-card [hidden]{display:none!important}@media(max-width:480px){.ob-recovery-card{padding:24px 20px}.ob-recovery-overlay{padding:14px}.ob-recovery-card h1,.ob-recovery-card h2{font-size:26px}}';
    document.head.appendChild(style);
  }
  function header(){ return '<div class="ob-recovery-brand"><img data-recovery-logo hidden><span data-recovery-brand></span></div>'; }
  function message(root, text, error){
    var el = root.querySelector('[data-recovery-message]'); el.textContent = text; el.hidden = !text;
    el.dataset.error = error ? 'true' : 'false'; el.setAttribute('role', error ? 'alert' : 'status');
  }
  async function post(route, body, signal){
    var response;
    try { response = await boundedFetch(apiBase() + route, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), credentials: 'omit', referrerPolicy: 'no-referrer', signal:signal },150000); }
    catch(error){
      if(/security|challenge|cancelled|timed out|unavailable|reopen/i.test(error.message || '')) throw error;
      throw new Error('Could not connect. Check your connection and try again.');
    }
    var data = await response.json().catch(function(){ return null; });
    if(response.ok && (!data || data.success !== true)) throw new Error('We could not confirm the request. Please try again.');
    data = data || {};
    if(!response.ok || data.success === false){
      var error = new Error(response.status === 429 ? 'Too many attempts. Please wait a few minutes and try again.' : response.status === 403 ? 'Security check failed. Please complete the check and try again.' : response.status === 503 && data.code === 'password_policy_unavailable' ? 'Password safety check is temporarily unavailable. Please try again.' : response.status >= 500 ? 'We could not send or update your request. Please try again shortly.' : (data.error || 'This request could not be completed. Please try again.'));
      error.status = response.status; error.code = data.code || ''; throw error;
    }
    return data;
  }
  function open(options){
    options = options || {};
    if(activeDialog) { activeDialog.querySelector('input').focus(); return false; }
    styles();
    var platform = options.platform === true, slug = platform ? '' : (options.slug || contextSlug());
    var expertId = !platform && window.OB_CLIENT_CONTEXT?.expertContext?.().expert_id;
    var source = document.getElementById(options.emailId || ''), previousFocus = document.activeElement;
    var overlay = document.createElement('div'); overlay.className = 'ob-recovery-overlay';
    overlay.innerHTML = '<form class="ob-recovery-card" role="dialog" aria-modal="true" aria-labelledby="ob-forgot-title">' + header() + '<h2 id="ob-forgot-title">Forgot your password?</h2><p>Enter your account email and we’ll send you a link to choose a new password.</p><label for="ob-forgot-email">Email address</label><input id="ob-forgot-email" name="email" type="email" autocomplete="email" required maxlength="254"><p data-recovery-message role="status" aria-live="polite" hidden></p><button class="ob-recovery-submit" type="submit">Send reset link</button><button class="ob-recovery-back" type="button">Back to sign in</button></form>';
    var form = overlay.firstElementChild, email = form.querySelector('input'), submit = form.querySelector('[type=submit]'), back = form.querySelector('[type=button]');
    email.value = source ? source.value.trim() : (options.email || '');
    var owner=new AbortController();
    var busy = false, brandReady = platform; submit.disabled = !platform;
    function close(force){ if(busy && force!==true) return; owner.abort();overlay.remove(); if(activeDialog===overlay){activeDialog=null;disposeDialog=null;} if(force!==true && previousFocus && previousFocus.isConnected) previousFocus.focus(); }
    disposeDialog=function(){close(true);};
    back.onclick = close;
    overlay.addEventListener('keydown', function(event){
      if(event.key === 'Escape'){ event.preventDefault(); event.stopPropagation(); close(); }
      if(event.key === 'Tab'){
        var controls = Array.from(form.querySelectorAll('input,button')).filter(function(el){return !el.disabled && !el.hidden;});
        var first = controls[0], last = controls[controls.length-1];
        if(event.shiftKey && document.activeElement === first){event.preventDefault();last.focus();}
        else if(!event.shiftKey && document.activeElement === last){event.preventDefault();first.focus();}
      }
    });
    form.onsubmit = async function(event){
      event.preventDefault(); if(busy || !form.reportValidity()) return;
      if(!platform && !brandReady){ message(form, 'Your expert’s page is still loading. Please try again in a moment.', true); return; }
      busy = true; submit.disabled = true; back.disabled = true; email.disabled = true; form.setAttribute('aria-busy','true'); submit.textContent = 'Sending…'; message(form, '', false);
      try {
        var body = { email: email.value.trim() };
        if(!platform){
          var current = window.OB_CLIENT_CONTEXT?.expertContext?.() || {};
          if(expertId && current.expert_id !== expertId) throw new Error('The expert changed. Reopen password recovery from the correct website.');
          if(expertId) body.expert_id = expertId;
          if(slug) body.expert_slug = slug;
          if(current.expert_domain) body.expert_domain = current.expert_domain;
        } else if(options.account_context==='reader') body.account_context = 'reader';
        await post('/api/auth/forgot-password', body, owner.signal);
        if(owner.signal.aborted)return;
        message(form, 'If an account matches that email, a reset link is on its way. Check your inbox and spam folder. The link expires in one hour.', false);
        submit.textContent = 'Send another link';
      } catch(error){ if(owner.signal.aborted)return;message(form, error.message, true); submit.textContent = 'Try again'; }
      finally { if(owner.signal.aborted)return;busy = false; submit.disabled = false; back.disabled = false; email.disabled = false; form.setAttribute('aria-busy','false'); }
    };
    document.body.appendChild(overlay); activeDialog = overlay;
    // An invitation-only room may provide its owner ID without a public profile.
    if(expertId && !slug && platformHost()){
      applyBrand(form, brand({}, false));brandReady=true;submit.disabled=false;
    } else loadBrand(form, slug, platform).then(function(scope){if(activeDialog!==overlay || !overlay.isConnected)return;slug=scope.slug;brandReady=true;submit.disabled=false;}).catch(function(error){if(activeDialog!==overlay || !overlay.isConnected)return;message(form,error.message,true);submit.disabled=true;});
    email.focus(); return false;
  }
  function renderResetRoute(){
    if(!resetRoute || resetStarted) return;
    resetStarted = true; styles();
    document.title = expertReset ? 'Reset your password' : 'Reset your password · Ownlybiz';
    document.body.innerHTML = '<main class="ob-recovery-page"><form class="ob-recovery-card" id="ob-reset-password-card">' + header() + '<h1>Create a new password</h1><p>Use at least 15 characters. Try a unique passphrase of several words. Common or compromised passwords are not accepted.</p><div data-recovery-fields><label for="ob-reset-password-input">New password</label><input id="ob-reset-password-input" name="new_password" type="password" autocomplete="new-password" minlength="15" required><label for="ob-reset-password-confirm">Confirm new password</label><input id="ob-reset-password-confirm" name="confirm_password" type="password" autocomplete="new-password" minlength="15" required><label class="ob-recovery-show"><input type="checkbox" id="ob-reset-show-password"> Show passwords</label></div><p data-recovery-message role="status" aria-live="polite" hidden></p><button type="submit" class="ob-recovery-submit">Reset password</button><button type="button" class="ob-recovery-back" id="ob-reset-new-link" hidden>Request a new link</button><button type="button" class="ob-recovery-back" id="ob-reset-login-btn">Back to sign in</button></form></main>';
    var form=document.getElementById('ob-reset-password-card'), input=document.getElementById('ob-reset-password-input'), confirm=document.getElementById('ob-reset-password-confirm'), submit=form.querySelector('[type=submit]'), login=document.getElementById('ob-reset-login-btn'), newLink=document.getElementById('ob-reset-new-link');
    var busy=false, scopeReady=true, signInPath='/login', invalid=!/^[a-f0-9]{64}$/.test(resetToken);
    submit.disabled=expertReset;login.disabled=expertReset;
    document.getElementById('ob-reset-show-password').onchange=function(){input.type=confirm.type=this.checked?'text':'password';};
    login.onclick=function(){location.assign(signInPath);};
    newLink.textContent='Back to sign in to request a new link';
    newLink.onclick=function(){resetToken='';resetContext='';location.assign('/login');};
    function expired(text){resetToken='';input.disabled=confirm.disabled=true;submit.hidden=true;newLink.hidden=false;message(form,text,true);}
    applyBrand(form, {name:'Ownlybiz',color:'#C4622D',logo:''});
    if(!invalid) post('/api/auth/reset-password/context',{token:resetToken,context:resetContext}).then(function(data){
      if(!form.isConnected || !resetToken) return;
      var value=data.brand || {};
      applyBrand(form,{name:String(value.name || 'Ownlybiz'),color:/^#[0-9a-f]{6}$/i.test(value.color || '')?value.color:'#C4622D',logo:''});
      document.title='Reset your password · '+String(value.name || 'Ownlybiz');
    }).catch(function(){ /* Branding is optional; password recovery stays usable. */ });
    if(invalid) expired('This reset link is missing or invalid. Request a new link to continue.');
    form.onsubmit=async function(event){
      event.preventDefault(); if(busy || !scopeReady || !resetToken || !form.reportValidity()) return;
      if(input.value !== confirm.value){message(form,'Passwords do not match. Please enter the same password twice.',true);confirm.focus();return;}
      var passwordError=window.OBPasswordPolicy.error(input.value);
      if(passwordError){message(form,passwordError,true);input.focus();return;}
      busy=true;submit.disabled=true;input.disabled=confirm.disabled=true;login.disabled=newLink.disabled=true;form.setAttribute('aria-busy','true');submit.textContent='Updating…';message(form,'',false);
      try {
        var result=await post('/api/auth/reset-password',{token:resetToken,context:resetContext,new_password:input.value});
        signInPath=/^\/[a-z0-9][a-z0-9-]{0,79}\?client_login=1$/.test(result.sign_in_path || '') ? result.sign_in_path : '/login';
        resetContext='';
        resetToken='';input.value=confirm.value='';form.querySelector('[data-recovery-fields]').hidden=true;submit.hidden=true;newLink.hidden=true;login.textContent='Sign in';message(form,'Your password has been updated. Sign in with your new password.',false);
      } catch(error){
        if(error.status===400 && error.code==='password_reset_invalid') expired('This reset link has expired or has already been used. Request a new link to continue.');
        else message(form,error.message,true);
      } finally {busy=false;submit.disabled=false;input.disabled=confirm.disabled=!resetToken;login.disabled=newLink.disabled=false;form.setAttribute('aria-busy','false');submit.textContent='Reset password';}
    };
  }
  function resumeSignin(){
    if(resetRoute) return;
    var params=new URLSearchParams(location.search||'');
    if(params.get('client_login')!=='1') return;
    var first=(location.pathname||'').split('/').filter(Boolean)[0]||'';
    if(platformHost() && (!validSlug(first) || (window.obPlatformRouteRoots||{})[first.toLowerCase()])) return;
    if(!platformHost() && first) return;
    if(typeof window.showClientLoginModal!=='function') return;
    window.showClientLoginModal();
    var modal=document.getElementById('client-login-modal');
    if(!modal || modal.style.display !== 'flex') return;
    params.delete('client_login');history.replaceState(history.state,'',location.pathname+(params.toString()?'?'+params.toString():'')+location.hash);
  }
  if(resetRoute && document.documentElement.hasAttribute('data-recovery-document')) document.addEventListener('DOMContentLoaded',renderResetRoute,{once:true});
  window.OBPasswordRecovery = Object.freeze({open:open,dispose:function(){if(disposeDialog)disposeDialog();},renderResetRoute:renderResetRoute,resumeSignin:resumeSignin});
})();
