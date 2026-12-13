'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const asset=fs.readFileSync(path.join(__dirname,'../assets/session-packages-client.js'),'utf8');
const slice=(source,from,to)=>{const start=source.indexOf(from),end=source.indexOf(to,start);assert(start>=0&&end>start,'Canonical source block exists');return source.slice(start,end);};
const escape=value=>String(value==null?'':value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

async function notices(){
  const elements=new Map(),storage=new Map();let user={id:'expert-a',role:'expert'},onDashboard=true,data={items:[],unread_count:0},generation=1,readIds=[],focused='';
  const element=()=>({hidden:false,innerHTML:'',style:{},setAttribute(){},focus(){},remove(){elements.delete(this.id);}});
  const document={hidden:false,getElementById:id=>elements.get(id)||null,createElement:element,body:{appendChild(node){elements.set(node.id,node);}},querySelector:()=>({})};
  const context={window:{dbNav(){return true;},async obExpertBookingFocus(id){focused=id;return true;}},document,sessionStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)},Set,Date,JSON,clearTimeout,setTimeout,esc:escape,attr:escape,ts:v=>String(v),currentUser:()=>user,isExpertDashRoute:()=>onDashboard,captureOwnerOperation:()=>generation,ownerOperationCurrent:value=>value===generation,toast(){},async api(url,options){if(url==='/read'){readIds=options.body.ids;return {};}return data;}};
  vm.createContext(context);vm.runInContext(slice(html,'  var expertNotices=','  function startExpertNotifications(){'),context);
  const item=(n,extra={})=>({id:'notice:'+String(n).padStart(32,'0'),kind:'booking_request',title:'Booking approval needed',message:'A client requested a booking.',priority:'action',unread:true,created_at:1,action:{panel:'bookings',resource_id:'booking-'+n},...extra});
  data={items:[item(1)],unread_count:1};await context.fetchExpertNotifications();
  assert.match(elements.get('ob-expert-notice-alert').innerHTML,/Review booking/,'Unread request is visible without opening bell');
  await context.window.obExpertNoticeAlertDismiss();await context.fetchExpertNotifications();assert(!elements.has('ob-expert-notice-alert'),'Dismissed request does not reopen on poll');assert.deepEqual(Array.from(readIds),[item(1).id],'Explicit dismissal acknowledges only its exact notification');assert.equal(data.items.length,1,'Dismiss preserves notification history and booking request');readIds=[];
  data={items:[item(2,{message:'<img src=x onerror=alert(1)>'}),item(1)],unread_count:2};await context.fetchExpertNotifications();
  assert.match(elements.get('ob-expert-notice-alert').innerHTML,/&lt;img/);assert(!elements.get('ob-expert-notice-alert').innerHTML.includes('<img'));
  const open=context.window.obExpertBookingFocus;context.window.obExpertBookingFocus=async()=>false;await context.window.obExpertNotificationOpen(item(2).id);assert(elements.has('ob-expert-notice-alert'),'Failed navigation retains visible alert');assert.deepEqual(readIds,[],'Failed navigation never acknowledges request');context.window.obExpertBookingFocus=open;
  await context.window.obExpertNotificationOpen(item(2).id);assert.equal(focused,'booking-2','Review targets exact booking');assert.equal(readIds[0],item(2).id);
  context.scrubExpertNotifications();await context.fetchExpertNotifications();assert(!elements.has('ob-expert-notice-alert'),'Same account reload retains tab-local seen IDs');
  user={id:'expert-b',role:'expert'};data={items:[item(3)],unread_count:1};generation++;context.scrubExpertNotifications();await context.fetchExpertNotifications();assert(elements.has('ob-expert-notice-alert'),'Different expert receives own alert');
  assert(storage.has('ob-expert-notice-alerts:expert-a')&&storage.has('ob-expert-notice-alerts:expert-b'),'Seen keys are principal scoped');
  onDashboard=false;context.renderExpertNoticeAlert();assert(!elements.has('ob-expert-notice-alert'),'No private popup outside expert dashboard');
  user={id:'client-a',role:'client'};context.scrubExpertNotifications();await context.fetchExpertNotifications();assert(!elements.has('ob-expert-notice-alert'),'Client never receives expert popup');
  user={id:'expert-b',role:'expert'};onDashboard=true;data={items:[item(4,{kind:'session_request'})],unread_count:1};await context.fetchExpertNotifications();assert(!elements.has('ob-expert-notice-alert'),'Live session popup is not duplicated');
}

