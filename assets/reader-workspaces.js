(function(){
  'use strict';
  if(!/^\/workspaces\/?$/.test(location.pathname))return;
  var secret=window.__OB_READER_INVITATION||'';delete window.__OB_READER_INVITATION;
  var params=new URLSearchParams(location.hash.slice(1)),selectedReader=params.get('reader')||'';
  var selectedBusiness=new URLSearchParams(location.search).get('business')||'';
  if(selectedReader)history.replaceState(null,'',location.pathname);
  function ambientToken(){return (window.obResolveAuthToken&&window.obResolveAuthToken())||sessionStorage.getItem('ob_t')||'';}
  function ambientPrincipal(){return window.obAuthPrincipalFingerprint?.(ambientToken())||'';}
  var ambient=ambientToken(),readerToken=sessionStorage.getItem('ob_reader_account_token')||'';
  var selection=sessionStorage.getItem('ob_reader_ambient_principal');
  var token=readerToken && (selection===ambientPrincipal() || (!ambient && selection===null))?readerToken:ambient;
  if(readerToken && token!==readerToken){sessionStorage.removeItem('ob_reader_account_token');sessionStorage.removeItem('ob_reader_ambient_principal');}

  var apiBase=String(window.OWNLYBIZ_API_URL||window._OB_BACKEND||'').replace(/\/$/,'');
  var root=document.createElement('div');root.id='ob-reader-workspaces';document.body.appendChild(root);
  document.querySelectorAll('.view-panel,#top-nav').forEach(function(panel){panel.inert=true;});
  var generation=0,busy=false,user=null,activeOperation=null,invitationContext=null;
  var currentIntent=secret?'invite:'+secret:(selectedReader?'reader:'+selectedReader:''),pendingIntent=null,mutationInFlight=false,navigationNotice='';
  // Hash navigation reuses this document. Queue only the latest intent until the
  // current operation settles; never replay a mutation or let its old UI win.
  function accountChanged(){generation++;if(activeOperation)activeOperation.generation=generation;}
  function applyPendingIntent(){
    if(busy||!pendingIntent)return;
    var intent=pendingIntent;pendingIntent=null;currentIntent=intent.key;
    secret=intent.secret;selectedReader=intent.reader;invitationContext=null;
    window.OB_MARKETPLACE_FINANCE?.closeAll();
    shell('Opening your workspaces','Loading your account and workspaces.');
    return perform(load);
  }
  function workspaceIntentChanged(){
    if(!/^\/workspaces\/?$/.test(location.pathname))return;
    var next=new URLSearchParams(location.hash.slice(1)),invite=next.get('invite')||'',reader=next.get('reader')||'';
    if(!invite&&!reader)return;
    history.replaceState(history.state,'',location.pathname+location.search);
    if(invite&&reader){message('Open a link for one workspace or invitation at a time.',true);return;}
    var key=invite?'invite:'+invite:'reader:'+reader;
    if(key===(pendingIntent?pendingIntent.key:currentIntent))return;
    if(mutationInFlight)navigationNotice='Your previous action may have completed. Review its status before trying it again. It was not retried.';
    generation++;pendingIntent={key:key,secret:invite,reader:reader};
    applyPendingIntent();
  }
  function el(tag,text,cls){var n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;}
  function button(text,fn,secondary){var b=el('button',text,secondary?'secondary':'');b.type='button';var created=generation;b.onclick=function(){if(created!==generation||!b.isConnected)return;perform(fn,b);};return b;}
  function link(text,url){var a=el('a',text);a.href=url;return a;}
  function shell(title,description){root.replaceChildren();var main=el('main'),header=el('header');header.append(el('strong','Ownlybiz · Workspaces'),link('Ownlybiz home','/'));main.append(header,el('h1',title),el('p',description));var status=el('p');status.id='rw-status';status.role='status';status.setAttribute('aria-live','polite');main.append(status);root.append(main);return main;}
  function message(text,error){var n=document.getElementById('rw-status');if(n){n.textContent=text;n.dataset.error=error?'true':'false';}}
  async function api(path,body){if(!apiBase)throw Error('The workspace connection is unavailable. Please reload this page.');var current=generation;if(body)mutationInFlight=true;try{var response=await fetch(apiBase+'/api'+path,{method:body?'POST':'GET',cache:'no-store',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});var data=await response.json().catch(function(){return {};});if(current!==generation){var stale=Error('Your workspace changed.');stale.code='workspace_context_changed';throw stale;}if(!response.ok){var error=Error(data.error||'We could not complete that request. Please try again.');error.status=response.status;error.code=data.code;throw error;}return data;}finally{if(body)mutationInFlight=false;}}
  async function perform(fn,b){if(busy)return;var operation={generation:generation};activeOperation=operation;busy=true;if(b)b.disabled=true;root.setAttribute('aria-busy','true');try{await fn();}catch(error){if(operation.generation===generation){if(error.code==='reader_sign_in_again'||error.status===401){token='';sessionStorage.removeItem('ob_reader_account_token');accountChanged();signin();}message(error.code==='reader_invitation_invalid'?'This invitation is no longer usable. Ask the business owner for a new link.':error.code==='reader_seat_limit'?'This business has no reader place available. Ask the owner to review the invitation.':error.message,true);}}finally{activeOperation=null;busy=false;if(b)b.disabled=false;root.removeAttribute('aria-busy');}if(pendingIntent)return applyPendingIntent();if(navigationNotice){message(navigationNotice,true);navigationNotice='';}}
  function field(form,label,name,type,required){var l=el('label',label),i=el('input');i.id='rw-'+name;i.name=name;i.type=type||'text';i.required=required!==false;l.htmlFor=i.id;form.append(l,i);return i;}
  function signin(create){window.OB_MARKETPLACE_FINANCE?.closeAll();user=null;var main=shell(create?'Create your personal account':'Welcome to your workspaces','Use your Ownlybiz account to join a business as a reader. Client accounts on expert websites stay separate.');if(invitationContext){main.append(window.OB_READER_ONBOARDING.context(invitationContext));main.querySelector('h1').textContent=create?'Create your account to join '+invitationContext.business.name:'Sign in to join '+invitationContext.business.name;}var form=el('form',null,'rw-card rw-form mp-card'),created=generation;var name=create?field(form,'Your name','name','text'):null;var email=field(form,'Email address','email','email');email.autocomplete='username';var password=field(form,'Password','password','password');password.autocomplete=create?'new-password':'current-password';if(create){password.minLength=15;form.append(el('small','Use at least 15 characters. Choose a unique passphrase.'));form.append(el('p','This creates a personal reader account. Accepting an invitation adds only the reader role for that business.'));}
    var submit=el('button',create?'Create account':'Sign in');submit.type='submit';var actions=el('div',null,'rw-actions');actions.append(submit,button(create?'I already have an account':'Create an account',function(){signin(!create);},true));form.append(actions);form.onsubmit=function(e){e.preventDefault();if(created!==generation||!form.isConnected||!form.reportValidity())return;perform(async function(){var data=await api(create?'/auth/signup':'/auth/login',{account_context:'reader',email:email.value,password:password.value,...(create?{name:name.value,role:'client'}:{})});if(!data.token)throw Error('Please sign in through the main account page to complete your account security checks.');token=data.token;sessionStorage.setItem('ob_reader_account_token',token);sessionStorage.setItem('ob_reader_ambient_principal',ambientPrincipal());password.value='';accountChanged();await load();},submit);};if(!create)form.append(button('Forgot password?',function(){if(window.OBPasswordRecovery)window.OBPasswordRecovery.open({platform:true,account_context:'reader'});},true));main.append(form);
  }
  function leave(){window.OB_MARKETPLACE_FINANCE?.closeAll();accountChanged();token='';user=null;sessionStorage.removeItem('ob_reader_account_token');sessionStorage.removeItem('ob_mini_suite_token');sessionStorage.removeItem('ob_reader_ambient_principal');signin();}
  function card(m){
    var box=el('article',null,'rw-card rw-workspace-card mp-card'),heading=el('div',null,'rw-workspace-heading');
    if(selectedBusiness&&String(m.expert_id)===selectedBusiness){box.dataset.selected='true';box.append(el('p','Continue in this business','rw-selected-label'));}
    var name=m.business_name||'Business',avatar=el('span',name.trim().split(/\s+/).slice(0,2).map(function(part){return Array.from(part)[0];}).join('').toUpperCase(),'rw-business-avatar'),titles=el('div');
    titles.append(el('h2',name),el('p',m.reader_name||'Reader'));heading.append(avatar,titles,el('span',m.status==='active'?'Active':m.status==='suspended'?'On hold':m.status==='invited'?'Invited':'Past workspace','rw-badge mp-chip'+(m.status==='active'?' mp-chip--success':' mp-chip--warning')));box.append(heading);
    box.append(el('p',m.status==='active'?'Your clients, hours, rates and earnings stay separate in this business.':'New work is paused. Your past work and earnings history remain available.'));
    var actions=el('div',null,'rw-actions');
    if(m.status==='active')actions.append(button('Open workspace',async function(){var result=await api('/reader-memberships/'+encodeURIComponent(m.id)+'/enter',{});sessionStorage.setItem('ob_mini_suite_token',result.token);location.assign(result.redirect_path);}));
    actions.append(button('View earnings and payment history',function(){window.OB_MARKETPLACE_FINANCE.open({api:api,expertId:m.expert_id,membershipId:m.id});},true));box.append(actions);
    if(m.status==='active'){
      var more=el('details',null,'rw-workspace-more');more.append(el('summary','Assigned work and session access'));
      more.append(button('Recover assigned work',async function(){var result=await api('/reader-operations/recover/'+encodeURIComponent(m.id),{});sessionStorage.setItem('ob_mini_suite_token',result.token);location.assign(result.redirect_path);},true),button('Sign out reader sessions',async function(){if(!confirm('Sign out your reader sessions for this business? Open work remains assigned to you.'))return;await api('/reader-memberships/'+encodeURIComponent(m.id)+'/revoke',{});await load();message('Your reader sessions have been signed out. Open a new session when you are ready.');},true));box.append(more);
    }else box.append(el('p','Contact the business owner if you need help with this membership.'));
    return box;
  }
  async function invitationPreview(){var data=await api('/reader-memberships/invitation/preview',{token:secret});invitationContext=data.invitation;return invitationContext;}
  async function invitation(main){var info=await api('/reader-memberships/invitation',{token:secret});
      if(info.account_matches!==true){
        main.append(el('p','This invitation belongs to a different email address.'),button('Use the invited account',leave,true));return;
      }
      if(info.email_verified!==true){
        var recheck = button('I verified my email',load,true);
        recheck.id = 'rw-recheck-verification';
        main.append(el('p','Verify your email address before joining this business.'),button('Send verification email',async function(){var result=await api('/auth/reader-invitation-verification',{token:secret});if(result.verified)await load();else message('Check your inbox, then return here to continue.');}),recheck,button('Use a different account',leave,true));return;
      }
      var preview=await invitationPreview();window.OB_READER_ONBOARDING.summary(main,preview,user,{different:leave,join:function(target){perform(async function(){var accepted=await api('/reader-memberships/accept',{token:secret,confirm:true});secret='';currentIntent='';invitationContext=null;var membership=accepted.membership;try{var entered=await api('/reader-memberships/'+encodeURIComponent(membership.id)+'/enter',{});sessionStorage.setItem('ob_mini_suite_token',entered.token);location.assign(entered.redirect_path+'?setup=1');}catch(error){await load();message('You joined successfully. Open your workspace to continue setup. '+(error.message||''),true);}},target);}});}
  async function load(){if(!token){if(secret){var preview=await invitationPreview(),inviteMain=shell('Reader invitation','Review the business invitation before signing in.');window.OB_READER_ONBOARDING.preview(inviteMain,preview,{create:function(){signin(true);},signin:function(){signin(false);}});}else signin();return;}var profile=await api('/auth/me');user=profile.user||profile;if(user.role==='mini_expert'||user.role==='admin'||user.client_expert_id){token='';signin();message('Sign in with your Ownlybiz reader or business owner account.',true);return;}if(secret){var joinMain=shell('Confirm your invitation','Review what the business prepared for you.');await invitation(joinMain);return;}var data=await api('/reader-memberships/me');var main=shell('Where do you want to work'+(user.name?', '+user.name.trim().split(/\s+/)[0]:'')+'?','One account, every business you read for. Each workspace keeps its own clients, hours, rates and earnings.');var actions=el('div',null,'rw-actions');if(user.role==='expert')actions.append(button('Open personal business account',function(){if(!window.obBeginAuthAttempt||!window.obCommitAuthAttempt)throw Error('Please reload to switch accounts safely.');var attempt=window.obBeginAuthAttempt('reader-workspace-personal');var committed=window.obCommitAuthAttempt(attempt,token,user,'reader-workspace-personal');if(!committed)throw Error('Your account changed. Please sign in again.');sessionStorage.removeItem('ob_mini_suite_token');location.assign('/dashboard');},true));actions.append(button('Use a different account',leave,true));main.append(actions);var section=el('section');section.append(el('h2','Your reader workspaces'));var grid=el('div',null,'rw-grid');data.memberships.slice().sort(function(a,b){return Number(String(b.expert_id)===selectedBusiness)-Number(String(a.expert_id)===selectedBusiness);}).forEach(function(m){grid.append(card(m));});if(!data.memberships.length)grid.append(el('p','No reader workspaces yet. Open the invitation link shared by your business owner.'));section.append(grid);main.append(section);if(user.role==='expert'){main.append(button('Reader finances',function(){window.OB_MARKETPLACE_FINANCE.open({api:api,expertId:user.id});},true));var manage=button('Manage your reader team',function(){if(!window.obBeginAuthAttempt||!window.obCommitAuthAttempt)throw Error('Please reload to switch accounts safely.');var attempt=window.obBeginAuthAttempt('reader-workspace-owner');if(!window.obCommitAuthAttempt(attempt,token,user,'reader-workspace-owner'))throw Error('Your account changed. Please sign in again.');sessionStorage.removeItem('ob_mini_suite_token');location.assign('/dashboard?workspace=marketplace&marketplace_view=readers');},true);main.append(manage,el('p','Invitations and team access are managed from Readers in your Marketplace workspace.'));}main.append(el('p','Your earnings history stays available here even after a reader membership ends. New services depend on the business’s available features.'));if(window._markRouteReady)window._markRouteReady('workspaces');}
  shell('Opening your workspaces','Loading your account and workspaces.');
  function resumeVerification(){
    if (!document.hidden && secret && token && document.getElementById('rw-recheck-verification')) perform(load);
  }
  window.addEventListener('focus',resumeVerification);
  document.addEventListener('visibilitychange',resumeVerification);
  window.addEventListener('hashchange',workspaceIntentChanged);
  perform(load);
})();
