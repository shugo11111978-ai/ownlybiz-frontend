/* Call presentation only: transport, billing and server session state remain authoritative. */
(function(root){
  'use strict';
  function createWakeOwner(env){
    var owners=new Map(), generation=0, sentinel=null, pending=null;
    function eligible(){
      var wanted=false;owners.forEach(function(owner){if(owner.check())wanted=true;});
      return wanted && !env.hidden();
    }
    function release(){
      generation++;pending=null;
      var old=sentinel;sentinel=null;env.status(false);
      if(old)Promise.resolve(old.release()).catch(function(){});
    }
    function sync(){
      if(!eligible()){release();return Promise.resolve(false);}
      if(sentinel&&!sentinel.released)return Promise.resolve(true);
      if(pending)return pending;
      if(!env.request){env.status(false);return Promise.resolve(false);}
      var version=generation;
      var task=Promise.resolve().then(function(){return env.request();}).then(function(lock){
        if(version!==generation||!eligible()){return Promise.resolve(lock.release()).then(function(){return false;});}
        sentinel=lock;env.status(true);
        lock.addEventListener('release',function(){if(sentinel===lock){sentinel=null;env.status(false);}});
        return true;
      }).catch(function(){if(version===generation&&pending===task)env.status(false);return false;}).finally(function(){if(pending===task)pending=null;});
      pending=task;return task;
    }
    return {set:function(key,check,identity){var previous=owners.get(key);if(previous&&previous.identity!==identity)release();owners.set(key,{check:check,identity:identity});return sync();},remove:function(key){owners.delete(key);return sync();},sync:sync,suspend:release,clear:function(){owners.clear();release();}};
  }
  root.OB_CREATE_CALL_WAKE_OWNER=createWakeOwner;
  if(!root.document)return;
  var doc=root.document;
  function byId(id){return doc.getElementById(id);}
  var wake=createWakeOwner({hidden:function(){return doc.hidden;},request:root.navigator.wakeLock?function(){return root.navigator.wakeLock.request('screen');}:null,status:function(active){
    root._obWakeLockActive=active;root._obWakeLockSupported=!!root.navigator.wakeLock;
    var note=byId('ob-wait-awake-status');if(note)note.textContent=active?'Keeping your screen awake while you wait.':'Keep this page visible while waiting. Your browser may allow the screen to sleep.';
  }});
  function createRequestSound(onChange){
    var context=null, muted=false, request=null, ringTimer=null, oscillators=[], generation=0, audioAttempted=false, audioPending=false, audioUnsupported=false;
    function stopTone(){if(ringTimer)root.clearTimeout(ringTimer);ringTimer=null;oscillators.forEach(function(osc){try{osc.stop();osc.disconnect();}catch(e){}});oscillators=[];}
    function audioReady(){return !!(!muted&&context&&context.state==='running');}
    function updateSound(){if(onChange)onChange();}
    function tone(){
      if(!request||Date.now()>=request.until||muted){stopTone();return;}
      if(!audioReady()){updateSound();return;}
      playNotes([660,880,660]);
      ringTimer=root.setTimeout(tone,4000);
    }
    function playNotes(frequencies){
      if(!audioReady())return;
      frequencies.forEach(function(freq,i){
        var osc=context.createOscillator(),gain=context.createGain(),start=context.currentTime+i*.17;
        osc.frequency.value=freq;osc.connect(gain);gain.connect(context.destination);
        gain.gain.setValueAtTime(.0001,start);gain.gain.exponentialRampToValueAtTime(.18,start+.02);gain.gain.exponentialRampToValueAtTime(.0001,start+.24);
        oscillators.push(osc);osc.onended=function(){osc.disconnect();gain.disconnect();oscillators=oscillators.filter(function(item){return item!==osc;});};osc.start(start);osc.stop(start+.26);
      });
    }
    function enableSound(){
      muted=false;audioAttempted=true;audioPending=true;audioUnsupported=false;var version=++generation;
      try{
        var Audio=root.AudioContext||root.webkitAudioContext;
        if(!Audio){audioPending=false;audioUnsupported=true;updateSound();return Promise.resolve(false);}
        // Both Go Online and explicit Unmute/Retry call here inside their trusted gesture.
        if(!context||context.state==='closed'){
          var created=context=new Audio();
          created.onstatechange=function(){
            if(context!==created)return;
            updateSound();
            if(!audioReady())stopTone();else if(request&&!ringTimer)tone();
          };
        }
        var resumed=context.state==='running'?Promise.resolve():context.resume();
        updateSound();
        return Promise.resolve(resumed).then(function(){
          if(version!==generation)return false;
          audioPending=false;updateSound();if(request&&!ringTimer)tone();return !!audioReady();
        }).catch(function(){if(version===generation){audioPending=false;updateSound();}return false;});
      }catch(e){if(version===generation){audioPending=false;updateSound();}return Promise.resolve(false);}
    }
    function armForOnline(){return muted?Promise.resolve(false):enableSound();}
    function setMuted(value){
      if(muted===value)return;
      muted=value;generation++;audioPending=false;
      if(muted)stopTone();
      updateSound();
    }
    function toggleSound(){if(!muted)setMuted(true);else enableSound();}
    function closeRequest(sid){if(sid&&request&&request.sid!==String(sid))return;request=null;stopTone();}
    function incoming(sid,seconds){
      if(!sid||!(seconds>0)||request&&request.sid===String(sid))return;
      stopTone();request={sid:String(sid),until:Date.now()+Math.min(seconds,90)*1000};tone();
    }
    function reset(){
      closeRequest();generation++;muted=false;audioAttempted=false;audioPending=false;audioUnsupported=false;
      if(context){context.close().catch(function(){});context=null;}updateSound();
    }
    return {incoming,closeRequest,reset,enableSound,toggleSound,setMuted,armForOnline,audioReady,
      notifyMessage:function(){playNotes([660]);},
      suspend:stopTone,resume:function(){if(request){stopTone();tone();}},
      state:function(){return {muted,requested:!!request,attempted:audioAttempted,pending:audioPending,unsupported:audioUnsupported};}};
  }
  var sound=createRequestSound(updateSound);
  function updateSound(){
    var state=sound.state(),muted=state.muted,audioPending=state.pending,audioUnsupported=state.unsupported;
    var ready=sound.audioReady(),retry=!muted&&!audioPending&&!audioUnsupported&&!ready&&(state.attempted||state.requested);
    var status=muted?'Call sound is muted.':ready?'Call sound is ready in this tab.':audioUnsupported?'Call sound is unavailable in this browser.':'Call sound is on. Interact with the dashboard to allow your browser to play it.';
    doc.querySelectorAll('[data-ob-call-sound]').forEach(function(button){
      if(button.getAttribute('data-ob-call-sound')==='retry'){button.hidden=!retry;return;}
      var label=muted?'Unmute call sound':'Mute call sound';
      if(button.hasAttribute('data-ob-sound-icon')){
        var labelNode=button.querySelector('[data-ob-sound-label]');if(labelNode)labelNode.textContent=label;
        button.setAttribute('data-ob-sound-state',muted?'muted':ready?'ready':audioUnsupported?'unsupported':audioPending?'pending':retry?'retry':'idle');
      }else button.textContent=label;
      button.setAttribute('aria-label',label);button.setAttribute('aria-pressed',String(muted));button.title=status;
    });
    var shortStatus=muted?'Muted':ready?'Ready in this tab':audioUnsupported?'Sound unsupported':'Sound on · interact to activate';
    doc.querySelectorAll('[data-ob-call-sound-status]').forEach(function(node){node.textContent=shortStatus;node.title=status;});
  }
  function bindSound(){
    var alerts=root.OB_EXPERT_CALL_ALERTS;
    if(alerts)alerts.attach(sound);
    doc.querySelectorAll('[data-ob-call-sound]').forEach(function(button){
      button.onclick=button.getAttribute('data-ob-call-sound')==='retry'?sound.armForOnline:alerts?alerts.toggleSound:sound.toggleSound;
    });
    updateSound();
  }
  var connectionSid='',connectionTimer=null,terminalSessions=new Set(),signals=new Map(),establishedSessions=new Map();
  function mediaRole(sid){
    if(root.obIsMiniSuiteRoute?.())return root.OB_MINI_CALL?.principal(sid)?'expert':'';
    if(!root.obCallExperienceMediaOwned)return '';
    if(root.obCallExperienceMediaOwned(sid,'expert')){var room=root._obExpertRealtime&&root._obExpertRealtime.roomsById[String(sid)];if(room&&room.session&&['voice','video'].includes(room.session.channel))return 'expert';}
    if(root.obCallExperienceMediaOwned(sid,'client')){var session=root._obClientSessionSnapshot;if(session&&['voice','video'].includes(session.channel))return 'client';}
    return '';
  }
  function markEstablished(sid){
    sid=String(sid||'');
    if(!sid||terminalSessions.has(sid)||!mediaRole(sid))return false;
    var owner=root.obIsMiniSuiteRoute?.()?root.OB_MINI_CALL.capture(sid):root.OB_CLIENT_CONTEXT?.capture('call-presentation-established',{sid:sid});
    if(!owner)return false;
    establishedSessions.set(sid,owner);
    if(establishedSessions.size>100)establishedSessions.delete(establishedSessions.keys().next().value);
    return true;
  }
  function isEstablished(sid){
    sid=String(sid||'');
    var owner=establishedSessions.get(sid);
    if(owner&&(owner.readerSuiteCurrent?owner.readerSuiteCurrent():!root.obIsMiniSuiteRoute?.()&&root.OB_CLIENT_CONTEXT?.isCurrent(owner)))return true;
    if(owner)establishedSessions.delete(sid);
    var role=mediaRole(sid),session=role==='expert'?(root.obIsMiniSuiteRoute?.()?root.OB_MINI_CALL.session(sid):root._obExpertRealtime.roomsById[sid].session):role==='client'?root._obClientSessionSnapshot:null;
    return !!(session&&String(session.id)===sid&&session.status==='active'&&Number(session.started_at)>0&&markEstablished(sid));
  }
  function presentationState(sid,state){
    if(!mediaRole(sid))return state==='background'?'checking':state;
    if(state==='background')return isEstablished(sid)?'checking':'waiting';
    if(state==='waiting'&&isEstablished(sid))return 'recovering';
    return state==='recovering'&&!isEstablished(sid)?'waiting':state;
  }
  function strongest(sid,warnings){
    if(warnings.get('media-billing')==='paused')return 'paused';
    return Array.from(warnings.values()).map(function(state){return presentationState(sid,state);}).sort(function(a,b){return ['waiting','checking','recovering','retry','unavailable'].indexOf(b)-['waiting','checking','recovering','retry','unavailable'].indexOf(a);})[0];
  }
  function connection(sid,state,source){
    if(!sid||(state!=='clear'&&terminalSessions.has(String(sid))))return;
    sid=String(sid);source=source||'server';
    var warnings=signals.get(sid)||new Map();
    if(state==='clear')warnings.delete(source);else warnings.set(source,state);
    if(warnings.size)signals.set(sid,warnings);else signals.delete(sid);
    // Keep background signals for rejoin checks, but only show actionable warnings.
    var visible=new Map(warnings);
    warnings.forEach(function(value,key){
      if(value==='background'||value==='checking')visible.delete(key);
    });
    var banner=byId('ob-call-connection-status');
    if(!visible.size){
      if(connectionSid!==sid)return;
      connectionSid='';root.clearTimeout(connectionTimer);connectionTimer=null;if(banner)banner.hidden=true;return;
    }
    state=strongest(sid,visible);
    if(!banner){banner=doc.createElement('div');banner.id='ob-call-connection-status';banner.setAttribute('role','status');banner.setAttribute('aria-live','polite');doc.body.appendChild(banner);}
    var changed=connectionSid!==String(sid)||banner.dataset.state!==state;
    connectionSid=String(sid);banner.dataset.state=state;banner.hidden=false;
    if(!changed)return;
    root.clearTimeout(connectionTimer);
    if(state==='paused'){
      banner.textContent='Reconnecting… Billing is paused until both sides reconnect. Keep this page open.';
      return;
    }
    banner.textContent=state==='unavailable'?'Chat connection could not be restored. Reopen this session from your live workspace to retry.':state==='retry'?(isEstablished(sid)?'Connection recovery paused. Use Reconnect to retry this session while it remains open.':'Could not connect. Use Reconnect to retry this session while it remains open.'):state==='waiting'?'Connecting this session. Keep this page open; billing has not started.':'Connection interrupted. Reconnecting to the same session — keep this page open. You do not need to book again while this session remains open.';
    if(state==='recovering')connectionTimer=root.setTimeout(function(){if(connectionSid===String(sid)&&banner.dataset.state==='recovering')banner.textContent='Connection recovery is taking longer. Keep this page open while we check this session. If it ends, this page will show that it has ended.';},20000);
  }
  function getConnectionState(sid){
    sid=String(sid||'');
    if(!sid||terminalSessions.has(sid))return '';
    var warnings=signals.get(sid);
    return warnings&&warnings.size?strongest(sid,warnings):'';
  }
  function managedControls(event){
    var rtc=root.OB_RTC,state=rtc&&rtc.getRecoveryState&&rtc.getRecoveryState(),detail=event&&event.detail||{};
    if(!state||!state.managed||!state.active||!state.sid||String(rtc.getSid&&rtc.getSid()||'')!==String(state.sid)
      ||(detail.sid&&String(detail.sid)!==String(state.sid))||(detail.role&&detail.role!==state.role)||(detail.channel&&detail.channel!==state.channel)
      ||(rtc.getRole&&rtc.getRole()!==state.role)||(rtc.getChannel&&rtc.getChannel()!==state.channel)
      ||(root.obIsMiniSuiteRoute?.()?state.role!=='expert'||!root.OB_MINI_CALL?.principal(state.sid):!root.obCallExperienceMediaOwned?.(state.sid,state.role)))return;
    var observedHealth=rtc.getMediaHealth&&rtc.getMediaHealth();
    if(observedHealth&&observedHealth.transport_connected===true&&observedHealth.inbound_progressing===true)markEstablished(state.sid);
    if(state.recovery==='failed')connection(state.sid,'retry','media');
    else if(state.recovery==='reconnecting'||state.recovery==='recovering')connection(state.sid,'recovering','media');
    else{var health=rtc.getMediaHealth&&rtc.getMediaHealth();if(health&&health.transport_connected===false&&!state.starting)connection(state.sid,'recovering','media');else if(!state.starting&&health&&(health.transport_recovered===true||health.voice_connected===true)&&health.transport_connected===true)connection(state.sid,'clear','media');}
  }
  function expertTransport(owner,reason,room,event){
    if(room&&root.OB_EXPERT_CALL_ALERTS){
      if(reason==='pending_added'||reason==='pending_updated')root.OB_EXPERT_CALL_ALERTS.incoming(owner,String(room.id));
      if(reason==='pending_removed')root.OB_EXPERT_CALL_ALERTS.closeNotice(String(room.id));
    }
    if(reason==='focus_changed'||reason==='focus_cleared'){
      var selected=String(owner.focusedRoomId||'');
      Array.from(signals.keys()).forEach(function(previousSid){if(previousSid!==selected)connection(previousSid,'clear','transport');});
    }
    var sid=String(room&&room.id||owner.focusedRoomId||'');room=room||owner.roomsById[sid];
    if(!sid||!room)return;
    if(room.terminal||room.status==='settling'){root.OB_CALL_EXPERIENCE.terminal(sid);return;}
    if(sid!==String(owner.focusedRoomId||'')||room.status!=='active'||String(room.session&&room.session.channel||'chat')!=='chat')return;
    if(reason==='socket_closed'||reason==='subscription_retry_scheduled')connection(sid,'recovering','transport');
    else if(reason==='subscription_retry_exhausted'||(reason==='transport_error'&&room.subscriptionError&&room.subscriptionError.retryable!==true))connection(sid,'unavailable','transport');
    else if((reason==='session_subscribed'||reason==='snapshot'||reason==='focus_changed')&&owner.subscribedRoomIds&&owner.subscribedRoomIds.has(sid))connection(sid,'clear','transport');
  }
  root.addEventListener('ob:rtc-controls',managedControls);
  root.OB_CALL_EXPERIENCE={markEstablished:markEstablished,isEstablished:isEstablished,presentationState:presentationState,getConnectionState:getConnectionState,wake:wake,createRequestSound:createRequestSound,enableSound:sound.enableSound,armForOnline:sound.armForOnline,audioReady:sound.audioReady,mount:bindSound,connection:connection,expertTransport:expertTransport,
    terminal:function(sid){if(!sid)return;sid=String(sid);root.OB_CALL_MUTE_INTENT.terminal(sid);establishedSessions.delete(sid);terminalSessions.add(sid);if(terminalSessions.size>100)terminalSessions.delete(terminalSessions.values().next().value);signals.delete(sid);connection(sid,'clear');this.closeRequest(sid);wake.sync();},
    incoming:function(sid,seconds){
      if(!sid||!(seconds>0)||terminalSessions.has(String(sid)))return;
      var overlay=byId('session-request-overlay');if(overlay&&overlay.parentNode!==doc.body)doc.body.appendChild(overlay);
      bindSound();
      sound.incoming(sid,seconds);
    },
    closeRequest:function(sid){sound.closeRequest(sid);if(sid)root.OB_EXPERT_CALL_ALERTS?.closeNotice(String(sid));},
    reset:function(){sound.reset();root.OB_EXPERT_CALL_ALERTS?.resetSoundPreference();wake.clear();signals.clear();establishedSessions.clear();if(connectionSid)connection(connectionSid,'clear');updateSound();}
  };
  doc.addEventListener('visibilitychange',function(){if(doc.hidden){wake.suspend();}else{wake.sync();updateSound();}});
  root.addEventListener('pagehide',function(){wake.suspend();sound.suspend();});
  root.addEventListener('pageshow',function(){wake.sync();sound.resume();});
  if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',bindSound);else bindSound();
})(typeof window!=='undefined'?window:globalThis);
