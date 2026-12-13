/* Platform sign-in and its full-application continuation share this source. */
(function(root){
  'use strict';
  var COMPLETION='ob_platform_auth_completion_v1', NOTICE='ob_platform_auth_notice_v1';
  var activeAttempt=null, activeForm=null, completing=null, completionViewReady=false;
  function base(){return String(root.OWNLYBIZ_API_URL||'https://ownlybiz-backend-production.up.railway.app').replace(/\/+$/,'');}
  function current(attempt,context){return root.obAuthAttemptCurrent(attempt,context) && (!attempt.entryRoute||attempt.entryRoute===location.pathname+location.search) && (attempt.scope!=='platform-auth-completion'||location.pathname==='/auth/complete');}
  function cancelled(){return new DOMException('Authentication cancelled','AbortError');}
  function assertCurrent(attempt,context){if(!current(attempt,context))throw cancelled();}
  function userId(user){return String(user&&(user.id||user.user_id)||'');}
  function platform(){return /^(?:ownlybiz\.com|www\.ownlybiz\.com|localhost|127\.0\.0\.1)$/.test(location.hostname)||/\.vercel\.app$/.test(location.hostname);}
  function clearMarker(){try{sessionStorage.removeItem(COMPLETION);}catch(ignore){}}
  function errorMessage(message){var el=document.getElementById('mkt-login-error');if(el){el.textContent=message;el.style.display='block';}}
  function returnToLogin(message){
    clearMarker();try{sessionStorage.setItem(NOTICE,message);}catch(ignore){}
    location.replace('/login');
  }
  async function digest(token){
    var bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
    return Array.from(new Uint8Array(bytes)).map(function(value){return value.toString(16).padStart(2,'0');}).join('');
  }
  async function json(path,init,action){
    var response=await root.OBAuthSecurity.secureRequest(base()+path,init,action);
    var data=await response.json().catch(function(){return {};});
    if(!response.ok){var error=new Error(data.error||'The request could not be completed. Please try again.');error.status=response.status;error.data=data;throw error;}
    return data;
  }
  function savedDestination(role,resume){
    var next='';try{next=sessionStorage.getItem('ob_next')||'';}catch(ignore){}
    if(resume&&!/^\/signup(?:\?|$)/.test(next))next='/signup?resume=1';
    return root.obLoginReturnPath(next,role);
  }
  async function saveCompletion(data,attempt,context,next,resume){
    var credential=await digest(data.token);assertCurrent(attempt,context);
    var marker={version:1,createdAt:Date.now(),principal:context.principal,credential:credential,userId:userId(data.user),role:data.user.role,next:next,resumeSignup:resume};
    sessionStorage.setItem(COMPLETION,JSON.stringify(marker));
    // Persisted session must survive the deliberate document boundary.
    if(root.obResolveAuthToken()!==data.token||!root.obStoredAuthUserForToken(data.token)){clearMarker();throw new Error('Browser storage is unavailable. Enable site storage and try again.');}
    assertCurrent(attempt,context);sessionStorage.removeItem('ob_next');
    location.assign('/auth/complete');
  }
  async function readBilling(token,attempt){
    try{
      return await json('/api/billing/me',{headers:{Authorization:'Bearer '+token},signal:attempt.signal});
    }catch(ignore){return null;}
  }
  function applyBilling(data,snapshot,attempt,context){
    assertCurrent(attempt,context);
    if(snapshot&&snapshot.current_plan){
      snapshot.cached_at=Date.now();snapshot.cache_user_id=userId(data.user);
      data.user.subscription_plan=snapshot.current_plan.id;data.user.plan=snapshot.current_plan.id;data.user.current_plan=snapshot.current_plan.id;
      try{sessionStorage.setItem('ob_billing_snapshot_v1',JSON.stringify(snapshot));localStorage.setItem('ob_billing_snapshot_v1',JSON.stringify(snapshot));}catch(ignore){}
      return root.obCommitAuthAttempt(attempt,data.token,data.user)||context;
    }
    try{sessionStorage.removeItem('ob_billing_snapshot_v1');localStorage.removeItem('ob_billing_snapshot_v1');}catch(ignore){}
    return context;
  }
  async function hasActiveReaderMembership(token, attempt){
    var controller=new AbortController();
    function abort(){controller.abort();}
    attempt.signal.addEventListener('abort',abort,{once:true});
    var timer=setTimeout(abort,3500);
    try{
      var list=await json('/api/reader-memberships/me',{
        credentials:'omit',cache:'no-store',headers:{Authorization:'Bearer '+token},signal:controller.signal
      });
      return Array.isArray(list.memberships)&&list.memberships.some(function(m){return m&&m.status==='active';});
    }catch(ignore){return false;}
    finally{clearTimeout(timer);attempt.signal.removeEventListener('abort',abort);}
  }
  async function continueSession(data,attempt,context,next,verified){
    if(data.user.role==='expert')context=applyBilling(data,await readBilling(data.token,attempt),attempt,context);
    assertCurrent(attempt,context);
    next=root.obLoginReturnPath(next,data.user.role);
    if(root.OwnlyAPI&&root.OwnlyAPI._setReady)root.OwnlyAPI._setReady(true);
    if(data.service_pause&&data.service_pause.blocked&&typeof root.toast==='function')root.toast(data.service_pause.message||'Ownlybiz services are temporarily paused.','err');
    // Preserve valid saved public/client/group destinations. Expert dashboard
    // destinations still require the authoritative admission decision below.
    if(next && !(data.user.role==='expert' && /^\/dash\//.test(next))){clearMarker();location.assign(next);return true;}
    if(!next && (data.user.role==='client' || data.user.role==='expert')){
      var hasWorkspace=await hasActiveReaderMembership(data.token,attempt);
      assertCurrent(attempt,context);
      if(hasWorkspace){clearMarker();location.assign('/workspaces');return true;}
    }
    if(data.user.role==='expert'){
      if(typeof root.obResolveExpertEntry!=='function')throw new Error('Account access is not ready. Please sign in again.');
      var entry=await root.obResolveExpertEntry(verified);assertCurrent(attempt,context);
      if(!entry)throw new Error('Account access could not be confirmed. Please sign in again.');
      if(entry.state!=='dashboard'){clearMarker();root.obShowExpertEntryState(entry);return;}
      var requested=next&&next.indexOf('/dash/'+entry.slug+'/')===0&&entry.published;
      clearMarker();location.assign(requested?next:'/dash/'+encodeURIComponent(entry.slug)+'/overview');return true;
    }
    if(data.user.role==='admin'){
      clearMarker();activeAttempt=null;history.replaceState({},'','/admin/dashboard');
      if(typeof root.switchView==='function')root.switchView(6);
      if(root.OwnlyAPI){root.OwnlyAPI.loadAdminDashboard&&root.OwnlyAPI.loadAdminDashboard();root.OwnlyAPI.loadAdminExperts&&root.OwnlyAPI.loadAdminExperts();}
    }else if(data.user.role==='client'){
      // Keep the same bounded marker while the native client fallback is shown.
      // A reload re-verifies the session; a stale entry returns to sign-in safely.
      activeAttempt=null;
      if(typeof root.checkClientAuth==='function')root.checkClientAuth();
      if(typeof root.switchView==='function')root.switchView(4);
    }else throw new Error('This account cannot use platform sign-in.');
    completionViewReady=true;
    if(typeof root._markRouteReady==='function')root._markRouteReady('auth');
  }
  // The public login document can resolve the ordinary expert destination itself.
  // The dashboard document still enforces its own fresh server admission decision.
  async function openExpertDestination(data,attempt,context,next){
    var [identity,snapshot,reader]=await Promise.all([
      json('/api/auth/me',{headers:{Authorization:'Bearer '+data.token},credentials:'omit',cache:'no-store',signal:attempt.signal}),
      readBilling(data.token,attempt),
      next ? false : hasActiveReaderMembership(data.token,attempt)
    ]);
    assertCurrent(attempt,context);
    if(!identity.user||identity.user.role!=='expert'||userId(identity.user)!==userId(data.user)){
      throw new Error('Your account could not be verified. Please sign in again.');
    }
    var profile=identity.profile||{},slug=String(profile.slug||'');
    if(!reader && (!/^[a-z0-9][a-z0-9-]{1,62}$/i.test(slug)||profile.approval_status!=='approved'))return false;
    if(root.obResolveAuthToken()!==data.token||!root.obStoredAuthUserForToken(data.token)){
      throw new Error('Browser storage is unavailable. Enable site storage and try again.');
    }
    data.user=identity.user;
    context=applyBilling(data,snapshot,attempt,context);
    assertCurrent(attempt,context);
    var dashboard='/dash/'+encodeURIComponent(slug)+'/';
    var published=profile.website_published===true||Number(profile.website_published)===1;
    var destination=reader?'/workspaces':(next&&published&&next.startsWith(dashboard)?next:dashboard+'overview');
    sessionStorage.removeItem('ob_next');
    clearMarker();
    location.assign(destination);
    return true;
  }
  // The challenge and the error message live outside the credential fields.
  // Retire those fields in the same turn that clears the accepted password.
  function acceptedPassword(owned,challenging){
    var fields=document.getElementById('mkt-login-credentials');
    var status=document.getElementById('mkt-login-progress');
    var signup=document.getElementById('mkt-login-signup');
    if(fields)fields.hidden=true;
    if(signup)signup.hidden=true;
    owned.password.value='';
    if(status)status.hidden=challenging;
    if(challenging&&owned.form)owned.form.setAttribute('aria-busy','false');
  }
  async function submit(options){
    options=options||{};if(options.handoff&&!platform())return;
    var email=document.getElementById('mkt-login-email'),pass=document.getElementById('mkt-login-pass'),btn=document.getElementById('mkt-login-btn'),form=document.getElementById('mkt-login-form');
    if(!email||!pass||!btn||btn.disabled)return;
    if(form&&!form.reportValidity())return;
    var value=email.value.trim(),password=pass.value;if(!value||!password){errorMessage('Please enter your email and password.');return;}
    var resume=new URLSearchParams(location.search).get('resume')==='signup';
    var leaving=false;
    var attempt=root.obBeginAuthAttempt('platform-login',{email:value,entryRoute:options.handoff?location.pathname+location.search:''}),context=null;activeAttempt=attempt;
    var label=btn.textContent;activeForm={attempt:attempt,form:form,button:btn,password:pass,label:label};btn.disabled=true;btn.textContent='Signing in…';form&&form.setAttribute('aria-busy','true');
    var error=document.getElementById('mkt-login-error');if(error)error.style.display='none';
    try{
      var data=await json('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',body:JSON.stringify({email:value,password:password}),signal:attempt.signal},'login');
      password='';assertCurrent(attempt);
      if(data.mfa_required){acceptedPassword(activeForm,true);data=await root.obCompleteAdminMfaLogin(data,attempt);assertCurrent(attempt);}
      if(data?.user?.role==='client')throw new Error('Please sign in on your expert’s website. Readers can sign in at /workspaces.');
      if(!data||!data.token||!data.user||!userId(data.user)||!['admin','expert'].includes(data.user.role))throw new Error('Login could not be completed.');
      acceptedPassword(activeForm,false);
      if(resume&&data.user.role!=='expert')throw new Error('Use the expert account you created to continue to checkout.');
      var next=savedDestination(data.user.role,resume);
      context=root.obCommitAuthAttempt(attempt,data.token,data.user);assertCurrent(attempt,context);
      if(options.handoff){
        btn.textContent='Opening your account…';
        var expertDestination=data.user.role==='expert'&&!resume&&(!next||next.startsWith('/dash/'));
        if(expertDestination&&options.showWorkspace)activeForm.closeWorkspace=options.showWorkspace();
        if(!expertDestination||!await openExpertDestination(data,attempt,context,next)){
          await saveCompletion(data,attempt,context,next,resume);
        }
        // Keep the submitted form busy until the browser commits the navigation.
        leaving=true;
      }
      else {try{sessionStorage.removeItem('ob_next');}catch(ignore){}leaving=await continueSession(data,attempt,context,next)===true;}
    }catch(error){if(current(attempt,context))errorMessage(root.obFriendlyLoginError(error));}
    finally{
      password='';
      if(!leaving)restoreOwnedForm(attempt,!current(attempt,context));
      if(activeAttempt===attempt)activeAttempt=null;
    }
  }
  async function complete(){
    if(completing||!platform()||location.pathname!=='/auth/complete')return;
    var attempt=root.obBeginAuthAttempt('platform-auth-completion'),context=root.OB_CLIENT_CONTEXT.capture('platform-auth-completion');activeAttempt=attempt;
    completing=attempt;completionViewReady=false;
    function still(){return location.pathname==='/auth/complete'&&current(attempt,context);}
    try{
      var marker;try{marker=JSON.parse(sessionStorage.getItem(COMPLETION)||'null');}catch(ignore){}
      var token=context.token,user=root.obStoredAuthUserForToken(token);
      if(!marker||marker.version!==1||!Number.isFinite(marker.createdAt)||Date.now()-marker.createdAt>300000||marker.createdAt>Date.now()+5000||!token||!user||marker.principal!==context.principal||marker.userId!==userId(user)||marker.role!==user.role||marker.resumeSignup&&user.role!=='expert')throw new Error('Sign in to continue.');
      var fingerprint=await digest(token);if(!still())return;
      if(fingerprint!==marker.credential)throw new Error('Your sign-in changed. Please sign in again.');
      var verified=await json('/api/auth/me',{headers:{Authorization:'Bearer '+token},credentials:'omit',cache:'no-store',signal:attempt.signal});if(!still())return;
      if(!verified.user||userId(verified.user)!==marker.userId||verified.user.role!==marker.role)throw new Error('Your account could not be verified. Please sign in again.');
      context=root.obCommitAuthAttempt(attempt,token,verified.user);assertCurrent(attempt,context);
      await continueSession({token:token,user:verified.user},attempt,context,root.obLoginReturnPath(marker.next,verified.user.role),verified);
    }catch(error){
      if(still())returnToLogin(error.name==='AbortError'?'Sign-in timed out. Please try again.':error.message||'Please sign in again.');
    }
    finally{
      if(!completionViewReady&&location.pathname==='/auth/complete'&&activeAttempt===attempt&&completing===attempt&&!current(attempt,context)){
        // Another tab may change the session during verification. Resolve this
        // page's abandoned wait without clearing the newer account credential.
        returnToLogin('Your sign-in changed. Please sign in again.');
      }
      if(completing===attempt)completing=null;
      if(activeAttempt===attempt)activeAttempt=null;
    }
  }
  function restoreOwnedForm(attempt,clearPassword){
    if(!activeForm||activeForm.attempt!==attempt)return;
    var owned=activeForm;activeForm=null;
    if(owned.closeWorkspace)owned.closeWorkspace();
    var fields=owned.form?.querySelector?.('#mkt-login-credentials');
    var status=owned.form?.querySelector?.('#mkt-login-progress');
    var signup=owned.form?.querySelector?.('#mkt-login-signup');
    var retired=fields&&fields.hidden;
    if(fields)fields.hidden=false;
    if(status)status.hidden=true;
    if(signup)signup.hidden=false;
    owned.button.disabled=false;owned.button.textContent=owned.label;
    if(owned.form)owned.form.setAttribute('aria-busy','false');
    if(clearPassword)owned.password.value='';
    if(retired&&!clearPassword&&owned.password.isConnected)owned.password.focus();
  }
  function resetForm(container){
    container=container||document;
    var button=container.querySelector('#mkt-login-btn'),form=container.querySelector('#mkt-login-form'),password=container.querySelector('#mkt-login-pass');
    if(button){button.disabled=false;button.textContent='Sign In →';}
    if(form)form.setAttribute('aria-busy','false');
    if(password)password.value='';
  }
  function cancel(){
    if(activeAttempt){root.OB_CLIENT_CONTEXT.cancelAuthAttempt();activeAttempt=null;}
    completing=null;
    // Cancellation owns these captured controls, even when the response is stale.
    // Never let an old finally callback reset a subsequently mounted form.
    if(activeForm)restoreOwnedForm(activeForm.attempt,true);
    if(root.OBPasswordRecovery)root.OBPasswordRecovery.dispose();
  }
  function showNotice(){try{var message=sessionStorage.getItem(NOTICE);sessionStorage.removeItem(NOTICE);if(message)errorMessage(message);}catch(ignore){}}
  root.OBPlatformAuth=Object.freeze({submit:submit,complete:complete,cancel:cancel,resetForm:resetForm,showNotice:showNotice});
  root.handleMarketingLogin=function(){return submit();};
  root.addEventListener('pagehide',cancel);
  root.addEventListener('pageshow',function(event){
    if(event.persisted&&!completionViewReady)complete();
  });
})(window);
