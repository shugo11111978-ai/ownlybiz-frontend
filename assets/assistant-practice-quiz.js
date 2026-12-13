/* Suggested answers travel through the same draft parser as the chat composer. */
(function (root) {
  'use strict';
  const choice = (label, value=label) => ({label, value});
  const question = (label, options) => ({label, options:options.map(o=>typeof o==='string'?choice(o):o)});
  const channelOptions = ['Chat','Voice','Video'];
  const moneyChoices = amounts=>amounts.map(n=>choice('$'+n.toFixed(2),'$'+n.toFixed(2)));

  function promotion(d) {
    if (d.unsupported) return question('Continue without the extra restriction?', [choice('Remove the restriction','remove the restriction')]);
    if (!d.applies) return question('Where can clients use this code?', ['Prepaid credit','Pay-by-minute sessions',choice('Both','both')]);
    const max=d.policy.maximum;
    if (!(d.percent>=1 && d.percent<=max && Math.abs(d.percent*100-Math.round(d.percent*100))<0.00001)) {
      const amounts=[...new Set([5,10,20,max].filter(n=>n>=1 && n<=max))].sort((a,b)=>a-b);
      return question('How much should clients save?',amounts.map(n=>n+'% off'));
    }
    if (!/^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(d.code)) {
      const suffix=String(d.percent).replace('.','-');
      const reserved=new Set(d.reserved||[]);
      const codes=['WELCOME','THANKYOU','SAVE'].map(prefix=>{
        const base=prefix+suffix;
        let code=base;
        for(let n=2;reserved.has(code);n++)code=base+'-'+n;
        return code;
      });
      return question('Which code should clients enter?',codes.map(code=>choice(code,'called '+code)));
    }
    if (d.askLimit&&!d.usesSpecified || !Number.isSafeInteger(d.uses)||d.uses<0) {
      return question('How many times can this code be used in total?',[
        choice('First 10 uses','10 total uses'),choice('First 50 uses','50 total uses'),choice('No total limit','unlimited')
      ]);
    }
    return null;
  }
  function hours(d) {
    if (!d.revision||!d.timezone) return null;
    const pending=d.pending;
    if (!pending?.days?.length) return question('Which days should these hours apply to?', ['Weekdays','Weekends','Every day']);
    if (pending.start) {
      const start=Number(pending.start.slice(0,2))*60+Number(pending.start.slice(3));
      const ends=[60,120,240].map(delta=>Math.min(1439,start+delta)).filter(n=>n>start);
      const times=[...new Set(ends)].map(n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0'));
      return times.length?question('What time should availability end?',times):question('Which earlier hours work on those days?',[choice('09:00–12:00','replace 09:00 to 12:00'),choice('13:00–17:00','replace 13:00 to 17:00')]);
    }
    return question('Which hours should clients be able to book?',[
      choice('09:00–12:00','09:00 to 12:00'),choice('13:00–17:00','13:00 to 17:00'),choice('09:00–17:00','09:00 to 17:00'),choice('Closed','close')
    ]);
  }
  function rates(d) {
    if (!d.base) return null;
    const minimum=Math.max(.5,Number(d.base.minimum_rate_cents||50)/100);
    const selected=d.priceTargets||[];
    if (!selected.length) return question('Which service would you like to change?',channelOptions);
    const distinct=[...new Set([minimum,1,2,5].filter(n=>n>=minimum && n<=99))].filter(n=>selected.some(channel=>Number(d.base[channel+'_pm'])!==n));
    const label='What should '+selected.join(' and ')+' cost per minute?';
    const options=moneyChoices(distinct);
    if (selected.length===1 && d.pendingRate===undefined) {
      const service=selected[0],on=Number(d.base[service+'_enabled']??1);
      options.push(choice(on?'Turn off '+service:'Turn on '+service,(on?'disable ':'enable ')+service));
    }
    return question(label,options);
  }
  function prepaid(d) {
    if (!d.base) return null;
    const allowed=d.availableAmounts || [];
    if (!d.values.amounts?.length || d.values.amounts.some(n=>!allowed.includes(n))) {
      const presets=[[10,20],[20,50],[50,100]].filter(set=>set.every(n=>allowed.includes(n)));
      return question('Which top-up amounts should clients see?',presets.map(set=>choice(set.map(n=>'$'+n).join(' and '),set.map(n=>'$'+n).join(', '))));
    }
    if (!d.amountMode) return question('How should these amounts affect your current options?',[
      choice('Add to existing options','add to existing options'),choice('Replace existing options','replace existing options')
    ]);
    if (d.chooseEnabled) return question('Should clients be able to buy prepaid credit?',[
      choice('Enable prepaid credit','enable prepaid credit'),choice('Keep prepaid credit off','disable prepaid credit')
    ]);
    return null;
  }
  function packageOptions(d,field,preferred,format) {
    const range=root.OBAssistantCommerceSetup.packageNumbers(d,field);
    const options=preferred.filter(range.allowed);
    if (!options.length && range.allowed(range.min)) options.push(range.min);
    return options.map(format);
  }
  function sessionPackage(d) {
    if (!d.base || d.options?.length) return null;
    if (d.enteredPrice>=.5 && d.enteredPrice<=10000 && !d.priceBasis && d.values.session_count!==1) return question('How should that price apply?',[
      choice('Whole package','total'),choice('Each session','each')
    ]);
    switch (d.pendingField) {
      case 'title': return question('What would you like to call the package?', ['Getting Started','Follow-up Series','Personal Consultations'].map(t=>choice(t,'called "'+t+'"')));
      case 'session_count': return question('How many sessions should it include?', packageOptions(d,'session_count',[1,3,5],n=>n+(n===1?' session':' sessions')));
      case 'duration_minutes': return question('How long is each session?', packageOptions(d,'duration_minutes',[15,30,60],n=>n+' minutes'));
      case 'channel': return question('How will the sessions take place?', channelOptions.filter(c=>root.OBAssistantCommerceSetup.packageChannels(d).includes(c.toLowerCase())));
      case 'price': return question('What should clients pay for the whole package?', packageOptions(d,'price_cents',[2500,5000,10000],n=>'$'+(n/100)+' total'));
      default: return null;
    }
  }
  function written(d) {
    if (!d.settings?.can_configure || d.existing.filter(o=>o.enabled).length>=8) return null;
    if (d.pending==='turnaround_hours') return question('When will clients receive their written response?', ['24 hours','48 hours','3 days']);
    if (d.pending==='price') return question('What should this written response cost?', moneyChoices([15,25,50]));
    return null;
  }
  function group(d) {
    if (!d.status || d.saved_id) return null;
    if (d.fields.recording_enabled && !d.status.capabilities?.recording) return question('Recording is unavailable. Continue without it?', [choice('Continue without recording','no recording')]);
    switch (d.pending) {
      case 'title': return question('What would you like to call the group session?', ['Group Q&A','Guided Practice','Ask Me Anything'].map(t=>choice(t,'called "'+t+'"')));
      case 'date': return question('When should it take place?', ['Tomorrow','Next Saturday','Next Monday']);
      case 'time': return question('What time should it start?', ['10:00','14:00','18:00']);
      case 'timezone': return question('Which time zone should the session use?', ['UTC','America/New_York','Europe/London']);
      case 'duration_minutes': return question('How long should it last?', ['30 minutes','45 minutes','60 minutes']);
      case 'capacity_limit': {
        const cap=Number(d.status.entitlement?.capacity_limit || 50);
        return question('How many attendees can join, excluding you?', [...new Set([5,10,20,cap].filter(n=>Number.isInteger(n)&&n>=1&&n<=cap))].sort((a,b)=>a-b).map(n=>n+' attendees'));
      }
      case 'ticket_price': return question('What should a ticket cost?', ['Free',...moneyChoices([10,25])]);
      case 'format': {
        const permitted=d.status.capabilities?.formats;
        return question('What kind of group session is it?', ['Interactive','Workshop'].filter(label=>!Array.isArray(permitted)||permitted.includes(label.toLowerCase())));
      }
      case 'visibility': return question('Who should see it once published?', [choice('Show on my website','on my site'),choice('Unlisted','private'),choice('Invite only','invite-only')]);
      case 'registration_mode': return question('How should people register?', [choice('Open registration','open registration'),choice('I’ll approve attendees','approval')]);
      case 'recording_enabled': return question('Should the session be recorded?', [choice('Leave recording off','no recording'),...(d.status.capabilities?.recording?[choice('Enable recording','enable recording')]:[])]);
      case 'payment_timing': return question('When should attendees pay?', ['Before approval','After approval']);
      default: return null;
    }
  }
  const steps={promotion,hours,rates,prepaid,package:sessionPackage,written,group};
  function next(kind,result) {
    const d=result.draft;
    if (!d || result.done || d.uncertain || d.saved || d.readOnly || d.done) return null;
    if (result.actions?.some(a=>/^(save|save-hours|save-written|save-group|publish-group|review-promo|reload-hours|reload|review-publish)$/.test(a.id))) return null;
    return steps[kind]?.(d) || null;
  }
  function note(kind,result) {
    if (result.quizNote) return result.quizNote;
    const d=result.draft;
    if (kind==='promotion'){
      const max=d.policy.maximum;
      if(d.percent!==null&&(d.percent<1||d.percent>max))return 'You asked for '+d.percent+'% off. Your account allows 1% to '+max+'%.';
      if(d.percent!==null&&Math.abs(d.percent*100-Math.round(d.percent*100))>0.00001)return 'Use a discount with up to two decimal places.';
      if(d.code&&!/^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(d.code))return 'Codes use 3–32 letters, numbers, dashes or underscores and start with a letter or number.';
      if(d.unsupported)return 'The form can set the discount, eligible purchases and total uses. It cannot enforce that extra restriction.';
      if(!Number.isSafeInteger(d.uses)||d.uses<0)return 'Use a whole number of redemptions.';
    }
    if (kind==='hours')return (d.pending?.start?'The start time is '+d.pending.start+'. ':'')+'Times are in '+d.timezone+'.';
    if (kind==='rates'){
      const minimum=Math.max(.5,Number(d.base?.minimum_rate_cents || 50)/100);
      const prices=Object.entries(d.values).filter(([key])=>key.endsWith('_pm')).map(([,value])=>value);
      if(d.pendingRate!==undefined)prices.push(d.pendingRate);
      if(prices.some(n=>n<minimum))return 'Rates start at $'+minimum.toFixed(2)+' per minute.';
      if(prices.some(n=>n>99||Math.abs(n*100-Math.round(n*100))>0.00001))return 'Rates go up to $99 per minute and use up to two decimal places.';
      if(d.pendingRate!==undefined)return 'Your proposed rate is $'+d.pendingRate.toFixed(2)+' per minute.';
      if(d.pendingToggle!==undefined)return 'You asked to turn a service '+(d.pendingToggle?'on.':'off.');
    }
    if (kind==='prepaid' && d.values.amounts?.some(n=>!d.availableAmounts.includes(n)))return 'Choose from the supported top-up amounts in USD: '+d.availableAmounts.join(', ')+'.';
    if (kind==='package' && result.message?.startsWith('Choose a supported '))return result.message;
    if (kind==='package' && d.ambiguous && !d.ambiguous.includes('?'))return d.ambiguous;
    if (kind==='written' && d.option_issue)return d.option_issue;
    if (kind==='written' && d.pending==='price' && d.options.some(o=>o.price!==undefined))return 'A written response must cost $0.50–$999,999.99, with up to two decimal places.';
    return '';
  }
  root.OBAssistantPracticeQuiz=Object.freeze({next,note});
})(window);
