/* Assistant carries intent into metered editors. It never authors content, spends, saves, or sends. */
(function(root){
  'use strict';
  let session=null,consentBusy=false;
  const placements=[['background','Homepage background'],['profile','Profile photo'],['logo','Website logo'],['favicon','Browser icon'],['social','Social share image'],['about','About page image'],['services','Services page image'],['reviews','Reviews page image'],['contact','Contact page image']];
  const log=(role,text)=>root.obAssistantShowSetupTurn?.(role,text);
  const el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
  function pane(){let n=document.getElementById('ob-assistant-editor-card');if(!n){const anchor=document.getElementById('ob-assistant-practice-card');if(!anchor)return null;n=el('div');n.id='ob-assistant-editor-card';n.className='ob-assistant-action';anchor.after(n);}return n;}
  function clear(){const old=session;session=null;old?.abort.abort();if(old?.busy&&old.host.current())old.host.busy(false);const n=pane();if(n){n.replaceChildren();n.hidden=true;}}
  const current=s=>session===s&&s.host.current()&&!s.abort.signal.aborted;
  function detect(text){
    const t=String(text||'').trim();
    const room = /\b(?:sessions?|chats?|voice|videos?|calls?)\b/i.test(t);
    const style = /\b(?:appearance|colou?rs?|theme|style|styling|presets?|portraits?|nameplates?|name labels?|message sizes?|text sizes?|font sizes?|corners?|bubbles?|background|tint(?:ed)?|accent|palette)\b/i.test(t);
    const roomTextSize = /\b(?:text|messages?|font)\b/i.test(t) && /\b(?:larger|smaller|bigger|size)\b/i.test(t);
    const changeLook = /\b(?:change|adjust|customi[sz]e|edit|design)\b.*\b(?:look|looks)\b/i.test(t);
    const namedColor = /\b(?:make|turn|set|use|switch|change)\b/i.test(t) && /(?:#[0-9a-f]{6}\b|\b(?:blue|pink|green|teal|orange|red|yellow|black|white|purple|plum|terracotta)\b)/i.test(t);
    if(room && (style || roomTextSize || changeLook || namedColor) && !/\b(?:prices?|pricing|costs?|billing|rates?|checkout|payments?|fees?|refunds?|promo|promotions?|packages?|group|email|newsletter|replies)\b/i.test(t))return 'session-appearance';
    if(/^(?:how (?:do|does|can|much)|what|why|where|when|which|explain|tell me about)\b/i.test(t))return '';
    if(/\b(?:reply|respond|answer)\b.*\b(?:inquiry|enquiry|client.?s? (?:message|email))\b/i.test(t))return 'inquiry';
    if(!/\b(?:send|email|create|make|write|draft|generate|add|build|design|edit|update|change|rewrite|revise|improve|help|want|need|compose|prepare|put|draw)\b/i.test(t))return '';
    if(/\b(?:email|e-mail)\b/i.test(t)&&!/\b(?:provider|smtp|password|verification|support|domain|address|settings)\b/i.test(t)){
      if(/\b(?:inquiry|enquiry|reply|respond)\b/i.test(t))return 'inquiry';
      if(!/\b(?:newsletter|campaign|list|subscribers|announcement|marketing|promot\w*|about|announc\w*)\b/i.test(t))return 'email-choice';
    }
    if(/\b(?:email|newsletter|campaign)\b/i.test(t)&&! /\b(?:provider|smtp|password|verification|inquiry|support|domain|address|settings)\b/i.test(t))return 'email';
    if(/\b(?:image|picture|photo|illustration|logo|favicon|background|banner)\b/i.test(t))return 'image';
    if(/\b(?:page|homepage|landing page|website copy|website content)\b/i.test(t))return 'page';
    return '';
  }
  const briefQuestions={
    page:{label:'What is this page about?',options:['About my practice','My services','Frequently asked questions']},
    email:{label:'What is this email about?',options:['Announce a new service','Share an update','Invite clients to book']},
    image:{label:'What would you like the image to show?',options:['My workspace','An illustration of my services','An abstract design']}
  };
  function needsBrief(text) {
    // Only short, generic creation commands need another question. Keep an existing topic or description.
    const words=String(text).toLowerCase().match(/[a-z0-9]+/g)||[];
    const generic=/^(?:a|an|the|my|our|me|us|i|we|let|s|would|like|please|can|could|you|to|for|on|of|it|new|with|using|ai|manual|manually|and|help|want|need|website|site|web|landing|home|homepage|page|email|e|mail|newsletter|campaign|marketing|subscribers|clients|image|picture|photo|logo|banner|background|header|profile|favicon|add|create|make|generate|build|design|draw|prepare|compose|send|write|draft|put)$/;
    return words.length>0 && words.every(word=>generic.test(word));
  }
  function askBrief(s){
    const prompt=briefQuestions[s.kind];
    if(!s.needsBrief||!prompt)return false;
    const options=prompt.options.map((label,index)=>['topic:'+index,label]);
    if(s.kind==='image')options.push(['manual','Choose a saved image'],['upload','Upload an image']);
    else options.push(['manual','Start with a blank '+(s.kind==='email'?'email':'page')]);
    render(s,'',options.concat([['cancel','Cancel']]),prompt.label);return true;
  }
  function setBrief(s,topic){
    s.needsBrief=false;s.brief=String(topic).trim().slice(0,1800);showChoices(s);
  }
  function quote(kind,status,wantImage){
    const c=status?.credits||{},rawCost=c[kind==='image'||kind==='email-image'?'image_cost':'preview_cost'];
    const available=Number(c.available),base=Number(rawCost),image=Number(c.image_cost);
    if(c.available==null||rawCost==null||!Number.isFinite(available)||available<0||!Number.isFinite(base)||base<=0||wantImage&&(!Number.isFinite(image)||image<=0))return null;
    return {available,cost:base+(wantImage?image:0)};
  }
  function readiness(kind,status,wantImage){
    if(status?.eligible!==true)return status?.reason||'Creation AI is not enabled for this account. Check your plan or account access.';
    const text=kind==='email'?status.email_configured:kind==='field'?status.website_copy_configured:status.website_configured;
    const media=kind.startsWith('email')?status.email_media_configured:status.media_configured;
    if((kind==='image'||kind==='email-image'||wantImage)&&media!==true)return 'Image generation is not configured for this editor. Contact support or use a saved image.';
    if(kind!=='image'&&kind!=='email-image'&&text!==true)return 'Text generation is not configured for this editor. Contact support or write manually.';
    return '';
  }
  function render(s,message,actions,question){
    if(!current(s))return;const card=pane();if(!card)return;
    card.replaceChildren(el('h3',s.kind==='email-choice'?'Send an email':s.kind==='email'?'Email Center':s.kind==='image'?'Website image':'Website Editor'));
    if(message && message!==question)card.append(el('p',message));
    if(s.kind!=='email-choice'&&s.kind!=='session-appearance'){const brief=el('p',s.brief);brief.style.overflowWrap='anywhere';card.append(brief);}
    const secondary = new Set(['cancel','refresh','plan']);
    const selected = (actions||[]).filter(([id])=>!secondary.has(id));
    s.answers = question ? selected : [];s.customAnswer=false;
    function answer(id){
      if(!current(s) || s.busy || !s.answers.some(option=>option[0]===id))return;
      log('user',s.answers.find(option=>option[0]===id)[1]);choose(s,id);
    }
    if(question&&root.OBAssistantQuiz){
      root.OBAssistantQuiz.render(card,{label:question,options:selected.map(([value,label])=>({label,value})),
        onSelect:answer,onCustom:()=>{if(current(s)&&!s.busy){s.customAnswer=true;root.OBAssistantQuiz.focusComposer();}}});
    }else if(question && message===question){card.append(el('p',question));}
    for(const [id,label] of actions||[]){if(question&&root.OBAssistantQuiz&&!secondary.has(id))continue;const b=el('button',label);b.type='button';b.className='ob-action-button';b.disabled=s.busy;b.addEventListener('click',()=>{if(current(s)&&!s.busy)choose(s,id);});card.append(b);}
    if(canTopup(s.status)&&s.lowBalance&&typeof root.obAiCreditPacksHtml==='function'){
      const packs=el('div');packs.innerHTML=root.obAiCreditPacksHtml(s.status);card.append(packs);
      card.append(el('p','Credit checkout opens separately. After payment, choose Refresh balance here; generation still needs your approval.'));
    }
    card.hidden=false;card.scrollIntoView?.({block:'nearest'});
  }
  async function load(s){
    s.busy=true;s.host.busy(true);
    render(s,'Checking your current balance and editor access…',[]);
    try{
      const paths=['/api/ai/website-editor/status'];if(s.kind==='email')paths.push('/api/experts/me/email-center/overview');if(s.editExisting||s.kind==='image')paths.push('/api/website/me');
      const results=await Promise.all(paths.map(path=>s.host.request(path,{signal:s.abort.signal})));
      if(!current(s))return;s.status=results[0];s.emailEntitlement=results[1]?.overview?.entitlement;if(s.editExisting)s.pages=existingPages(results[1]?.website?.document);if(s.kind==='image')s.pageImages=contentImages(results[1]?.website?.document);
      root.obAiSetWebsiteStatus?.(s.status);
    }catch(e){if(current(s)){s.status=null;s.error='Current access and balance could not be verified. Refresh to try again.';}}
    finally{if(current(s)){s.busy=false;s.host.busy(false);showChoices(s);}}
  }
  function contentImages(doc){if(!doc)throw Error('Current image placements could not be verified.');const result=[];for(const p of doc.custom_pages||[]){result.push({pageId:p.id,label:(p.title||p.slug)+' — header image'});for(const section of p.sections||[])result.push({pageId:p.id,sectionId:section.id,label:(p.title||p.slug)+' — '+(section.title||'Section')+' image'});}return result;}
  function existingPages(doc){
    if(!doc)throw Error('Current website pages could not be verified.');
    const pages=[
      {id:'core:home',title:'Homepage',fields:[['we-profile-title','Professional title'],['we-profile-bio','Introduction'],['we-hero-cta','Button text']]},
      {id:'core:about',title:'About page',fields:[['we-about-title','Page title'],['we-about-bio','About text']]},
      {id:'core:services',title:'Services page',fields:[['we-svc-title','Page title'],['we-svc-subtitle','Introduction'],['we-svc-chat-desc','Chat description'],['we-svc-voice-desc','Voice description'],['we-svc-video-desc','Video description']]},
      {id:'core:contact',title:'Contact page',fields:[['we-contact-heading','Heading'],['we-contact-desc','Introduction']]}
    ];
    for(const page of (doc.custom_pages||[]).slice(0,100)){
      const fields=[['ob-cp-title-input','Page title'],['ob-cp-summary-input','Introduction'],['ob-cp-cta-label-input','Button text']];
      for(const section of (page.sections||[]))fields.push(['ob-cp-body-input',(section.title||'Section')+' — body',section.id],['ob-cp-section-title-input',(section.title||'Section')+' — heading',section.id]);
      pages.push({id:page.id,title:page.title||page.slug||'Custom page',fields});
    }
    return pages;
  }
  function showAppearance(s){
    render(s,'Open Client sessions in Website Editor to choose a look or customize each room. Adjust chat colors and message size, the voice portrait, and the video name label, then preview and save.',[['open-session-appearance','Open Client sessions'],['cancel','Cancel']]);
  }
  function showChoices(s){
    if(s.kind==='session-appearance'){showAppearance(s);return;}
    if(s.kind==='email-choice'){render(s,'Are you replying to a client inquiry or writing an email campaign?',[['inquiry','Reply to an inquiry'],['campaign','Draft a campaign'],['cancel','Cancel']],'Are you replying to a client inquiry or writing an email campaign?');return;}
    if(s.error){render(s,s.error,[['refresh','Refresh'],['cancel','Cancel']]);return;}
    if(s.kind==='email'&&s.emailEntitlement?.eligible!==true){render(s,s.emailEntitlement?.reason||'Email Center access is unavailable for this account.',[['plan','Review plan & access'],['cancel','Cancel']]);return;}
    if(s.editExisting&&!s.pageTarget){render(s,'Which existing page should we edit?',s.pages.map((p,i)=>['page:'+i,p.title]).concat([['cancel','Cancel']]),'Which existing page should we edit?');return;}
    if(s.editExisting&&!s.editField){render(s,'Which field in '+s.pageTarget.title+' should we work on?',s.pageTarget.fields.map((f,i)=>['field:'+i,f[1]]).concat([['cancel','Cancel']]),'Which field in '+s.pageTarget.title+' should we work on?');return;}
    if(s.kind==='image'&&!s.target){render(s,'Where should this image appear?',placements.map(p=>['place:'+p[0],p[1]]).concat((s.pageImages||[]).map((p,i)=>['page-image:'+i,p.label]),[['cancel','Cancel']]),'Where should this image appear?');return;}
    if(!s.editExisting&&askBrief(s))return;
    const workKind=s.editExisting?'field':s.kind,q=quote(workKind,s.status,false),blocked=readiness(workKind,s.status,false);
    s.lowBalance=!!q&&q.available<q.cost;
    let message=blocked||(!q?'The current credit price is unavailable. Refresh before using AI.':`You have ${q.available} AI credits. ${s.kind==='image'?'One image':'One text draft'} costs ${q.cost} credits.`);
    if(s.editExisting)message+=' Editing '+s.pageTarget.title+' — '+s.editField[1]+'.';
    if(!blocked&&q&&!s.lowBalance)message+=' You’ll confirm the cost before generating.';
    if(s.lowBalance)message+=canTopup(s.status)?' Add credits below, then refresh your balance.':' '+(s.status.topup_reason||'No purchasable AI credit packs are currently available. Review your plan or contact support.');
    const actions=[];if(!blocked&&q&&!s.lowBalance)actions.push(['ai','Prepare AI draft']);
    actions.push(['manual',s.kind==='image'?'Choose a saved image':'Write manually']);if(s.kind==='image')actions.push(['upload','Upload an image']);
    if(blocked)actions.push(['plan','Review plan & access']);actions.push(['refresh','Refresh balance'],['cancel','Cancel']);render(s,message,actions,s.kind==='email'?'How would you like to prepare your email?':s.kind==='image'?'Which image source would you like to use?':s.editExisting?'How would you like to edit this text?':'How would you like to create your page?');
  }
  async function choose(s,id){
    if(id==='cancel'){clear();log('assistant','Editor request closed.');return;}
    if(id==='open-session-appearance'){
      s.busy=true;s.host.busy(true);
      try{
        const mode=/\bvideo\b/i.test(s.brief)?'video':/\b(?:voice|call)\b/i.test(s.brief)?'voice':'chat';
        const opened=await root.OBWebsiteWorkspace?.handoff('sessions',stillCurrent=>{
          if(!stillCurrent())return false;
          root.OBSessionAppearanceEditor.show(mode);
          return true;
        },()=>current(s));
        if(!current(s))return;
        if(!opened)throw Error('editor-unavailable');
        log('assistant','Client session appearance is open. Preview your settings and use the Website Editor save button when you’re ready.');
        clear();
        const heading=document.getElementById('ob-ww-heading-sessions');
        if(!root.matchMedia('(max-width: 760px)').matches){
          heading?.focus({preventScroll:true});
          heading?.scrollIntoView({block:'start'});
        }
        s.host.opened?.();
      }catch(_){if(current(s)){s.busy=false;render(s,'The session appearance editor could not be opened.',[['open-session-appearance','Try again'],['cancel','Close']]);}}
      finally{if(current(s)){s.busy=false;s.host.busy(false);}}
      return;
    }
    if(id==='inquiry'){
      if(s.host.navigate('contact-inbox')===false){render(s,'Client Inquiries is unavailable for this account.',[['cancel','Close']]);return;}
      log('assistant','In Client Inquiries, open the client’s message and use Your reply to respond.');clear();s.host.opened?.();return;
    }
    if(id==='campaign'&&s.kind==='email-choice'){s.kind='email';s.needsBrief=true;return load(s);}
    if(id.startsWith('topic:')&&s.needsBrief){
      const topic=briefQuestions[s.kind]?.options[Number(id.slice(6))];if(topic)setBrief(s,topic);return;
    }
    if(id==='refresh'){s.error='';return load(s);}
    if(id==='plan'){s.host.navigate('settings','sblock-billing');return;}
    if(id.startsWith('page:')){const selected=s.pages?.[Number(id.slice(5))];if(selected){s.pageTarget=selected;s.editField=null;showChoices(s);}return;}
    if(id.startsWith('field:')){const selected=s.pageTarget?.fields[Number(id.slice(6))];if(selected){s.editField=selected;showChoices(s);}return;}
    if(id.startsWith('page-image:')){const selected=s.pageImages?.[Number(id.slice(11))];if(selected){s.contentImage=selected;s.target=selected.sectionId?'ob-cp-section-image-preview':'ob-cp-header-image-preview';showChoices(s);}return;}
    if(id.startsWith('place:')){s.contentImage=null;s.target='we-img-'+id.slice(6)+'-preview';showChoices(s);return;}
    if(!['ai','manual','upload'].includes(id))return;
    if(s.error || s.kind==='email'&&s.emailEntitlement?.eligible!==true || s.kind==='image'&&!s.target||s.editExisting&&(!s.pageTarget||!s.editField)){showChoices(s);return;}
    const workKind=s.editExisting?'field':s.kind,priced=quote(workKind,s.status,false);
    if(id==='ai'&&(readiness(workKind,s.status,false)||!priced||priced.available<priced.cost)){showChoices(s);return;}
    s.busy=true;s.host.busy(true);
    try{
      let opened=false;
      if(s.kind==='email'){
        if(s.host.navigate('email-center')===false)return;
        if(!current(s))return;
        opened=root.OBEmailCenterV1?.openAssistantDraft({mode:id,brief:s.brief});
      }else if(s.editExisting){
        opened=await root.obAssistantOpenExistingPage({mode:id,brief:s.brief,pageId:s.pageTarget.id,fieldId:s.editField[0],sectionId:s.editField[2],isCurrent:()=>current(s)});
      }else{
        if(!root.OBWebsiteWorkspace?.open(s.kind==='page'?(s.pageTarget?.id.startsWith('core:')?'overview':'pages'):s.contentImage?'pages':'media'))throw Error('Website Editor could not be opened.');
        const loaded=await root.OBWebsiteWorkspace.load(false);
        if(!current(s))return;if(!loaded)throw Error('Website Editor settings could not be loaded.');
        opened=s.kind==='page'?root.obAssistantOpenContentPage({mode:id,brief:s.brief}):s.contentImage?root.obAssistantOpenContentPageImage({mode:id,brief:s.brief,...s.contentImage}):root.obAssistantOpenWebsiteImage({mode:id,brief:s.brief,targetId:s.target});
      }
      if(!current(s))return;
      if(opened){log('assistant',`${s.kind==='email'?'Email Center':'Website Editor'} is open. ${id==='ai'?'Choose Generate when you’re ready and confirm the credit cost. ':''}Review your ${s.kind==='email'?'email before sending':'changes before publishing'}.`);clear();s.host.opened?.();}
    }catch(e){if(current(s)){s.busy=false;render(s,e.message||'The editor could not be opened.',[['plan','Review plan & access'],['refresh','Try again'],['cancel','Cancel']]);}}
    finally{if(current(s)){s.busy=false;s.host.busy(false);}}
  }
  function handle(text,host){
    if(!host.current()){clear();return false;}if(session&&!current(session))clear();
    if(session&&/^(?:cancel|stop|never ?mind)[.! ]*$/i.test(text.trim())){if(!session.busy){log('user',text);clear();log('assistant','Editor request closed.');}return true;}
    if(session?.busy)return true;
    if((session||detect(text))&&/(?:-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:sk_(?:test|live)_|Bearer\s+\S+)|\b(?:api[_ -]?(?:key|secret)|client[_ -]?secret|password|access[_ -]?token)\s*[:=]\s*\S+)/i.test(text)){
      log('assistant','Leave passwords and private keys out of your brief. What would you like to create?');return true;
    }
    if(session?.answers?.length){
      const answer=String(text).trim().toLowerCase().replace(/[!.?]+$/,'');
      const match=session.answers.find(([,label])=>label.toLowerCase()===answer);
      if(match){log('user',text);choose(session,match[0]);return true;}
    }
    if(session?.needsBrief&&session.answers?.some(([id])=>id.startsWith('topic:'))){
      const topic=String(text).trim();
      if(topic && (session.customAnswer|| !/^(?:what|where|when|which|who|how|open|take me|go to|switch to|cancel|stop)\b/i.test(topic))){
        // A genuinely new creation command can switch editors. Otherwise this is the requested brief.
        const next=detect(topic);
        if(session.customAnswer||!next || next===session.kind || !/^(?:let.?s |please )?(?:add|create|build|draft|make|send|design)\b/i.test(topic)){
          log('user',topic);setBrief(session,topic);return true;
        }
      }
    }
    const kind=detect(text);if(!session&&!kind)return false;
    if(session&&!kind&&/^(?:who|with who|what|when|which|where|how|show me my|set (?:my |the )?(?:rate|chat|voice|video))\b/i.test(text.trim())){clear();return false;}
    log('user',text);
    if(session?.kind==='email-choice'&&(!kind||kind==='inquiry')){
      if(/\b(?:reply|inquiry|enquiry|respond)\b/i.test(text)){choose(session,'inquiry');return true;}
      if(/\b(?:campaign|newsletter|marketing|list)\b/i.test(text)){choose(session,'campaign');return true;}
      showChoices(session);return true;
    }
    if(session?.kind==='image'&&(!session.target||/\b(?:instead|actually|change|use|switch)\b/i.test(text))){const place=placements.find(p=>new RegExp('\\b'+p[0]+'\\b','i').test(text));if(place){choose(session,'place:'+place[0]);return true;}}
    if(session&&!kind){const mode=/^(?:ai|use ai|with ai|generate with ai)[.! ]*$/i.test(text.trim())?'ai':/^(?:manual|manually|write manually)[.! ]*$/i.test(text.trim())?'manual':'';
      if(mode){choose(session,mode);return true;}
      if((session.editExisting&&(!session.pageTarget||!session.editField))||(session.kind==='image'&&!session.target)){
        log('assistant','Which option did you mean? Choose one below or enter its name.');showChoices(session);return true;
      }
      session.brief=(session.brief+'\n'+text).slice(0,1800);showChoices(session);return true;}
    clear();session={host,kind,editExisting:kind==='page'&&/\b(?:edit|update|change|rewrite|revise|improve)\b/i.test(text),brief:String(text).slice(0,1800),needsBrief:needsBrief(text),abort:new AbortController(),busy:false};if(kind==='session-appearance'){showAppearance(session);}else if(kind==='email-choice')showChoices(session);else if(kind==='inquiry')choose(session,'inquiry');else load(session);return true;
  }
  function canTopup(status){return status?.topup_eligible===true&&Array.isArray(status.credits?.packs)&&status.credits.packs.some(p=>p.available!==false);}
  function showCreditOptions(status,kind){
    root.obAiSetWebsiteStatus?.(status);
    const modalId=kind==='page'?'ob-ai-page':kind==='image'||kind==='field'?'ob-ai-field':'';
    const modal=modalId&&document.getElementById(modalId+'-modal'),result=modalId&&document.getElementById(modalId+'-result');
    if(modal?.classList.contains('open')&&result&&canTopup(status)&&typeof root.obAiCreditPacksHtml==='function'){
      result.className='ob-ai-field-result open';result.innerHTML='<p>Add a credit pack. Return here after checkout and choose Generate again to refresh the balance and review the cost.</p>'+root.obAiCreditPacksHtml(status);return;
    }
    const email=document.getElementById('ob-ec-ai-credit-box');
    const node=document.getElementById('db-panel-email-center')?.classList.contains('active')&&email?email:document.getElementById('ob-ai-website-credits');
    if(node){if(node.tagName==='DETAILS')node.open=true;node.querySelectorAll?.('details').forEach(d=>d.open=true);node.scrollIntoView?.({block:'nearest'});}
  }
  // Native generation invokes this immediately before the existing metered handler.
  // An utterance or navigation is never consent to spend. Concurrent clicks share no approval.
  async function nativeConsent(kind,wantImage,unchanged){
    if(consentBusy)return false;consentBusy=true;
    const context=root.OB_CLIENT_CONTEXT;let owner=null;
    const credential=()=>{try{return root.obAuthStorageIsSessionOnly?.()?root.obAuthToken:(root.sessionStorage?.getItem('ob_t')||root.localStorage?.getItem('ob_t')||root.localStorage?.getItem('ownlybiz_token')||root.sessionStorage?.getItem('ownlybiz_token')||root.obAuthToken||'');}catch(e){return null;}};
    const fallbackOwner=credential();
    const ownerCurrent=()=>context ? !!owner&&context.isCurrent(owner,{exactCredential:true}) : credential()===fallbackOwner;
    try{
      owner=context?.capture?.('assistant-editor-consent');
      if(typeof root.obAiWebsiteRequest!=='function')throw Error('Credit verification is unavailable. Refresh before generating.');
      const status=await root.obAiWebsiteRequest('/api/ai/website-editor/status');
      if(!ownerCurrent() || unchanged&&!unchanged())throw Error('Your draft changed. Review it and choose Generate again.');
      root.obAiSetWebsiteStatus?.(status);
      const reason=readiness(kind,status,wantImage);if(reason)throw Error(reason);
      const q=quote(kind,status,wantImage);if(!q)throw Error('The current price or balance is unavailable. No generation was started.');
      if(q.available<q.cost){showCreditOptions(status,kind);throw Error(`You have ${q.available} AI credits; this draft needs ${q.cost}. ${canTopup(status)?'Add credits in the editor, then choose Generate again.':(status.topup_reason||'No purchasable credit packs are currently available. Review your plan or contact support.')}`);}
      const accepted=root.confirm(`Generate ${kind==='image'||kind==='email-image'?'one image':wantImage?'text and one image':'one text draft'} for ${q.cost} AI credits?\nYour current balance: ${q.available} credits.\nReview the generated draft before saving, publishing, or sending.`)===true && ownerCurrent() && (!unchanged||unchanged());
      return accepted ? {cost:q.cost,textCost:Number(status.credits.preview_cost),imageCost:Number(status.credits.image_cost)} : false;
    }catch(e){if(!e?.stale){if(typeof root._showToast==='function')root._showToast(e.message,'red');else if(typeof root.toast==='function')root.toast(e.message,'err');}return false;}
    finally{consentBusy=false;}
  }
  root.OBAssistantEditors=Object.freeze({handle,active:()=>!!session,isBusy:()=>!!session?.busy,clear,nativeConsent,detect,quote});
})(window);
