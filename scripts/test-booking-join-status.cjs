'use strict';
// Exercise the actual candidate UI functions with synthetic booking/identity
// contexts. No browser, network, credentials, database or provider writes.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const path=require('node:path'),file=path.resolve(__dirname,'../index.html');
const html=fs.readFileSync(file,'utf8');
const hash=value=>crypto.createHash('sha256').update(value).digest('hex');
const initialHash=hash(html);
function block(input,start,end){const i=input.indexOf(start),j=input.indexOf(end,i);assert(i>=0&&j>i,start);return input.slice(i,j);}
const helpers=block(html,'  function bookingIsMinute(data){','  async function loadBookingAuthorizationData(')
  +block(html,'  function bookingJoinStatus(data,now){','  function bookingCard(panel){');
const render=block(html,'  function renderBookingCard(data,options){','  async function mountBookingReplacementCard(');
const enhance=block(html,'  async function enhanceBookingJoinOverlay(options){','  if(bookingIdFromUrl()){');
const now=1790845500000;
function harness(){
  const status={hidden:false},panel={},card={replaceChildren(){}},seen=[];
  let token='synthetic-client',pending=null,owned=true,statusWrites=0,statusText='Checking your booking securely...';
  Object.defineProperty(status,'textContent',{get:()=>statusText,set:value=>{statusText=value;statusWrites++;}});
  const context={Date:class extends Date{static now(){return now;}},Number,String,Object,Promise,window:{},state:{phase:'idle'},
    document:{getElementById:id=>id==='ob-booking-join-status'?status:id==='booking-join-overlay'?{firstElementChild:panel}:{}},
    authToken:()=>token,bookingController:{card:null,view:null,error:'',data:null},
    bookingCard:()=>card,bookingHeading:(_card,text)=>{seen.push(text);return{};},bookingCopy:()=>{},
    bookingActions:()=>({appendChild(){}}),bookingButton:()=>({}),renderBookingLogin:()=>seen.push('Sign in to view your booking'),
    renderBookingUnavailable:()=>seen.push('Payment window not open'),renderBookingAuthorization:()=>seen.push('Payment required'),
    bookingMediaChannel:()=>'',renderBookingMediaPreflight:()=>seen.push('Device prerequisite'),focusElement(){},
    authorizationPolicy:{copy:()=> 'Approved'},retryCancellationRecovery(){},
    bookingIdFromUrl:()=> 'synthetic-booking',bookingOperationContext:()=> 'synthetic-context',
    loadBookingAuthorizationData:()=>new Promise(resolve=>{pending=resolve;}),bookingControllerOwns:()=>owned,
    applyBookingLifecycle:()=>false,scheduleBookingRefresh(){}};
  vm.createContext(context);vm.runInContext(helpers+render+enhance,context);
  return{context,status,seen,token:value=>{token=value;},resolve:value=>pending(value),owns:value=>{owned=value;},writes:()=>statusWrites};
}
const waiting=(scheduled=now)=>({status:'waiting',booking:{id:'synthetic-booking',status:'confirmed',credit_mode:'session_package',scheduled_at:scheduled/1000}});
(async()=>{
  const h=harness(),r=h.context;
  assert.equal(r.bookingJoinStatus(null,now),'Checking your booking securely...');
  assert.match(r.bookingJoinStatus(waiting(now+3600000),now),/^Reopen this link at your appointment time/);
  assert.doesNotMatch(r.bookingJoinStatus(waiting(now+3600000),now),/Waiting for the expert/);
  assert.match(r.bookingJoinStatus(waiting(now),now),/^Waiting for the expert/);
  assert.match(r.bookingJoinStatus(waiting(now-3600000),now),/^Waiting for the expert/);
  const ms=waiting();ms.booking.scheduled_at=now+3600000;assert.match(r.bookingJoinStatus(ms,now),/^Reopen this link at your appointment time/);
  for(const status of ['pending','active','started','settling','ended','cancelled','failed','declined','expired','no_show','unknown'])
    assert.equal(r.bookingJoinStatus({status,booking:{credit_mode:'session_package'}},now),'','lifecycle card owns '+status);
  const closed=waiting();closed.booking.start_eligibility={closes_at:123,server_now:123};
  assert.equal(r.bookingLifecycleState(closed).status,'closed');
  assert.equal(r.bookingJoinStatus(closed,now),'','a closed appointment cannot ask the client to wait');
  const minute={status:'waiting',booking:{credit_mode:'minute',scheduled_at:now/1000}};
  assert.equal(r.bookingJoinStatus(minute,now),'','unverified minute readiness is not waiting for expert');
  r.bookingController.view={required:true,ready:false};assert.equal(r.bookingJoinStatus(minute,now),'');
  r.bookingController.view={required:true,ready:true};assert.match(r.bookingJoinStatus(minute,now),/^Waiting for the expert/);
  r.state.phase='cancel_retry';assert.equal(r.bookingJoinStatus(minute,now),'','release retry cannot claim waiting for expert');r.state.phase='idle';
  r.bookingController.view={required:false,ready:false};assert.match(r.bookingJoinStatus(minute,now),/^Waiting for the expert/);
  r.bookingController.error='synthetic fetch failure';assert.match(r.bookingJoinStatus(null,now),/could not be refreshed/);r.bookingController.error='';
  h.token('');assert.equal(r.bookingJoinStatus(waiting(),now),'Sign in to view your booking.');h.token('synthetic-client');
  r.renderBookingCard(waiting(now-3600000),{});
  assert.match(h.status.textContent,/Waiting for the expert/);assert.equal(h.status.hidden,false);
  assert(h.seen.includes('Covered by your session package'),'coverage terms retained');
  r.renderBookingJoinStatus({status:'cancelled'});assert.equal(h.status.hidden,true);
  const request=r.enhanceBookingJoinOverlay({force:true});assert.equal(h.status.textContent,'Checking your booking securely...');
  h.resolve(waiting(now-3600000));await request;assert.match(h.status.textContent,/Waiting for the expert/);
  r.bookingController.data=waiting(now-3600000);const settledText=h.status.textContent,settledWrites=h.writes();
  const background=r.enhanceBookingJoinOverlay({force:true});
  assert.equal(h.status.textContent,settledText,'background poll preserves last verified label');
  h.resolve(r.bookingController.data);await background;assert.equal(h.writes(),settledWrites,'same label causes no aria-live DOM writes');
  r.renderBookingJoinStatus(null,{hide:true});assert.equal(h.status.hidden,true,'lifecycle card explicitly owns all status copy');
  r.bookingController.error='old failure';r.bookingController.data=null;
  const initialRetry=r.enhanceBookingJoinOverlay({force:true});assert.equal(h.status.textContent,'Checking your booking securely...','new load does not reuse old failure');
  r.bookingController.error='';h.resolve(waiting());await initialRetry;
  r.bookingController.data=waiting();h.owns(false);const changedOwner=r.enhanceBookingJoinOverlay({force:true});
  assert.equal(h.status.textContent,'Checking your booking securely...','changed owner never retains prior booking copy');
  h.resolve(waiting());await changedOwner;assert.equal(h.status.textContent,'Checking your booking securely...','stale owner does not publish a new status');h.owns(true);
  assert.match(block(html,'  function renderActiveBookingMediaGate(','  function refreshScheduledBookingMediaUi('),/renderBookingJoinStatus\(data\)/);
  assert.match(block(html,'  function renderBookingLifecycleCard(','  function applyBookingLifecycle('),/renderBookingJoinStatus\(null,\{hide:true,lifecycle:true\}\)/);
  assert(html.includes('id="ob-booking-join-status" role="status" aria-live="polite"'));
  for(const match of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)){
    if(/\b(?:src=|type=["']application\/ld\+json)/i.test(match[0].split('>')[0]))continue;
    if(match[1].trim())new vm.Script(match[1]);
  }
  assert.equal(hash(fs.readFileSync(file)),initialHash,'test never modifies its candidate source');
  console.log(JSON.stringify({status:'PASS',stateCases:30,worktreeWrites:0,networkCalls:0,
    checks:'loading; early and due package booking; paid/free readiness; login; fetch failure; terminal/media status ownership; no background flicker or repeated announcements; new-owner loading; release-retry status; inline syntax'}));
})().catch(error=>{console.error(error);process.exitCode=1;});
