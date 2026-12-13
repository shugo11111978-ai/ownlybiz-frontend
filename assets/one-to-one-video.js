/* Native private-call controls. Media and session authority remain in OB_RTC. */
(function(root,doc){
  'use strict';
  var rooms=[],expanded=null,scheduled=false;
  var icons={screen:'<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4m-3-10 3-3 3 3m-3-3v7"/>',stop:'<rect x="6" y="6" width="12" height="12" rx="2"/>',chat:'<path d="M21 11a8 8 0 0 1-8 8H5l-3 3V11a9 9 0 0 1 19 0Z"/><path d="M7 9h9M7 13h6"/>',more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',expand:'<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>',grid:'<rect x="3" y="4" width="8" height="16" rx="2"/><rect x="14" y="4" width="7" height="16" rx="2"/>',self:'<rect x="3" y="4" width="18" height="16" rx="2"/><rect x="13" y="12" width="6" height="6" rx="1"/>'};
  function el(tag,cls,text){var n=doc.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;}
  function svg(kind){return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">'+icons[kind]+'</svg>';}
  function button(action,label,icon){var b=el('button','ob-call-tool');b.type='button';b.dataset.obVideoAction=action;b.dataset.obVideoIcon=icon;b.innerHTML=svg(icon)+ '<span></span>';b.querySelector('span').textContent=label;b.setAttribute('aria-label',label);return b;}
  function label(button,text,icon){var span=button.querySelector('span');if(span)span.textContent=text;button.setAttribute('aria-label',text);if(icon&&button.dataset.obVideoIcon!==icon){var old=button.querySelector('svg');if(old)old.outerHTML=svg(icon);button.dataset.obVideoIcon=icon;}}
  function setText(node,text){if(node.textContent!==text)node.textContent=text;}
  function state(){var api=root.OB_RTC;return api&&api.getCallControlsState?api.getCallControlsState():{supported:false,active:!!(api&&api.isActive&&api.isActive()),sid:api&&api.getSid&&api.getSid(),role:api&&api.getRole&&api.getRole(),channel:api&&api.getChannel&&api.getChannel()};}
  function owned(room,s){return !!(s.active&&s.channel==='video'&&s.role===room.role&&s.sid);}
  function tell(room,message,error){setText(room.feedback,message||'');room.feedback.dataset.tone=error?'error':'info';}
  function pending(room,value){room.pending=value;sync();}
  function current(room,sid){var s=state();return owned(room,s)&&s.sid===sid;}
  function closeSettings(room,focus){room.settings.hidden=true;room.more.setAttribute('aria-expanded','false');if(focus)room.more.focus({preventScroll:true});}
  function expand(room,yes){
    if(expanded&&expanded!==room)expand(expanded,false);
    room.host.classList.toggle('ob-video-expanded',yes);room.expand.setAttribute('aria-pressed',String(yes));label(room.expand,yes?'Exit expanded view':'Expand room','expand');room.exit.hidden=!yes;
    if(yes){expanded=room;doc.documentElement.classList.add('ob-video-room-expanded');room.exit.focus({preventScroll:true});}
    else{if(expanded===room)expanded=null;doc.documentElement.classList.remove('ob-video-room-expanded');}
  }
  async function run(room,method,arg1,arg2){
    var s=state();if(!owned(room,s)||room.pending)return;
    var api=root.OB_RTC;if(!api||typeof api[method]!=='function'){tell(room,'This control is unavailable for this connection.',true);return;}
    pending(room,true);tell(room,'');
    try{await api[method](arg1,arg2);}
    catch(error){if(current(room,s.sid))tell(room,error&&error.name==='NotAllowedError'?'Sharing or device access was cancelled. Your call is still connected.':error.message||'Could not update the call. Try again.',true);}
    finally{pending(room,false);}
  }
  function options(select,rows,selected,kind){
    var fragment=doc.createDocumentFragment();(rows||[]).forEach(function(item,i){var option=el('option','',item.label||kind+' '+(i+1));option.value=item.deviceId;fragment.appendChild(option);});
    if(!fragment.childNodes.length){var empty=el('option','','No '+kind.toLowerCase()+' available');empty.value='';fragment.appendChild(empty);}
    select.replaceChildren(fragment);if(selected)select.value=selected;if(!select.value&&select.options.length)select.selectedIndex=0;
  }
  async function loadDevices(room){
    var s=state(),api=root.OB_RTC;if(!owned(room,s)||!api||!api.listCallDevices)return;
    room.devicesNote.textContent='Loading your devices…';var sequence=++room.deviceSequence;
    try{var devices=await api.listCallDevices();if(!current(room,s.sid)||sequence!==room.deviceSequence)return;
      options(room.microphone,devices.microphones,s.microphoneDeviceId,'Microphone');options(room.camera,devices.cameras,s.cameraDeviceId,'Camera');
      room.devicesNote.textContent=s.screenSharing?'Stop screen sharing before changing cameras.':'Device changes apply to this call. Your mute choices are kept.';
    }catch(error){if(current(room,s.sid)&&sequence===room.deviceSequence)room.devicesNote.textContent=error.message||'Could not list devices.';}
    sync();
  }
  async function openRoomChat(room,s){
    closeSettings(room,false);
    if(room.role==='expert' && root.obIsMiniSuiteRoute?.()){
      if(!root.OB_MINI_CALL?.session(s.sid))return;
      if(expanded===room)expand(room,false);
      if(doc.fullscreenElement===room.host){
        try{await doc.exitFullscreen();}catch(error){tell(room,'Leave fullscreen to open the conversation.',true);return;}
      }
      if(root.OB_MINI_CALL.session(s.sid))root.OB_READER_WORKSPACE?.focusChat(s.sid);
      return;
    }
    if(!root.OB_VIDEO_CHAT){tell(room,'Chat is not available yet.');return;}
    if(room.chat.getAttribute('aria-expanded')==='true')root.OB_VIDEO_CHAT.close(room.host);
    else root.OB_VIDEO_CHAT.open(room.host);
  }
  function mount(host,role){
    if(!host||host.dataset.obVideoMounted)return;host.dataset.obVideoMounted='true';
    var toolbar=host.querySelector(role==='expert'?'.ob-call-primary':'.video-controls');if(!toolbar)return;
    var room={host:host,role:role,toolbar:toolbar,pending:false,sid:'',deviceSequence:0};
    var shell=host.querySelector(role==='expert'?'.ob-call-shell':'.video-screen');room.shell=shell;
    room.stage=host.querySelector(role==='expert'?'#expert-rtc-video-box':'.video-remote');
    room.feedback=el('div','ob-call-feedback');room.feedback.setAttribute('role','status');room.feedback.setAttribute('aria-live','polite');
    room.share=button('share','Share screen','screen');room.chat=button('chat','Chat','chat');room.more=button('more','More','more');room.more.setAttribute('aria-expanded','false');room.chat.setAttribute('aria-expanded','false');
    var end=toolbar.querySelector('[data-ob-end-rtc-session],.end-vid');toolbar.insertBefore(room.share,end);toolbar.insertBefore(room.chat,end);toolbar.insertBefore(room.more,end);
    room.banner=el('div','ob-call-sharing');room.banner.hidden=true;room.banner.appendChild(el('span','','You’re sharing your screen · your microphone stays available'));
    var stop=button('stop-share','Stop sharing','stop');room.banner.appendChild(stop);shell.insertBefore(room.banner,room.stage||shell.firstChild);
    var controlsNote=el('div','ob-call-support-note');room.supportNote=controlsNote;shell.appendChild(controlsNote);shell.appendChild(room.feedback);
    // Legacy public-video spans are expert avatar placeholders; this caption labels the local camera.
    room.selfLabel=el('div','ob-call-self-label','You');room.stage.appendChild(room.selfLabel);
    room.peerLabel=el('div','ob-call-peer-label','');room.stage.appendChild(room.peerLabel);
    room.exit=button('exit-expand','Exit expanded view','expand');room.exit.classList.add('ob-call-exit');room.exit.hidden=true;shell.insertBefore(room.exit,shell.firstChild);
    room.settings=el('section','ob-call-settings');room.settings.hidden=true;room.settings.id='ob-call-settings-'+role;room.settings.setAttribute('aria-label','Video call settings');room.more.setAttribute('aria-controls',room.settings.id);
    var head=el('div','ob-call-panel-head');head.appendChild(el('h3','','Call settings'));var close=el('button','','Close');close.type='button';close.addEventListener('click',function(){closeSettings(room,true);});head.appendChild(close);room.settings.appendChild(head);
    var views=el('div','ob-call-view-options');room.layout=button('layout','Side-by-side view','grid');room.layout.setAttribute('aria-pressed','false');room.self=button('self','Hide self view','self');room.self.setAttribute('aria-pressed','false');room.expand=button('expand','Expand room','expand');room.expand.setAttribute('aria-pressed','false');room.fullscreen=button('fullscreen','Fullscreen','expand');[room.layout,room.self,room.expand,room.fullscreen].forEach(function(b){views.appendChild(b);});room.settings.appendChild(views);
    var devices=el('div','ob-call-devices');[['Microphone','audio'],['Camera','video']].forEach(function(pair){var l=el('label','',pair[0]),select=el('select');select.setAttribute('aria-label',pair[0]+' for this call');select.dataset.kind=pair[1];l.appendChild(select);devices.appendChild(l);room[pair[1]==='audio'?'microphone':'camera']=select;select.addEventListener('change',function(){run(room,'selectCallDevice',pair[1],select.value).then(function(){if(!room.settings.hidden)loadDevices(room);});});});room.settings.appendChild(devices);room.devicesNote=el('p','ob-call-devices-note','');room.settings.appendChild(room.devicesNote);host.appendChild(room.settings);
    var chatPanel=el('section','ob-call-chat-panel');chatPanel.hidden=true;chatPanel.dataset.obVideoChatPanel='';host.appendChild(chatPanel);
    host.addEventListener('click',function(event){var b=event.target.closest('[data-ob-video-action]');if(!b||!host.contains(b))return;var action=b.dataset.obVideoAction,s=state();if(action==='exit-expand'){expand(room,false);room.more.focus({preventScroll:true});return;}if(!owned(room,s))return;
      if(action==='share')run(room,s.screenSharing?'stopScreenShare':'startScreenShare');
      else if(action==='stop-share')run(room,'stopScreenShare');
      else if(action==='more'){if(root.OB_VIDEO_CHAT)root.OB_VIDEO_CHAT.close(host);room.settings.hidden=!room.settings.hidden;room.more.setAttribute('aria-expanded',String(!room.settings.hidden));if(!room.settings.hidden){loadDevices(room);close.focus({preventScroll:true});}}
      else if(action==='layout'){var grid=!host.classList.contains('ob-video-grid');host.classList.toggle('ob-video-grid',grid);room.layout.setAttribute('aria-pressed',String(grid));label(room.layout,grid?'Picture-in-picture view':'Side-by-side view','grid');}
      else if(action==='self'){var hidden=!host.classList.contains('ob-video-hide-self');host.classList.toggle('ob-video-hide-self',hidden);room.self.setAttribute('aria-pressed',String(hidden));label(room.self,hidden?'Show self view':'Hide self view','self');}
      else if(action==='expand')expand(room,expanded!==room);
      else if(action==='fullscreen'){if(doc.fullscreenElement===host){doc.exitFullscreen().catch(function(){tell(room,'Could not leave fullscreen.',true);});}else if(host.requestFullscreen){host.requestFullscreen().catch(function(){tell(room,'Fullscreen is unavailable. Use Expand room instead.',true);});}else tell(room,'Fullscreen is unavailable. Use Expand room instead.');}
      else if(action==='chat')openRoomChat(room,s);
    });
    rooms.push(room);
  }
  function fitPanels(room){
    var rect=room.host.getBoundingClientRect(),bar=room.toolbar.getBoundingClientRect();if(!rect.height||!bar.height)return;
    var bottom=Math.max(70,rect.bottom-bar.top+10);[room.settings,room.host.querySelector('[data-ob-video-chat-panel]')].forEach(function(panel){if(!panel)return;panel.style.bottom=bottom+'px';panel.style.maxHeight=Math.max(100,rect.height-bottom-45)+'px';});
  }
  function sync(){
    scheduled=false;var s=state();
    rooms.forEach(function(room){var active=owned(room,s);room.host.classList.toggle('ob-video-active',active);if(room.sid!==(active?s.sid:'')){
      room.sid=active?s.sid:'';room.deviceSequence++;room.pending=false;closeSettings(room,false);tell(room,'');room.host.classList.remove('ob-video-grid','ob-video-hide-self');room.self.setAttribute('aria-pressed','false');room.layout.setAttribute('aria-pressed','false');label(room.self,'Hide self view','self');label(room.layout,'Side-by-side view','grid');if(expanded===room)expand(room,false);if(doc.fullscreenElement===room.host&&doc.exitFullscreen)doc.exitFullscreen().catch(function(){});
    }
      var busy=room.pending||s.busy;room.share.disabled=!active||!s.ready||!s.supported||busy||(!s.screenSharing&&!s.canShareScreen);room.share.setAttribute('aria-pressed',String(!!s.screenSharing&&active));label(room.share,active&&s.screenSharing?'Stop sharing':'Share screen',active&&s.screenSharing?'stop':'screen');
      room.toolbar.querySelectorAll('[onclick*="toggleCamera"]').forEach(function(b){b.disabled=!!(active&&(busy||s.screenSharing));b.title=active&&s.screenSharing?'Stop sharing to change your camera':b.getAttribute('aria-label')||'Camera';});
      room.toolbar.querySelectorAll('[onclick*="toggleMute"]').forEach(function(b){b.disabled=!!(active&&busy);});
      if(active&&s.error)tell(room,s.error,true);
      room.chat.disabled=!active;room.more.disabled=!active;room.banner.hidden=!(active&&s.screenSharing);room.host.classList.toggle('ob-video-sharing',active&&!!s.screenSharing);
      setText(room.selfLabel,s.cameraEnabled===false?'You · camera off':'You');
      const snapshot=root._obClientSessionSnapshot;
      const peer=active&&room.role==='client'&&String(snapshot?.id||'')===String(s.sid)?(root.obClientSessionExpertName?.(snapshot)||snapshot.marketplace_expert_name||snapshot.expert_name):'';
      setText(room.peerLabel,peer||'');room.peerLabel.hidden=!peer;
      room.microphone.disabled=!active||!s.canSelectDevices||busy;room.camera.disabled=!active||!s.canSelectDevices||busy||s.screenSharing;
      room.fullscreen.disabled=!room.host.requestFullscreen&&!doc.fullscreenElement;
      setText(room.supportNote,!active?'':!s.supported?'Screen sharing and device selection are unavailable for this connection.':!s.canShareScreen&&!s.screenSharing?'You can view shared screens here. To share yours, use a supported desktop browser.':'Share a tab, window, or screen. Sharing replaces your camera until you stop.');
      if(active)fitPanels(room);
      room.toolbar.querySelectorAll('.vid-ctrl').forEach(function(b){var kind=b.dataset.obControl;var short=kind==='mute'?(b.getAttribute('aria-pressed')==='true'?'Unmute':'Mute'):kind==='camera'?(b.getAttribute('aria-pressed')==='true'?'Camera on':'Camera off'):'End call';if(b.dataset.obCallLabel!==short)b.dataset.obCallLabel=short;});
    });
  }
  function schedule(){if(scheduled)return;scheduled=true;root.requestAnimationFrame(sync);}
  function init(){mount(doc.getElementById('expert-rtc-area'),'expert');mount(doc.getElementById('screen-VID'),'client');sync();root.addEventListener('ob:rtc-controls',schedule);doc.addEventListener('fullscreenchange',function(){rooms.forEach(function(room){label(room.fullscreen,doc.fullscreenElement===room.host?'Exit fullscreen':'Fullscreen','expand');});});doc.addEventListener('keydown',function(event){if(event.defaultPrevented)return;if(event.key==='Tab'&&expanded){var focusable=Array.from(expanded.host.querySelectorAll('button:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href]')).filter(function(n){return n.getClientRects().length&&!n.closest('[hidden]');});if(focusable.length){var first=focusable[0],last=focusable[focusable.length-1];if(event.shiftKey&&doc.activeElement===first){last.focus();event.preventDefault();}else if(!event.shiftKey&&doc.activeElement===last){first.focus();event.preventDefault();}}}if(event.key!=='Escape')return;var room=rooms.find(function(r){return !r.settings.hidden;});if(room){closeSettings(room,true);event.preventDefault();}else if(expanded){var active=expanded;expand(active,false);active.more.focus({preventScroll:true});event.preventDefault();}});if(root.navigator.mediaDevices&&root.navigator.mediaDevices.addEventListener)root.navigator.mediaDevices.addEventListener('devicechange',function(){rooms.forEach(function(room){if(!room.settings.hidden)loadDevices(room);});});root.setInterval(sync,1000);}
  if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',init,{once:true});else init();
  root.OB_VIDEO_ROOM={sync:sync};
})(window,document);
