import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';

const read=relative=>readFileSync(new URL('../'+relative,import.meta.url),'utf8');
const html=read('index.html');
const receipt=createRequire(import.meta.url)('../assets/session-receipt-presentation.js');
function between(source,start,end){
  const a=source.indexOf(start),b=source.indexOf(end,a+start.length);
  assert(a>=0 && b>a,start);return source.slice(a,b);
}
function wallet(reader,storage=new Map(),recovered=null){
  const calls=[],messages=[],state={amount:20,context:'manual',openRequest:0,promoRequest:0,mountSeq:0};
  const noop=()=>{},ctx=vm.createContext({
    window:{OB_CLIENT_CONTEXT:{},obMarketplaceSelectedId:()=>reader?.id||'',_selectedMarketplaceExpert:reader},
    document:{getElementById:()=>null},state,crypto:{randomUUID},
    sessionStorage:{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},
    ensureModal:()=>({style:{}}),expertId:()=>'business',token:()=>'session',
    captureClientCreditOperation:(scope,extra)=>({scope,expertId:'business',principal:'client',token:'session',...extra}),
    clientCreditOperationCurrent:()=>true,loadClientCreditSummary:async()=>({settings:{amounts:[20,40]}}),
    renderModalAmounts:noop,renderModalSummary:noop,injectSessionPromo:noop,resetCreditPaymentMount:()=>{state.recoveredPurchase=false;state.paymentMounting=false;state.paymentMounted=false;state.paymentContext=null;},
    money:value=>'$'+Number(value).toFixed(2),toastMsg:message=>messages.push(message),setModalError:message=>messages.push(message),CREDIT_AMOUNTS:[20,40],
    creditApiForClientOperation:async(method,path,body)=>{calls.push({method,path,body});if(recovered&&calls.length===1)return recovered;throw Error('Transport interrupted.');}
  });
  vm.runInContext(between(html,'  function creditReaderId()','  function finishCreditPurchase(')
    +between(html,'  window.obCreditOpenTopup =','  window.obCreditCloseModal =')
    +between(html,'  window.obCreditSelectAmount =','  window.obCreditApplyPromo =')
    +between(html,'  window.obCreditContinuePayment =','  function visibleSessionTargets('),ctx);
  return {ui:ctx.window,calls,messages,state};
}
const reader={id:'reader',prepaid_enabled:true,reader_account_linked:true};
test('opening a wallet and changing the amount do not prepare a payment',async()=>{
  const w=wallet(reader);await w.ui.obCreditOpenTopup('manual',20);w.ui.obCreditSelectAmount(40);
  assert.equal(w.calls.length,0);assert.equal(w.state.amount,40);
});
test('unavailable reader top-up never opens checkout or starts a payment',async()=>{
  const w=wallet({...reader,prepaid_enabled:false});await w.ui.obCreditOpenTopup('manual',20);
  assert.equal(w.calls.length,0);assert.match(w.messages[0],/unavailable/);
});
test('reader payment retries reuse their id even after reopening the wallet',async()=>{
  const storage=new Map(),first=wallet(reader,storage),reopened=wallet(reader,storage);
  await first.ui.obCreditContinuePayment();await first.ui.obCreditContinuePayment();
  await reopened.ui.obCreditContinuePayment();assert.equal(first.calls.length,2);assert.equal(reopened.calls.length,1);
  const initial=first.calls[0].body;assert.match(initial.request_id,/^[a-f\d-]{36}$/i);
  assert.equal(first.calls[1].body.request_id,initial.request_id);assert.equal(reopened.calls[0].body.request_id,initial.request_id);
  assert.equal(initial.purchase_purpose.reader_id,reader.id);assert.equal(initial.purchase_purpose.kind,'marketplace_reader');
});
test('changed purchase amount gets a new identity and regular expert keeps ordinary purchase purpose',async()=>{
  const w=wallet(null);await w.ui.obCreditContinuePayment();w.ui.obCreditSelectAmount(40);await w.ui.obCreditContinuePayment();
  assert.equal(w.calls.length,2);assert.notEqual(w.calls[0].body.request_id,w.calls[1].body.request_id);
  assert.equal(w.calls[1].body.amount,40);assert.equal(w.calls[1].body.purchase_purpose,undefined);
});
const paid={currency:'usd',total_charged:8,card_charged:8,payment_status:'paid',payment_mode:'minute'};
const auth={amount_cents:500,currency:'usd',status:'released',released_amount_cents:500,terminal_at:1718409600};
test('normal expert and reader receipts distinguish a full final charge from released authorization',()=>{
  for(const person of [{},{marketplace_expert_id:'reader'}]){
    const result=receipt.build({...paid,...person,payment_authorization:auth});
    assert.match(result.total.value,/8\.00/);assert.match(result.rows.find(r=>r.label==='Authorization released').value,/5\.00/);
    assert(result.notes.some(note=>note.includes('release recorded')));
  }
});
test('pending and unknown receipts never infer a release from zero payment',()=>{
  for(const status of ['approved','unknown','release_pending']){
    const result=receipt.build({...paid,total_charged:0,card_charged:0,payment_authorization:{...auth,status,released_amount_cents:null}});
    assert(!result.rows.some(r=>r.label==='Authorization released'));
    assert(result.notes.some(note=>/pending|not been confirmed/.test(note)));
  }
});
test('partial capture reports just the confirmed released remainder',()=>{
  const result=receipt.build({...paid,payment_authorization:{...auth,status:'captured',released_amount_cents:175,captured_amount_cents:325}});
  assert.match(result.rows.find(r=>r.label==='Authorization released').value,/1\.75/);
});
test('business earnings distinguish net retained, live and test liabilities, reconciliation and solo',()=>{
  const context={window:{}};vm.runInNewContext(between(html,'window.obDashboardSessionEarnings=','window.obDashboardWorkspaceMatches='),context);
  const build=context.window.obDashboardSessionEarnings, money=v=>'$'+v.toFixed(2);
  assert.equal(build({total_earnings:12},money).value,'$12.00');
  const report={status:'recorded',businessSessionEarningsCents:250,owedToReaders:{testCents:75,liveCents:125}};
  const view=build({total_earnings:10,session_earnings:report},money);
  assert.equal(view.value,'$2.50');assert.match(view.detail,/\$1\.25 live.*\$0\.75 TEST/);
  assert.equal(build({session_earnings:{status:'reconciling'}},money).value,'Reconciling');
});
test('expired appointments distinguish the recorded reason and actual hold release',()=>{
  const context={window:{}};vm.runInNewContext(read('assets/reader-booking-actions.js'),context);
  const message=context.window.OBReaderBookingActions.cancellationMessage;
  for(const [reason,pattern] of [['booking_not_started',/did not start/],['booking_authorization_not_recorded',/without a recorded/],['booking_unconfirmed',/before it was confirmed/],['rtc_media_start_timeout',/did not connect/]]){
    assert.match(message({cancellation_reason:reason}),pattern);
    assert(!message({cancellation_reason:reason}).includes('was released'));
    assert.match(message({cancellation_reason:reason,authorization_release_status:'released'}),/was released/);
  }
});
test('radio arrow navigation skips a disabled channel and wraps to the start',()=>{
  let picked='',focused='';const options=['chat','voice','video'].map(name=>({disabled:name==='voice',style:{},click:()=>{picked=name;},focus:()=>{focused=name;}}));
  const context={};vm.runInNewContext(between(html,'function bflChannelKeydown(','function bflRefreshChannelState('),context);
  const navigate=(key,target)=>context.bflChannelKeydown({key,currentTarget:{querySelectorAll:()=>options},target,preventDefault(){}});
  navigate('ArrowRight',options[0]);assert.equal(picked,'video');assert.equal(focused,'video');
  navigate('ArrowDown',options[2]);assert.equal(picked,'chat');
});

test('replayed settled, partial refund and refunded purchases show the recorded balance and need a fresh deliberate purchase',async()=>{
  for(const status of ['paid','partially_refunded','refunded']){
    const storage=new Map(),w=wallet(reader,storage,{already_paid:true,purchase:{id:'recorded',status},balance:11});
    await w.ui.obCreditContinuePayment();
    assert.equal(w.state.recoveredPurchase,true);assert(w.messages.some(message=>message.includes('Current credit balance: $11.00.')));
    const previous=w.calls[0].body.request_id;assert.equal(storage.size,0);
    await w.ui.obCreditContinuePayment();assert.equal(w.calls.length,1);assert.equal(w.state.recoveredPurchase,false);
    await w.ui.obCreditContinuePayment();assert.equal(w.calls.length,2);assert.notEqual(w.calls[1].body.request_id,previous);
  }
});
