(function(root){
  'use strict';
  function eligible(booking) {
    return !!booking.marketplace_expert_id && booking.credit_mode!=='session_package' &&
      ['confirmed','pending'].includes(booking.status) && !booking.session_id &&
      !booking.payment_authorization_id && Number(booking.scheduled_at)*1000>Date.now();
  }
  function open(booking, action, request, current, changed) {
    if(!eligible(booking)||!current()||!['cancel','move'].includes(action))return;
    const prior=document.activeElement, dialog=document.createElement('dialog'), form=document.createElement('form');
    const heading=document.createElement('h2'), detail=document.createElement('p'), status=document.createElement('p');
    const keep=document.createElement('button'), submit=document.createElement('button');
    heading.textContent=action==='move'?'Reschedule appointment':'Cancel appointment?';
    dialog.className='mpo-dialog';dialog.setAttribute('aria-label',heading.textContent);
    detail.textContent=action==='move'?'Choose the new date and time in '+(booking.scheduled_timezone||'the original booking timezone')+'. Your current appointment stays in place until the change is confirmed.':'Cancelling removes this appointment from the schedule.';
    form.append(heading,detail);let date,time;
    if(action==='move') {
      function input(label,type,value) {
        const wrap=document.createElement('label'), field=document.createElement('input');
        field.type=type;field.required=true;field.value=value||'';wrap.append(label,field);form.append(wrap);return field;
      }
      date=input('Appointment date','date',booking.scheduled_date);
      time=input('Appointment time','time',String(booking.scheduled_time||'').slice(0,5));
    }
    let retryKey='', lastBody='', busy=false;
    keep.type='button';keep.textContent='Keep current appointment';keep.onclick=()=>dialog.close();
    submit.type='submit';submit.textContent=action==='move'?'Save new time':'Cancel appointment';
    status.setAttribute('role','status');form.append(status,keep,submit);dialog.append(form);
    form.onsubmit=async function(event) {
      event.preventDefault();if(busy||!current()||!form.reportValidity())return;
      const body=action==='move'?{scheduled_date:date.value,scheduled_time:time.value,expected_scheduled_at:Number(booking.scheduled_at)}:{status:'cancelled'};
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
    dialog.addEventListener('close',()=>{dialog.remove();if(current()&&prior?.isConnected)prior.focus();},{once:true});
    document.body.append(dialog);dialog.showModal();keep.focus();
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
  root.OBReaderBookingActions=Object.freeze({eligible,open,cancellationMessage});
})(window);
