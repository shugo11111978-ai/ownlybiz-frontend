(function () {
  'use strict';
  var state = { workspace: '', drafts: new Map(), sequence: 0, dirty: false };
  function element(tag, text, className) {
    var node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (className) node.className = className;
    return node;
  }
  function clientName(value) { var parts=String(value||'Client').trim().split(/\s+/);return parts[0]+(parts.length>1?' '+Array.from(parts[parts.length-1])[0]+'.':''); }
  function date(value) { return value ? new Date(Number(value) * 1000).toLocaleString() : 'Not set'; }
  function mount(root, api, workspace) {
    if (state.workspace !== workspace) {
      state = { workspace: workspace, drafts: new Map(), sequence: 0, dirty: false };
    }
    var sequence = ++state.sequence;
    root.replaceChildren(element('p', 'Loading your written readings…', 'ob-mini-suite-empty'));
    var live = element('p', '', 'ob-mini-suite-meta');
    live.setAttribute('role', 'status'); live.setAttribute('aria-live', 'polite');
    function current() { return root.isConnected && state.workspace === workspace && state.sequence === sequence; }
    function button(label, action) {
      var node = element('button', label, 'ob-mini-suite-btn'); node.type = 'button'; node.addEventListener('click', action); return node;
    }
    api('/on-demand/reader/requests').then(function (data) {
      if (!current()) return;
      root.replaceChildren(element('h2', 'Written readings'), element('p', 'Your assigned requests, drafts and revisions. Deliver only after reviewing your answer.'), live);
      if (!data.requests.length) root.append(element('p', 'No written readings are assigned to you yet.', 'ob-mini-suite-empty'));
      data.requests.forEach(function (request) {
        var card = element('article', null, 'ob-mini-suite-card');
        card.append(element('h3', clientName(request.client_name) + ' · ' + request.service),
          element('p', 'Reader: ' + request.reader_name + ' · Due ' + date(request.due_at)),
          element('p', request.question), element('p', request.context));
        if (request.revision_requested_at) card.append(element('p', 'Revision requested: ' + request.revision_note));
        if (request.answer) { var delivered = element('details'); delivered.append(element('summary','Delivered answer'),element('p',request.answer)); card.append(delivered); }
        var editable = request.payment_status === 'paid' && (request.status !== 'delivered' || request.revision_requested_at);
        var label = element('label', 'Your answer');
        var answer = element('textarea', null, 'ob-mini-suite-textarea'); answer.rows = 12; answer.maxLength = 50000;
        answer.value = state.drafts.has(request.id) ? state.drafts.get(request.id) : request.draft || '';
        answer.disabled = !editable; label.append(answer); card.append(label);
        var status = element('p', '', 'ob-mini-suite-meta'); status.setAttribute('role','status'); card.append(status);
        answer.addEventListener('input',function(){state.drafts.set(request.id,answer.value);state.dirty=true;status.textContent='Unsaved changes';});
        var actions = element('div',null,'ob-mini-suite-actions'); card.append(actions);
        function perform(action, body) {
          var submittedText = answer.value;
          var buttons = actions.querySelectorAll('button'); buttons.forEach(function(b){b.disabled=true;});
          answer.disabled = true;
          status.textContent = action === 'ai-draft' ? 'Preparing a draft for your review…' : 'Saving…';
          return api('/on-demand/reader/requests/'+encodeURIComponent(request.id)+'/'+action,{method:'POST',body:Object.assign({expected_version:request.version},body)}).then(function(result){
            if(!current())return;
            if(result.request){
              request=result.request;
              // Accept/issue responses do not save the text that was already dirty.
              if(action==='draft'||action==='ai-draft'||action==='deliver'){answer.value=request.draft||'';state.drafts.delete(request.id);}
              else {answer.value=submittedText;}
              state.dirty=state.drafts.size>0;
            }
            status.textContent=action==='deliver'?'Delivered to your client.':action==='issue'?'Your note is saved for the owner.':action==='ai-draft'?'AI draft saved. Review and edit it before delivery.':'Saved.';
            if(action==='deliver')mount(root,api,workspace);
          }).catch(function(error){if(current())status.textContent=error.message+' Your unsaved text is still here.';}).finally(function(){if(current()){answer.disabled=!editable;buttons.forEach(function(b){b.disabled=false;});}});
        }
        if(editable){
          if(request.status==='awaiting_expert_review')actions.append(button('Start reading',function(){perform('accept',{});}));
          actions.append(button('Save draft',function(){perform('draft',{draft:answer.value});}),
            button('Writing assistance',function(){perform('ai-draft',{});}),
            button(request.revision_requested_at?'Deliver revision':'Deliver answer',function(){perform('deliver',{answer:answer.value});}));
        }
        var issueLabel=element('label','Note for the business owner');var issue=element('textarea',null,'ob-mini-suite-textarea');issue.rows=2;issue.maxLength=2000;issueLabel.append(issue);card.append(issueLabel);
        actions.append(button('Report a service issue',function(){perform('issue',{note:issue.value});}));
        root.append(card);
      });
    }).catch(function(error){if(current())root.replaceChildren(element('p',error.message,'ob-mini-suite-error'),button('Try again',function(){mount(root,api,workspace);}));});
  }
  window.addEventListener('beforeunload',function(event){if(state.dirty){event.preventDefault();event.returnValue='';}});
  var groupContext=null,groupRunning=false;
  function groupButton(label,work,status){var button=element('button',label,'ob-mini-suite-btn');button.type='button';button.addEventListener('click',function(){button.disabled=true;Promise.resolve().then(work).catch(function(error){status.textContent=error.message;}).finally(function(){button.disabled=false;});});return button;}
  function mountGroups(root,api,workspace){
    root.replaceChildren(element('p','Loading your group sessions…'));
    api('/group-sessions/reader/rooms').then(function(data){
      if(!root.isConnected)return;
      root.replaceChildren(element('h2','Group sessions'),element('p','Review the hosting agreement before accepting. Each host uses one place within the event capacity.'));
      if(!data.rooms.length)root.append(element('p','No group sessions are assigned to you yet.','ob-mini-suite-empty'));
      data.rooms.forEach(function(room){
        var card=element('article',null,'ob-mini-suite-card'),status=element('p');status.setAttribute('role','status');
        card.append(element('h3',room.title),element('p',date(room.scheduled_start_at)+' · '+room.role+' · '+room.status),
          element('p','Compensation basis: '+(room.allocation_bps/100)+'% of fulfilled ticket value, under your accepted commission terms.'),status);
        if(!room.accepted_at)card.append(groupButton('Accept hosting agreement',function(){return api('/group-sessions/reader/rooms/'+encodeURIComponent(room.id)+'/accept',{method:'POST',body:{}}).then(function(){mountGroups(root,api,workspace);});},status));
        else if(['scheduled','live'].indexOf(room.status)>=0)card.append(groupButton('Open assigned room',function(){return openGroup(root,api,room.id,workspace);},status));
        root.append(card);
      });
    }).catch(function(error){if(root.isConnected)root.replaceChildren(element('p',error.message,'ob-mini-suite-error'));});
  }
  async function openGroup(root,api,id,workspace){
    var data=await api('/group-sessions/reader/rooms/'+encodeURIComponent(id));if(!root.isConnected)return;
    var room=data.room;groupContext={api:api,room:room,workspace:workspace};window.__obGroupCurrentRoom=room;
    var status=element('p','Ready to join.');status.id='ob-group-media-status';status.setAttribute('role','status');
    root.replaceChildren(element('h2',room.title),element('p',room.description),status);
    if(room.recording&&room.recording.enabled){var notice=element('label',room.recording.notice),check=element('input');check.type='checkbox';check.id='ob-reader-recording-consent';notice.prepend(check);root.append(notice);}
    var video=element('video');video.id='ob-group-local-video';video.autoplay=true;video.playsInline=true;video.muted=true;video.style.maxWidth='100%';
    var remote=element('div',null,'ob-mini-suite-grid');remote.id='ob-group-remote-grid';var participants=element('div');participants.id='ob-group-participants';root.append(video,remote,participants);
    var controls=element('div',null,'ob-mini-suite-actions');root.append(controls);
    controls.append(groupButton('Join with microphone and camera',async function(){
      if(!window.ExpertSfuClient||!window.ExpertSfuClient.startReaderHost)throw new Error('Group media is loading. Please retry shortly.');
      groupRunning=true;
      try{await window.ExpertSfuClient.startReaderHost(id);status.textContent='Connected to your assigned group.';}catch(error){groupRunning=false;throw error;}
    },status));
    controls.append(groupButton('Microphone on/off',function(){return window.ExpertSfuClient.groupToggleAudio();},status),groupButton('Camera on/off',function(){return window.ExpertSfuClient.groupToggleVideo();},status));
    controls.append(groupButton('Leave room',async function(){if(window.ExpertSfuClient)await window.ExpertSfuClient.groupLeave();groupRunning=false;groupContext=null;window.__obGroupCurrentRoom=null;mountGroups(root,api,workspace);},status));
    if(room.role==='host')controls.append(groupButton('End event for everyone',async function(){if(!window.confirm('End this group event for everyone? All participants will leave the live event.'))return;await api('/group-sessions/reader/rooms/'+encodeURIComponent(id)+'/end',{method:'POST',body:{}});if(window.ExpertSfuClient)await window.ExpertSfuClient.groupLeave();groupRunning=false;groupContext=null;mountGroups(root,api,workspace);},status));
  }
  async function ensureGroupConsent(id){
    if(!groupContext||groupContext.room.id!==id)throw new Error('Open your assigned group room first.');
    var data=await groupContext.api('/group-sessions/reader/rooms/'+encodeURIComponent(id));
    if(!groupContext||groupContext.room.id!==id)return false;
    var recording=data.room.recording;if(!recording||!recording.enabled||recording.viewer_consented)return true;
    var checkbox=document.getElementById('ob-reader-recording-consent');
    if(!checkbox||!checkbox.checked)throw new Error('Read and accept the recording notice before joining.');
    await groupContext.api('/group-sessions/reader/rooms/'+encodeURIComponent(id)+'/consent',{method:'POST',body:{consent:true,notice_version:recording.notice_version}});return true;
  }
  function mountOwnerHosts(root,api,room){
    var status=element('p');status.setAttribute('role','status');root.append(element('h3','Reader hosting team'),status);
    Promise.all([api('/rooms/'+encodeURIComponent(room.id)+'/reader-hosts'),api('/reader-host-options')]).then(function(results){
      if(!root.isConnected)return;
      var existing=results[0].hosts||[];
      if(existing.length){existing.forEach(function(h){root.append(element('p',h.reader_name+' · '+h.role+' · '+h.allocation_bps/100+'% basis · '+(h.accepted_at?'Accepted':'Awaiting acceptance')));});return;}
      if(room.status!=='scheduled'||(room.registrations||[]).length){status.textContent='Reader hosts must be assigned before the first registration.';return;}
      var members=results[1].memberships||[];
      if(!members.length){status.textContent='Invite a reader and activate their membership before assigning a hosting team.';return;}
      root.append(element('p','Choose one host and optional cohosts. Allocation percentages share ticket value before each reader’s accepted commission. The team and terms are fixed before sales.'));
      var rows=[];
      members.forEach(function(member){var label=element('label',member.reader_name+' '),role=element('select');['Not assigned','Host','Cohost'].forEach(function(value){var option=element('option',value);option.value=value;role.append(option);});var allocation=element('input');allocation.type='number';allocation.min='0.01';allocation.max='100';allocation.step='0.01';allocation.setAttribute('aria-label',member.reader_name+' ticket value percentage');allocation.value='100';label.append(role,allocation);root.append(label);rows.push({member:member,role:role,allocation:allocation});});
      root.append(groupButton('Save hosting team',async function(){var hosts=rows.filter(function(r){return r.role.value!=='Not assigned';}).map(function(r){return {membership_id:r.member.id,role:r.role.value.toLowerCase(),allocation_bps:Math.round(Number(r.allocation.value)*100)};});await api('/rooms/'+encodeURIComponent(room.id)+'/reader-hosts',{method:'POST',body:{hosts:hosts}});root.replaceChildren();mountOwnerHosts(root,api,room);},status));
    }).catch(function(error){if(root.isConnected)status.textContent=error.message;});
  }
  window.OBReaderServices={mount:mount,mountGroups:mountGroups,mountOwnerHosts:mountOwnerHosts,ensureGroupConsent:ensureGroupConsent,groupActive:function(){return groupRunning;},hasUnsavedChanges:function(){return state.dirty;}};
})();
