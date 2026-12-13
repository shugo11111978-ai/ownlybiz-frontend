'use strict';
// Run the canonical booking owner against a small DOM/network fixture. No hosted writes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const html = fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const start = html.indexOf("var _bookingsFilter = 'upcoming';");
const end = html.indexOf('// ══════════ CLIENT BOOKING JOIN',start);
assert(start > 0 && end > start);
const source = html.slice(start,end);
const NOW = Date.parse('2026-10-01T12:28:00Z');
function element(value = '') {
  return {value,innerHTML:'',textContent:'',hidden:false,disabled:false,dataset:{},style:{},attributes:{},
    classList:{contains:()=>false,toggle(){}},setAttribute(name,value){this.attributes[name]=value;},
    querySelectorAll:()=>[],contains:()=>true,focus(){this.focused=true;},scrollIntoView(){this.scrolled=true;}};
}
function fixture() {
  let token = 'expert-a', lifecycle;
  const elements = Object.fromEntries(['list','empty','empty-title','empty-copy','summary','feedback','refresh','search','channel','date','sort'].map(key=>['bookings-'+key,element()]));
  elements['bookings-channel'].value='all'; elements['bookings-date'].value='all'; elements['bookings-sort'].value='next';
  const filters = ['upcoming','pending','confirmed','past','all'].map(f=>{const e=element();e.dataset.f=f;return e;});
  const counts = filters.map(button=>{const e=element();e.dataset.bookingCount=button.dataset.f;return e;});
  const calls=[], registrations={};
  const context = {console,Intl,Date:class extends Date {static now(){return NOW;}},Number,String,Object,Array,Promise,Math,encodeURIComponent,
    location:{pathname:'/dash/trainer/bookings',search:''},URLSearchParams,
    obAuthStorageIsSessionOnly:()=>false,obDashboardWorkspaceQuery:()=>'workspace=practice',obDashboardWorkspaceMatches:()=>true,
    setTimeout:()=>1,clearTimeout(){},sessionStorage:{getItem:()=>token},localStorage:{getItem:()=>null},
    document:{hidden:false,activeElement:null,addEventListener(){},getElementById:id=>elements[id]||null,
      querySelectorAll:selector=>selector==='.bk-filter'?filters:selector==='[data-booking-count]'?counts:[]},
    OWNLYBIZ_API_URL:'https://staging.example.test',
    fetch:(url,options)=>new Promise((resolve,reject)=>calls.push({url,options,resolve,reject})),
    OB_CLIENT_CONTEXT:{capture:()=>({token}),isCurrent:captured=>captured.token===token,register:(name,owner)=>registrations[name]=owner}};
  context.window=context; vm.createContext(context); vm.runInContext(source,context);
  return {context,elements,filters,counts,calls,registrations,setToken:value=>{token=value;},resolve:(i,data,ok=true)=>calls[i].resolve({ok,json:async()=>data}),
    card(id){return elements['expert-booking-'+id]||(elements['expert-booking-'+id]=element());}};
}
function booking(id,offset,status='confirmed',extra={}) {
  const at=NOW+offset;
  return {id,client_name:id+' Client',client_email:id+'@example.test',status,channel:'video',duration_min:15,
    scheduled_at:at/1000,scheduled_timezone:'UTC',credit_mode:'session_package',created_at:at/1000,
    start_eligibility:{available:status==='confirmed'&&offset<=600000&&offset>-900000,code:null,opens_at:(at-600000)/1000,closes_at:(at+900000)/1000,server_now:NOW/1000,scheduled_at:at/1000,scope:'timing_and_status'},...extra};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
(async()=>{
  const h=fixture(), c=h.context, e=h.elements;
  const old=booking('old',-150*86400000), near=booking('near',120000), later=booking('later',3600000,'pending');
  const completed=booking('ended',-300000,'started',{session_status:'ended'});
  const active=booking('active',-300000,'started',{session_status:'active',session_id:'session-active'});
  c._expertBookings=[old,later,near,completed,active]; c.renderBookings(c._expertBookings);
  assert.doesNotMatch(e['bookings-list'].innerHTML,/expert-booking-old|expert-booking-ended/,'stale unresolved and completed appointments leave Upcoming');
  assert.match(e['bookings-list'].innerHTML,/expert-booking-near/);
  assert.match(e['bookings-list'].innerHTML,/Open session/,'active session has a way back');
  assert(e['bookings-list'].innerHTML.indexOf('expert-booking-near')<e['bookings-list'].innerHTML.indexOf('expert-booking-later'),'nearest appointment first');
  assert.equal(h.counts.find(n=>n.dataset.bookingCount==='pending').textContent,'1');
  assert.equal(h.counts.find(n=>n.dataset.bookingCount==='past').textContent,'2');
  c.filterBookings(null,'past'); assert.match(e['bookings-list'].innerHTML,/Past appointment/);assert.doesNotMatch(e['bookings-list'].innerHTML,/expert-booking-near/);
  c.resetBookingFilters(); e['bookings-search'].value='NEAR@';c.renderBookings(c._expertBookings);
  assert.match(e['bookings-list'].innerHTML,/expert-booking-near/);assert.doesNotMatch(e['bookings-list'].innerHTML,/expert-booking-later/);
  e['bookings-channel'].value='chat';c.renderBookings(c._expertBookings);assert.equal(e['bookings-empty'].style.display,'block');
  c.resetBookingFilters();e['bookings-sort'].value='latest';c.renderBookings([near,later]);
  assert(e['bookings-list'].innerHTML.indexOf('expert-booking-later')<e['bookings-list'].innerHTML.indexOf('expert-booking-near'));
  c.resetBookingFilters();e['bookings-date'].value='today';c.renderBookings([near,booking('tomorrow',86400000)]);
  assert.doesNotMatch(e['bookings-list'].innerHTML,/expert-booking-tomorrow/);
  c.resetBookingFilters();c.renderBookings([booking('unsafe',120000,'pending',{client_name:'<img onerror="oops">',notes:'<script>bad()</script>'})]);
  assert.doesNotMatch(e['bookings-list'].innerHTML,/<img|<script>/);assert.match(e['bookings-list'].innerHTML,/&lt;script&gt;/);

  const future=booking('timezone',10920000); // 15:30 UTC / 18:30 Jerusalem, not the local dashboard's 15:30.
  assert.equal(c.expertBookingReadiness(future,NOW).available,false);
  assert.match(c.expertBookingReadiness(future,NOW).copy,/Start becomes available/);
  assert.equal(c.expertBookingReadiness(near,NOW).available,true);
  assert.equal(c.expertBookingReadiness({...near,start_eligibility:undefined},NOW).available,false,'missing server timing never enables Start');
  assert.equal(c.expertBookingReadiness(old,NOW).available,false);
  assert.equal(c.expertBookingReadiness(completed,NOW).available,false);
  const legacy={id:'legacy-no-zone',status:'confirmed',scheduled_date:'2026-05-02',scheduled_time:'13:00',scheduled_at:null,scheduled_timezone:null};
  assert.equal(c.expertBookingPast(legacy,NOW),true,'clearly old date-only records belong in Past');
  assert.equal(c.expertBookingStartAt(legacy),0,'a legacy date must not invent an authoritative instant');
  assert.equal(c.expertBookingReadiness(legacy,NOW).available,false,'legacy date never enables Start');
  assert.match(c.expertBookingDateLabel(legacy),/2026.*13:00.*timezone unavailable/);
  assert.equal(c.expertBookingPast({...legacy,scheduled_date:'2026-10-01'},NOW),false,'today without a timezone is not presumed past');
  assert.equal(c.expertBookingPast({...legacy,scheduled_date:'2026-09-30'},NOW),false,'yesterday without a timezone remains conservatively unresolved');
  assert.equal(c.expertBookingPast({...legacy,scheduled_date:'2026-02-31'},NOW),false,'invalid calendar dates are not classified by rollover');
  assert.match(c.expertBookingDateLabel({...legacy,scheduled_date:'2026-02-31'}),/Appointment time unavailable/);
  const overview=element();overview.contains=()=>false;e['db-today-sessions']=overview;
  c.renderExpertTodayBookings([old,legacy,near,later,completed,booking('tomorrow',86400000)]);
  assert.match(overview.innerHTML,/near Client/);assert.match(overview.innerHTML,/later Client/);
  assert.doesNotMatch(overview.innerHTML,/old Client|legacy-no-zone|tomorrow Client|No appointments are scheduled/);
  assert.match(overview.innerHTML,/1 request needs confirmation/);
  assert(overview.innerHTML.indexOf('near Client')<overview.innerHTML.indexOf('ended Client'),'upcoming precedes completed today');
  assert.match(overview.innerHTML,/data-overview-booking-id="near"/,'overview links to the exact owned booking');
  c.renderExpertTodayBookings([],{loading:true});assert.match(overview.innerHTML,/Loading/);assert.doesNotMatch(overview.innerHTML,/No appointments/);
  c.renderExpertTodayBookings([],{error:true});assert.match(overview.innerHTML,/could not be refreshed/);assert.doesNotMatch(overview.innerHTML,/No appointments/);
  c.renderExpertTodayBookings([]);assert.match(overview.innerHTML,/No appointments are scheduled for today/);
  const sameLocalDay=new Date(NOW);sameLocalDay.setHours(23,30,0,0);
  const localDateBooking=booking('local-day',sameLocalDay.getTime()-NOW,'confirmed',{scheduled_date:'different-source-date'});
  c.renderExpertTodayBookings([localDateBooking]);assert.match(overview.innerHTML,/local-day Client/,'local day uses the authoritative instant, not raw booked date');
  const originalSummary=overview.innerHTML;overview.contains=()=>true;c.renderExpertTodayBookings([]);assert.equal(overview.innerHTML,originalSummary,'background summary preserves focused controls');overview.contains=()=>false;
  let navigated='',focusedBooking='';const originalQuery=c.document.querySelector,originalFocus=c.obExpertBookingFocus;
  c.document.querySelector=selector=>selector==='[data-ob-panel="bookings"]'?{}:null;c.dbNav=(_node,panel)=>{navigated=panel;};c.obExpertBookingFocus=id=>{focusedBooking=id;return true;};
  assert.equal(c.openExpertBookingFromOverview('near'),true);assert.equal(navigated,'bookings');assert.equal(focusedBooking,'near');
  c.document.querySelector=originalQuery;c.obExpertBookingFocus=originalFocus;
  assert.match(c.expertBookingDateLabel(future),/2026/);
  const jerusalem = new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Jerusalem',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(future.scheduled_at*1000));
  assert.equal(jerusalem,'18:30');

  const m=fixture(), mc=m.context; mc._expertBookings=[later];m.card('later');mc.filterBookings(null,'pending');
  const changed=mc.updateBookingStatus('later','confirmed');
  assert.match(m.elements['bookings-list'].innerHTML,/Confirming…/);
  assert.equal(await mc.updateBookingStatus('later','confirmed'),false);assert.equal(m.calls.length,1,'duplicate confirm is fenced');
  m.resolve(0,{success:true});await tick();
  assert.equal(mc._expertBookings[0].status,'confirmed','successful API result is reflected immediately');
  assert.equal(mc._bookingsFilter,'confirmed','successful confirm moves to the visible Confirmed view');
  assert.match(m.elements['bookings-feedback'].textContent,/confirmed.*Confirmed/);
  assert.equal(m.card('later').focused,true);
  m.resolve(1,{bookings:[booking('later',3600000,'confirmed')]});assert.equal(await changed,true);

  const err=fixture();err.context._expertBookings=[later];const failed=err.context.updateBookingStatus('later','confirmed');
  err.resolve(0,{error:'The booking changed. Refresh and try again.'},false);assert.equal(await failed,false);
  assert.equal(err.context._expertBookings[0].status,'pending');assert.equal(err.elements['bookings-feedback'].dataset.kind,'error');
  assert.doesNotMatch(err.elements['bookings-list'].innerHTML,/Confirming…/);

  const stale=fixture();const initialLoad=stale.context.loadExpertBookings();stale.setToken('expert-b');stale.resolve(0,{bookings:[near]});
  assert.equal(await initialLoad,false);assert.equal(stale.context._expertBookings,undefined,'prior identity data is never rendered');
  stale.elements['bookings-search'].value='private@example.test';stale.context._expertBookings=[near];stale.registrations['expert-booking-list'].teardown();
  assert.equal(stale.elements['bookings-search'].value,'');assert.equal(stale.context._expertBookings,null);

  const jump=fixture();jump.context._expertBookings=[near];jump.elements['bookings-search'].value='other';jump.elements['bookings-channel'].value='chat';jump.card('near');
  const focused=jump.context.obExpertBookingFocus('near');jump.resolve(0,{bookings:[near]});assert.equal(await focused,true);
  assert.equal(jump.elements['bookings-search'].value,'');assert.equal(jump.elements['bookings-channel'].value,'all');assert.equal(jump.card('near').focused,true);
  const launch=fixture(), lc=launch.context;
  lc.BASE=lc.OWNLYBIZ_API_URL;lc.expertBookingStartSeq=0;lc.currentExpertId=()=> 'expert-a';
  lc.clientContext={capture:(_kind,details)=>({...details,token:'expert-a',role:'expert'}),isCurrent:()=>true};
  lc.responseJson=response=>response.json();lc.configuredAuthorizationPhrase=()=> 'payment authorization';lc.toast=()=>{};
  const launchStart=html.indexOf('  window.startBookingSession=function(bookingId,sourceButton){');
  const launchEnd=html.indexOf('  var expertEndController=',launchStart);
  assert(launchStart>0&&launchEnd>launchStart);vm.runInContext(html.slice(launchStart,launchEnd),lc);
  lc._expertBookings=[future];lc.startBookingSession(future.id,element());
  assert.equal(launch.calls.length,0,'early Start does not issue a doomed POST');
  assert.match(launch.elements['bookings-feedback'].textContent,/Start becomes available/);
  lc._expertBookings=[near];const startButton=element();const started=lc.startBookingSession(near.id,startButton);
  assert.equal(startButton.disabled,true);assert.match(startButton.textContent,/Starting/);
  launch.resolve(0,{code:'booking_authorization_not_open',error:'Payment authorization is not open for this booking yet.'},false);
  await started;
  assert.match(launch.elements['bookings-feedback'].textContent,/appointment is not open to start yet/);
  assert.doesNotMatch(launch.elements['bookings-feedback'].textContent,/Payment authorization/,'package start timing is not described as an unpaid package');
  assert.equal(startButton.disabled,false);assert.equal(launch.calls.length,2,'a server race refreshes authoritative start readiness');
  launch.resolve(1,{bookings:[near]});await tick();
  for(const match of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)){
    if(/^\s*(?:\{|\[)/.test(match[1]) && /type=["']application\/(?:ld\+json|json)/.test(match[0]))continue;
    if(match[1].trim())new vm.Script(match[1]);
  }
  console.log(JSON.stringify({ok:true,checks:'Upcoming/history separation; search/type/date/sort; escaped customer content; server timing and timezone display; live overview/local-day summary; confirm progress/success/failure; identity fences; notification deep focus; Start gate/server-race copy; inline syntax'}));
})().catch(error=>{console.error(error);process.exitCode=1;});
