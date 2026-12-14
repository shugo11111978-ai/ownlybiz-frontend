/* Scheduled entry presentation. The server retains admission and billing authority. */
(function(root){
  'use strict';
  var doc=root.document,entries={},timer=null;
  function clock(){return root.performance.now();}
  function timing(session){
    var at=Number(session&&session.booking_scheduled_at),now=Number(session&&session.session_server_now);
    return session&&session.booking_id&&session.status==='active'&&!Number(session.started_at)&&Number.isSafeInteger(at)&&at>0&&Number.isSafeInteger(now)&&now>0?{at:at,now:now}:null;
  }
  function clear(role){
    delete entries[role];
    if(doc)Array.from(doc.querySelectorAll('[data-scheduled-retry="'+role+'"]')).forEach(function(node){node.remove();});
    if(doc)Array.from(doc.querySelectorAll('[data-scheduled-entry="'+role+'"]')).forEach(function(node){var host=node.parentNode;if(host){host.removeAttribute('data-scheduled-waiting');var badge=host.querySelector('.video-live-badge');if(badge)badge.textContent='Connecting';}node.remove();});
    if(!Object.keys(entries).length&&timer){root.clearInterval(timer);timer=null;}
  }
  function entry(role,sid){
    var value=entries[role];
    if(value&&!value.current()){clear(role);return null;}
    return value&&(!sid||String(sid)===value.sid)?value:null;
  }
  function view(role,sid){
    var value=entry(role,sid);if(!value||value.pending)return null;
    var seconds=Math.max(0,Math.ceil((value.deadline-clock())/1000));
    var time=new Date(value.at*1000).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});
    return {sid:value.sid,channel:value.channel,role:role,seconds:seconds,label:seconds?'Session starts at '+time:'Checking your scheduled start',
      detail:seconds?(role==='client'?'Your expert will join you here. Keep this page open to connect automatically.':'We’ll connect you and your client at the scheduled time. Keep this page open.')+' No session time is being charged.':'Please keep this page open. No session time is being charged.'};
  }
  function render(role){
    var state=view(role);if(!state||!doc)return;
    var ids=role==='expert'?[state.channel==='chat'?'expert-chat-area':'expert-rtc-area']:[state.channel==='chat'?'screen-A4':state.channel==='voice'?'screen-B3':'screen-VID'];
    ids.forEach(function(id){
      var host=doc.getElementById(id);if(!host)return;host.setAttribute('data-scheduled-waiting','true');var badge=host.querySelector('.video-live-badge');if(badge)badge.textContent='Scheduled';
      var box=host.querySelector('[data-scheduled-entry]');
      if(!box){box=doc.createElement('div');box.setAttribute('data-scheduled-entry',role);box.setAttribute('role','status');box.setAttribute('aria-live','polite');box.appendChild(doc.createElement('strong'));box.appendChild(doc.createElement('span'));host.insertBefore(box,host.firstChild);}
      if(box.firstChild.textContent!==state.label)box.firstChild.textContent=state.label;if(box.lastChild.textContent!==state.detail)box.lastChild.textContent=state.detail;
    });
    if(root.OB_VOICE_PRESENTATION)root.OB_VOICE_PRESENTATION.render();
  }
  function tick(){
    Object.keys(entries).forEach(function(role){var value=entry(role);if(!value)return;render(role);
      if(!value.ending&&clock()>=value.deadline&&!value.refreshing&&(!value.lastRefresh||clock()-value.lastRefresh>=5000)){value.lastRefresh=clock();value.refreshing=true;Promise.resolve().then(value.refresh).finally(function(){if(entries[role]===value)value.refreshing=false;}).catch(function(){});}
    });
  }
  function update(session,role,current,refresh){
    var t=timing(session),existing=entries[role];
    // Partial realtime/provisional payloads cannot erase authenticated timing.
    if(!t&&existing&&session&&existing.sid===String(session.id||'')&&!Number(session.started_at)&&(!session.status||session.status==='active')&&!Object.prototype.hasOwnProperty.call(session,'booking_scheduled_at'))return true;
    if(!t||t.at<=t.now){var pending=entries[role];if(pending&&pending.sid===String(session&&session.id||'')&&pending.ending&&session.status==='active'&&!Number(session.started_at))return true;clear(role);if(doc&&role==='client'&&session&&session.channel==='video'&&Number(session.started_at)>0){var live=doc.querySelector('#screen-VID .video-live-badge');if(live)live.textContent='● LIVE';}return false;}
    var value=entries[role],sid=String(session.id||'');if(!sid)return false;
    if(doc)Array.from(doc.querySelectorAll('[data-scheduled-retry="'+role+'"]')).forEach(function(node){node.remove();});
    if(value&&value.sid!==sid)clear(role);
    entries[role]={sid:sid,ending:!!(value&&value.sid===sid&&value.ending),channel:session.channel,at:t.at,deadline:clock()+(t.at-t.now)*1000,current:current,refresh:refresh,refreshing:false};
    render(role);if(!timer&&!doc?.hidden)timer=root.setInterval(tick,1000);return true;
  }
  function hold(sid,role,current,refresh){
    sid=String(sid||'');var previous=entry(role,sid);if(previous)return;
    clear(role);entries[role]={sid:sid,pending:true,deadline:Infinity,current:current,refresh:refresh};
  }
  function problem(role,sid){
    var value=entry(role,sid);if(!value||!value.pending||!doc)return;
    var box=doc.querySelector('[data-scheduled-retry="'+role+'"]');
    if(!box){box=doc.createElement('div');box.setAttribute('data-scheduled-retry',role);box.setAttribute('role','status');var text=doc.createElement('span');text.textContent='Could not load your session. Check your connection. We’ll keep trying.';box.appendChild(text);var retry=doc.createElement('button');retry.type='button';retry.textContent='Retry';retry.onclick=function(){var active=entry(role,sid);if(active)Promise.resolve().then(active.refresh).catch(function(){});};box.appendChild(retry);doc.body.appendChild(box);}
  }
  function suspend(){if(timer)root.clearInterval(timer);timer=null;}
  if(doc){
    doc.addEventListener('visibilitychange',function(){if(doc.hidden)suspend();else{tick();if(Object.keys(entries).length&&!timer)timer=root.setInterval(tick,1000);}});
    root.addEventListener('pagehide',suspend);
    root.addEventListener('pageshow',function(){tick();if(Object.keys(entries).length&&!timer)timer=root.setInterval(tick,1000);});
  }
  root.OB_SCHEDULED_ENTRY=Object.freeze({update:update,hold:hold,problem:problem,view:view,blocked:function(role,sid){return !!entry(role,sid);},pause:function(role,sid,yes){var value=entry(role,sid);if(value)value.ending=!!yes;},clear:clear,timing:timing});
})(typeof window!=='undefined'?window:globalThis);
