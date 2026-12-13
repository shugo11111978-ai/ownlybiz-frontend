(function(){
"use strict";
    // A support tab owns a session-only identity for its whole lifetime, including
    // after logout. Never resurrect the opener's persistent administrator bearer.
    function supportStorageOnly(){
      try{return sessionStorage.getItem('ob_support_session')==='1'||sessionStorage.getItem('ob_auth_storage_scope')==='support';}catch(e){return false;}
    }
    // Each public site has an independent remembered account. Only the current tab
    // mirrors its active credential for the legacy UI. Staff keep their own keys.
    var site = { id:'', slug:'', room:'' };
    var authKeys = ['ob_t','ownlybiz_token','ob_client_token','ob_client_t'];
    var profileKeys = ['ob_u','ownlybiz_user'];
    function accountKey(){return site.id ? 'ob_client_account_v1:'+site.id : '';}
    function claimsFor(value){
      try{
        var part=String(value||'').split('.')[1]||'';
        part=part.replace(/-/g,'+').replace(/_/g,'/');
        while(part.length%4)part+='=';
        return JSON.parse(atob(part))||{};
      }catch(e){return {};}
    }
    function clientMatches(value,user){
      var claims=claimsFor(value);
      if(claims.role!=='client'||!site.id||String(claims.client_expert_id||'')!==site.id)return false;
      var id=String(claims.id||claims.sub||claims.user_id||'');
      return !!id && (!user || (user.role==='client'&&id===String(user.id||user.user_id||'')
        && String(user.client_expert_id||'')===site.id));
    }
    function removeLegacyClients(storage){
      authKeys.forEach(function(key){
        if(claimsFor(storage.getItem(key)).role==='client')storage.removeItem(key);
      });
      profileKeys.forEach(function(key){
        try{if(JSON.parse(storage.getItem(key)||'{}').role==='client')storage.removeItem(key);}catch(e){}
      });
    }
    if(!supportStorageOnly()){
      // An older login with no owner claim cannot establish an account on any site.
      try{removeLegacyClients(sessionStorage);removeLegacyClients(localStorage);}catch(e){}
    }
    window.obAuthStorageIsSessionOnly = function(){return supportStorageOnly()||!!site.id||!!site.room;};
    function markSupportStorageScope(){try{sessionStorage.setItem('ob_auth_storage_scope','support');}catch(e){}}
    window.obFriendlyLoginError = window.obFriendlyLoginError || function(err) {
      var status = err && err.status;
      var data = err && err.data || {};
      var code = String(data.code || '').toLowerCase();
      var message = String((err && err.message) || data.error || '').trim();
      var combined = (code + ' ' + message).toLowerCase();
      if(status === 403 && /approval|pending|inactive|not active|review|suspended/.test(combined)) {
        return 'Your expert account is waiting for admin approval. We will email you when it is approved.';
      }
      return message || 'Login failed. Check your credentials.';
    };
    window.obIsExpiredAuthToken = window.obIsExpiredAuthToken || function(token) {
      try {
        var part = String(token || '').split('.')[1];
        if (!part) return false;
        part = part.replace(/-/g, '+').replace(/_/g, '/');
        while (part.length % 4) part += '=';
        var payload = JSON.parse(decodeURIComponent(Array.prototype.map.call(atob(part), function(ch) {
          return '%' + ('00' + ch.charCodeAt(0).toString(16)).slice(-2);
        }).join('')));
        return !!(payload && payload.exp && (Number(payload.exp) * 1000) <= (Date.now() + 5000));
      } catch(e) {
        return false;
      }
    };
    window.obResolveAuthToken = window.obResolveAuthToken || function() {
      try {
        if (supportStorageOnly()) {
          return sessionStorage.getItem('ob_t') || sessionStorage.getItem('ownlybiz_token') || '';
        }
        var candidates = [
          sessionStorage.getItem('ob_t'),
          localStorage.getItem('ob_t'),
          localStorage.getItem('ob_client_token'),
          sessionStorage.getItem('ownlybiz_token'),
          localStorage.getItem('ownlybiz_token')
        ];
        for (var i = 0; i < candidates.length; i++) {
          if (!candidates[i] || window.obIsExpiredAuthToken(candidates[i]))continue;
          if (claimsFor(candidates[i]).role==='client' && !clientMatches(candidates[i]))continue;
          return candidates[i];
        }
      } catch(e) {}
      return '';
    };
    window.obAuthPrincipalFingerprint = window.obAuthPrincipalFingerprint || function(token) {
      try {
        var part=String(token||'').split('.')[1]||'';
        part=part.replace(/-/g,'+').replace(/_/g,'/');while(part.length%4)part+='=';
        var payload=JSON.parse(atob(part))||{};
        var id=payload.id||payload.sub||payload.user_id;
        if(!id)return '';
        var role=String(payload.role||'').toLowerCase();
        var tenant=payload.client_expert_id||payload.tenant_id||payload.tenantId||payload.organization_id||payload.organizationId||payload.workspace_id||payload.workspaceId||'';
        return JSON.stringify([String(id),role,String(tenant)]);
      } catch(e) { return ''; }
    };
    window.OB_CLIENT_CONTEXT = window.OB_CLIENT_CONTEXT || (function() {
      var adapters = [];
      var token = String((window.obResolveAuthToken && window.obResolveAuthToken()) || '');
      function tokenHash(value) {
        var first=2166136261,second=2246822507;value=String(value||'');
        for(var i=0;i<value.length;i++){var code=value.charCodeAt(i);first=Math.imul(first^code,16777619);second=Math.imul(second^code,3266489917);}
        return value?'opaque:'+value.length+':'+(first>>>0).toString(16)+':'+(second>>>0).toString(16):'';
      }
      function principalForToken(value){return window.obAuthPrincipalFingerprint(value)||tokenHash(value);}
      function roleForToken(value){
        try{var part=String(value||'').split('.')[1]||'';part=part.replace(/-/g,'+').replace(/_/g,'/');while(part.length%4)part+='=';return String((JSON.parse(atob(part))||{}).role||'').toLowerCase();}catch(e){return '';}
      }
      var principal = principalForToken(token);
      var role = roleForToken(token);
      var identityGeneration = token ? 1 : 0;
      var credentialGeneration = token ? 1 : 0;
      var identityController = new AbortController();
      var authAttemptId = 0;
      var authAttemptController = new AbortController();

      function classify(nextToken, previousToken) {
        nextToken = String(nextToken || '');
        previousToken = String(previousToken == null ? token : previousToken || '');
        if (previousToken === nextToken) return 'unchanged';
        if (!nextToken) return 'logout';
        if (!previousToken) return 'login';
        return principalForToken(previousToken) === principalForToken(nextToken) ? 'credential_rotated' : 'identity_changed';
      }
      function immutableSnapshot(scope, extras) {
        var snapshot = {
          scope:String(scope || 'client'), token:token, principal:principal,
          role:role,
          identityGeneration:identityGeneration, credentialGeneration:credentialGeneration,
          signal:identityController.signal
        };
        Object.keys(extras || {}).forEach(function(key) { snapshot[key] = extras[key]; });
        return Object.freeze(snapshot);
      }
      function isCurrent(context, options) {
        options = options || {};
        if (!context || context.signal.aborted || context.identityGeneration !== identityGeneration || context.principal !== principal) return false;
        if (options.exactCredential && (context.credentialGeneration !== credentialGeneration || context.token !== token)) return false;
        return !!principal;
      }
      function invalidateAuthAttempt() {
        try{authAttemptController.abort();}catch(e){}
        authAttemptId += 1;
        authAttemptController = new AbortController();
        return authAttemptId;
      }
      function beginAuthAttempt(scope, extras) {
        invalidateAuthAttempt();
        var attempt={
          id:authAttemptId,scope:String(scope||'auth-entry'),signal:authAttemptController.signal,
          startingPrincipal:principal,startingIdentityGeneration:identityGeneration
        };
        Object.keys(extras||{}).forEach(function(key){attempt[key]=extras[key];});
        return Object.freeze(attempt);
      }
      function isAuthAttemptCurrent(attempt) {
        return !!attempt&&!attempt.signal.aborted&&attempt.id===authAttemptId&&attempt.signal===authAttemptController.signal;
      }
      function notify(method, snapshot, transition) {
        adapters.slice().forEach(function(entry) {
          var handler = entry.adapter && entry.adapter[method];
          if (typeof handler === 'function') {
            try {
              var result=handler(snapshot, transition);
              if(result&&typeof result.catch==='function')result.catch(function(error){console.error('[OB] Client context adapter failed:',entry.name,method,error);});
            } catch(error) { console.error('[OB] Client context adapter failed:', entry.name, method, error); }
          }
        });
      }
      function prepare(nextToken, reason, previousToken) {
        nextToken = String(nextToken || '');
        previousToken = String(previousToken == null ? token : previousToken || '');
        var kind = reason || classify(nextToken, previousToken);
        var previous = immutableSnapshot('identity-transition', { reason:kind });
        var transition = { kind:kind, previous:previous, nextToken:nextToken, nextPrincipal:principalForToken(nextToken), nextRole:roleForToken(nextToken) };
        if (kind === 'identity_changed' || kind === 'logout') {
          identityController.abort();
          notify('teardown', previous, transition);
          identityGeneration += 1;
          credentialGeneration += 1;
          identityController = new AbortController();
        } else if (kind === 'login') {
          identityGeneration += 1;
          credentialGeneration += 1;
          identityController = new AbortController();
        } else if (kind === 'credential_rotated') {
          credentialGeneration += 1;
        }
        return transition;
      }
      function commit(transition) {
        if (!transition) return immutableSnapshot('client');
        token = String(transition.nextToken || '');
        principal = String(transition.nextPrincipal || '');
        role = String(transition.nextRole || '');
        var current = immutableSnapshot('identity-transition', { reason:transition.kind });
        if (transition.kind === 'credential_rotated') notify('credentialRotated', current, transition);
        else if (transition.kind !== 'unchanged') notify('changed', current, transition);
        return current;
      }
      function register(name, adapter) {
        name = String(name || 'adapter');
        adapters = adapters.filter(function(entry) { return entry.name !== name; });
        var entry = { name:name, adapter:adapter || {} };
        adapters.push(entry);
        return function() { adapters = adapters.filter(function(candidate) { return candidate !== entry; }); };
      }
      function isTokenCurrent(expectedToken, options) {
        expectedToken = String(expectedToken || '');
        if (!expectedToken || !principal || principalForToken(expectedToken) !== principal) return false;
        return !(options && options.exactCredential) || expectedToken === token;
      }
      function persist(nextToken,user,clearPreviousUser,restoring){
        var client=roleForToken(nextToken||token)==='client';
        try{
          var scoped=supportStorageOnly(),stores=(scoped||client)?[sessionStorage]:[sessionStorage,localStorage];
          if(scoped)markSupportStorageScope();
          stores.forEach(function(storage){
            if(nextToken)authKeys.forEach(function(key){storage.setItem(key,nextToken);});
            else authKeys.forEach(function(key){storage.removeItem(key);});
            if(user){var encoded=JSON.stringify(user);storage.setItem('ob_u',encoded);storage.setItem('ownlybiz_user',encoded);}
            else if(clearPreviousUser||!nextToken)['ob_u','ownlybiz_user'].forEach(function(key){storage.removeItem(key);});
            if(!nextToken){['ob_support_session','ob_support_session_meta','ob_live_authorization','ob_hpm'].forEach(function(key){storage.removeItem(key);});}
          });
          if(client&&!scoped&&!restoring&&accountKey()){
            if(!nextToken)localStorage.removeItem(accountKey());
            else {
              var savedUser=user||JSON.parse(sessionStorage.getItem('ob_u')||'null');
              if(savedUser&&clientMatches(nextToken,savedUser))
                localStorage.setItem(accountKey(),JSON.stringify({token:nextToken,user:savedUser}));
            }
          }
        }catch(e){}
      }

      function applyInstall(nextToken,user,reason,restoring){
        nextToken=String(nextToken||'').trim();
        if((roleForToken(nextToken)==='client'||user?.role==='client')&&!clientMatches(nextToken,user))
          throw new Error('Sign in with the client account for this expert.');
        var previousToken=token;
        var kind=reason||classify(nextToken,previousToken);
        if(kind==='unchanged'){if(user||!nextToken)persist(nextToken,user,!nextToken,restoring);return immutableSnapshot('client');}
        var transition=prepare(nextToken,kind,previousToken);
        persist(nextToken,user,kind==='identity_changed'||kind==='login'||kind==='logout',restoring);
        return commit(transition);
      }
      function restoreClient(){
        if(supportStorageOnly()||(role&&role!=='client'))return;
        var saved=null;
        try{if(accountKey())saved=JSON.parse(localStorage.getItem(accountKey())||'null');}catch(e){}
        var valid=saved&&saved.token&&saved.user&&clientMatches(saved.token,saved.user)&&!window.obIsExpiredAuthToken(saved.token);
        var selected=valid?saved.token:'';
        if(token===selected)return;
        invalidateAuthAttempt();
        // Moving to another site tears down pending requests, media and private
        // views without signing out or erasing the first site's saved account.
        applyInstall(selected,valid?saved.user:null,null,true);
      }
      function bindExpert(id,slug,room){
        id=String(id||'').trim();
        slug=String(slug||'').trim().toLowerCase();
        room=String(room||'');
        if(site.id===id&&site.slug===slug&&site.room===room)return;
        site={id:id,slug:slug,room:room};
        if(supportStorageOnly()||(role&&role!=='client'))return;
        invalidateAuthAttempt();
        restoreClient();
      }
      function beginWebsite(slug){
        slug=String(slug||'').trim().toLowerCase();
        if(site.room||site.slug!==slug)bindExpert('',slug,'');
      }
      function beginRoom(room){
        if(site.room!==String(room||''))bindExpert('','',room);
      }
      function expertContext(){
        return {expert_id:site.id,expert_slug:site.slug,expert_domain:String(location.hostname||'').toLowerCase()};
      }
      window.addEventListener('storage',function(event){
        if(!site.id||!event||event.key!==accountKey())return;
        restoreClient();
      });
      window.addEventListener('pageshow',function(event){
        if(event.persisted&&site.id)restoreClient();
      });
      function install(nextToken,user,reason){invalidateAuthAttempt();return applyInstall(nextToken,user,reason);}
      function commitAuthAttempt(attempt,nextToken,user,reason){
        if(!isAuthAttemptCurrent(attempt))return null;
        var installed=applyInstall(nextToken,user,reason);
        return isAuthAttemptCurrent(attempt)?installed:null;
      }
      return {
        capture:immutableSnapshot, isCurrent:isCurrent, isTokenCurrent:isTokenCurrent,
        bindExpert:bindExpert, beginWebsite:beginWebsite, beginRoom:beginRoom, expertContext:expertContext, clientMatches:clientMatches,
        install:install, clear:function(reason){return install('',null,reason||'logout');}, classify:classify, register:register,
        cancelAuthAttempt:invalidateAuthAttempt,beginAuthAttempt:beginAuthAttempt,isAuthAttemptCurrent:isAuthAttemptCurrent,commitAuthAttempt:commitAuthAttempt,
        principal:function(){ return principal; }, token:function(){ return token; }, principalForToken:principalForToken, roleForToken:roleForToken,
        identityGeneration:function(){ return identityGeneration; }, credentialGeneration:function(){ return credentialGeneration; }
      };
    })();
    window.obBeginAuthAttempt = window.obBeginAuthAttempt || function(scope,extras){return window.OB_CLIENT_CONTEXT.beginAuthAttempt(scope,extras);};
    window.obAuthAttemptCurrent = window.obAuthAttemptCurrent || function(attempt,committedContext){
      if(!window.OB_CLIENT_CONTEXT.isAuthAttemptCurrent(attempt))return false;
      return !committedContext||window.OB_CLIENT_CONTEXT.isCurrent(committedContext,{exactCredential:true});
    };
    window.obCommitAuthAttempt = window.obCommitAuthAttempt || function(attempt,token,user,reason){return window.OB_CLIENT_CONTEXT.commitAuthAttempt(attempt,token,user,reason);};
    window.obInstallAuthSession = window.obInstallAuthSession || function(token,user) {
      token = String(token || '').trim();
      if (!token) return '';
      var previousToken = window.OB_CLIENT_CONTEXT.token();
      var changeReason=window.OB_CLIENT_CONTEXT.classify(token,previousToken);
      window.__obAdminSessionExpiredHandled = false;
      window.OB_CLIENT_CONTEXT.install(token,user,changeReason);
      return token;
    };
    window.obInstallAuthProfileUpdate = window.obInstallAuthProfileUpdate || function(profilePatch,data,attempt) {
      data=data||{};profilePatch=profilePatch||{};
      if(!window.obAuthAttemptCurrent(attempt))return null;
      var storedUser=null;
      try{storedUser=JSON.parse(sessionStorage.getItem('ob_u')||(!supportStorageOnly()&&localStorage.getItem('ob_u'))||'null');}catch(e){}
      var user=Object.assign({},storedUser&&typeof storedUser==='object'?storedUser:{},data.user&&typeof data.user==='object'?data.user:{},profilePatch);
      var nextToken=String(data.token||window.OB_CLIENT_CONTEXT.token()||'').trim();
      var committed=nextToken?window.obCommitAuthAttempt(attempt,nextToken,user):null;
      return committed?{user:user,context:committed}:null;
    };
    window.obChangeAuthenticatedEmail = window.obChangeAuthenticatedEmail || async function(email,currentPassword,options) {
      options=options||{};
      var origin=options.origin||window.OB_CLIENT_CONTEXT.capture('profile-email-origin');
      if(!origin.token||!window.OB_CLIENT_CONTEXT.isCurrent(origin,{exactCredential:true}))throw new Error('Please log in again before saving.');
      var attempt=window.obBeginAuthAttempt(options.scope||'profile-email-change',{startingPrincipal:origin.principal});
      var apiBase=String(options.apiBase||window.OWNLYBIZ_API_URL||window._OB_BACKEND||'https://ownlybiz-backend-production.up.railway.app').replace(/\/+$/,'');
      var response=await fetch(apiBase+'/api/auth/change-email',{
        method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+origin.token},
        body:JSON.stringify({email:email,current_password:currentPassword}),signal:attempt.signal
      });
      var data=await response.json().catch(function(){return {};});
      if(!window.obAuthAttemptCurrent(attempt))throw new Error('account_changed');
      if(!response.ok||data.success===false)throw new Error(data.error||'Email change failed.');
      var installed=window.obInstallAuthProfileUpdate({email:email},data,attempt);
      if(!installed)throw new Error('account_changed');
      return installed;
    };
    window.obSyncAuthTokenKeys = window.obSyncAuthTokenKeys || function(token,user){return window.obInstallAuthSession(token,user);};
    window.obStoredAuthUserForToken = window.obStoredAuthUserForToken || function(token) {
      token=String(token||'').trim();
      if(!token||window.obIsExpiredAuthToken(token))return null;
      var claims={};
      try{
        var part=token.split('.')[1]||'';part=part.replace(/-/g,'+').replace(/_/g,'/');while(part.length%4)part+='=';
        claims=JSON.parse(atob(part))||{};
      }catch(e){return null;}
      var tokenId=String(claims.id||claims.sub||claims.user_id||'');
      var tokenRole=String(claims.role||'').toLowerCase();
      if(!tokenId||!tokenRole)return null;
      var encoded=[];
      try{encoded.push(sessionStorage.getItem('ob_u'),sessionStorage.getItem('ownlybiz_user'));}catch(e){}
      try{if(!supportStorageOnly())encoded.push(localStorage.getItem('ob_u'),localStorage.getItem('ownlybiz_user'));}catch(e){}
      for(var i=0;i<encoded.length;i++){
        if(!encoded[i])continue;
        try{
          var user=JSON.parse(encoded[i]);
          var userId=String(user&&(user.id||user.user_id)||'');
          var userRole=String(user&&user.role||'').toLowerCase();
          if(userId===tokenId&&userRole===tokenRole&&(userRole!=='client'||clientMatches(token,user)))return user;
        }catch(e){}
      }
      return null;
    };
    function closeSupportTab(){
      // Secure handoff creates this child. End its document as well as its bearer,
      // so legacy media/UI code cannot fall back to the opener's persistent login.
      try{window.close();}catch(e){}
      try{if(!window.closed)window.location.replace('about:blank');}catch(e){}
    }
    window.obClearAuthSession = window.obClearAuthSession || function() {
      var supportTab=supportStorageOnly();
      var previousToken=window.OB_CLIENT_CONTEXT.token();
      if(!previousToken){
        window.OB_CLIENT_CONTEXT.clear('logout');
        window.clientLoggedIn = false;
        if(supportTab)closeSupportTab();
        return '';
      }
      // Capture this device's bearer before local teardown; keepalive survives navigation.
      var base=String(window.OWNLYBIZ_API_URL||window._OB_BACKEND||'https://ownlybiz-backend-production.up.railway.app').replace(/\/+$/,'')+'/api';
      fetch(base+'/auth/logout',{method:'POST',headers:{Authorization:'Bearer '+previousToken},keepalive:true}).then(function(response){
        if(!response.ok&&response.status!==401&&response.status!==403)throw new Error('logout_unavailable');
      }).catch(function(){console.warn('[OB] Server logout could not be confirmed.');});
      window.OB_CLIENT_CONTEXT.clear('logout');
      window.clientLoggedIn = false;
      if(supportTab)closeSupportTab();
      return '';
    };
    window.addEventListener('storage',function(event){
      if(!event||['ob_t','ownlybiz_token','ob_client_token'].indexOf(event.key)<0)return;
      if(supportStorageOnly()||window.OB_CLIENT_CONTEXT.capture().role==='client')return;
      var next=String(event.newValue||'');
      if(claimsFor(next).role==='client'||claimsFor(event.oldValue).role==='client')return;
      if(next===window.OB_CLIENT_CONTEXT.token())return;
      if(next)window.obInstallAuthSession(next,null);else window.obClearAuthSession();
    });
    window.obHandleAdminSessionExpired = window.obHandleAdminSessionExpired || function() {
      if(!/^\/admin(?:\/|$)/.test(String(window.location.pathname||'')))return;
      if (window.__obAdminSessionExpiredHandled) return;
      window.__obAdminSessionExpiredHandled = true;
      var nextPath = String((window.location && window.location.pathname) || '/admin/dashboard');
      if (nextPath.indexOf('/admin') !== 0) nextPath = '/admin/dashboard';
      window.obClearAuthSession();
      try { sessionStorage.setItem('ob_next', nextPath); } catch(e) {}
      try { if (typeof window.switchView === 'function') window.switchView(1); } catch(e) {}
      try { if (typeof window.showMktPage === 'function') window.showMktPage('login'); } catch(e) {}
      try { window.history.replaceState({obRoute:true}, '', '/login'); } catch(e) {}
      setTimeout(function() {
        var error = document.getElementById('mkt-login-error');
        if (error) {
          error.textContent = 'Your Admin session expired. Sign in again, then complete passkey verification.';
          error.style.display = 'block';
        }
      }, 30);
    };
    (function normalizeStoredAuthTokens() {
      try {
        if (supportStorageOnly()) {markSupportStorageScope();return;}
        var resolved = window.obResolveAuthToken();
        var hadToken = sessionStorage.getItem('ob_t') || localStorage.getItem('ob_t') ||
          localStorage.getItem('ob_client_token') || sessionStorage.getItem('ownlybiz_token') ||
          localStorage.getItem('ownlybiz_token');
        var matchingUser = resolved ? window.obStoredAuthUserForToken(resolved) : null;
        if (resolved && matchingUser) window.obSyncAuthTokenKeys(resolved, matchingUser);
        else if (resolved || hadToken) window.obClearAuthSession();
      } catch(e) {}
    })();
    // The server-rendered profile identifies the website before checkout or
    // private widgets initialize. Client-rendered profiles bind on acceptance.
    var preload=window.__OB_PRELOADED_EXPERT__;
    if(preload&&preload.expert&&!/^\/group(?:\/|$)/.test(location.pathname||'')){
      var expert=preload.expert,host=String(location.hostname||'').toLowerCase();
      var slug=String(preload.slug||expert.slug||'').toLowerCase();
      var platform=/^(?:www\.)?ownlybiz\.com$|\.vercel\.app$|^localhost$|^127\.0\.0\.1$/.test(host);
      var first=String(location.pathname||'').split('/').filter(Boolean)[0]||'';
      if(slug&&(!preload.host||preload.host.toLowerCase()===host)
        &&(!platform||first.toLowerCase()===slug||window.__OB_EXPERT_DELIVERY__===true)
        &&(!expert.slug||expert.slug.toLowerCase()===slug)){
        window.OB_CLIENT_CONTEXT.bindExpert(expert.user_id||expert.id,slug);
      }
    }
    // A saved return route can belong to a different account in this tab.
    // Match the existing route role gates before leaving a successful login.
    window.obLoginReturnPath = function(value, role) {
      if(typeof value !== 'string' || value.charAt(0) !== '/' || value.charAt(1) === '/' || /[\\\u0000-\u0020\u007f]/.test(value)) return '';
      try {
        var target = new URL(value, location.origin);
        if(target.origin !== location.origin) return '';
        var path = decodeURIComponent(target.pathname);
        if(/[\\\u0000-\u0020\u007f]/.test(path) || path.indexOf('//') >= 0 || /%(?:[0-9a-f]{2})/i.test(path)) return '';
        var parts = path.replace(/^\/+|\/+$/g, '').split('/');
        var root = parts[0];
        if(['login','logout','auth','api'].indexOf(root) >= 0) return '';
        if(root === 'admin' && role !== 'admin') return '';
        if((root === 'dash' || root === 'dashboard') && role !== 'expert' && role !== 'admin') return '';
        if(root === 'signup' && role !== 'expert') return '';
        if(['expert','admin','client'].indexOf(role) < 0) return '';
        return target.pathname + target.search + target.hash;
      } catch(e) { return ''; }
    };


})();
