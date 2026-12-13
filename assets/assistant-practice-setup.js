/* Each editor reads its own settings. Free text proposes a change; only review buttons can submit it. */
(function (root) {
  'use strict';
  const title = {hours:'Weekly availability', rates:'Per-minute rates', package:'Session package', prepaid:'Prepaid credit', written:'Written readings', group:'Group session', promotion:'Promotion code'};
  const routes = {
    hours: {GET:['/api/experts/me/availability'],PUT:['/api/experts/me/availability']},
    rates: {GET:['/api/experts/rates?workspace=practice'],PUT:['/api/experts/rates?workspace=practice']},
    promotion: {GET:['/api/credits/experts/me/settings']},
    prepaid: {GET:['/api/credits/experts/me/settings'],PUT:['/api/credits/experts/me/settings']},
    package: {GET:['/api/session-packages/me'],POST:['/api/session-packages/me']},
    written: {GET:['/api/on-demand/expert/settings'],POST:['/api/on-demand/expert/assistant-offers']},
    group: {GET:['/api/group-sessions/me/status?workspace=practice','/api/experts/me/availability'],POST:['/api/group-sessions/assistant-drafts']},
  };
  function moduleFor(kind) {
    if(kind==='promotion') return root.OBAssistantPromotionSetup;
    if(kind==='hours') return root.OBAssistantHoursSetup;
    if(kind==='written'||kind==='group') return root.OBAssistantOfferSetup;
    return root.OBAssistantCommerceSetup;
  }
  let session = null;
  const pane=()=>document.getElementById('ob-assistant-practice-card');
  const pageByKind={hours:'open-availability',rates:'open-pricing',package:'open-session-packages',prepaid:'open-prepaid-credit',written:'open-written-answers',group:'open-group-sessions',promotion:'open-promotions'};
  const log=(role,message,kind=session?.kind)=>root.obAssistantShowSetupTurn?.(role,message,pageByKind[kind]);
  function reset() {
    const previous=session;
    session=null;
    previous?.abort.abort();
    if(previous?.busy) previous.host.busy(false);
    const card=pane();
    if(card) {card.hidden=true;card.replaceChildren();}
  }
  function current(s) {return s===session && s.host.current() && !s.abort.signal.aborted;}
  function element(tag,text) {const node=document.createElement(tag);node.textContent=text;return node;}
  function review(s,result) {
    if(!current(s)) return;
    s.result=result;
    const question=root.OBAssistantQuiz && root.OBAssistantPracticeQuiz?.next(s.kind,result);
    if(question){
      const note=root.OBAssistantPracticeQuiz.note(s.kind,result);
      const flexible=s.askedQuestion?'':'You can also type several details in one reply.';
      log('assistant',[note,question.label,flexible].filter(Boolean).join(' '));
      s.askedQuestion=true;
    }else if(result.message)log('assistant',result.message);
    const card=pane();card.replaceChildren();
    const rows=Array.isArray(result.rows)?result.rows:[];
    const actions=Array.isArray(result.actions)?result.actions.filter(a=>!question||!['mode-add','mode-replace'].includes(a.id)):[];
    // Closing a reviewed draft is always available. A completed receipt remains in the chat.
    if(!result.done&&!actions.some(a=>a.id==='cancel')) actions.push({id:'cancel',label:'Cancel setup'});
    if(question || rows.length || actions.length){
      card.append(element('h3',title[s.kind] || 'Choose a setting'));
      if(question){
        const live=()=>current(s)&&s.result===result&&!s.busy;
        const group=root.OBAssistantQuiz.render(card,{...question,
          onSelect(value){
            const picked=question.options.find(o=>o.value===value);
            if(!live()||!picked)return;
            s.originalText=value;
            log('user',picked.label);
            busy(s,()=>turn(s,value,false,true));
          },
          onCustom(){if(live())document.getElementById('ob-guidance-ai-input')?.focus();}
        });
        if(s.fromChoice && group){group.tabIndex=-1;group.focus({preventScroll:true});}
      }
      const shown=question?rows.filter(([label,value])=>value && !['Needed','No description'].includes(value) && !['Visibility','Terms','Action','Final options','Retained options','Removed options','Mode','Prepaid credit'].includes(label)):rows;
      if(shown.length){
        const details=document.createElement('dl');
        for(const [label,value] of shown){details.append(element('dt',label),element('dd',value));}
        card.append(details);
      }
      for(const action of actions){
        const button=element('button',action.label);button.type='button';
        button.className='ob-action-button'+(action.primary?' is-primary':'');
        button.addEventListener('click',()=>{if(current(s)&&s.result===result&&!s.busy)choose(s,action);});card.append(button);
      }
      card.hidden=false;
      if(s.fromChoice&&!question)card.querySelector('button')?.focus({preventScroll:true});
      card.scrollIntoView({block:'nearest'});
    } else card.hidden=true;
    // A result with more choices (e.g. a second package) remains actionable.
    s.finished=!!result.done;
  }
  function context(s,writing) {
    return {
      isCurrent:()=>current(s),fromChoice:!!s.fromChoice,originalText:s.originalText,hints:s.hints||{},paraphrase:s.paraphrase,
      navigate:(panel,target)=>current(s) && s.host.navigate(panel,target),
      call:async(method,path,body,headers)=>{
        if(!current(s)) throw Error('Setup closed.');
        const full=path.startsWith('/api/')?path:'/api'+path;
        const dynamic=s.kind==='group' && method==='POST' && /^\/api\/group-sessions\/drafts\/[a-zA-Z0-9_-]{1,100}\/publish\?workspace=practice$/.test(full);
        if(!(routes[s.kind]?.[method]||[]).includes(full)&&!dynamic || method!=='GET'&&!writing) throw Error('This setup action is unavailable.');
        if(method!=='GET')s.writeStarted=true;
        return s.host.request(full,{method,body,headers,signal:s.abort.signal});
      },
    };
  }
  async function busy(s,work) {
    if(!current(s)||s.busy)return;
    s.busy=true;s.writeStarted=false;s.host.busy(true);
    pane().querySelectorAll('button').forEach(b=>b.disabled=true);
    try{await work();}
    catch(error){
      if(current(s)){
        const message=error.status===403?'Your account does not currently have access to this setting.':
          s.submitting?'I could not verify the result. Check the saved setting before trying again.':'I could not load the current settings. You can try again or open the dashboard setting.';
        const prior=s.result, action=s.action;
        if(s.writeStarted && prior?.draft && ['written','group'].includes(s.kind)){
          const ambiguous=!error.status || error.status>=500 || error.status===408;
          const choices=[{id:'native',label:'Check saved settings'}];
          // These two native actions bind the original operation ID and payload to a single result.
          if(ambiguous && ['save-written','save-group'].includes(action?.id))choices.unshift({id:action.id,label:'Check or finish this same save',primary:true});
          s.uncertain=ambiguous;
          review(s,{draft:prior.draft,rows:prior.rows,message:ambiguous?'The result is unconfirmed. Check this same request before starting another.':
            error.status===409?'The saved settings or access changed. Check the current details before preparing another change.':message,actions:choices});
        }else{review(s,{draft:null,message,done:true});}
      }
    }finally{
      if(current(s)){s.busy=false;s.submitting=false;s.host.busy(false);}
    }
  }
  async function choose(s,action) {
    if(action.id==='cancel'){reset();log('assistant','Setup closed.',s.kind);return;}
    await busy(s,async()=>{
      if(!s.kind && Object.hasOwn(title,action.id)){
        s.kind=action.id;await turn(s,s.originalText,true);return;
      }
      const editor=moduleFor(s.kind);
      s.submitting=true;s.action=action;
      const result=await editor.apply(s.kind,s.result.draft,action.id,context(s,true));
      s.uncertain=false;review(s,result);
    });
  }
  function detect(text) {
    if(root.OBAssistantPromotionSetup?.detect(text))return ['promotion'];
    if(root.OBAssistantCommerceSetup?.rateRead?.(text))return ['rates'];
    // An informational question belongs to ordinary chat. Existing tools own support, domains and tracking.
    if(/^(?:how (?:do|can|does|much)|what|why|where|when|which|is my|are my|do I|explain|tell me about|compare|show me my)\b/i.test(text.trim()))return [];
    const result=[];
    for(const editor of [root.OBAssistantOfferSetup,root.OBAssistantCommerceSetup,root.OBAssistantHoursSetup]){
      const kind=editor?.detect(text);if(kind && Object.hasOwn(title,kind))result.push(kind);
    }
    // Duration, ticket price and start time describe the event being created.
    let scoped=result;
    if(result.includes('group')&&!/\b(?:packages?|bundles?)\b/i.test(text))scoped=scoped.filter(k=>k!=='package');
    if(scoped.length>1 && scoped.includes('hours')&&!/\b(?:working hours|booking hours|availability|weekly hours)\b/i.test(text))scoped=scoped.filter(k=>k!=='hours');
    return scoped;
  }
  async function turn(s,raw,first,fromChoice=false) {
    s.fromChoice=fromChoice;
    const editor=moduleFor(s.kind);
    // Exact local answers do not need a model round trip. Parse against a copy of
    // the current proposal so an optional interpretation cannot append twice.
    s.hints={};s.paraphrase=raw;
    let started=false,localResult=null;
    if(s.kind){
      if(first){
        const initial=await editor.start(s.kind,context(s,false));
        if(!current(s))return;
        s.result=initial;started=true;
        if(initial.done||!initial.draft || initial.actions?.some(a=>/settings|native|reload/.test(a.id)) && !initial.draft.revision && s.kind==='hours')return review(s,initial);
      }
      localResult=await editor.turn(s.kind,s.result.draft,raw,context(s,false));
      if(fromChoice||s.kind==='rates'||s.kind==='promotion')return review(s,localResult);
      const simple=/^(?:(?:actually|instead|change (?:the )?(?:date|time) to)\s+)?(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}:\d{2}(?:\s*(?:am|pm))?|\d{1,2}\s*(?:am|pm)|today|tomorrow|noon|midnight|(?:next |this )?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|[A-Za-z_]+\/[A-Za-z_]+(?:\/[A-Za-z_]+)?|UTC|(?:no |enable |disable )?recording|private|unlisted|interactive|workshop|open registration|approval|free|chat|voice|video|all three|total|each|yes|no|\$?\d+(?:\.\d+)?(?:\s*(?:minutes?|hours?|days?|attendees|per minute))?)\s*[.!]?$/i.test(raw.trim());
      const initialRequest=first&&/^(?:(?:i (?:want|would like) to|please|help me)\s+)?(?:set ?up|create|configure|add)\s+(?:(?:a|my|the)\s+)?(?:group session|workshop|written readings?|package|prepaid(?: credit)?|services(?: and rates)?|rates|weekly (?:hours|availability))\s*[.!]?$/i.test(raw.trim());
      const facts=d=>JSON.stringify([d?.fields,d?.values,d?.options,d?.operations]);
      const changed=facts(localResult.draft)!==facts(s.result.draft);
      const vague=/\b(?:morning|afternoon|evening|later|earlier|usual|same as|recommend|suggest|double|half price)\b/i.test(raw.replace(/["“][^"”]*["”]/g,''));
      const ready=changed&&!vague&&localResult.actions?.some(a=>/^(?:save|save-hours|save-group|save-written)$/.test(a.id));
      const structuredGroup=s.kind==='group'&&changed&&!vague&&/(?:\b(?:called|named|titled|title\s*[:=]|capacity\s*[:=]|price\s*[:=])|\b\d{4}-\d{1,2}-\d{1,2}\b|\b\d{1,2}:\d{2}\b|\b\d+\s*(?:am|pm|minutes?|attendees)\b)/i.test(raw);
      const structuredHours=s.kind==='hours'&&!vague&&/\b(?:mondays?|tuesdays?|wednesdays?|thursdays?|fridays?|saturdays?|sundays?|weekdays|weekends)\b|\b\d{1,2}:\d{2}\b/i.test(raw);
      const explicitInvalidDate=s.kind==='group'&&/\b\d{4}-\d{1,2}-\d{1,2}\b/.test(raw)&&/not a real calendar date|in the past/.test(localResult.message);
      if(simple||initialRequest||ready||structuredGroup||structuredHours||explicitInvalidDate)return review(s,localResult);
    }
    let interpreted=null;
    try{
      interpreted=(await s.host.request('/api/ai/expert-assistant/interpret-setup',{method:'POST',signal:s.abort.signal,timeout:32000,
        body:{message:raw,kind:s.kind||'',previous:(s.result?.message||'').slice(0,650),request_id:s.host.id()}})).setup;
    }catch(error){if(error.status===401||error.status===403)throw error;}
    if(!current(s))return;
    if(!s.kind && interpreted?.kind && Object.hasOwn(title,interpreted.kind))s.kind=interpreted.kind;
    if(!s.kind){
      return review(s,{draft:null,message:'Which setting would you like to work on?',actions:Object.keys(title).map(id=>({id,label:title[id]}))});
    }
    const activeEditor=first?moduleFor(s.kind):editor;
    const suggested=interpreted?.kind===s.kind?interpreted:null;
    s.hints=suggested?{...suggested.fields,[s.kind]:suggested.fields}:{};
    s.paraphrase=suggested?.utterance||raw;
    const ctx=context(s,false);
    if(first&&!started){
      const initial=await activeEditor.start(s.kind,ctx);
      if(!current(s))return;
      s.result=initial;
      if(initial.done||!initial.draft || initial.actions?.some(a=>/settings|native|reload/.test(a.id)) && !initial.draft.revision && s.kind==='hours')return review(s,initial);
    }
    // Editors retain the original utterance for exact names, dates, corrections and acknowledgement.
    // A pending end-time answer belongs to the visible question. Model restatements
    // may repeat a weekday or infer a range, so parse the user's exact reply.
    const pendingHoursEnd=s.kind==='hours' && !!s.result?.draft?.pending?.start;
    const nativeText=s.kind==='hours' && suggested && !pendingHoursEnd && !/\b(?:only|except|this|next|tomorrow|today|instead|not)\b/i.test(raw)?s.paraphrase:raw;
    review(s,await activeEditor.turn(s.kind,s.result.draft,nativeText,ctx));
  }
  function handle(text,host) {
    if(!host.current()) {reset();return false;}
    if(session?.finished || session&&!current(session))reset();
    if(session && /^(?:cancel(?: setup)?|stop|never ?mind)[.! ]*$/i.test(text.trim())){
      if(!session.busy){const kind=session.kind;log('user',text);reset();log('assistant','Setup closed.',kind);}return true;
    }
    if(session?.kind==='rates'&&!session.busy&&!session.uncertain&&!session.result?.draft?.uncertain){
      const otherQuestion=/^(?:with (?:who|whom)|who|what|when|which|where|show me my)\b/i.test(text.trim())&&!root.OBAssistantCommerceSetup?.rateRead?.(text);
      if(otherQuestion){reset();return false;}
    }
    if(session && session.kind!=='promotion' && !session.busy && !session.uncertain && !session.result?.draft?.uncertain && root.OBAssistantPromotionSetup?.detect(text))reset();
    const matches=session?[]:detect(text);
    const likelySetup=/\b(?:set ?up|configure|start offering|want to offer|want to charge|want to be available)\b/i.test(text) && /\b(?:hours?|minutes?|sessions?|rates?|pack\w+|prepaid|readings?|appointments?|available|services?)\b/i.test(text);
    if(!session && !matches.length && !likelySetup)return false;
    if(session?.busy)return true;
    if(session?.uncertain){log('assistant','Please check the pending save with the card before editing this proposal.');return true;}
    if(/(?:-----BEGIN .*PRIVATE KEY|\b(?:password|api[_ -]?key|secret[_ -]?key|access[_ -]?token)\s*[:=]|\bsk_(?:live|test)_)/i.test(text)){
      log('assistant','Please keep credentials out of setup messages.');return true;
    }
    if(session && !session.kind){
      const options=session.result?.actions||[], typed=detect(text).filter(k=>options.some(a=>a.id===k));
      if(typed.length===1){log('user',text);choose(session,{id:typed[0]});return true;}
    }
    const first=!session||!session.kind;
    if(!session)session={host,kind:matches.length===1?matches[0]:null,abort:new AbortController(),result:null};
    const s=session;s.originalText=text;log('user',text);
    if(matches.length>1){
      review(s,{draft:null,message:'Which change would you like to review first?',actions:matches.map(id=>({id,label:title[id]}))});return true;
    }
    busy(s,()=>turn(s,text,first));
    return true;
  }
  root.OBPracticeSetup=Object.freeze({handle,active:()=>!!session&&!session.finished,isBusy:()=>!!session?.busy,clear:reset});
})(window);
