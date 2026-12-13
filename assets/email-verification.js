/* Isolated email verification: keep the opaque credential in this closure only. */
(function(root){
  'use strict';
  var credential='',started=false,readerInvitation=false;
  try{
    var query=new URLSearchParams(root.location.search||''),fragment=new URLSearchParams((root.location.hash||'').slice(1));
    readerInvitation=query.get('flow')==='reader-invitation'||fragment.get('flow')==='reader-invitation';
    var values=query.getAll('token').concat(fragment.getAll('token'));
    if(values.length===1&&values[0]&&values[0].length<=2048)credential=values[0];
  }catch(ignore){}
  root.history.replaceState(root.history.state,'','/verify-email');
  function api(){
    var target=root.OB_OPS_TARGET_POLICY&&root.OB_OPS_TARGET_POLICY.target;
    if(!target||!target.api_base)throw new Error('Email verification is temporarily unavailable. Please try again.');
    return target.api_base;
  }
  async function request(path,init){
    var controller=new AbortController(),timer=setTimeout(function(){controller.abort();},15000);
    try{
      var response=await root.fetch(api()+path,Object.assign({credentials:'omit',referrerPolicy:'no-referrer'},init,{signal:controller.signal}));
      var data=await response.json();
      if(!response.ok||data.success===false)throw new Error(data.error||'This verification link could not be confirmed. Please request a new email.');
      return data;
    }finally{clearTimeout(timer);}
  }
  function rememberSetup(){try{root.localStorage.setItem('ownlybiz_resume_onboarding_after_verify','publish');}catch(ignore){}}
  function authToken(){
    try{
      if(root.sessionStorage.getItem('ob_support_session')==='1')return root.sessionStorage.getItem('ob_t')||root.sessionStorage.getItem('ownlybiz_token')||'';
      return root.sessionStorage.getItem('ob_t')||root.localStorage.getItem('ob_t')||root.localStorage.getItem('ownlybiz_token')||'';
    }catch(ignore){return '';}
  }
  async function dashboardTarget(){
    rememberSetup();
    var token=authToken();
    if(!token)return '/login?verified=email&setup=publish';
    try{
      var data=await request('/api/auth/me',{headers:{Authorization:'Bearer '+token},cache:'no-store'});
      var slug=data&&data.profile&&data.profile.slug||data&&data.user&&data.user.slug||'';
      if(slug)return '/dash/'+encodeURIComponent(slug)+'/overview?setup=publish&verified=email';
    }catch(ignore){}
    return '/login?verified=email&setup=publish';
  }
  function clientReturn(data){
    var slug=String(data.client_expert_slug||'');
    var path=/^[a-z0-9][a-z0-9_-]{0,99}$/i.test(slug)?'/'+encodeURIComponent(slug):'';
    // Only use the server's confirmed account owner, never a URL parameter.
    try{
      var destination=new URL(data.client_expert_url);
      if(destination.protocol==='https:'&&!destination.username&&!destination.password&&
        (destination.pathname==='/'||destination.pathname===path))
        return destination.origin+destination.pathname;
    }catch(ignore){}
    return path;
  }
  function render(title,message,ok,client){
    document.getElementById('ob-verification-title').textContent=title;
    document.getElementById('ob-verification-message').textContent=message;
    var button=document.getElementById('ob-verify-login-btn');
    if(readerInvitation){button.hidden=true;button.onclick=null;return;}
    if(client){
      var destination=clientReturn(client);
      button.hidden=!destination;
      button.textContent='Return to '+(client.client_expert_name||'your expert');
      button.onclick=destination?function(){root.location.assign(destination);}:null;
      return;
    }
    button.hidden=false;button.textContent=ok?'Continue to dashboard':'Go to login';
    button.onclick=function(){
      if(!ok){root.location.assign('/login');return;}
      button.disabled=true;
      dashboardTarget().then(function(path){root.location.assign(path);}).finally(function(){button.disabled=false;});
    };
  }
  async function boot(){
    if(started)return;started=true;
    if(!credential){render('Verification link missing',readerInvitation?'Return to your reader invitation to request a new verification email.':'This link does not include one valid verification token. Please request a new verification email.',false);return;}
    var token=credential;credential='';
    try{
      var data=await request('/api/auth/verify-email',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:token})});
      if(data.success!==true)throw new Error('Email verification could not be confirmed. Please request a new email.');
      if(readerInvitation){
        render('Email verified','Return to the reader invitation tab to review and join the business. If you closed it, reopen the original invitation email and select its invitation link.',true);
        return;
      }
      if(data.role==='client'&&!data.client_expert_id){
        render('Email verified','Your reader account is verified. Continue to your Ownlybiz workspaces.',true);
        var readerButton=document.getElementById('ob-verify-login-btn');
        readerButton.textContent='Continue to workspaces';
        readerButton.onclick=function(){root.location.assign('/workspaces');};
        return;
      }
      if(data.role==='client'){
        var expert=data.client_expert_name||'your expert';
        render('Email verified','Your client account with '+expert+' is verified. Return to their website to continue.',true,data);
        return;
      }
      rememberSetup();
      render('Email verified','Your email is verified. Continue to your dashboard to publish on your Ownlybiz link. A custom domain is optional and can be connected later.',true);
    }catch(error){
      var message=error.name==='AbortError'?'Verification timed out. Please reopen the link and try again.':error.message||'This link may be expired or already used.';
      if(readerInvitation)message+=' Return to your reader invitation to check your status or request a new verification email.';
      render('Could not verify email',message,false);
    }
    finally{token='';}
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})(window);
