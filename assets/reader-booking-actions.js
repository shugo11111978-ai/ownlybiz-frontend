(function(root){
  'use strict';
  function eligible(booking) {
    return !!booking.marketplace_expert_id && booking.credit_mode!=='session_package' &&
      ['confirmed','pending'].includes(booking.status) && !booking.session_id &&
      !booking.payment_authorization_id && Number(booking.scheduled_at)*1000>Date.now();
  }
  function canChange(booking, action){
    if(!booking || !booking.id || !['pending','confirmed'].includes(booking.status))return false;
    if(action==='cancel')return booking.client_can_cancel===true;
    return action==='move' && booking.client_can_reschedule===true && !!booking.expert_slug &&
      (booking.credit_mode!=='session_package'||!!booking.session_package_purchase_id);
  }
  function localTime(seconds){
    return new Date(Number(seconds)*1000).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
  }
  function openClient(booking,action,base,context,current,changed){
    if(!canChange(booking,action)||!current()||context.role!=='client')return;
    async function request(path,body,key){
      const headers={Authorization:'Bearer '+context.token};
      const options={headers,signal:context.signal,cache:'no-store'};
      if(body){
        headers['Content-Type']='application/json';headers['Idempotency-Key']=key;
        options.method='PUT';options.body=JSON.stringify(body);
      }
      const response=await fetch(base+'/api'+path,options);
      const data=await response.json().catch(()=>null);
      if(!response.ok || !data || (body&&data.success!==true))throw Error(data?.error || 'Could not verify this change. Check your appointment before trying again.');
      return data;
    }
    open(booking,action,request,current,changed,context);
  }
  function open(booking, action, request, current, changed, client) {
    if(!(client?canChange(booking,action):eligible(booking))||!current()||!['cancel','move'].includes(action))return;
    const prior=document.activeElement, dialog=document.createElement('dialog'), form=document.createElement('form');
    const heading=document.createElement('h2'), detail=document.createElement('p'), status=document.createElement('p');
    const keep=document.createElement('button'), submit=document.createElement('button');
    heading.textContent=action==='move'?'Reschedule appointment':'Cancel appointment?';
    dialog.className=client?'ob-client-appointment-dialog':'mpo-dialog';dialog.setAttribute('aria-label',heading.textContent);
    detail.textContent=action==='move'?'Choose the new date and time in '+(booking.scheduled_timezone||'the original booking timezone')+'. Your current appointment stays in place until the change is confirmed.':'Cancelling removes this appointment from the schedule.';
    if(client){
      const when=localTime(booking.scheduled_at);
      detail.textContent=action==='move'?'Your appointment on '+when+' will be replaced when you save. The new time may need expert approval. Check the status before you join.':
        'You’re cancelling the appointment on '+when+'. '+(booking.credit_mode==='session_package'?'Your session credit will return to your package.':'You’ll need to book again if you change your mind.');
    }
    form.append(heading,detail);let date,time;
    const zone=document.createElement('p');
    let slotRequest=0;
    async function loadSlots(){
      const sequence=++slotRequest, value=date.value;
      submit.disabled=true;time.disabled=true;time.replaceChildren(new Option('Choose a time',''));
      status.textContent='';
      if(!value||!date.validity.valid||!current())return;
      const params=new URLSearchParams({date:value,channel:booking.channel||'chat'});
      if(booking.marketplace_expert_id)params.set('marketplace_expert_id',booking.marketplace_expert_id);
      if(booking.session_package_purchase_id)params.set('session_package_purchase_id',booking.session_package_purchase_id);
      status.textContent='Loading available times…';
      try{
        const data=await request('/bookings/slots/'+encodeURIComponent(booking.expert_slug)+'?'+params);
        if(sequence!==slotRequest||!current()||!dialog.open||value!==date.value)return;
        if(!Array.isArray(data.slot_details)||!Array.isArray(data.slots)||
          (data.slots.length&&data.date!==value))throw Error('Times could not be verified. Please select a date again.');
        zone.textContent='Choose a date in '+(data.timezone||'the expert’s time zone')+'. Available times are shown in your local time.';
        for(const slot of data.slot_details){
          if(!data.slots.includes(slot.time)||!(Number(slot.scheduled_at)*1000>Date.now())||Number(slot.scheduled_at)===Number(booking.scheduled_at))continue;
          time.add(new Option(localTime(slot.scheduled_at),slot.time));
        }
        time.disabled=time.options.length===1;
        status.textContent=time.disabled?'No other times available on this date. Choose another day.':'';
      }catch(error){
        if(sequence===slotRequest&&current()&&dialog.open)status.textContent=error.message||'Times could not load. Choose another date or try again.';
      }
    }
    if(action==='move') {
      function input(label,type,value) {
        const wrap=document.createElement('label'), field=document.createElement('input');
        field.type=type;field.required=true;field.value=value||'';wrap.append(label,field);form.append(wrap);return field;
      }
      date=input('Appointment date','date',booking.scheduled_date);
      if(client){
        const label=document.createElement('label');
        time=document.createElement('select');time.required=true;
        label.append('Available times',time);
        zone.textContent='Choose a date in '+(booking.scheduled_timezone||'the expert’s time zone')+'.';
        form.append(zone,label);
        date.onchange=loadSlots;
        date.oninput=()=>{++slotRequest;submit.disabled=true;time.disabled=true;time.value='';};
        time.onchange=()=>{submit.disabled=!time.value;};
      }else time=input('Appointment time','time',String(booking.scheduled_time||'').slice(0,5));
    }
    let retryKey='', lastBody='', busy=false;
    keep.type='button';keep.textContent='Keep current appointment';keep.onclick=()=>dialog.close();
    submit.dataset.action=action;submit.type='submit';submit.textContent=action==='move'?'Save new time':'Cancel appointment';
    status.setAttribute('role','status');form.append(status,keep,submit);dialog.append(form);
    form.onsubmit=async function(event) {
      event.preventDefault();if(busy||submit.disabled||!current()||!form.reportValidity())return;
      const body=action==='move'?{scheduled_date:date.value,scheduled_time:time.value,expected_scheduled_at:Number(booking.scheduled_at)}:{status:'cancelled'};
      body.expected_scheduled_at=Number(booking.scheduled_at);
      const serialized=JSON.stringify(body);
      if(lastBody!==serialized){lastBody=serialized;retryKey=crypto.randomUUID();}
      busy=true;keep.disabled=true;submit.disabled=true;if(date){date.disabled=true;time.disabled=true;}
      try {
        await request('/bookings/'+encodeURIComponent(booking.id)+(action==='move'?'/reschedule':'/status'),body,retryKey);
        if(current()){dialog.close();changed();}
      }catch(error){if(current())status.textContent=error.message||'The appointment change could not be confirmed.';}
      finally{busy=false;keep.disabled=false;submit.disabled=false;if(date){date.disabled=false;time.disabled=false;}}
    };
    dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
    const closed=new AbortController();
    dialog.addEventListener('close',()=>{closed.abort();dialog.remove();if(current()&&prior?.isConnected)prior.focus();},{once:true});
    document.body.append(dialog);dialog.showModal();keep.focus();
    if(client){
      client.signal?.addEventListener('abort',()=>dialog.close(),{once:true,signal:closed.signal});
      if(date)loadSlots();
    }
  }
  function cancellationMessage(booking){
    const reason={
      rtc_media_start_timeout:'Media did not connect in time.',
      booking_unconfirmed:'This appointment expired before it was confirmed.',
      booking_authorization_not_recorded:'The appointment expired without a recorded payment authorization.',
      booking_not_started:'The scheduled session did not start.'
    }[booking?.cancellation_reason];
    if(!reason)return '';
    if(booking.authorization_release_status==='released')return reason+' The card hold was released.';
    if(booking.authorization_release_status==='release_pending')return reason+' Release of the card hold is pending.';
    return reason;
  }
  function renderAppointment(data,base,context,current,changed){
    const controls=document.getElementById('ob-booking-changes');
    if(!controls)return;
    const booking=data?.booking, expert=data?.expert;
    function show(id,value){
      const target=document.getElementById('ob-booking-'+id);
      if(target.textContent!==value)target.textContent=value;
    }
    const name=booking?.marketplace_expert_name||expert?.name||'';
    const channel={chat:'Chat',voice:'Voice',video:'Video'}[booking?.channel]||'Private';
    const bounds=booking?.start_eligibility;
    const closed=bounds?.closes_at&&Number(bounds.server_now)>=Number(bounds.closes_at);
    const active=booking&&!closed&&bounds?.code!=='booking_schedule_invalid'&&['waiting','confirmed','pending'].includes(data.status);
    const confirmed=active&&booking.status==='confirmed';
    show('kind',booking?channel+' session'+(confirmed?' · Confirmed':''):'Scheduled session');
    show('title',name?'Appointment with '+name:'Your appointment');
    show('time',booking?root.clientBookingDateLabel(booking):'');
    show('expert-time',booking?root.expertBookingOriginalZoneLabel(booking):'');
    const move=active&&canChange(booking,'move'),cancel=active&&canChange(booking,'cancel');
    const signature=JSON.stringify([booking?.id,booking?.scheduled_at,booking?.status,move,cancel]);
    if(controls.dataset.signature===signature)return;
    controls.dataset.signature=signature;controls.replaceChildren();
    for(const [action,text] of [['move','Reschedule'],['cancel','Cancel appointment']]){
      if(!(action==='move'?move:cancel))continue;
      const button=document.createElement('button');button.type='button';button.textContent=text;
      button.onclick=()=>openClient(booking,action,base,context,current,changed);
      controls.append(button);
    }
    if(cancel&&!move&&data.authorization_ready){
      const explanation=document.createElement('p');
      explanation.textContent='You can still cancel before the session. To change the time after approving a card hold, cancel and book again.';
      controls.append(explanation);
    }
  }
  root.OBReaderBookingActions=Object.freeze({eligible,open,cancellationMessage,canChange,openClient,renderAppointment});
})(window);
