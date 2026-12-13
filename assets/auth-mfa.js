(function(){
  if(window.__obAdminLoginPasskey20260719) return;
  window.__obAdminLoginPasskey20260719 = true;
  var API = (window.OWNLYBIZ_API_URL || 'https://ownlybiz-backend-production.up.railway.app').replace(/\/+$/,'');
  function b64urlToBuffer(value){
    value=String(value||'').replace(/-/g,'+').replace(/_/g,'/');
    while(value.length%4)value+='=';
    var binary=atob(value), bytes=new Uint8Array(binary.length);
    for(var i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
    return bytes.buffer;
  }
  function bufferToB64url(buffer){
    var bytes=new Uint8Array(buffer||[]), binary='';
    for(var i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode.apply(null,bytes.subarray(i,i+0x8000));
    return btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/g,'');
  }
  function htmlText(value){
    return String(value||'').replace(/[&<>"']/g,function(character){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character];});
  }
  function requestOptions(options){
    var out=Object.assign({},options||{});
    out.challenge=b64urlToBuffer(out.challenge);
    out.allowCredentials=(out.allowCredentials||[]).map(function(item){return Object.assign({},item,{id:b64urlToBuffer(item.id)});});
    return out;
  }
  function credentialJson(credential){
    var response=credential.response||{};
    return {
      id:credential.id,
      type:credential.type,
      rawId:bufferToB64url(credential.rawId),
      authenticatorAttachment:credential.authenticatorAttachment||undefined,
      response:{
        clientDataJSON:bufferToB64url(response.clientDataJSON),
        authenticatorData:bufferToB64url(response.authenticatorData),
        signature:bufferToB64url(response.signature),
        userHandle:response.userHandle?bufferToB64url(response.userHandle):null
      },
      clientExtensionResults:credential.getClientExtensionResults?credential.getClientExtensionResults():{}
    };
  }
  function post(path,body,requireToken,attempt,signal){
    return window.OBAuthSecurity.request(String(window.OWNLYBIZ_API_URL||API).replace(/\/+$/,'')+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body||{}),signal:signal||(attempt&&attempt.signal)}).then(function(r){
      return r.json().catch(function(){return {};}).then(function(d){
        if(attempt&&!window.obAuthAttemptCurrent(attempt))throw new DOMException('Authentication attempt superseded','AbortError');
        if(!r.ok||(requireToken!==false&&!d.token)){var err=new Error(d.error||'Admin verification failed.');err.code=d.code||'';throw err;}
        return d;
      });
    });
  }
  function panel(){
    var el=document.getElementById('ob-admin-login-mfa');
    if(!el){
      el=document.createElement('div');el.id='ob-admin-login-mfa';
      var btn=document.getElementById('mkt-login-btn');
      if(btn&&btn.parentNode)btn.insertAdjacentElement('afterend',el);
    }
    return el;
  }
  window.obCompleteAdminMfaLogin=function(initial,attempt){
    return new Promise(function(resolve,reject){
      if(!window.obAuthAttemptCurrent(attempt)){reject(new DOMException('Authentication attempt superseded','AbortError'));return;}
      var controller=new AbortController(),closed=false;
      var root=panel(), recovery=!!initial.recovery_available, emailRecovery=!!initial.email_recovery_available;
      var pass=document.getElementById('mkt-login-pass');if(pass)pass.value='';
      root.style.display='block';
      root.innerHTML='<div style="border:1px solid rgba(196,98,45,.28);background:rgba(196,98,45,.07);border-radius:14px;padding:16px;">'
        +'<div style="font-size:12px;text-transform:uppercase;letter-spacing:.12em;color:var(--terra);font-weight:800;margin-bottom:6px;">Admin two-factor verification</div>'
        +'<div style="font-size:13px;color:var(--brown);line-height:1.55;margin-bottom:12px;">Your password is correct. Use a passkey saved on this device. On iPhone, that normally verifies with Face ID.</div>'
        +'<button type="button" id="ob-admin-mfa-passkey" class="btn btn-primary" style="width:100%;">Use Face ID or passkey</button>'
        +(emailRecovery?'<button type="button" id="ob-admin-mfa-email-request" class="btn btn-white" style="width:100%;margin-top:10px;">Email me a one-time recovery code</button><div id="ob-admin-mfa-email-box" style="display:none;margin-top:10px;"><div style="font-size:12px;color:var(--brown);line-height:1.45;margin-bottom:8px;">Enter the eight-digit code sent to '+htmlText(initial.email_hint||'your admin email')+'. After signing in, open Admin → Security and register this iPhone.</div><input id="ob-admin-mfa-email-code" class="form-input" autocomplete="one-time-code" inputmode="numeric" pattern="[0-9]*" maxlength="8" placeholder="8-digit code" style="margin-bottom:8px;text-align:center;letter-spacing:.18em;"><button type="button" id="ob-admin-mfa-email-submit" class="btn btn-white" style="width:100%;">Verify emailed code</button></div>':'')
        +(recovery?'<button type="button" id="ob-admin-mfa-recovery-toggle" style="width:100%;border:0;background:none;color:var(--terra);font-weight:700;margin-top:10px;cursor:pointer;">Use a recovery code</button><div id="ob-admin-mfa-recovery-box" style="display:none;margin-top:10px;"><input id="ob-admin-mfa-recovery-code" class="form-input" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX" style="margin-bottom:8px;text-transform:uppercase;"><button type="button" id="ob-admin-mfa-recovery-submit" class="btn btn-white" style="width:100%;">Verify recovery code</button></div>':'')
        +'<button type="button" id="ob-admin-mfa-cancel" style="width:100%;border:0;background:none;color:var(--gray-400);font-size:12px;margin-top:10px;cursor:pointer;">Cancel</button>'
        +'<div id="ob-admin-mfa-message" role="alert" style="min-height:18px;margin-top:8px;color:#b91c1c;font-size:12px;font-weight:600;"></div></div>';
      var passkeyBtn=root.querySelector('#ob-admin-mfa-passkey');
      var emailRequestBtn=root.querySelector('#ob-admin-mfa-email-request');
      var emailSubmitBtn=root.querySelector('#ob-admin-mfa-email-submit');
      var recoveryBtn=root.querySelector('#ob-admin-mfa-recovery-submit');
      var message=root.querySelector('#ob-admin-mfa-message');
      function busy(on,label){
        if(passkeyBtn){passkeyBtn.disabled=on;passkeyBtn.textContent=on?(label||'Verifying…'):'Use Face ID or passkey';}
        if(emailRequestBtn)emailRequestBtn.disabled=on;
        if(emailSubmitBtn)emailSubmitBtn.disabled=on;
        if(recoveryBtn)recoveryBtn.disabled=on;
      }
      function cleanup(){closed=true;controller.abort();attempt.signal.removeEventListener('abort',onAbort);root.style.display='none';root.innerHTML='';}
      function onAbort(){cleanup();reject(new DOMException('Authentication attempt superseded','AbortError'));}
      function current(){return !closed&&window.obAuthAttemptCurrent(attempt);}
      function done(data){if(!current()){cleanup();reject(new DOMException('Authentication attempt superseded','AbortError'));return;}cleanup();resolve(data);}
      function fail(err){if(!current())return;busy(false);message.style.color='#b91c1c';message.textContent=(err&&err.message)||'Verification failed. Try again.';}
      function passkeyFailure(err){
        if(emailRecovery&&err&&(err.name==='NotAllowedError'||/not allowed|cancel|timed out/i.test(String(err.message||'')))){
          return new Error('This device could not find your Ownlybiz passkey. Close the QR prompt and use the emailed recovery code below.');
        }
        return err;
      }
      passkeyBtn.onclick=function(){
        if(!current())return;
        if(!window.PublicKeyCredential||!navigator.credentials){fail(new Error('Passkeys are not supported in this browser. Use a saved recovery code or a modern Safari, Chrome, or Edge browser.'));return;}
        busy(true,'Waiting for your device…');message.textContent='';
        Promise.resolve().then(function(){return navigator.credentials.get({publicKey:requestOptions(initial.options),signal:controller.signal});}).then(function(credential){
          if(!credential)throw new Error('Passkey verification was cancelled.');
          if(!current())throw new DOMException('Authentication attempt superseded','AbortError');
          return post('/api/auth/login/passkey/verify',{mfa_token:initial.mfa_token,response:credentialJson(credential)},true,attempt,controller.signal);
        }).then(done).catch(function(err){fail(passkeyFailure(err));});
      };
      if(emailRequestBtn)emailRequestBtn.onclick=function(){
        if(!current())return;
        busy(true,'Sending secure code…');message.textContent='';
        post('/api/auth/login/email-recovery/request',{mfa_token:initial.mfa_token},false,attempt,controller.signal).then(function(data){
          if(!current())return;
          busy(false);
          var box=root.querySelector('#ob-admin-mfa-email-box');if(box)box.style.display='block';
          message.style.color='#166534';message.textContent='Recovery code sent to '+String(data.email_hint||initial.email_hint||'your admin email')+'.';
          var input=root.querySelector('#ob-admin-mfa-email-code');if(input)input.focus();
        }).catch(fail);
      };
      if(emailSubmitBtn)emailSubmitBtn.onclick=function(){
        if(!current())return;
        var input=root.querySelector('#ob-admin-mfa-email-code'),code=String(input&&input.value||'').replace(/\D/g,'');
        if(code.length!==8){fail(new Error('Enter the eight-digit code from the email.'));return;}
        busy(true,'Verifying emailed code…');message.textContent='';
        post('/api/auth/login/email-recovery/verify',{mfa_token:initial.mfa_token,recovery_code:code},true,attempt,controller.signal).then(done).catch(fail);
      };
      var toggle=root.querySelector('#ob-admin-mfa-recovery-toggle');
      if(toggle)toggle.onclick=function(){var box=root.querySelector('#ob-admin-mfa-recovery-box');box.style.display=box.style.display==='none'?'block':'none';if(box.style.display==='block'){var input=root.querySelector('#ob-admin-mfa-recovery-code');if(input)input.focus();}};
      if(recoveryBtn)recoveryBtn.onclick=function(){
        if(!current())return;
        var input=root.querySelector('#ob-admin-mfa-recovery-code'),code=(input&&input.value||'').trim();
        if(!code){fail(new Error('Enter one of your saved recovery codes.'));return;}
        busy(true,'Verifying recovery code…');message.textContent='';
        post('/api/auth/login/recovery',{mfa_token:initial.mfa_token,recovery_code:code},true,attempt,controller.signal).then(done).catch(fail);
      };
      root.querySelector('#ob-admin-mfa-cancel').onclick=function(){if(!current())return;cleanup();reject(new Error('Admin verification cancelled.'));};
      if(attempt.signal&&typeof attempt.signal.addEventListener==='function')attempt.signal.addEventListener('abort',onAbort,{once:true});
      setTimeout(function(){if(current())try{passkeyBtn.focus();}catch(e){}},40);
    });
  };
})();
