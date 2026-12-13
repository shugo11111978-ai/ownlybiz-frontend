(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.OB_SESSION_PACKAGE_PRESENTATION=factory();
})(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  function clock(seconds){seconds=Math.max(0,Math.ceil(seconds));return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');}
  function seconds(value){var n=Number(value);return Number.isFinite(n)&&n>0?(n>1e12?n/1000:n):null;}
  function build(session,now){
    session=session||{};
    if(session.credit_mode!=='session_package')return null;
    var minutes=Number(session.session_package_duration_minutes),started=seconds(session.started_at),deadline=seconds(session.session_package_deadline);
    var valid=Number.isInteger(minutes)&&minutes>=15&&minutes<=120&&minutes%15===0&&!!session.session_package_purchase_id&&!!session.session_package_unit_id;
    var terminal=['ended','cancelled','failed','expired','declined','settling'].includes(String(session.status||''));
    // Never turn missing package terms into a per-minute session or start a local clock.
    if(!valid)return {verified:false,time:'—',label:'Verifying package terms',note:'Package appointment · no additional payment',terminal:terminal};
    if(!started)return {verified:true,minutes:minutes,time:clock(minutes*60),label:terminal?'Appointment closed':'Waiting to start',note:'One package session · '+minutes+' minutes · no automatic overtime',terminal:terminal};
    if(!deadline||Math.abs(deadline-(started+minutes*60))>1)return {verified:false,time:'—',label:'Verifying session deadline',note:'Package appointment · no additional payment',terminal:terminal};
    var remaining=Math.max(0,deadline-(now==null?Date.now()/1000:now));
    return {verified:true,minutes:minutes,deadline:deadline,remaining:remaining,time:clock(remaining),label:terminal?'Package appointment closed':remaining>0?'Remaining · '+clock(remaining):'Time complete · closing appointment',note:'One package session · no additional payment · no automatic overtime',terminal:terminal};
  }
  return {build:build,clock:clock};
});