async function clientBookingRaces(){
  const pending=[],list={innerHTML:'existing booking',style:{display:'block'},contains:()=>false},document={activeElement:null,getElementById:()=>list};
  const context={window:{},document,fetch:()=>new Promise(resolve=>pending.push(resolve)),getClientToken:()=> 'synthetic',captureClientUi:()=>1,clientUiCurrent:()=>true,_BASE:'https://example.test',Number,String,Date,clientBookingLifecycleView:()=>({joinable:false,label:'Confirmed',color:'#123456'}),clientBookingText:escape,clientBookingDateLabel:()=> 'Oct 1, 18:30 GMT+3'};
  vm.createContext(context);vm.runInContext(slice(html,'var _clientBookingsLoadSequence=','\nsetInterval(function(){var list=document.getElementById(\'client-bookings-list\')'),context);
  context.loadClientBookings(true);context.loadClientBookings(true);
  pending[1]({ok:true,json:async()=>({bookings:[{id:'new',expert_name:'Newer result',status:'confirmed',scheduled_at:1}]})});await new Promise(resolve=>setImmediate(resolve));
  assert.match(list.innerHTML,/Newer result/);pending[0]({ok:true,json:async()=>({bookings:[{id:'old',expert_name:'Older result',status:'confirmed',scheduled_at:1}]})});await new Promise(resolve=>setImmediate(resolve));assert(!list.innerHTML.includes('Older result'),'Slow old response cannot overwrite new confirmation');
  context.loadClientBookings(true);list.contains=()=>true;pending[2]({ok:true,json:async()=>({bookings:[]})});await new Promise(resolve=>setImmediate(resolve));assert.match(list.innerHTML,/Newer result/,'Background response preserves newly focused controls');
}

async function packageBackgroundFailure(){
  const purchases=[{id:'purchase-existing',status:'paid'}],bookings=[{id:'booking-existing',status:'confirmed'}];
  const state={generation:1,purchasesSeq:0,refreshing:false,purchases,bookings,refunds:[],refundAttempts:{},busy:new Set()};
  const host={innerHTML:'<details open>Unsubmitted refund selection and reason</details>',attributes:{},setAttribute(key,value){this.attributes[key]=value;},removeAttribute(key){delete this.attributes[key];}};
  const status={textContent:''};let renders=0,requests=0;
  const context={state,enabled:()=>true,accountHost:()=>host,capture:()=>({principal:'client-a'}),byId:key=>key==='account-status'?status:null,
    request:async()=>{requests++;throw new Error('Network unavailable');},esc:escape,Promise,JSON,Object,Array,
    renderPurchases(){renders++;},reconcileReturn(){},purchaseValid:()=>true};
  vm.createContext(context);vm.runInContext(slice(asset,'  async function loadPurchases(','  async function reconcileReturn('),context);
  const priorMarkup=host.innerHTML;
  await context.loadPurchases(true);
  assert.equal(requests,3,'Background refresh tries each authoritative package endpoint');
  assert.equal(state.purchases,purchases,'Polling failure preserves last verified purchase state');
  assert.equal(state.bookings,bookings,'Polling failure preserves last verified appointments');
  assert.equal(host.innerHTML,priorMarkup,'Polling failure does not erase an opened form or client draft');
  assert.equal(renders,0);assert.match(status.textContent,/last confirmed details.*Refresh/,'Non-destructive status offers an explicit retry');
  assert.equal(state.refreshing,false);assert.equal(host.attributes['aria-busy'],undefined,'Refresh busy state is always released');
  await context.loadPurchases(false);
  assert.equal(state.purchases.length,0);assert.equal(state.bookings.length,0);assert.match(host.innerHTML,/Try again/,'Explicit load failure retains its retry surface');
}

