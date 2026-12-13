(function(global){
'use strict';
const clone=x=>JSON.parse(JSON.stringify(x)), own=(o,k)=>Object.prototype.hasOwnProperty.call(o||{},k);
const operation=()=>global.crypto.randomUUID().replace(/-/g,'');
const text=x=>String(x==null?'':x).trim();
function detect(value){const s=text(value).toLowerCase();if(/\b(group|workshop|webinar|grop)\b/.test(s))return 'group';if(/\b(written|writen|writing|asynchronous|on.?demand)\b/.test(s))return 'written';return null;}
const action=(id,label,primary)=>({id,label,primary:!!primary});
function reply(d,message,rows=[],actions=[],done=false){return {draft:d,message,rows,actions,done};}
function timeInZone(date,time,zone){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date||'')||!/^\d{2}:\d{2}$/.test(time||''))return null;
  const wanted=date+' '+time,parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const stamp=at=>{const p=Object.fromEntries(parts.formatToParts(new Date(at)).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day+' '+p.hour+':'+p.minute;};
  const anchor=Date.parse(date+'T'+time+':00Z');if(!Number.isFinite(anchor))return null;
  const matches=[];for(let offset=-14*60;offset<=14*60;offset+=15){const at=anchor+offset*60000;if(stamp(at)===wanted)matches.push(at/1000);}
  // Reject DST gaps and repeated wall times instead of choosing a silent offset.
  return matches.length===1?matches[0]:null;
}
async function start(kind,ctx){
  const d={operation_id:operation(),kind,options:[],fields:{},pending:null};
  if(kind==='written'){
    const r=await ctx.call('GET','/api/on-demand/expert/settings');if(!ctx.isCurrent())return reply(d,'Account changed. Start again.');
    d.settings=r.settings||{};d.expected_revision=r.assistant_revision;d.existing=r.buckets||[];
    if(!d.settings.can_configure)return reply(d,'Written Reading needs enabled access and a ready email provider before offers can be saved.',[],[action('native','Open Written Reading')]);
    return reply(d,'We can add response-time options to your shared Written Reading service. What response time and USD price would you like? Existing options, service text, intake, placement and AI settings will stay as they are.');
  }
  const [r,a]=await Promise.all([ctx.call('GET','/api/group-sessions/me/status?workspace=practice'),ctx.call('GET','/api/experts/me/availability').catch(()=>null)]);
  if(a?.timezone){try{new Intl.DateTimeFormat('en-US',{timeZone:a.timezone}).format();d.fields.timezone=a.timezone;d.timezone_source='saved booking timezone';}catch{}}
  if(!ctx.isCurrent())return reply(d,'Account changed. Start again.');
  d.status=r;return groupReview(d);
}
function optionsFrom(s){
  const result=[];const rx=/(-?\d+(?:\.\d+)?)\s*(hours?|hrs?|days?|weeks?)\s*(?:for|at|to|[-–:,])?\s*\$?\s*(-?\d+(?:\.\d+)?)\s*(?:usd|dollars?)?/gi;let m;
  for(const part of s.split(/[,;\n]/)){
    rx.lastIndex=0;const before=result.length;
    while((m=rx.exec(part)))result.push({label:m[1]+' '+m[2],turnaround_hours:Number(m[1])*(/^d/i.test(m[2])?24:/^w/i.test(m[2])?168:1),price:Number(m[3])});
    if(result.length===before&&(m=part.match(/\$\s*(-?\d+(?:\.\d+)?)\s*(?:for|within|in|at)?\s*(-?\d+(?:\.\d+)?)\s*(hours?|hrs?|days?|weeks?)/i)))result.push({label:m[2]+' '+m[3],turnaround_hours:Number(m[2])*(/^d/i.test(m[3])?24:/^w/i.test(m[3])?168:1),price:Number(m[1])});
  }
  return result;
}
function acceptHints(d,h){
  if(d.kind==='written'){
    if(Array.isArray(h.options)&&h.options.length)d.options=h.options.slice(0,8).map(o=>({label:text(o.label),turnaround_hours:Number(o.turnaround_hours),price:Number(o.price)}));
    if(own(h,'price')||own(h,'turnaround_hours')){if(d.options.length>1){d.option_issue='Which response option should change? Include its response time and price. Your other options are kept.';return;}const o=d.options[0]||{};if(own(h,'price'))o.price=Number(h.price);if(own(h,'turnaround_hours'))o.turnaround_hours=Number(h.turnaround_hours);d.options=[o];}
    return;
  }
  for(const k of ['title','description','date','time','timezone','duration_minutes','capacity_limit','format','ticket_price','visibility','registration_mode','recording_enabled','payment_timing'])if(own(h,k)&&['string','number','boolean'].includes(typeof h[k]))d.fields[k]=h[k];
  if(own(h,'price'))d.fields.ticket_price=Number(h.price);
  if(own(h,'approval_required'))d.fields.registration_mode=h.approval_required?'approval':'open';
}

function relativeDate(spec,zone,time){
  const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date()).map(x=>[x.type,x.value]));
  const anchor=new Date(p.year+'-'+p.month+'-'+p.day+'T12:00:00Z'),day=anchor.getUTCDay();let add=0;
  if(spec==='tomorrow')add=1;else if(spec!=='today'){
    const next=/^next /.test(spec),name=spec.replace(/^(?:next|this) /,'');
    const target=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'].indexOf(name);if(target<0)return null;
    add=(target-day+7)%7;
    if(add===0&&(next||(time&&time<=p.hour+':'+p.minute)))add=7;
  }
  anchor.setUTCDate(anchor.getUTCDate()+add);return anchor.toISOString().slice(0,10);
}

