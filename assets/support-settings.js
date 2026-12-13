/* A support child may opt into audited settings using its still-current admin. */
(function(root){
  'use strict';
  var confirmed=null,pending=false;
  function childToken(){return root.sessionStorage.getItem('ob_support_session')==='1'?root.sessionStorage.getItem('ob_t')||'':'';}
  function adminToken(){return root.localStorage.getItem('ob_t')||root.localStorage.getItem('ownlybiz_token')||'';}
  function editing(meta){return !!(meta&&meta.type==='admin_expert_support'&&meta.mode==='edit'&&meta.read_only===false&&meta.session_id&&meta.actor_admin_id&&meta.subject_expert_id);}
  function scopeMatches(credential,meta){
    try{var claims=JSON.parse(root.atob(credential.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));return claims.role==='expert'&&String(claims.id)===String(meta.subject_expert_id)&&!!claims.support_session&&claims.support_mode==='edit'&&claims.support_read_only===false&&sameSubject(claims,meta)&&claims.support_session_id===meta.session_id;}
    catch(ignore){return false;}
  }
  function isEditing(){try{return !!(confirmed&&confirmed.token===childToken()&&editing(confirmed.meta)&&scopeMatches(confirmed.token,confirmed.meta));}catch(ignore){return false;}}
  function observe(meta){var wasEditing=isEditing();confirmed={token:childToken(),meta:meta};if(!wasEditing&&isEditing())root.document.dispatchEvent(new Event('ob:support-settings-ready'));}
  function base(){return String(root.OWNLYBIZ_API_URL||root._OB_BACKEND||'https://ownlybiz-backend-production.up.railway.app').replace(/\/+$/,'').replace(/\/api$/,'')+'/api';}
  async function request(path,credential,body){
    var controller=new AbortController(),timer=setTimeout(function(){controller.abort();},15000);
    try{
      var response=await root.fetch(base()+path,{method:body?'POST':'GET',headers:{'Accept':'application/json','Content-Type':'application/json',Authorization:'Bearer '+credential},credentials:'omit',cache:'no-store',redirect:'error',signal:controller.signal,body:body?JSON.stringify(body):undefined});
      var data=await response.json();
      if(!response.ok)throw new Error('Support editing could not be authorized. Return to Admin and sign in again if needed.');
      return data;
    }finally{clearTimeout(timer);}
  }
  function sameSubject(meta,expected){return !!(meta&&String(meta.actor_admin_id)===String(expected.actor_admin_id)&&String(meta.subject_expert_id)===String(expected.subject_expert_id));}
  async function enable(meta){
    if(pending)throw new Error('Support authorization is already in progress.');
    var original=childToken(),admin=adminToken(),href=root.location.href;
    if(!original||!admin||original===admin||!meta||!meta.actor_admin_id||!meta.subject_expert_id)throw new Error('Keep your original Admin sign-in open, then try again.');
    function current(){if(childToken()!==original||adminToken()!==admin||root.location.href!==href)throw new Error('The account or support view changed. Open a new support view from Admin.');}
    pending=true;
    try{
      // Confirm both identities with the server; local storage metadata is not authority.
      var child=await request('/auth/me',original);current();
      var actual=child.support_session||(child.user&&child.user.support_session);
      if(!child.user||child.user.role!=='expert'||String(child.user.id)!==String(meta.subject_expert_id)||!sameSubject(actual,meta))throw new Error('The support view no longer matches this expert.');
      var actor=await request('/auth/me',admin);current();
      if(!actor.user||actor.user.role!=='admin'||String(actor.user.id)!==String(actual.actor_admin_id)||actor.support_session||actor.user.support_session)throw new Error('Sign in as the Admin who opened this support view.');
      var data=await request('/admin/experts/'+encodeURIComponent(actual.subject_expert_id)+'/support-session',admin,{mode:'edit',reason:'Support settings correction'});current();
      var support=data&&data.support_session,user=data&&data.user;
      if(!data||typeof data.token!=='string'||!data.token||data.token.length>20000||data.token===admin||!user||user.role!=='expert'||String(user.id)!==String(actual.subject_expert_id)||!editing(support)||!sameSubject(support,actual))throw new Error('The settings authorization did not match this support view.');
      // The response came from the authenticated API; cross-check its signed scope
      // without treating a decoded token as proof of administrator authority.
      if(!scopeMatches(data.token,support))throw new Error('The settings authorization was incomplete.');
      current();
      var storage=root.sessionStorage,values={ob_t:data.token,ownlybiz_token:data.token,ob_u:JSON.stringify(user),ownlybiz_user:JSON.stringify(user),ob_support_session:'1',ob_support_session_meta:JSON.stringify(support)},before={};
      Object.keys(values).forEach(function(key){before[key]=storage.getItem(key);});
      try{Object.keys(values).forEach(function(key){storage.setItem(key,values[key]);});}
      catch(error){Object.keys(before).forEach(function(key){try{if(before[key]===null)storage.removeItem(key);else storage.setItem(key,before[key]);}catch(ignore){}});throw new Error('This tab could not save its support authorization.');}
      // Ordinary installation writes both stores. This grant belongs only to this
      // child: replace its storage and reload through normal application teardown.
      confirmed=null;root.location.reload();
      return true;
    }finally{pending=false;}
  }
  function mount(banner,meta){
    observe(meta);
    if(isEditing())return;
    var button=root.document.createElement('button'),status=root.document.createElement('span');
    button.type='button';button.className='btn btn-sm';button.textContent='Edit settings for support';status.setAttribute('role','status');
    button.onclick=async function(){button.disabled=true;status.textContent='Checking your Admin authorization…';try{await enable(meta);}catch(error){status.textContent=error.message;button.disabled=false;}};
    banner.appendChild(button);banner.appendChild(status);
  }
  if(root.OB_CLIENT_CONTEXT&&root.OB_CLIENT_CONTEXT.register)root.OB_CLIENT_CONTEXT.register('support-settings',{teardown:function(){confirmed=null;}});
  root.OBSupportSettings=Object.freeze({mount:mount,isEditing:isEditing});
})(window);