function clientGuidance(){
  const state={bookings:[]},root={clientBookingJoinUrl:b=>'https://example.test/expert?booking='+encodeURIComponent(b.id)};
  const context={state,root,Date,Number,String,esc:escape};vm.createContext(context);vm.runInContext(slice(asset,'  function bookingState(','  function refundableUnits('),context);
  assert.equal(context.bookingState({status:'confirmed',session_status:'pending'}),'confirmed','Pending session does not hide confirmed booking');
  assert.equal(context.bookingGuidance({status:'pending'}).label,'Awaiting expert confirmation');
  assert.equal(context.bookingGuidance({status:'confirmed',session_status:'ended'}).label,'Completed');
  const purchase={id:'purchase-1',terms:{duration_minutes:30,channel:'video'}};
  const booking={id:'booking-1',status:'confirmed',session_status:'pending',session_package_purchase_id:'purchase-1',scheduled_at:1790868600,scheduled_date:'2026-10-01',scheduled_time:'15:30',scheduled_timezone:'UTC'};
  state.bookings=[booking];const rendered=context.bookingCards(purchase);assert.match(rendered,/Confirmed/);assert.match(rendered,/Open appointment/);assert.match(rendered,/your local time/);
  state.bookings=[{...booking,status:'pending'}];const pending=context.bookingCards(purchase);assert.match(pending,/Awaiting expert confirmation/);assert(!pending.includes('Open appointment'),'Pending has no misleading join link');
  state.bookings=[{...booking,session_status:'ended'}];assert(!context.bookingCards(purchase).includes('Open appointment'),'Ended session has no join link');
  const dateContext={Date,Number,String};vm.createContext(dateContext);vm.runInContext(slice(html,'function clientBookingText(','function loadClientBookings('),dateContext);
  assert.equal(dateContext.clientBookingText('<script>'), '&lt;script&gt;');assert.match(dateContext.clientBookingDateLabel(booking),/your local time/);
  const before=process.env.TZ;try{process.env.TZ='Asia/Jerusalem';assert.match(dateContext.clientBookingDateLabel(booking),/6:30|18:30/,'15:30 UTC is displayed as18:30Israel');}finally{if(before===undefined)delete process.env.TZ;else process.env.TZ=before;}
}

function packageAccountNavigation(){
  assert.match(html,/id="client-nav-packages" hidden onclick="if\(window\.OBSessionPackagesClient\)window\.OBSessionPackagesClient\.openAccount\(\)"/);
  const calls=[],dropdown={style:{display:'block'}};
  const context={enabled:()=>true,capture:()=>({principal:'client'}),document:{getElementById:()=>dropdown},root:{showExpertPage:p=>calls.push(p),switchClientTab:t=>calls.push(t)}};
  vm.createContext(context);vm.runInContext(slice(asset,'  function openAccount()','  function onPublicPage()'),context);
  context.openAccount();assert.deepEqual(calls,['account','packages']);assert.equal(dropdown.style.display,'none');
  context.capture=()=>null;context.openAccount();assert.equal(calls.length,2,'Signed-out/staff principal cannot open private packages through the menu');
  context.capture=()=>({principal:'client'});context.enabled=()=>false;context.openAccount();assert.equal(calls.length,2,'Feature remains gated');
}

(async()=>{await notices();clientGuidance();packageAccountNavigation();await clientBookingRaces();await packageBackgroundFailure();console.log('PASS booking alert visibility/dismissal/exact navigation/account isolation, direct package navigation, package confirmation guidance, closed session actions, local-time conversion, background-refresh races and polling-failure state/form preservation.');})().catch(error=>{console.error(error);process.exitCode=1;});
