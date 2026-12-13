/* First application script: discard URL credentials; handoffs own a fresh child tab. */
(function(root){
  'use strict';
  var marker='ob_pending_owned_tab';
  function scrub(){
    try{
      var url=new URL(root.location.href),changed=false;
      var keys=['support_token','support_user','support_session','suite_token'];
      if(/^\/mini-suite(?:\/|$)/.test(url.pathname))keys.push('token');
      keys.forEach(function(key){if(url.searchParams.has(key)){url.searchParams.delete(key);changed=true;}});
      if(url.searchParams.get('support')==='1'){url.searchParams.delete('support');changed=true;}
      // Raw fragment credentials are not an authenticated handoff either.
      var fragment=new URLSearchParams(url.hash.slice(1)),fragmentChanged=false;
      keys.forEach(function(key){if(fragment.has(key)){fragment.delete(key);fragmentChanged=true;}});
      if(fragmentChanged){url.hash=fragment.toString();changed=true;}
      if(changed)root.history.replaceState(root.history.state,'',url.pathname+url.search+url.hash);
    }catch(ignore){}
  }
  scrub();
  try{root.sessionStorage.removeItem(marker);}catch(ignore){}
  function principal(){
    if(typeof root.obResolveAuthToken==='function')return root.obResolveAuthToken()||'';
    return root.sessionStorage.getItem('ob_t')||root.localStorage.getItem('ob_t')||root.localStorage.getItem('ownlybiz_token')||'';
  }
  function open(kind,subject){
    if(!['support','suite'].includes(kind)||!subject)throw new Error('This view could not be opened.');
    var owner=principal();
    if(!owner)throw new Error('Sign in again before opening this view.');
    var nonce=root.crypto.randomUUID(),child=root.open('about:blank','_blank'),done=false,timer;
    if(!child)throw new Error('Allow popups for this site, then try again.');
    function owns(){
      try{return !done&&!child.closed&&child.location.href==='about:blank'&&child.sessionStorage.getItem(marker)===nonce;}
      catch(ignore){return false;}
    }
    function cancel(){
      clearTimeout(timer);
      if(owns())try{child.sessionStorage.clear();child.close();}catch(ignore){}
      done=true;
    }
    try{
      // A new same-origin tab can inherit its opener's sessionStorage. Remove that
      // copied identity before the asynchronous issuance, leaving the opener intact.
      child.opener=null;
      if(child.location.href!=='about:blank')throw new Error('The new tab changed. Please try again.');
      child.sessionStorage.clear();child.sessionStorage.setItem(marker,nonce);
      child.document.title='Opening secure view';
      child.document.body.textContent='Opening your secure view…';
    }catch(error){try{child.close();}catch(ignore){}throw new Error('The new tab could not be prepared. Please try again.');}
    timer=setTimeout(cancel,45000);
    return Object.freeze({cancel:cancel,deliver:function(data,path){
      try{
        if(!owns()||principal()!==owner)throw new Error('The view changed before it was ready. Please try again.');
        if(!data||typeof data.token!=='string'||!data.token||data.token.length>20000)throw new Error('The secure session response was incomplete.');
        var url=new URL(path,root.location.origin);
        if(url.origin!==root.location.origin||url.username||url.password||url.search||url.hash)throw new Error('The secure view address was invalid.');
        var storage=child.sessionStorage;
        if(kind==='support'){
          var user=data.user,support=data.support_session;
          if(!user||String(user.id)!==String(subject)||user.role!=='expert'||!support||String(support.subject_expert_id)!==String(subject)||support.read_only!==true)throw new Error('The support session response was incomplete.');
          var slug=String(support.subject_expert_slug||user.slug||'');
          if(!slug||url.pathname!=='/dash/'+encodeURIComponent(slug))throw new Error('The support view address was invalid.');
          storage.setItem('ob_t',data.token);storage.setItem('ownlybiz_token',data.token);
          storage.setItem('ob_u',JSON.stringify(user));storage.setItem('ob_support_session','1');
          storage.setItem('ob_support_session_meta',JSON.stringify(support));
        }else{
          var parts=url.pathname.split('/');
          if(parts.length!==4||parts[1]!=='mini-suite'||!parts[2]||decodeURIComponent(parts[3])!==String(subject)||!data.expert||String(data.expert.id)!==String(subject))throw new Error('The suite view address was invalid.');
          storage.setItem('ob_mini_suite_token',data.token);
        }
        clearTimeout(timer);
        child.location.replace(url.href);done=true;
        return true;
      }catch(error){cancel();throw error;}
    }});
  }
  root.OBSecureTabs=Object.freeze({open:open});
})(window);
