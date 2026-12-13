/* Reviewed owner actions. Model text never chooses a route or submits a change. */
(function(root){
  'use strict';
  let active=null,epoch=0,allowed=false;
  const $=id=>document.getElementById(id);
  const supportTopics=['Bookings and sessions','Payments and billing','Website or domain','Account access'];
  const routes=new Set(['GET /api/domains/me','POST /api/domains/me/custom','GET /api/domains/me/status','POST /api/ai/expert-assistant/ticket']);
  function capture(){
    const authority=root.OB_CLIENT_CONTEXT,c=authority?.capture('personal-assistant-action');
    if(!c||c.role!=='expert'||!c.token||!authority.isCurrent(c,{exactCredential:true}))return null;
    if(root.obSupportSessionActive?.()||root.obIsMiniSuiteRoute?.()||/^\/mini-suite(?:\/|$)/.test(location.pathname))return null;
    if(root.OB_MARKETPLACE_WORKSPACE?.context().workspace==='marketplace')return null;
    return c;
  }
  function current(a){return active===a&&a.epoch===epoch&&!!capture()&&root.OB_CLIENT_CONTEXT.isCurrent(a.owner,{exactCredential:true});}
  function node(tag,text,css){const e=document.createElement(tag);if(text)e.textContent=text;if(css)e.className=css;return e;}
  function note(text){root.obAssistantShowSetupTurn?.('assistant',text);}
  function status(text){const e=$('ob-guidance-ai-status');if(e)e.textContent=text;}
  function close(force){
    if(active?.busy&&!force)return false;
    epoch++;active?.controller?.abort();active=null;
    const pane=$('ob-assistant-actions-card');if(pane){pane.replaceChildren();pane.hidden=true;}return true;
  }
  function button(a,text,fn,primary){const b=node('button',text,primary?'ob-action-button is-primary':'ob-action-button');b.type='button';b.disabled=!!a.busy;b.addEventListener('click',()=>{if(current(a)&&!a.busy)fn();});return b;}
  function render(a,title){
    if(!current(a))return null;const pane=$('ob-assistant-actions-card');if(!pane)return null;
    pane.hidden=false;pane.replaceChildren();pane.classList.add('ob-assistant-action');
    pane.append(node('h3',title));const region=node('p',a.message||'','ob-action-status');region.setAttribute('role','status');region.setAttribute('aria-live','polite');pane.append(region);
    if(!a.busy)pane.append(button(a,'Close',()=>close(false)));
    pane.scrollIntoView({block:'nearest'});return pane;
  }
  async function call(a,method,path,body,headers){
    if(!current(a)||!routes.has(method+' '+path))throw Error('ACTION_UNAVAILABLE');
    const base=String(root.OWNLYBIZ_API_URL||root._OB_BACKEND||root.OWNLY_API||'').replace(/\/$/,'');
    if(!/^https:\/\//.test(base))throw Error('ACTION_UNAVAILABLE');
    const controller=new AbortController();a.controller=controller;
    const timeout=setTimeout(()=>controller.abort(),20000);
    try{
      const options={method,cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:controller.signal,
        headers:{...headers,Accept:'application/json',Authorization:'Bearer '+a.owner.token}};
      if(body){options.headers['Content-Type']='application/json';options.body=JSON.stringify(body);}
      const response=await root.fetch(base+path,options),data=await response.json().catch(()=>null);
      if(!current(a))throw Error('OWNER_CHANGED');
      if(!response.ok||!data||data.success===false){const error=Error('ACTION_REQUEST_FAILED');error.http=response.status;throw error;}
      return data;
    }finally{clearTimeout(timeout);if(a.controller===controller)a.controller=null;}
  }
  function hostname(raw){
    let text=String(raw||'').trim().toLowerCase();if(!text||text.length>280||/[\s\\@?#]/.test(text))return '';
    text=text.replace(/^https?:\/\//,'').replace(/\/$/,'').replace(/\.$/,'').replace(/^www\./,'');
    if(text.length>249||/[/:]/.test(text)||!text.includes('.')||/^\d+(?:\.\d+){3}$/.test(text)||/(?:^|\.)ownlybiz\.com$/.test(text))return '';
    const labels=text.split('.');if(labels.some(label=>!label||label.length>63||!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label))||!/[a-z]/.test(labels.at(-1)))return '';
    return text;
  }
  function credentialLike(text){return /<\/?[a-z][^>]*>|-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:sk_(?:test|live)_|GOCSPX-|ya29\.|Bearer\s+\S+)|\b(?:access[_ -]?token|api[_ -]?(?:key|secret)|client[_ -]?secret|password)\s*[:=]\s*\S+/i.test(text);}
  function field(pane,label,value,multiline,onInput){const wrap=node('label',label),input=document.createElement(multiline?'textarea':'input');input.value=value||'';input.maxLength=multiline?3000:140;input.autocomplete='off';input.addEventListener('input',()=>onInput(input.value));wrap.append(input);pane.append(wrap);return input;}
  function domainDraft(a){
    a.stage='hostname';const pane=render(a,'Connect your domain');if(!pane)return;
    pane.append(node('p','Use a domain you already own. Your Ownlybiz address stays available.'));
    const domain=field(pane,'Domain name',a.domain,false,value=>{a.domain=value;});domain.maxLength=280;
    const options=a.saved?[{value:'saved',label:'Use '+a.saved}]:[];
    options.push({value:'help',label:'Where do I find my domain name?'});
    root.OBAssistantQuiz?.render(pane,{label:'Which domain would you like to connect?',options,
      customLabel:'Enter a domain name',onCustom:()=>{if(current(a)&&!a.busy)domain.focus();},
      onSelect:value=>{
        if(!current(a)||a.busy)return;
        if(value==='saved'&&a.saved){takeDomain(a,a.saved);return;}
        a.message='Look in the account where you registered your domain. Enter its name here, for example yourpractice.com.';
        domainDraft(a);
      }});
    pane.append(button(a,'Review connection',()=>takeDomain(a,a.domain),true));
  }
  function takeDomain(a,raw){const value=hostname(raw);if(!value){a.message='Enter a hostname such as yourdomain.com, without a path, port or sign-in details.';domainDraft(a);return;}a.domain=value;a.message='';domainReview(a);}
  function domainReview(a){
    a.stage='domain-review';const pane=render(a,'Review your domain');if(!pane)return;
    pane.append(node('p',a.domain+' and www.'+a.domain));
    if(a.saved&&a.saved!==a.domain)pane.append(node('p','This replaces '+a.saved+' as your saved website domain. Your old provider’s DNS records will not be changed.'));
    pane.append(node('p','Connect saves this domain and requests website routing. You will add the DNS records at your domain provider.'));
    pane.append(button(a,'Edit',()=>domainDraft(a)),button(a,a.saved===a.domain?'Show connection':'Connect domain',()=>a.saved===a.domain?domainResult(a):connect(a),true));
  }
  async function loadDomain(a){
    a.busy=true;a.stage='loading';a.message='Loading your saved domain…';render(a,'Domain setup');
    try{const data=await call(a,'GET','/api/domains/me');if(!current(a))return;a.saved=data.custom_domain||'';a.instructions=data.dns_instructions;a.domain=a.domain||a.saved;a.message='';a.busy=false;domainDraft(a);}
    catch(_){if(current(a)){a.busy=false;a.message='Your domain settings could not be loaded. Try again.';const pane=render(a,'Domain setup');pane?.append(button(a,'Reload settings',()=>loadDomain(a)));}}
  }
  async function connect(a){
    if(!current(a)||a.busy||a.uncertain)return;a.busy=true;a.message='Connecting your domain…';render(a,'Domain setup');let submitted=false;
    try{
      const before=await call(a,'GET','/api/domains/me');
      if((before.custom_domain||'')!==a.saved){a.saved=before.custom_domain||'';a.message='Your saved domain changed. Review the current connection before continuing.';a.busy=false;domainReview(a);return;}
      if(!current(a))return;submitted=true;
      const data=await call(a,'POST','/api/domains/me/custom',{domain:a.domain});
      if(!current(a))return;if(data.domain!==a.domain)throw Error('DOMAIN_RESPONSE_MISMATCH');
      const blocked=data.vercel_configured===false || [data.vercel_result?.apex,data.vercel_result?.www].some(result=>result?.ok===false && [401,403].includes(result.status));
      a.saved=a.domain;a.instructions=data.dns_instructions;a.busy=false;
      a.message=blocked?'Domain saved. Add these DNS records and contact Ownlybiz support to finish routing.':'Domain saved. Add these records at your domain provider.';
      root.OBDomainSettings?.replace({custom_domain:a.domain,connection_verified:false,message:a.message},{preserveSlugDraft:true});
      note(a.message);domainResult(a);
    }catch(error){if(current(a)){a.busy=false;a.uncertain=submitted&&!(error.http>=400&&error.http<500);a.message=a.uncertain?'The connection result is not confirmed. Refresh its saved status before making another change.':error.http===403?'Custom domains are unavailable for this account.':error.http===409?'This domain is already connected to another expert.':'The domain could not be connected. Check its spelling and try again.';
      if(a.uncertain)domainResult(a);else domainReview(a);}}
  }
  function domainResult(a){
    a.stage='domain-result';const pane=render(a,a.verified?'Domain connected':'Finish your domain connection');if(!pane)return;
    pane.append(node('p',a.domain));
    for(const key of ['a_record','cname_record']){const r=a.instructions?.[key];if(r&&['A','CNAME'].includes(r.type)&&typeof r.host==='string'&&typeof r.value==='string'&&r.value.length<=253)pane.append(node('p',r.type+' · '+r.host+' → '+r.value,'ob-action-dns'));}
    pane.append(node('p','DNS updates can take up to 48 hours. Check connection verifies DNS and may finish routing and SSL setup.'));
    if(a.uncertain)pane.append(button(a,'Refresh saved domain',()=>readSaved(a),true));
    else pane.append(button(a,'Check connection',()=>checkDomain(a),true));
  }
  async function readSaved(a){
    a.busy=true;render(a,'Checking saved domain');
    try{const data=await call(a,'GET','/api/domains/me');if(!current(a))return;a.saved=data.custom_domain||'';a.message=a.saved===a.domain?'This domain is saved. You can check its connection.':'The requested domain is not confirmed as saved. Close this setup and review Domains before retrying.';a.uncertain=a.saved!==a.domain;}
    catch(_){if(current(a))a.message='Saved state is still unavailable. No further change was sent.';}
    finally{if(current(a)){a.busy=false;domainResult(a);}}
  }
  async function checkDomain(a){
    a.busy=true;a.message='Checking DNS and connection…';render(a,'Domain connection');
    try{
      const before=await call(a,'GET','/api/domains/me');if(before.custom_domain!==a.domain)throw Error('DOMAIN_CHANGED');
      const data=await call(a,'GET','/api/domains/me/status');if(!current(a))return;if(data.domain!==a.domain)throw Error('DOMAIN_CHANGED');
      a.verified=data.verified===true&&data.ssl_ready===true;
      a.message=a.verified?'Your domain is connected and ready.':data.message || 'The connection is pending. Check Domains for the latest DNS and routing details.';
      root.OBDomainSettings?.replace({custom_domain:a.domain,connection_verified:a.verified,message:a.message},{preserveSlugDraft:true});
    }catch(_){if(current(a))a.message='The connection could not be confirmed. Check the Domains settings before trying again.';}
    finally{if(current(a)){a.busy=false;domainResult(a);}}
  }
  function supportDraft(a){
    a.stage='support-draft';const pane=render(a,'Create a support request');if(!pane)return;
    pane.append(node('p','Describe the problem. Review what you share before sending; leave passwords, payment details and private client conversations out.'));
    field(pane,'Subject',a.subject,false,value=>{a.subject=value;});
    const message=field(pane,'Message',a.messageDraft,true,value=>{a.messageDraft=value;});
    if(!a.subject)root.OBAssistantQuiz?.render(pane,{label:'What would you like support to help with?',
      options:supportTopics.map(label=>({label,value:label})),
      onSelect:topic=>{if(current(a)&&!a.busy&&supportTopics.includes(topic)){a.subject=topic;a.message='What happened? Add the details you want support to see.';supportDraft(a);}},
      onCustom:()=>{if(current(a)&&!a.busy)message.focus();}});
    pane.append(button(a,'Send support request',()=>sendSupport(a),true));
  }
  async function sendSupport(a){
    const subject=String(a.subject||'').trim(),message=String(a.messageDraft||'').trim();
    if(!message||message.length>3000||subject.length>140||credentialLike(subject+'\n'+message)){a.message='Add a short description without passwords, private keys or pasted scripts.';supportDraft(a);return;}
    a.busy=true;a.message='Sending your support request…';render(a,'Support request');
    try{
      const draft={subject:subject||'Expert support request',message};
      const data=await root.OBSupportSubmission.send('expert-assistant',draft,headers=>call(a,'POST','/api/ai/expert-assistant/ticket',draft,headers));
      if(!current(a))return;const id=String(data.ticket_id||'');if(!/^[A-Za-z0-9_-]{1,100}$/.test(id))throw Error('TICKET_RESPONSE_UNCONFIRMED');
      a.stage='support-result';a.message='Request sent. Replies will go to the email on your account.';a.busy=false;a.messageDraft='';a.subject='';
      const pane=render(a,'Support request sent');pane?.append(node('p','Request ID: '+id));note('Your support request was sent. Replies will go to your account email.');
    }catch(error){if(current(a)){a.busy=false;if(error.http>=400&&error.http<500){a.message='The request was not accepted. Review your message and account access.';supportDraft(a);}
      else{a.stage='support-uncertain';a.message='We could not confirm whether the request was sent. Please check your email before submitting another request.';render(a,'Support request status');}}}
  }
  function open(kind,fromReply){
    if(!['domain','support'].includes(kind)||!capture()||root.OBTrackingSetup?.isApplying()||active?.busy)return false;
    if(!allowed||!root.obExpertTrackingAssistantAllowed?.())return false;
    if($('ob-guidance-drawer')?.hidden&&!root.obPhase1OpenGuidance?.(document.activeElement))return false;
    root.OBTrackingSetup?.closeAssistantAction();close(false);
    const a={kind,owner:capture(),epoch,busy:false,domain:'',saved:'',subject:'',messageDraft:'',message:''};active=a;
    if(!fromReply)note(kind==='domain'?'Which domain would you like to connect?':'What would you like support to help with?');
    if(kind==='domain')loadDomain(a);else supportDraft(a);return true;
  }
  function intent(text){
    if(/^(?:what|why|when|does|is|are|compare|explain|tell me about)\b/i.test(text.trim()))return '';
    if(/\b(?:connect|set\s*up|setup|add|attach|configure|help)\b/i.test(text)&&/\b(?:domain|dns|website address)\b/i.test(text))return 'domain';
    if(/\b(?:contact|message|ask|reach|email)\s+(?:the\s+)?(?:support|admin|ownlybiz)\b|\b(?:create|open|send|submit|prepare|draft)\s+(?:a\s+)?(?:support\s+(?:request|ticket)|ticket)\b/i.test(text))return 'support';
    return '';
  }
  function handleQuestion(raw){
    const text=String(raw||'').trim(),a=active;
    if(!a){const kind=intent(text);return !!kind&&open(kind,false);}
    if(!current(a)){close(true);return false;}
    if(a.busy){status('One moment while this action finishes.');return true;}
    if(/^(?:cancel|stop|never mind|nevermind)[.!]?$/i.test(text)){close(false);note('Setup closed.');return true;}
    if(credentialLike(text)){status('Keep passwords, keys and scripts out of chat.');return true;}
    if(a.stage==='hostname'&&!/\s/.test(text)){takeDomain(a,text);return true;}
    if(/^(?:yes|ok|continue|send|connect|check)(?: it)?[.!]?$/i.test(text)){status('Review the card and use its button to confirm.');return true;}
    if(a.stage==='support-draft'&&!a.subject){const topic=supportTopics.find(label=>label.toLowerCase()===text.toLowerCase());if(topic){a.subject=topic;a.message='What happened? Add the details you want support to see.';supportDraft(a);return true;}}
    if(a.stage==='support-draft'&&!/^(?:what|why|how|where|when)\b/i.test(text)){a.messageDraft=text.slice(0,3000);if(!a.subject)a.subject=text.split(/[\n.!?]/)[0].slice(0,140);a.message='Review your request below, then send it.';supportDraft(a);return true;}
    close(false);return false;
  }
  root.OBAssistantActions=Object.freeze({handleQuestion,openDomain:()=>open('domain'),openSupport:()=>open('support'),
    acceptsHandoff:text=>!active&&!!capture()&&!!intent(text),openFromReply:kind=>open(kind,true),
    assistantAvailability:value=>{allowed=!!value;if(!allowed)close(true);},closeAssistantAction:()=>close(false),
    isApplying:()=>!!active?.busy,hasAction:()=>!!active,clear:()=>{allowed=false;close(true);}});
  function boot(){root.OB_CLIENT_CONTEXT?.register('personal-assistant-actions',{teardown:()=>{allowed=false;close(true);},changed:()=>{allowed=false;close(true);},credentialRotated:()=>{allowed=false;close(true);}});root.addEventListener('ownlybiz:workspace-changed',()=>{allowed=false;close(true);});}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})(window);
