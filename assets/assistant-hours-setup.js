(function(root){
  'use strict';
  var names=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  var dayPattern='sundays?|sumdays?|sun|mondays?|mon|tuesdays?|tues|tue|wednesdays?|wed|thursdays?|thurs|thu|fridays?|fri|saturdays?|sat';
  var aliases={sun:0,sum:0,mon:1,tue:2,wed:3,thu:4,fri:5,sat:6};
  function clone(x){return JSON.parse(JSON.stringify(x));}
  function days(text){
    if(/\b(weekdays)\b/i.test(text)) return [1,2,3,4,5];
    if(/\b(weekends)\b/i.test(text)) return [0,6];
    if(/\b(every day|all days|daily)\b/i.test(text)) return [0,1,2,3,4,5,6];
    var found=[],m,re=new RegExp('\\b('+dayPattern+')\\b','gi');
    while((m=re.exec(text))) {var d=aliases[m[0].slice(0,3).toLowerCase()];if(found.indexOf(d)<0)found.push(d);}
    var range=new RegExp('\\b('+dayPattern+')\\s*(?:through|to|-)\\s*('+dayPattern+')\\b','i').exec(text);
    if(range){found=[];var a=aliases[range[1].slice(0,3).toLowerCase()],b=aliases[range[2].slice(0,3).toLowerCase()];for(var i=0;i<7;i++){found.push((a+i)%7);if((a+i)%7===b)break;}}
    return found;
  }
  function times(text){
    var out=[],m,re=/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/gi;
    while((m=re.exec(text))){var h=+m[1],n=+(m[2]||0);if(n>59||h>23||m[3]&&(h<1||h>12))return null;if(m[3])h=h%12+(m[3].toLowerCase()==='pm'?12:0);out.push(String(h).padStart(2,'0')+':'+String(n).padStart(2,'0'));}
    return out;
  }
  function canonical(rows){
    var sorted=rows.map(function(r){return {day_of_week:+r.day_of_week,start_time:r.start_time,end_time:r.end_time,is_active:+r.is_active};}).sort(function(a,b){return a.day_of_week-b.day_of_week||b.is_active-a.is_active||a.start_time.localeCompare(b.start_time);}),out=[];
    sorted.forEach(function(r){var p=out[out.length-1];if(p&&p.day_of_week===r.day_of_week&&p.is_active===r.is_active&&r.start_time<=p.end_time)p.end_time=p.end_time>r.end_time?p.end_time:r.end_time;else out.push(r);});
    return out;
  }
  function proposed(d){var rows=clone(d.original);d.operations.forEach(function(op){if(op.mode!=='add')rows=rows.filter(function(r){return op.days.indexOf(+r.day_of_week)<0;});if(op.mode!=='close')op.days.forEach(function(day){op.windows.forEach(function(w){rows.push({day_of_week:day,start_time:w[0],end_time:w[1],is_active:1});});});});return canonical(rows);}
  function step(d,message,actions){return {draft:d,message:message,actions:actions||[]};}
  function issue(d,message){return {...step(d,message),quizNote:message};}
  function review(d){
    var next=proposed(d),changed=[];d.operations.forEach(function(op){op.days.forEach(function(day){if(changed.indexOf(day)<0)changed.push(day);});});
    return {draft:d,message:'Review your recurring weekly booking hours in '+d.timezone+'. Other days and booking settings stay as saved. These hours do not turn on booking services or change existing appointments.',rows:changed.sort().map(function(day){var windows=next.filter(function(r){return r.day_of_week===day&&r.is_active;});return [names[day],windows.length?windows.map(function(r){return r.start_time+'–'+r.end_time;}).join(', '):'Closed'];}),actions:[{id:'save-hours',label:'Save weekly hours',primary:true},{id:'cancel',label:'Cancel'}]};
  }
  async function start(kind,ctx){
    var data=await ctx.call('GET','/experts/me/availability');
    if(!ctx.isCurrent())return {draft:{},message:'This setup is no longer active.',done:true};
    var d={original:data.availability||[],revision:data.revision,timezone:data.timezone,operations:[],pending:null};
    if(!d.timezone||!d.revision)return step(d,'Set and save your booking timezone in Settings first, then return here.',[{id:'open-settings',label:'Open availability settings'}]);
    return step(d,'Tell me the weekly days and start/end times together, in any order, using '+d.timezone+'. For example: Monday and Wednesday 09:00–12:00, Friday 14:00–17:00. You can include several days or shifts, and correct them before saving.');
  }
  async function turn(kind,input,text,ctx){
    var d=clone(input),t=String(text||'').trim();
    if(!d.timezone||!d.revision)return step(d,'Save your booking timezone in Settings first.',[{id:'open-settings',label:'Open availability settings'}]);
    if(/\b(cancel|never mind|nevermind)\b/i.test(t))return {draft:d,message:'Hours setup cancelled. Nothing was saved.',done:true};
    if(/\b(today|tomorrow|tonight|next|this|once|one.off|on the|january|february|march|april|may|june|july|august|september|october|november|december)\b|\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[\/]\d{1,2}|\d{1,2}(?:st|nd|rd|th)\b/i.test(t))return issue(d,'This setup changes recurring weekly hours. One-off dates are not supported here. Please specify “every Sunday”, for example. Nothing was saved.');
    if(/\b(?:timezone|time zone|UTC|GMT|EST|EDT|PST|PDT|CST|CET|BST)\b|[A-Za-z]+\/[A-Za-z_]+/i.test(t))return issue(d,'I use your saved booking timezone, '+d.timezone+'. To use a different timezone, save it in Settings first. Please give the hours in '+d.timezone+'.');
    if(/\b(except|unless|not)\b/i.test(t))return step(d,'Please list the days and hours you want to set directly. To close a whole day, say “close Monday”. Nothing was saved.');
    var chunks=t.split(new RegExp('(?:;|\\band\\b|,)\\s*(?=(?:also\\s+)?(?:'+dayPattern+')\\b)','i'));
    for(var join=0;join<chunks.length-1;join++){if(!/\d|\b(close|closed|unavailable|off|remove)\b/i.test(chunks[join])){chunks.splice(join,2,chunks[join]+' and '+chunks[join+1]);join--;}}
    for(var c=0;c<chunks.length;c++){
      var part=chunks[c],ds=days(part),ts=times(part),pending=d.pending;
      if(ts===null)return issue(d,'Please use valid times, such as 13:00–17:30. Nothing was saved.');
      // Repeating the pending weekday does not replace its already supplied start.
      // Explicit start corrections and different days begin a fresh interval.
      var sameDays=pending&&ds.length===pending.days.length&&ds.every(function(day){return pending.days.indexOf(day)>=0;});
      var newStart=/\b(start|starts|starting|begin|begins|beginning|from|replace|instead|add|also|extra|close|closed|unavailable|off|remove)\b/i.test(part);
      if(pending&&newStart&&!ds.length)ds=pending.days.slice();
      if(pending&&(newStart||ds.length&&pending.days.length&&!(sameDays&&pending.start&&ts.length===1)))pending=null;
      if(pending&&pending.times&&ds.length&&!ts.length)ts=pending.times.slice();
      ds=ds.length?ds:pending?pending.days:[];
      var mode=/\b(close|closed|unavailable|off|remove)\b/i.test(part)?'close':/\b(add|also|extra)\b/i.test(part)?'add':pending?pending.mode:'replace';
      if(!ds.length){if(ts.length)d.pending={days:[],mode:mode,times:ts};return step(d,ts.length?'I’ve kept '+ts.join('–')+' in '+d.timezone+'. Which weekly day or days should those hours apply to?':'Tell me the weekly days and start/end times together, in any order, for example “Monday and Wednesday 13:00–17:00”. You can include several days or shifts. Your saved timezone is '+d.timezone+'.');}
      if(mode==='close'&&ts.length)return issue(d,'Closing removes all weekly hours on the named days. To remove only one shift, give the complete hours you want to keep using “replace”. Nothing was saved.');
      if(mode==='close'){d.operations.push({days:ds,mode:mode,windows:[]});d.pending=null;continue;}
      if(pending&&pending.start&&ts.length===1)ts.unshift(pending.start);
      if(!ts.length||ts.length===1){d.pending={days:ds,mode:mode,start:ts[0]||null};return step(d,ts.length?'What time should availability end on '+ds.map(function(x){return names[x];}).join(' and ')+'? Start is '+ts[0]+' in '+d.timezone+'.':'What start and end times should I use in '+d.timezone+'?');}
      if(/(?:am|pm)\b/i.test(part)&&((part.match(/(?:am|pm)\b/gi)||[]).length!==times(part).length))return issue(d,'Please specify AM or PM for each time, or use 24-hour times such as 13:00–17:00.');
      if(ts.length%2)return issue(d,'Please give a start and end for each shift, such as 09:00–12:00 and 14:00–17:00.');
      var windows=[];for(var i=0;i<ts.length;i+=2){if(ts[i]>=ts[i+1])return issue(d,'Each shift must end after it starts on the same day. Please split overnight hours into separate days.');windows.push([ts[i],ts[i+1]]);}
      d.operations.push({days:ds,mode:mode,windows:windows});d.pending=null;
    }
    return review(d);
  }
  async function apply(kind,input,action,ctx){
    var d=clone(input);
    if(action==='cancel')return {draft:d,message:'Hours setup cancelled. Nothing was saved.',done:true};
    if(action==='open-settings'){ctx.navigate('settings','sblock-availability');return {draft:d,message:'Open Availability in Settings to save your booking timezone.',done:true};}
    if(action!=='save-hours'||!d.operations.length||d.pending||!d.revision)return step(d,'Complete the weekly hours before saving.');
    if(!ctx.isCurrent())return {draft:d,message:'This setup is no longer active.',done:true};
    var expected=proposed(d);
    try{await ctx.call('PUT','/experts/me/availability',{schedule:expected,expected_revision:d.revision});}
    catch(e){return {draft:d,message:'I could not confirm a save. Your schedule may have changed elsewhere. Reload the latest hours and review before trying again.',actions:[{id:'reload-hours',label:'Reload latest hours'}]};}
    try{
      var saved=await ctx.call('GET','/experts/me/availability');
      if(!ctx.isCurrent())return {draft:d,message:'The save was submitted; reopen availability to check the latest hours.',done:true};
      if(saved.timezone!==d.timezone||JSON.stringify(canonical(saved.availability||[]))!==JSON.stringify(expected))return {draft:d,message:'The save was accepted, but the latest hours differ from this review. Open Availability in Settings to check them.',done:true};
      return {draft:d,message:'Saved and verified your recurring weekly hours in '+d.timezone+'.',rows:review(d).rows,done:true};
    }catch(e){return {draft:d,message:'The save was accepted, but I could not verify the latest hours. Check Availability in Settings before retrying.',done:true};}
  }
  var wrappedApply=async function(kind,draft,action,ctx){if(action==='reload-hours')return start(kind,ctx);return apply(kind,draft,action,ctx);};
  root.OBAssistantHoursSetup={detect:function(text){return /\b(availability|available|working hours|booking hours|office hours|schedule|open|close|closed)\b/i.test(text)||days(String(text)).length&&/\d/.test(text)?'hours':null;},start:start,turn:turn,apply:wrappedApply};
})(window);
