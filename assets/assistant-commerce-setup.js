/* Conversational authoring for native Services & Rates. No purchase or publication APIs. */
(function (root) {
  'use strict';
  var paths = { rates:'/api/experts/rates?workspace=practice', package:'/api/session-packages/me', prepaid:'/api/credits/experts/me/settings' };
  var channels = ['chat','voice','video'];
  var prepaidChoices = [10,20,30,50,75,100,150,200,250,500];
  function copy(x) { return JSON.parse(JSON.stringify(x)); }
  function same(a,b) { return JSON.stringify(a) === JSON.stringify(b); }
  function money(n) { return '$' + Number(n).toFixed(2) + ' USD'; }
  function amount(n,min,max) { return typeof n==='number' && Number.isFinite(n) && n>=min && n<=max && Math.abs(n*100-Math.round(n*100))<0.00001; }
  function key() { return 'assistant-' + (root.crypto && root.crypto.randomUUID ? root.crypto.randomUUID() : Date.now()+'-'+Math.random().toString(36).slice(2)); }
  function alive(ctx) { if (!ctx.isCurrent()) throw new Error('assistant_context_changed'); }
  async function call(ctx, method,path,body) { alive(ctx); var data=await ctx.call(method,path,body); alive(ctx); return data; }
  function detect(text) {
    if (/\b(prepaid|top[ -]?ups?|credit (?:amounts|options|tiers))\b/i.test(text)) return 'prepaid';
    if (/\b(packages?|bundles?)\b/i.test(text) || /\b\d+\s*(?:minute|min)s?\b.*\$\d/i.test(text)) return 'package';
    if (/\b(?:enable|disable|turn|switch|accept|offer|charge|set|price|hide|show)\b/i.test(text)&&/\b(?:chat|voice|phone|video|audio)\b/i.test(text))return 'rates';
    if (/\b(per[ -]?min(?:ute)?|minute rates?|rates?|pricing|services|paid (?:chat|voice|video)|(?:enable|disable|advertise|hide|show) (?:chat|voice|video))\b/i.test(text)) return 'rates';
    return null;
  }
  function snapshot(kind,data) {
    if(kind==='rates') return data.rates;
    if(kind==='prepaid') return data.settings;
    return data;
  }
  function errorMessage(e) {
    var code=e && (e.code || e.data && e.data.code) || '';
    if (/access|feature|grant|eligible|disabled|unavailable/.test(code)) return 'This feature is unavailable for this account. Check its current access in Services & Rates or ask your administrator. Your proposal has been kept.';
    if (/minimum|invalid_rate|rate_invalid/.test(code)) return 'The proposed rate does not meet the current pricing rules. Review the rate and try again.';
    if (/conflict|revision/.test(code)) return 'The saved settings changed. Reload them and review your proposal again before saving.';
    return 'I could not verify the saved result. Your proposal is kept. Use Check saved state before trying again.';
  }
  function packageNumbers(d,field){
    const defaults={session_count:[1,20,1],duration_minutes:[15,120,15],price_cents:[50,1000000,1]};
    const [low,high,increment]=defaults[field], rule=d.base?.policy?.[field]||{};
    const min=Number.isInteger(rule.min)?Math.max(low,rule.min):low;
    const max=Number.isInteger(rule.max)?Math.min(high,rule.max):high;
    const step=Number.isInteger(rule.step)&&rule.step>0?rule.step:increment;
    const allowed=n=>Number.isInteger(n)&&n>=min&&n<=max&&n%increment===0&&n%step===0;
    return {min,max,allowed};
  }
  function packageChannels(d){
    const allowed=d.base?.policy?.channels;
    return channels.filter(c=>!Array.isArray(allowed)||allowed.includes(c));
  }
  function validate(d) {
    if(d.kind==='rates') return rateIssue(d);
    if(d.kind==='prepaid') {
      if(!d.values.amounts || !d.values.amounts.length) return 'Tell me the prepaid top-up amounts, whether to add them to your existing options or replace them, and whether to enable prepaid credit or keep its current state. You can send these together in any order. Available USD amounts: '+prepaidChoices.join(', ')+'.';
      if(d.values.amounts.some(function(n){return !amount(n,10,500)||prepaidChoices.concat(d.base&&d.base.amounts||[]).indexOf(n)<0;})) return 'Choose a native top-up option: '+prepaidChoices.map(money).join(', ')+'. Existing saved amounts can also be retained.';
      if(!['add','replace'].includes(d.amountMode))return 'Should these amounts be added to your existing options, or replace them? Review any removed amounts before saving.';
      if(d.chooseEnabled || d.values.is_enabled===undefined) return 'Should prepaid credit be enabled or kept disabled? Existing top-up options will be retained.';
      return '';
    }
    if(d.ambiguous&&d.options&&d.options.length) return d.ambiguous;
    if(typeof d.values.description!=='string'||d.values.description.length>2000||/[\u0000-\u001f\u007f]/.test(d.values.title||''))return 'Use a title without control characters and a description of at most 2,000 characters.';
    var p=d.values;
    const details={session_count:'number of sessions',duration_minutes:'minutes per session',price_cents:'total price'};
    for(const field of Object.keys(details)){
      if(p[field]===undefined)continue;
      const range=packageNumbers(d,field);
      if(!range.allowed(p[field])){
        d.pendingField=field==='price_cents'?'price':field;
        const lower=field==='price_cents'?money(range.min/100):range.min;
        const upper=field==='price_cents'?money(range.max/100):range.max;
        return 'Choose a supported '+details[field]+' between '+lower+' and '+upper+(field==='duration_minutes'?', in 15-minute increments':'')+'.';
      }
    }
    var labels={title:'title',session_count:'number of sessions (1–20)',duration_minutes:'minutes per session (15–120, in 15-minute steps)',channel:'channel: chat, voice or video',price:'USD price, specifying total or per session'};
    var missing=Object.keys(labels).filter(function(k){var value=p[k==='price'?'price_cents':k];return value===undefined||value==='';});
    if(missing.length){d.pendingField=missing[0];return (d.ambiguous?d.ambiguous+' ':'')+(Object.keys(p).length>2?'I’ve kept your package details. Please send what’s still missing, together in any order: ':'Send the package details together, in any order: ')+missing.map(function(k){return labels[k];}).join('; ')+'. An optional description is welcome. I’ll show a private draft review before saving.';}
    if(d.ambiguous)return d.ambiguous;
    if(typeof p.title!=='string' || p.title.length<2 || p.title.length>120){d.pendingField='title';return 'What title should this private package have? For example: Career guidance.';}
    var available=packageChannels(d);
    if(!available.includes(p.channel)){d.pendingField='channel';return 'Choose an available package channel: '+available.join(', ')+'.';}
    d.pendingField=null;
    return '';
  }
  function rows(d) {
    var v=d.values;
    if(d.kind==='rates') return rateChanges(d).filter(k=>!k.endsWith('_pm')||amount(v[k],rateMinimum(d),99)).map(k=>{
      const name=rateName(k.split('_')[0]);
      if(k.endsWith('_enabled'))return [name+' sessions',v[k]?'Turn on':'Turn off'];
      return [name+' per minute',(d.base?.[k]!=null?'$'+Number(d.base[k]).toFixed(2)+' → ':'')+'$'+v[k].toFixed(2)];
    });
    if(d.kind==='prepaid') return [['Requested amounts',(v.amounts||[]).map(money).join(', ')],['Mode',d.amountMode||'Choose add or replace'],['Final options',d.amountMode?prepaidAmounts(d).map(money).join(', '):'Awaiting add/replace choice'],['Prepaid credit',v.is_enabled===undefined?'Choose enabled or disabled':v.is_enabled?'Enabled':'Disabled'],['Retained options',(d.base&&d.base.amounts||[]).filter(function(n){return d.amountMode!=='replace'||(v.amounts||[]).includes(n);}).map(money).join(', ')||'None'],['Removed options',d.amountMode==='replace'?(d.base&&d.base.amounts||[]).filter(function(n){return !(v.amounts||[]).includes(n);}).map(money).join(', ')||'None':'None'],['Terms','Prepaid credit does not expire. Enabling requires your acknowledgement.'],['Action','Configure options only; no credit purchase or customer charge.']];
    return [['Title',v.title||'Needed'],['Description',v.description||'No description'],['Sessions',String(v.session_count||'Needed')],['Minutes per session',String(v.duration_minutes||'Needed')],['Channel',v.channel||'Needed'],['Total price',v.price_cents ? money(v.price_cents/100):'Needed'],['Visibility','Private draft; publication requires a separate native review.']];
  }
  function view(d,message) {
    var issue=validate(d), actions=[];
    if(!d.uncertain && d.options && d.options.length) d.options.forEach(function(option,index){actions.push({id:'choose-'+index,label:'Review '+option.duration_minutes+' minutes — '+money(option.price_cents/100)});});
    if(d.kind==='rates'&&d.serviceChange&&!d.saved&&!d.uncertain)actions.push({id:'native-services',label:'Review service availability',primary:!Object.keys(d.values).length});
    if(d.kind==='prepaid'&&!d.saved&&!d.uncertain&&!d.amountMode&&d.values.amounts&&d.values.amounts.length)actions.push({id:'mode-add',label:'Add to existing options'},{id:'mode-replace',label:'Replace existing options'});
    if(d.saved) actions.push({id:'open-native',label:d.kind==='package'?'Review publication in Services & Rates':'Open Services & Rates',primary:true});
    else if(d.uncertain || !d.base) actions.push({id:'reload',label:'Check saved state',primary:true});
    else if(!issue) actions.push({id:'save',label:d.kind==='package'?'Save private package draft':d.kind==='prepaid'&&d.values.is_enabled?'Agree to no expiry and save top-ups':'Save reviewed '+(d.kind==='rates'?'services and rates':'top-up options'),primary:true});
    actions.push({id:'cancel',label:'Cancel'});
    return {draft:copy(d),message:message||issue||'Review these settings. Choose Save to apply them or tell me what to adjust.',rows:rows(d),actions:actions,done:!!d.saved};
  }
  async function start(kind,ctx) {
    var d={kind:kind,values:{},base:null,request_id:key()};
    if(kind==='package') d.values={description:'',currency:'usd'};
    try { d.base=snapshot(kind,await call(ctx,'GET',paths[kind])); if(kind==='prepaid'&&d.base){d.values.is_enabled=!!d.base.is_enabled;d.availableAmounts=[...new Set(prepaidChoices.concat(d.base.amounts||[]))];} } catch(_) {}
    if(kind==='package'&&d.base&&(d.base.capabilities?.drafts_enabled===false || !packageChannels(d).length))return {draft:d,done:true,message:'Creating session packages is unavailable on your account.'};
    return view(d,d.base?undefined:'I could not load current settings. We can prepare a proposal, then check saved state before saving.');
  }
  function rateRead(text){
    const t=String(text||'').trim().toLowerCase();
    if(/^(?:show|list)(?: me)?\b/.test(t)&&/\b(?:rates?|prices?|enabled services|services (?:enabled|available))\b/.test(t)&&! /\b(?:website|storefront|publish)\b/.test(t))return true;
    if(!/^(?:what|which|how much|show me|tell me|list|are my|is my|do i)\b/.test(t))return false;
    return /\b(?:minimum|lowest|maximum|highest|my|current|i charge)\b/.test(t)&& /\b(?:rates?|per minute|i charge|price per min(?:ute)?|services? (?:enabled|on|available))\b/.test(t) && !/\b(?:client|refund|campaign|booking|package)\b/.test(t);
  }
  function readRates(d,text){
    if(!d.base)return view(d,'I couldn’t load your rates. Choose Check saved state to try again.');
    const min=rateMinimum(d),targets=rateTargets(String(text).toLowerCase().replace(/\b(?:audio|phone)\b/g,'voice'));
    const listing=(targets.length?targets:channels).map(c=>[rateName(c),'$'+Number(d.base[c+'_pm']).toFixed(2)+' per minute · '+(Number(d.base[c+'_enabled']??1)?'On':'Off')]);
    return {draft:{kind:'rates',values:{},base:d.base,readOnly:true},done:true,rows:listing,actions:[{id:'open-native',label:'Open Services & Rates'}],message:'Your per-minute rates are below. You can set a rate from $'+min.toFixed(2)+' to $99.00.'};
  }
  function rateMinimum(d) { return Math.max(0.50,Number(d.base?.minimum_rate_cents||50)/100); }
  function rateName(name) { return name[0].toUpperCase()+name.slice(1); }
  function rateChanges(d) {
    return Object.keys(d.values).filter(k => !d.base || Number(d.values[k])!==Number(d.base[k]??(/_enabled$/.test(k)?1:NaN)));
  }
  function rateIssue(d) {
    const min=rateMinimum(d);
    const prices=Object.keys(d.values).filter(k=>k.endsWith('_pm')).map(k=>d.values[k]);
    if(d.pendingRate!==undefined)prices.push(d.pendingRate);
    if(prices.some(n=>n<min))return 'Rates start at $'+min.toFixed(2)+' per minute. What price would you like'+(d.priceTargets?.length?' for '+d.priceTargets.join(' and '):', and for which service')+'?';
    if(prices.some(n=>!amount(n,min,99)))return 'Please choose a price between $'+min.toFixed(2)+' and $99.00 per minute, with up to two decimal places.';
    const underpriced=channels.filter(c=>d.values[c+'_enabled']===true&&Number(d.values[c+'_pm']??d.base?.[c+'_pm'])<min);
    if(underpriced.length)return 'To turn on '+underpriced.join(' and ')+', choose a rate of at least $'+min.toFixed(2)+' per minute.';
    if(d.rateQuestion)return d.rateQuestion;
    if(d.pendingRate!==undefined)return 'Which service should cost $'+d.pendingRate.toFixed(2)+' per minute — chat, voice or video?';
    if(d.waitPrice)return 'What price per minute would you like for '+d.priceTargets.join(' and ')+'? Rates start at $'+min.toFixed(2)+'.';
    if(d.pendingToggle!==undefined)return 'Which service should I turn '+(d.pendingToggle?'on':'off')+' — chat, voice or video?';
    if(rateChanges(d).length)return '';
    if(Object.keys(d.values).length)return 'Your settings already match this request.';
    return d.serviceChange?'Which service would you like to turn on or off — chat, voice or video?':'Tell me the service and its price per minute, for example “chat at $2”.';
  }
  function rateTargets(text) {
    if(/\b(?:all three|all (?:the )?(?:services|channels|rates)|every (?:service|channel|rate))\b/.test(text))return channels.slice();
    return channels.filter(c=>new RegExp('\\b'+c+'\\b').test(text));
  }
  function parseRates(d,raw) {
    const text=raw.toLowerCase().replace(/[’‘]/g,"'").replace(/\b(?:phone|audio)(?: calls?)?\b|\bvoice calls?\b/g,'voice').replace(/\b(?:text (?:chat|sessions?)|messaging)\b/g,'chat').replace(/\bvideo calls?\b/g,'video');
    // An affirmative operation must apply to service names in the expert's message.
    // Never take proposed prices, targets or toggles from interpreted model output.
    const explicit=rateTargets(text);
    const priceQuestion='Please tell me each service and its price per minute, for example “chat $2 and video $4”.';
    if(/\b(?:not|never|don't|dont|except|excluding|unless|if|maybe|either|or)\b/.test(text)){
      d.rateQuestion='Which services should I change? You can say “turn voice on” or “set chat to $2”.';return;
    }
    if(/\b(?:by|discount|percent|free minutes?|introductory minutes?)\b|[%€£¥]|\b(?:eur|gbp|cad|aud)\b|\d,\d|\d[eE][+-]?\d|\d\s*[-–]\s*\d/.test(text)){
      d.rateQuestion='What final price in US dollars per minute should each service use?';return;
    }
    const segments=text.split(/(?:[;\n]|,\s*(?=(?:please |(?:and )?)(?:enable|disable|turn|set|change|keep|leave|hide|show|(?:chat|voice|video)\s*(?:at|to|\$|\d)))|\s+(?:and|but|then)\s+(?=(?:please )?(?:enable|disable|turn|set|change|keep|leave|hide|show|(?:chat|voice|video)\s*(?:should|cost|off|on|at|to|\$|\d))))/);
    const parts=[];
    for(const segment of segments){
      const previous=parts[parts.length-1]||'';
      // A trailing price can describe a list, as in “chat and voice at $2”.
      if(rateTargets(previous).length && !/[0-9]|\b(?:enable|disable|turn|switch|hide|show|paid|accept|offer|on|off)\b/.test(previous)
          && /^\s*(?:chat|voice|video)\b/.test(segment))parts[parts.length-1]+=' and '+segment;
      else parts.push(segment);
    }
    const values={...d.values},oldTargets=d.priceTargets||[];
    let seen=false;
    // "Actually, only voice" narrows the existing proposal as well as the next edit.
    if(explicit.length&&/\b(?:only|instead)\b/.test(text)){
      for(const k of Object.keys(values))if(!explicit.includes(k.split('_')[0]))delete values[k];
    }
    if(explicit.length && /\b(?:only (?:offer|accept)|(?:offer|accept) only)\b/.test(text)){
      for(const c of channels)values[c+'_enabled']=explicit.includes(c);
    }
    for(const part of parts){
      const named=rateTargets(part);
      const numbers=Array.from(part.matchAll(/[-+]?\s*\$?\s*(?:\d+(?:\.\d+)?|\.\d+)\s*(?:cents?\b|¢)?/g),m=>{
        const n=Number(m[0].replace(/[^\d.+-]/g,''));return /cent|¢/.test(m[0])?n/100:n;
      });
      if(numbers.length>1){d.rateQuestion=priceQuestion;return;}
      let toggle;
      const on=/\b(?:enable|turn on|switch on|advertise|show|start (?:accepting|offering)|accept|offer)\b|\b(?:on|enabled)\s*(?:only)?$/.test(part);
      const off=/\b(?:disable|turn off|switch off|hide|stop (?:accepting|offering))\b|\b(?:off|disabled)\s*(?:only)?$/.test(part);
      if(on&&off){d.rateQuestion='Which service should I turn on, and which should I turn off?';return;}
      if(on||off)toggle=on;
      const paid=/\bpaid (?:chat|voice|video)\b/.test(part)&&! /\b(?:rate|price|cost|charge)\b/.test(part);
      if(paid)toggle=true;
      if(/\b(?:keep|leave)\b.*\b(?:as is|unchanged)\b/.test(part)){
        if(!named.length)continue;
        for(const c of named)delete values[c+'_enabled'];
        seen=true;continue;
      }
      if(toggle===undefined && named.length && d.pendingToggle!==undefined)toggle=d.pendingToggle;
      if(toggle!==undefined){
        d.serviceChange=true;
        if(!named.length)d.pendingToggle=toggle;
        else {for(const c of named)values[c+'_enabled']=toggle;if(!oldTargets.length)d.priceTargets=named;delete d.pendingToggle;}
        if(named.length && !numbers.length && oldTargets.length && oldTargets.every(c=>named.includes(c)))d.waitPrice=false;
        seen=true;
      }
      const price=numbers.length?numbers[0]:named.length?d.pendingRate:undefined;
      if(price!==undefined){
        const targets=named.length?named:explicit.length===1?explicit:oldTargets.length?oldTargets:channels.filter(c=>d.values[c+'_enabled']===true&&Number(d.base?.[c+'_pm'])<rateMinimum(d));
        if(targets.length){for(const c of targets)values[c+'_pm']=price;d.priceTargets=targets;delete d.pendingRate;}
        else {d.pendingRate=price;d.priceTargets=[];}
        d.waitPrice=false;seen=true;
      }else if(named.length&&(toggle===undefined||paid)){
        d.priceTargets=named;
        if(!/\b(?:only|instead)\b/.test(part)||!Object.keys(values).length)d.waitPrice=true;
        seen=true;
      }else if(/\bservices?\b/.test(part))d.serviceChange=true;
    }
    if(seen){d.values=values;delete d.rateQuestion;}
    else if(Object.keys(d.values).length)d.rateQuestion='Tell me the service and the change you’d like to make.';
  }
  function parse(kind,d,text,hints) {
    var t=String(text||''), h=hints&&hints[kind]||{}, v=d.values;
    if(kind==='rates') {
      parseRates(d,t);
    } else if(kind==='prepaid') {
      var nums=Array.from(t.matchAll(/\$\s*(\d+(?:\.\d+)?)/g)).map(function(m){return Number(m[1]);});
      if(!nums.length && /^\s*\d+(?:\.\d+)?(?:\s*[,/]\s*\d+(?:\.\d+)?)*\s*$/.test(t))nums=t.split(/[,/]/).map(Number);
      if(Array.isArray(h.amounts))nums=h.amounts.slice();
      if(nums.length)v.amounts=Array.from(new Set(nums)).sort(function(a,b){return a-b;});
      if(/\b(enable|turn on|activate)\b/i.test(t)){v.is_enabled=true;d.enabledSpecified=true;}
      if(/\b(disable|turn off|keep disabled)\b/i.test(t)){v.is_enabled=false;d.enabledSpecified=true;}
      if(typeof h.is_enabled==='boolean'){v.is_enabled=h.is_enabled;d.enabledSpecified=true;}
      if(d.enabledSpecified)d.chooseEnabled=false;
      if(/\b(add|keep existing|keep old|retain existing)\b/i.test(t))d.amountMode='add';
      if(/\b(replace|use only|remove old|remove existing)\b/i.test(t))d.amountMode='replace';
      if(h.mode==='add'||h.mode==='replace')d.amountMode=h.mode;
    } else {
      d.ambiguous='';
      if(typeof h.description==='string')v.description=h.description;
      var description=t.match(/(?:description|describe it as)\s*[:=]\s*([^\n]+)/i);if(description)v.description=description[1].trim();

      var pairs=Array.from(t.matchAll(/(\d+)\s*(?:minutes?|mins?)\s*(?:for|at|:|=)?\s*\$\s*(\d+(?:\.\d+)?)/gi));
      if(pairs.length>1 || Array.isArray(h.options)&&h.options.length>1) {
        if(pairs.some(function(m){return !amount(Number(m[2]),0.5,10000);})) {
          d.options=[];d.ambiguous='Each package price needs at most two decimal places. Please resend the duration and price options without rounding.';return;
        }
        d.options=pairs.length>1 ? pairs.map(function(m){return {duration_minutes:Number(m[1]),price_cents:Math.round(Number(m[2])*100)};}) : h.options.map(function(o){return {duration_minutes:o.duration_minutes,price_cents:o.price_cents};});
        d.options=d.options.filter(function(o){return Number.isInteger(o.duration_minutes)&&o.duration_minutes>=15&&o.duration_minutes<=120&&o.duration_minutes%15===0&&Number.isInteger(o.price_cents)&&o.price_cents>=50&&o.price_cents<=1000000;});
        d.ambiguous='You described separate duration and price options. Choose one to review as a private, single-session package; the other choices will remain here.';return;
      }
      ['title','description','session_count','duration_minutes','channel','price_cents'].forEach(function(k){if(h[k]!==undefined)v[k]=h[k];});
      if(d.pendingField==='title'&&!h.title&&!/\b(create|set up|package|bundle|minutes?|sessions?|chat|voice|video|title|called|named)\b|\$|\d/i.test(t)&&t.trim().length>=2)v.title=t.trim();
      var words={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10};
      if(['session_count','duration_minutes'].includes(d.pendingField)&&/^\s*\d+\s*$/.test(t))v[d.pendingField]=Number(t);
      if(d.pendingField==='session_count'&&words[t.trim().toLowerCase()])v.session_count=words[t.trim().toLowerCase()];
      var wordCount=t.match(/\b(one|two|three|four|five|six|seven|eight|nine|ten)\s+sessions?\b/i);if(wordCount)v.session_count=words[wordCount[1].toLowerCase()];
      if(d.pendingField==='price'&&/^\s*\d+(?:\.\d+)?\s*$/.test(t)){d.enteredPrice=Number(t);d.priceBasis='total';}

      var description=t.match(/(?:description|describe it as)\s*[:=]\s*([^\n;]+)/i);if(description)v.description=description[1].trim();
      var title=t.match(/(?:title|called|named)\s*(?:[:=]|to|is)?\s*["“]([^"”]+)["”]/i);
      if(!title)title=t.match(/(?:title|called|named)\s*(?:[:=]|to|is)?\s*(.+?)(?=[,;\n]|\s+\d+\s*(?:sessions?|minutes?)\b|$)/i);
      if(title)v.title=title[1].trim();
      var count=t.match(/\b(\d+)\s*(?:sessions?|appointments?)\b/i);if(count)v.session_count=Number(count[1]);
      var duration=t.match(/\b(\d+)\s*[- ]?\s*(?:minutes?|mins?)\b/i);if(duration)v.duration_minutes=Number(duration[1]);
      var selected=channels.filter(function(c){return new RegExp('\\b'+c+'\\b','i').test(t);});if(selected.length===1)v.channel=selected[0];if(selected.length>1){delete v.channel;d.ambiguous='Choose one channel for this package: chat, voice or video.';}
      var prices=Array.from(t.matchAll(/\$\s*(-?\d+(?:\.\d+)?)/g));
      if(!prices.length){var labelledPrice=t.match(/(?:total(?: price)?|price)\s*(?:is|of|to|:|=)?\s*(-?\d+(?:\.\d+)?)\s*(?:usd|dollars?)?/i);if(labelledPrice)prices=[labelledPrice];}
      if(prices.length>1){delete v.price_cents;d.ambiguous='Which amount is the total package price? Please specify one total in USD.';}
      else if(prices.length===1){d.enteredPrice=Number(prices[0][1]);d.priceBasis=/\b(each|per session|per appointment)\b/i.test(t)?'each':/\b(total|whole package|package total)\b/i.test(t)?'total':null;}
      if(h.price_cents!==undefined) {d.enteredPrice=typeof h.price_cents==='number'?h.price_cents/100:NaN;d.priceBasis=null;}
      if(h.price_basis==='total'||h.price_basis==='each')d.priceBasis=h.price_basis;
      if(/^(?:the )?total\b/i.test(t))d.priceBasis='total';if(/^(?:per session|each)\b/i.test(t))d.priceBasis='each';
      if(d.enteredPrice!==undefined){if(!amount(d.enteredPrice,0.5,10000)){delete v.price_cents;d.ambiguous='Use a USD price from $0.50 to $10,000 with at most two decimal places.';}else if(!d.priceBasis && v.session_count!==1){delete v.price_cents;d.ambiguous='Is '+money(d.enteredPrice)+' the total for the whole package or the price per session?';}else v.price_cents=Math.round(d.enteredPrice*100*(d.priceBasis==='each'?(v.session_count||1):1));}
      if(h.price_cents!==undefined && !h.price_basis && v.session_count!==1){delete v.price_cents;d.ambiguous='Is that price for the whole package or for each session?';}
    }
  }
  async function turn(kind,draft,text,ctx) {
    var d=copy(draft);if(d.saved)return view(d,'This proposal is already saved. Start a new request to make another change.');
    if(d.uncertain)return view(d,'First check the saved state so we do not duplicate or overwrite a completed save.');
    if(kind==='rates'&&rateRead(text))return readRates(d,text);
    if(kind==='prepaid' && ctx.fromChoice && !d.enabledSpecified)d.chooseEnabled=true;
    parse(kind,d,text,ctx.hints); return view(d);
  }
  function prepaidAmounts(d){return Array.from(new Set((d.amountMode==='replace'?[]:d.base&&d.base.amounts||[]).concat(d.values.amounts||[]))).sort(function(a,b){return a-b;});}
  function nativeFields(d) {
    if(d.kind==='package')return copy(d.values);
    if(d.kind==='rates')return Object.assign(Object.fromEntries(rateChanges(d).map(k=>[k,d.values[k]])),{assistant_expected_rates:channels.reduce(function(o,c){o[c+'_pm']=d.base[c+'_pm'];o[c+'_enabled']=d.base[c+'_enabled']==null?1:d.base[c+'_enabled'];return o;},{})});
    return {amounts:prepaidAmounts(d),assistant_amount_mode:d.amountMode,is_enabled:d.values.is_enabled,no_expiration_ack:d.values.is_enabled?true:!!d.base.no_expiration_ack,assistant_expected_settings:{amounts:d.base.amounts,is_enabled:d.base.is_enabled,no_expiration_ack:d.base.no_expiration_ack}};
  }
  function matches(d,current) {
    if(d.kind==='package')return (current.packages||[]).find(function(p){return ['title','description','session_count','duration_minutes','channel','price_cents','currency'].every(function(k){return p[k]===d.values[k];})&&p.status==='draft';});
    if(d.kind==='rates')return Object.keys(d.values).every(function(k){return /_enabled$/.test(k)?Number(current[k]??1)===Number(d.values[k]):Number(current[k])===d.values[k];});
    var want=nativeFields(d);return same(current.amounts,want.amounts)&&current.is_enabled===want.is_enabled&&(!want.no_expiration_ack||current.no_expiration_ack);
  }
  async function apply(kind,draft,action,ctx) {
    var d=copy(draft);
    if(d.readOnly){
      if(action==='open-native')await ctx.navigate('pricing','rates');
      return {draft:d,done:true,message:'Services & Rates is open.',rows:[],actions:[]};
    }
    if(/^choose-\d+$/.test(action) && kind==='package' && d.options && !d.uncertain) {
      var index=Number(action.slice(7)), option=d.options[index];
      if(!option)return view(d);
      d.options.splice(index,1);d.values={title:'',description:d.values.description||'',currency:'usd',session_count:1,duration_minutes:option.duration_minutes,price_cents:option.price_cents};
      d.enteredPrice=option.price_cents/100;d.priceBasis='total';d.ambiguous='';d.saved=false;d.uncertain=false;d.request_id=key();return view(d);
    }
    if(kind==='prepaid'&&!d.saved&&!d.uncertain&&(action==='mode-add'||action==='mode-replace')){d.amountMode=action==='mode-add'?'add':'replace';return view(d);}
    if(action==='native-services'){await ctx.navigate('pricing','rates');return view(d,'Services & Rates is open. You can review your settings there.');}
    if(action==='cancel')return {draft:d,message:'Proposal cancelled. No further action will be taken.',done:true};
    if(action==='open-native'){await ctx.navigate('pricing',kind==='package'?'packages':kind);return view(d,'Services & Rates is open.');}
    if(action==='reload') {
      try {var checked=snapshot(kind,await call(ctx,'GET',paths[kind]));if(d.uncertain&&matches(d,checked)){d.saved=true;d.uncertain=false;return view(d,'The saved settings match your reviewed proposal.');} d.base=checked;d.uncertain=false;return view(d,'Current settings loaded. Review the proposal again before saving.');}catch(e){return view(d,errorMessage(e));}
    }
    if(action!=='save'||d.saved||d.uncertain||!d.base||validate(d))return view(d);
    try {
      var current=snapshot(kind,await call(ctx,'GET',paths[kind]));
      if(kind==='package'&&matches(d,current)){d.saved=true;return view(d,'A matching private draft already exists. Review it in Services & Rates; no duplicate was created.');}
      if(kind!=='package') {
        var relevant=kind==='rates'?channels.flatMap(function(c){return [c+'_pm',c+'_enabled'];}).concat('minimum_rate_cents'):['amounts','is_enabled','no_expiration_ack'];
        if(relevant.some(function(k){return !same(d.base[k],current[k]);})){d.base=current;return view(d,'Settings changed since your review. I refreshed them; review this proposal before saving again.');}
      }
      var body=nativeFields(d);if(kind==='package')body.request_id=d.request_id;
      d.uncertain=true;
      await call(ctx,kind==='package'?'POST':'PUT',paths[kind],body);
      var readback=snapshot(kind,await call(ctx,'GET',paths[kind]));
      if(!matches(d,readback))return view(d,'The save response arrived, but readback did not match. Check saved state before continuing.');
      d.saved=true;d.uncertain=false;
      return view(d,kind==='package'?'Your private package draft is saved. Review publication and website placement in Services & Rates when ready.':(kind==='rates'?'Your changes are saved.':'Your reviewed settings are saved and verified.'));
    }catch(e){if(e && [400,403,409,422].includes(e.status||e.statusCode))d.uncertain=false;return view(d,errorMessage(e));}
  }
  root.OBAssistantCommerceSetup={detect:detect,rateRead:rateRead,packageChannels:packageChannels,packageNumbers:packageNumbers,start:start,turn:turn,apply:apply};
})(window);
