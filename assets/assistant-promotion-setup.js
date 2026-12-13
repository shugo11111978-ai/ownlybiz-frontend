/* Collect an expert's promotion draft. The native Promotion Codes form owns creation. */
(function (root) {
  'use strict';
  const labels = {credits:'Prepaid credit', sessions:'Pay-by-minute sessions', both:'Prepaid credit and pay-by-minute sessions'};
  const scopeQuestion = 'where clients can use it (prepaid credit, pay-by-minute sessions, or both)';
  const codePattern = /^[A-Z0-9][A-Z0-9_-]{2,31}$/;
  function detect(text) {
    return /\b(?:promo(?:tion(?:al)?)?\s*code|discount\s+code|coupon(?:\s+code)?|promotion)\b/i.test(text)
      && /\b(?:create|make|add|set\s?up|setp|prepare|generate|offer|launch|start|give me|want|need)\b/i.test(text)
      && !/\b(?:don['’]?t|do not|how (?:do|can) I|how to)\b/i.test(text);
  }
  function accessResult(policy) {
    if (policy.status==='denied') return {done:true,message:'Your account doesn’t currently include creating promotion codes. You can check your plan in Settings.'};
    if (policy.status!=='allowed') return {done:true,message:'I couldn’t check your promotion access. Please try again in a moment.'};
    if (policy.maximum<1) return {done:true,message:'Your current discount limit doesn’t allow a promotion of 1% or more.'};
    return null;
  }
  async function start(kind,ctx) {
    const response=await ctx.call('GET','/api/credits/experts/me/settings');
    const policy=root.obCreditPromotionRules(response?.promotion_access);
    const reserved=(response?.promotions || []).map(row=>String(row.code||'').toUpperCase()).filter(code=>/^(?:WELCOME|THANKYOU|SAVE)\d/.test(code));
    return accessResult(policy) || {draft:{policy, reserved, code:'', percent:null, applies:'', uses:0}};
  }
  function readFields(draft,raw) {
    const text=String(raw).trim();
    const waitingForLimit=draft.askLimit && !draft.usesSpecified && draft.code && draft.applies && draft.percent>=1 && draft.percent<=draft.policy.maximum;
    const percent=/(-?(?:\d+(?:\.\d+)?|\.\d+))\s*(?:%|percent\b)/i.exec(text);
    if (percent) draft.percent=Number(percent[1]);
    else if ((draft.percent===null || draft.percent<1 || draft.percent>draft.policy.maximum) && /^\d+(?:\.\d+)?$/.test(text)) draft.percent=Number(text);

    const quoted=/(?:\b(?:code|called|named|name)\s*(?:(?:is|it|to)\s+|[:=]\s*)?)["“]([^"”]+)["”]/i.exec(text);
    const named=/\b(?:called|named|call it|code\s*(?:name\s*)?[:=]|code (?:is|should be)|use (?:the )?code)\s+([^\s,;.!?]+)/i.exec(text);
    const afterCode=/\b(?:promo(?:tion(?:al)?)?\s*code|discount code|coupon code|code)\s+([^\s,;.!?]+)/i.exec(text);
    const first=/^([A-Za-z0-9_-]+)(?=$|[,;]|\s+(?:\d+\s*%|(?:for|on|with|at|prepaid|sessions?|both)\b))/i.exec(text);
    const name=quoted || named || afterCode || (!draft.code&&first);
    const token=name?.[1];
    let terms=text;
    if (token && (quoted || named || !/^(?:with|of|at|for|off|both|credit[s]?|prepaid|pay-by-minute|pay-per-minute|session[s]?|unlimited|called|named|code|to|is|that|which|and|no|my|a|the|use|limit|create|make|give|valid|please|only|discount|yes|change|instead|without|up|can|should|giving|offering|\d+(?:%|percent)?)$/i.test(token))) {
      draft.code=token.toUpperCase();
      terms=text.slice(0,name.index)+' '+text.slice(name.index+name[0].length);
    }

    const credits=/\b(?:credits?|prepaid|top[ -]?ups?)\b/i.test(terms);
    const sessions=/\b(?:sessions?|pay[ -]?(?:by|per)[ -]?(?:the[ -]?)?minute)\b/i.test(terms);
    if (/\bboth\b/i.test(terms) || credits&&sessions) draft.applies='both';
    else if (credits) draft.applies='credits';
    else if (sessions) draft.applies='sessions';

    // Per-client use is fixed at one. It is distinct from the optional total use limit.
    const perClient=/\b(unlimited|one|[0-9]+)\s*(?:uses?|redemptions?)\s*(?:per|for each)\s*(?:customer|client)\b/i.exec(terms);
    if (perClient) terms=terms.replace(perClient[0],' ');
    const limit=/(-?\d+(?:\.\d+)?)\s*(?:total )?(?:uses?|redemptions?)\b|\b(?:max(?:imum)?(?:\s+(?:of|uses|redemptions))?|limit(?:ed)? to|limit)\s*[:=]?\s*(-?\d+(?:\.\d+)?)/i.exec(terms);
    if (/\b(?:unlimited|no (?:total |use |usage )?limit)\b/i.test(terms)) {draft.uses=0;draft.usesSpecified=true;}
    else if (limit) {draft.uses=Number(limit[1] || limit[2]);draft.usesSpecified=true;}
    else if (waitingForLimit && /^\d+$/.test(text)) {draft.uses=Number(text);draft.usesSpecified=true;}
    if (/\b(?:without (?:those|the) restrictions?|remove (?:the |that |those )?(?:restriction|condition)s?|no (?:extra )?restrictions?)\b/i.test(terms)) draft.unsupported=false;
    else if ((perClient&&!/^(?:1|one)$/i.test(perClient[1])) || /\b(?:expir\w*|until|only (?:new|returning|first.time|chat|voice|video)|(?:chat|voice|video)[ -]only|(?:chat|voice|video) (?:sessions?|calls?)|(?:new|returning|first.time) (?:clients?|customers?)|exclude|except|not for|packages?|groups?|written readings?)\b/i.test(terms)) draft.unsupported=true;
    return draft;
  }
  function review(d) {
    const missing=[], issues=[];
    if (!d.code || !codePattern.test(d.code)) missing.push(d.code?'a valid code (3–32 letters, numbers, dashes or underscores, starting with a letter or number)':'the code clients should enter');
    if (d.percent===null || d.percent<1 || d.percent>d.policy.maximum || Math.abs(d.percent*100-Math.round(d.percent*100))>0.00001) {
      if (d.percent!==null) issues.push('You asked for '+d.percent+'% off. Your account allows 1% to '+d.policy.maximum+'%.');
      missing.push('the discount percentage'+(d.percent===null?' (1% to '+d.policy.maximum+'%)':''));
    }
    if (!d.applies) missing.push(scopeQuestion);
    if ((d.askLimit&&!d.usesSpecified)||!Number.isSafeInteger(d.uses)||d.uses<0) missing.push('a whole-number use limit, or “unlimited”');
    const rows=[];
    if (d.code) rows.push(['Code',d.code]);
    if (d.percent!==null) rows.push(['Discount',d.percent+'% off']);
    if (d.applies) rows.push(['Applies to',labels[d.applies]]);
    if (d.unsupported) return {draft:d,rows,message:'Promotion Codes can set a percentage, where it applies, and a total use limit. The form can’t enforce that extra restriction. Would you like to remove the restriction or cancel?'};
    if (missing.length) {
      const last=missing.pop();
      issues.push('Please send '+(missing.length?missing.join(', ')+' and ':'')+last+'.');
      if (!d.askLimit && d.uses===0 && !issues[0].startsWith('You asked')) issues.push('You can include a total use limit if you want one.');
      return {draft:d,rows,message:issues.join(' ')};
    }
    rows.push(['Total uses',d.uses?String(d.uses):'Unlimited'],['Per client','One use']);
    if (d.policy.floor!==null) rows.push(['Minimum after discounts','$'+d.policy.floor.toFixed(2)+' per minute before fees']);
    return {draft:d,rows,message:'Review this code in Promotion Codes. Choosing Create there makes it available to clients.',actions:[{id:'review-promo',label:'Review in Promotion Codes',primary:true}]};
  }
  async function apply(kind,d,action,ctx) {
    if (action!=='review-promo'||!review(d).actions?.length||!ctx.isCurrent()) return review(d);
    const result=await root.obCreditReviewAssistantPromotion(d,ctx);
    if (result.status==='policy') {
      const unavailable=accessResult(result.policy);
      return unavailable || review({...d,policy:result.policy});
    }
    if (result.status==='duplicate') return {draft:{...d,code:'',reserved:[...(d.reserved||[]),d.code]},quizNote:'You already have a promotion with that code.',message:'You already have a promotion with that code. What other code should clients enter?'};
    if (result.status==='occupied') return {draft:d,done:true,message:'Your promotion form already contains edits. Finish or clear that draft before opening another.'};
    if (result.status!=='opened') return {...review(d),message:'I couldn’t open the promotion form. You can try opening the review again.'};
    return {done:true,message:'Your promotion is filled in. Check the details and choose Create when you’re ready.'};
  }
  function turn(_kind,previous,text,ctx) {
    const d=readFields({...previous},text);
    if (ctx.fromChoice || d.askLimit===undefined && !d.code && !d.applies && d.percent===null) d.askLimit=true;
    else if (d.askLimit===undefined) d.askLimit=false;
    return review(d);
  }
  root.OBAssistantPromotionSetup=Object.freeze({detect,start,turn,apply});
})(window);