function validDate(value){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value||''))return false;
  const at=new Date(value+'T12:00:00Z');return Number.isFinite(at.getTime())&&at.toISOString().slice(0,10)===value;
}
function namedDate(s){
  const names='January February March April May June July August September October November December'.split(' '),months=names.map(x=>x+'|'+x.slice(0,3)).join('|');
  let m=s.match(new RegExp('\\b('+months+')\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,)?\\s+(\\d{4})\\b','i')),day,year,month;
  if(m){month=m[1];day=m[2];year=m[3];}else{m=s.match(new RegExp('\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+('+months+')\\.?\\s+(\\d{4})\\b','i'));if(!m)return null;day=m[1];month=m[2];year=m[3];}
  return year+'-'+String(names.findIndex(x=>x.slice(0,3).toLowerCase()===month.slice(0,3).toLowerCase())+1).padStart(2,'0')+'-'+day.padStart(2,'0');
}

function parse(d,s,h){
  d.option_issue=null;acceptHints(d,h||{});let low=s.toLowerCase(),m,titleSupplied=false;
  if(d.kind==='written'){
    const found=optionsFrom(s);
    if(found.length){
      d.option_issue=null;
      if(/\b(add|another|also)\b/i.test(s))d.options=d.options.concat(found);
      else if(found.length===1&&d.options.length>1&&/\b(change|update|correct)\b/i.test(s)){
        const matches=d.options.map((o,i)=>o.turnaround_hours===found[0].turnaround_hours?i:-1).filter(i=>i>=0);
        if(matches.length===1)d.options[matches[0]]=found[0];else d.option_issue='Which existing response option should change? Send the complete response-time and price list you want to add so I can review it without dropping an option.';
      }else d.options=found;
    }
    if(!found.length&&d.options.length>1&&/\$|\b(price|hours?|days?)\b/i.test(s)){d.option_issue='Which response option should change? Include its response time and price, for example “change 24 hours to $30”. Your other options are kept.';return;}
    if(!found.length){let o=d.options[0]||{};if((m=s.match(/(?:\$\s*|price\s*(?:of|to|is|:|=)?\s*)(-?\d+(?:\.\d+)?)/i)))o.price=Number(m[1]);if((m=s.match(/(-?\d+(?:\.\d+)?)\s*(hours?|hrs?|days?)/i)))o.turnaround_hours=Number(m[1])*(/^d/i.test(m[2])?24:1);if(d.pending==='price'&&/^-?\d+(\.\d+)?$/.test(s))o.price=Number(s);if(d.pending==='turnaround_hours'&&/^-?\d+(\.\d+)?$/.test(s))o.turnaround_hours=Number(s);if(Object.keys(o).length)d.options=[o];}
    return;
  }
  const f=d.fields,fieldsBefore=JSON.stringify(f);
  if(own(h,'date')){delete d.relative_date;delete d.date_issue;}
  if(own(h,'time')){delete d.time_issue;d.ambiguous_time=false;}
  if((m=s.match(/(?:called|named|titled|title\s*(?:[:=]|to|is))\s*["“]([^"”]+)["”]/i))){f.title=m[1].trim();titleSupplied=true;s=s.replace(m[0],'');low=s.toLowerCase();}
  else if((m=s.match(/(?:called|named|titled|title\s*(?:[:=]|to|is))\s*(.+?)(?=,|;|\n|\s+(?:(?:next|this)\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|today|tomorrow|on\s+|at\s+\d|for\s+\d|\d{4}-\d{1,2}-\d{1,2})|$)/i))){f.title=m[1].trim();titleSupplied=true;s=s.replace(m[0],'');low=s.toLowerCase();}
  if((m=s.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/))){f.date=m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0');delete d.relative_date;delete d.date_issue;}
  else if(namedDate(s)){f.date=namedDate(s);delete d.relative_date;delete d.date_issue;}
  else if((m=low.match(/\b(today|tomorrow|(?:(?:next|this) )?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday))\b/)))d.relative_date=m[1];
  else if(/\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b/.test(s)){delete f.date;delete d.relative_date;d.date_issue='Please spell out the month and year, such as December 20, 2030, or use YYYY-MM-DD so I do not swap the day and month.';}
  if(d.relative_date)delete d.date_issue;
  if((m=s.match(/\b(\d{1,2}):(\d{2})\s*(am|pm)?\b/i))){let hr=Number(m[1]);d.time_issue=hr>23||Number(m[2])>59||!!(m[3]&&(hr<1||hr>12));if(m[3])hr=hr%12+(/^p/i.test(m[3])?12:0);f.time=String(hr).padStart(2,'0')+':'+m[2];}
  else if((m=s.match(/\b(\d{1,2})\s*(am|pm)\b/i))){d.time_issue=Number(m[1])<1||Number(m[1])>12;f.time=String(Number(m[1])%12+(/^p/i.test(m[2])?12:0)).padStart(2,'0')+':00';}
  else if(/\b(noon|midnight)\b/i.test(s)){f.time=/\bnoon\b/i.test(s)?'12:00':'00:00';d.time_issue=false;d.ambiguous_time=false;}
  if((m=s.match(/\b([A-Za-z_]+\/[A-Za-z_]+(?:\/[A-Za-z_]+)?)\b/)))f.timezone=m[1];if(/\butc\b/i.test(s))f.timezone='UTC';
  if(/\bat\s+(?:[1-9]|1[0-2])\b(?!\s*[:\d])/.test(low)&&!/(?:\d\s*(?:am|pm)|\d:\d)/i.test(s)){delete f.time;d.ambiguous_time=true;}else if(/\d\s*(?:am|pm)|\d:\d/i.test(s))d.ambiguous_time=false;
  if(d.relative_date&&f.timezone){try{f.date=relativeDate(d.relative_date,f.timezone,f.time);}catch{}}

  if((m=s.match(/(-?\d+(?:\.\d+)?)\s*(?:minutes?|mins?)\b/i)))f.duration_minutes=Number(m[1]);
  else if((m=s.match(/(?:for|duration\s*[:=]?)\s*(\d+(?:\.\d+)?)\s*hours?\b/i)))f.duration_minutes=Number(m[1])*60;
  if((m=s.match(/(-?\d+(?:\.\d+)?)\s*(?:people|attendees|participants|seats|guests)\b/i)))f.capacity_limit=Number(m[1]);
  else if((m=s.match(/(?:capacity|attendees)\s*[:=]?\s*(-?\d+(?:\.\d+)?)/i)))f.capacity_limit=Number(m[1]);
  if((m=s.match(/(?:\$\s*|(?:ticket\s+)?price\s*(?:of|to|is|:|=)?\s*)(-?\d+(?:\.\d+)?)/i)))f.ticket_price=Number(m[1]);if(/\bfree\b/.test(low))f.ticket_price=0;
  if(/\bworkshop\b/.test(low))f.format='workshop';if(/\binteractive\b/.test(low))f.format='interactive';
  if(/\b(private|unlisted)\b/.test(low))f.visibility='private';if(/\b(public|on my site|on the website)\b/.test(low))f.visibility='site';if(/invite.only/.test(low))f.visibility='invite_only';
  if(/\b(no approval|open registration|automatic admission)\b/.test(low))f.registration_mode='open';else if(/\bapproval\b/.test(low))f.registration_mode='approval';
  if(/\b(no recording|do not record|don.t record|without recording|recording off)\b/.test(low))f.recording_enabled=false;else if(/\b(record|recording on|enable recording)\b/.test(low))f.recording_enabled=true;
  if(/before approval/.test(low))f.payment_timing='before_approval';if(/after approval/.test(low))f.payment_timing='after_approval';
  if(d.pending&&!(h&&own(h,d.pending))){
    if(d.pending==='title'&&!titleSupplied&&JSON.stringify(f)===fieldsBefore&&s.trim().length>=2&&!/\d|\b(create|group|session|workshop|tomorrow|today|recording|private|open|approval|free)\b|[:=]/i.test(s)&&!(own(h,'title')))f.title=s;
    if(['duration_minutes','capacity_limit','ticket_price'].includes(d.pending)&&/^\d+(\.\d+)?$/.test(s))f[d.pending]=Number(s);
    if(d.pending==='timezone'&&/^[A-Za-z_]+(?:\/[A-Za-z_]+){0,2}$/.test(s))f.timezone=s;
    if(d.pending==='recording_enabled'&&/^(no|yes)$/i.test(s))f.recording_enabled=/yes/i.test(s);
    if(d.pending==='format'&&/^(workshop|interactive)$/i.test(s))f.format=low;
    if(d.pending==='registration_mode'&&/^(open|approval)$/i.test(s))f.registration_mode=low;
  }
}
function writtenReview(d){
  if(!d.settings?.can_configure)return reply(d,'Written Reading access and email readiness are required.',[],[action('native','Open Written Reading')]);
  if(d.existing.filter(o=>o.enabled).length>=8)return reply(d,'All eight written response options are in use. Manage your existing options before adding another.',[],[action('native','Open Written Reading')]);
  if(d.option_issue)return reply(d,d.option_issue);
  if(!d.options.length){d.pending='turnaround_hours';return reply(d,'Tell me the response time and USD price together, in either order. You can include several options, for example “24 hours for $25, 48 hours for $15”. I’ll keep the details you provide and ask only for anything missing, then show a review before saving.');}
  const invalid=d.options.find(o=>!Number.isFinite(o.turnaround_hours)||o.turnaround_hours<=0||o.turnaround_hours>8760);
  if(!d.options.length||invalid){d.pending='turnaround_hours';return reply(d,'How many hours or days should the response take? You can give several options, such as “24 hours for $25, 48 hours for $15”.');}
  if(d.options.some(o=>!Number.isFinite(o.price)||o.price<0.5||o.price>999999.99||Math.abs(o.price*100-Math.round(o.price*100))>1e-6)){d.pending='price';return reply(d,'What USD price should clients pay? Each option must be at least $0.50, with at most two decimals.');}
  if(d.options.length+d.existing.filter(o=>o.enabled).length>8)return reply(d,'Written Reading allows eight enabled response options. Manage existing options before adding these.',[],[action('native','Open Written Reading')]);
  d.pending=null;d.reviewed=true;
  const placement=Object.keys(d.settings.placement||{}).filter(k=>['home','services','book'].includes(k)&&d.settings.placement[k]).join(', ');
  return reply(d,'Review these additions to your shared Written Reading service. The button confirms that your readings stay within safe, appropriate, non-guaranteed guidance and enables the public service. All options share the existing service copy, intake and audience/placement. AI settings are unchanged.',[['Shared service',d.settings.public_label||'Written Reading'],['Audience / placement',placement||'Existing service placement'],['Delivery',d.settings.delivery_policy||'Private account delivery; email status notifications'],...d.options.map(o=>[o.label||o.turnaround_hours+' hours',o.turnaround_hours+' hours · $'+o.price.toFixed(2)+' USD']),['Existing options',String(d.existing.filter(o=>o.enabled).length)+' preserved']], [action('save-written','Agree and save options',true),action('native','Open Written Reading')]);
}
const questions={title:'What is the session title?',date:'What exact date should it run? Please use YYYY-MM-DD.',time:'What local start time should it use? For example, 18:30.',timezone:'Which timezone should that time use? Please give an IANA name such as America/New_York, Asia/Jerusalem, or UTC.',duration_minutes:'How many minutes should the session last (5–120)?',capacity_limit:'How many attendees can join, excluding you?',ticket_price:'What is the USD ticket price, or is the session free?',format:'Should this be a workshop or an interactive session?',visibility:'When published, should it appear on your site, be private/unlisted, or be invite-only?',registration_mode:'Should registration be open or require your approval?',recording_enabled:'Should recording be enabled? Say yes or no.',payment_timing:'For paid approval requests, should payment happen before approval or after approval?'};
const groupLabels={title:'title',date:'date (for example tomorrow or December 20, 2030)',time:'start time (with AM/PM or 24-hour time)',timezone:'timezone (for example Asia/Jerusalem)',duration_minutes:'duration (5–120 minutes)',capacity_limit:'attendee capacity, excluding you',ticket_price:'USD ticket price, or free',format:'workshop or interactive format',visibility:'visibility: on your site, private/unlisted, or invite-only',registration_mode:'open registration or your approval',recording_enabled:'recording on or off',payment_timing:'payment before or after approval'};
function groupProgress(d,message,validation=true){
  const f=d.fields,rows=[];
  for(const [key,label] of [['title','Title'],['date','Date'],['time','Start time'],['timezone','Timezone'],['duration_minutes','Minutes'],['capacity_limit','Attendees'],['ticket_price','USD ticket price'],['format','Format'],['visibility','Visibility'],['registration_mode','Admission'],['recording_enabled','Recording']])if(f[key]!==undefined&&f[key]!=='')rows.push([label,String(f[key])]);
  return {...reply(d,message,rows),quizNote:validation?message:''};
}
function groupReview(d){
  const f=d.fields;
  delete f.scheduled_start_at;
  const formats=d.status?.capabilities?.formats;
  if(Array.isArray(formats)){
    if(!formats.some(format=>['workshop','interactive'].includes(format)))return reply(d,'A group format is currently unavailable. Open Group Sessions to check your account.',[],[action('native','Open Group Sessions')],true);
    if(f.format&&!formats.includes(f.format)){delete f.format;d.pending='format';return groupProgress(d,'Choose one of the group formats available on your account.');}
  }
  if(d.date_issue){d.pending='date';return groupProgress(d,d.date_issue+' Your other details are kept.');}
  if(f.date&&!validDate(f.date)){d.pending='date';return groupProgress(d,'“'+f.date+'” is not a real calendar date. Please correct the date; months run from 01 to 12 and the day must exist in that month. Your other details are kept.');}
  if(d.ambiguous_time){d.pending='time';return groupProgress(d,'Do you mean AM or PM? Please give the time, such as 7 pm or 19:00. Your other details are kept.');}
  if(d.time_issue||f.time&&!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(f.time)){d.pending='time';return groupProgress(d,'That start time is not valid. Use 00:00–23:59, or a time such as 7:30 pm. Your other details are kept.');}
  if(f.timezone){try{new Intl.DateTimeFormat('en-US',{timeZone:f.timezone}).format();}catch{d.pending='timezone';return groupProgress(d,'I do not recognize the timezone “'+f.timezone+'”. '+questions.timezone);}}
  if(f.date&&f.timezone){
    if(f.date<relativeDate('today',f.timezone)){d.pending='date';return groupProgress(d,'“'+f.date+'” is in the past in '+f.timezone+'. Please give a future date. Your title and other event details are kept.');}
    if(f.time){f.scheduled_start_at=timeInZone(f.date,f.time,f.timezone);if(!f.scheduled_start_at){d.pending='time';return groupProgress(d,'That local time is nonexistent or ambiguous during a daylight-saving change in '+f.timezone+'. Choose another local time or timezone.');}if(f.scheduled_start_at<=Date.now()/1000){d.pending='time';return groupProgress(d,'That start time has already passed in '+f.timezone+'. Please give a future date or time. Your other details are kept.');}}
  }
  if(f.title!==undefined&&(typeof f.title!=='string'||f.title.length<2||f.title.length>160||/[\u0000-\u001f\u007f]/.test(f.title))){d.pending='title';return groupProgress(d,'Please give a title of 2–160 characters without line breaks.');}
  if(f.duration_minutes!==undefined&&(!Number.isInteger(Number(f.duration_minutes))||Number(f.duration_minutes)<5||Number(f.duration_minutes)>120)){delete f.duration_minutes;d.pending='duration_minutes';return groupProgress(d,questions.duration_minutes+' Your other details are kept.');}
  const max=Number(d.status?.entitlement?.capacity_limit||50);
  if(f.capacity_limit!==undefined&&(!Number.isInteger(Number(f.capacity_limit))||Number(f.capacity_limit)<1||Number(f.capacity_limit)>max)){delete f.capacity_limit;d.pending='capacity_limit';return groupProgress(d,'Choose 1–'+max+' attendees, excluding you. Your other details are kept.');}
  const p=Number(f.ticket_price);if(f.ticket_price!==undefined&&(!Number.isFinite(p)||p<0||(p>0&&p<.5)||p>999999.99||Math.abs(p*100-Math.round(p*100))>1e-6)){delete f.ticket_price;d.pending='ticket_price';return groupProgress(d,'Tickets can be free or $0.50–$999,999.99 USD, with at most two decimals. What price should I use?');}
  for(const [key,values] of [['format',['workshop','interactive']],['visibility',['site','private','invite_only']],['registration_mode',['open','approval']],['payment_timing',['before_approval','after_approval']]])if(f[key]!=null&&!values.includes(f[key])){delete f[key];return groupReview(d);}
  if(f.recording_enabled!==undefined&&typeof f.recording_enabled!=='boolean')delete f.recording_enabled;
  const missing=Object.keys(groupLabels).filter(k=>k!=='payment_timing'&&(f[k]===undefined||f[k]===''));
  if(f.registration_mode==='approval'&&p>0&&!f.payment_timing)missing.push('payment_timing');
  if(missing.length){d.pending=missing[0];d.pending_fields=missing;
    const prefix=Object.keys(f).filter(k=>k!=='timezone').length?'I’ve kept the details shown below. Please send the remaining details together, in any order: ':'Let’s prepare a private group-session draft. Send these details together, in any order: ';
    return groupProgress(d,prefix+missing.map(k=>groupLabels[k]).join('; ')+'. '+(f.timezone?'I’m using '+f.timezone+'. ':'')+'You can answer in one message or a few, and correct any detail before review. Saving a draft does not invite anyone or reserve credits.',false);}
  if(f.recording_enabled&&!d.status?.capabilities?.recording)return reply(d,'Recording is unavailable for this account. Say “no recording” to continue, or open Group Sessions to review availability.',[],[action('native','Open Group Sessions')]);
  d.pending=null;d.pending_fields=[];d.reviewed=true;const credits=(Number(f.capacity_limit)+1)*Number(f.duration_minutes);
  const rows=[['Title',f.title],['Schedule',f.date+' '+f.time+' · '+f.timezone],['Duration',f.duration_minutes+' minutes'],['Attendees',String(f.capacity_limit)+' + you'],['Format',f.format],['Ticket',p?'$'+p.toFixed(2)+' USD':'Free'],['Visibility after publication',f.visibility],['Admission',f.registration_mode],['Payment timing',f.payment_timing||'At registration'],['Recording',f.recording_enabled?'Enabled; participant consent required':'Off'],['Initial group credit reservation',credits+' credits including you; reserved only on publication'],['Invitations','None will be sent']];
  if(!d.saved_id)return reply(d,'Review your event. Save it as a private native draft first. Publication is a separate button and reserves the reviewed group credits.',rows,[action('save-group','Save private draft',true),action('native','Open Group Sessions')]);
  const ready=!!d.status?.entitlement?.enabled&&d.status?.usage?.managed===true&&d.status?.usage?.group_ready===true;const available=d.status?.usage?.group?.remaining_minutes;
  if(!ready||(Number.isFinite(available)&&available<credits))return reply(d,'Your private draft is saved. Group access or sufficient delivery credits are required before publication. Open Group Sessions to resolve readiness.',rows,[action('native','Open Group Sessions')]);
  return reply(d,'Your private draft is saved. Publish makes the session available with the reviewed visibility and reserves '+credits+' group credits. No invitations are sent. Actual attendance determines usage; extra time uses more available credits.',rows,[action('publish-group','Publish · reserve '+credits+' credits',true),action('native','Open Group Sessions')]);
}
async function turn(kind,draft,value,ctx){const d=clone(draft),s=text(value);if(d.done)return reply(d,'This setup is already saved. Open the native panel to manage it.',[],[action('native',kind==='group'?'Open Group Sessions':'Open Written Reading')],true);if(d.saved_id)return reply(d,'Your draft is already saved. Open Group Sessions to edit its saved details, or use the separate publication review.',[],[action('review-publish','Review publication'),action('native','Open Group Sessions')]);d.reviewed=false;parse(d,s,ctx.hints||{});return kind==='written'?writtenReview(d):groupReview(d);}
function payload(d){const f=d.fields;return {title:f.title,description:f.description||'',scheduled_start_at:f.scheduled_start_at,timezone:f.timezone,duration_minutes:Number(f.duration_minutes),capacity_limit:Number(f.capacity_limit),ticket_price:Number(f.ticket_price),currency:'usd',format:f.format,visibility:f.visibility,registration_mode:f.registration_mode,recording_enabled:f.recording_enabled,payment_timing:f.payment_timing||'after_approval'};}
async function apply(kind,draft,id,ctx){
  const d=clone(draft);if(id==='native'){ctx.navigate(kind==='group'?'group-sessions':'on-demand');return reply(d,'Opened '+(kind==='group'?'Group Sessions':'Written Reading')+'.');}
  if(!ctx.isCurrent())return reply(d,'Account changed. Start again.');
  if(d.done)return reply(d,'This setup is already complete.',[],[],true);
  if(id==='review-publish'&&d.saved_id){d.status=await ctx.call('GET','/api/group-sessions/me/status?workspace=practice');return groupReview(d);}
  const review=kind==='written'?writtenReview(d):groupReview(d);
  if(!review.actions.some(a=>a.id===id))return review;
  if(id==='save-written'){
    const result=await ctx.call('POST','/api/on-demand/expert/assistant-offers',{operation_id:d.operation_id,expected_revision:d.expected_revision,options:d.options,safety_ack:true});
    if(!ctx.isCurrent())return reply(d,'Account changed. Check Written Reading before starting another save.');d.done=true;return reply(d,'Your Written Reading options are saved. Existing offers and AI settings were preserved.',[],[action('native','Open Written Reading')],true);
  }
  if(id==='save-group'){
    const r=await ctx.call('POST','/api/group-sessions/assistant-drafts',{operation_id:d.operation_id,draft:payload(d)});if(!ctx.isCurrent())return reply(d,'Account changed. Check Group Sessions before creating another draft.');d.saved_id=r.draft.id;d.saved_payload=payload(d);d.status=await ctx.call('GET','/api/group-sessions/me/status?workspace=practice');return groupReview(d);
  }
  if(id==='publish-group'){
    const r=await ctx.call('POST','/api/group-sessions/drafts/'+encodeURIComponent(d.saved_id)+'/publish?workspace=practice',{reviewed_draft:d.saved_payload});if(!ctx.isCurrent())return reply(d,'Account changed. Check Group Sessions before publishing again.');d.done=true;d.room_id=r.room.id;const actual=r.room;return reply(d,'Your group session is published. No invitations were sent.',[['Published session',actual.title||d.fields.title],['Attendees',String(actual.capacity_limit)],['Duration',String(actual.duration_minutes)+' minutes'],['Ticket','$'+Number(actual.ticket_price).toFixed(2)+' USD'],['Initial reserved credits',String((Number(actual.capacity_limit)+1)*Number(actual.duration_minutes))],['Visibility',actual.visibility]],[action('native','Open Group Sessions')],true);
  }
  return review;
}
global.OBAssistantOfferSetup={detect,start,turn,apply};
})(window);
