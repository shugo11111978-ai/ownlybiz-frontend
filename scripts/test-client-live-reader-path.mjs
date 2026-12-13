import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {FakeElement,createHarness} from './fixtures/payment-browser.mjs';

const html=readFileSync(process.env.MARKETPLACE_TEST_HTML || new URL('../index.html',import.meta.url),'utf8');
function between(start,end,from=0){
  const a=html.indexOf(start,from),b=html.indexOf(end,a);
  assert(a>=0 && b>a,'source range '+start);return html.slice(a,b);
}
function inline(id){return between('<script id="'+id+'">','</script>').split('>').slice(1).join('>');}
function asset(name){return readFileSync(new URL('../assets/'+name,import.meta.url),'utf8');}
const policy=inline('ownlybiz-session-authorization-policy-20260816').split('\n(function(){\n  if(window.__obCreditWalletV1) return;')[0];
const auth=between('window.obAuthPrincipalFingerprint =','window.obPublicLoaderCanFetchProfile =');
const controller=inline('ownlybiz-pay-per-minute-authorization-20260814-js');
const rate=inline('ownlybiz-rate-and-session-status-policy-20260827');
const request=between('  function sessionRequestFailureMessage(data){','  window.obCancelWait=function(){');
const mini=between('function miniById(id){','  function featureLabel(mini){');
const projection=between('  function applySelectedMini(id){','  function focusMarketplaceTop(){');
const merge=between('  function applyExpert(expert){','  function refreshClientAvailability(){');
const avatar=between('  function refreshPreSessionExpertIdentity(){','  function applyPreSessionInfo(sess){');
const liveRate=between('function obLiveBookingRate(','function obLiveMinuteAuthorizationRequired(');
const token='e30.'+Buffer.from(JSON.stringify({id:'client-a',role:'client'})).toString('base64url')+'.synthetic';
const config={publishable_key:'pk_test_synthetic',mode:'test',session_authorization_amount_cents:500,session_authorization_currency:'usd',session_authorization_policy_revision:'policy-default-500-v1'};
const walletMarker=html.indexOf('if(window._obClientWalletGoogleApprovalInstalled) return;');
const wallet=html.slice(html.lastIndexOf('(function(){',walletMarker),html.indexOf('\n  function completeClientProviderAuth',walletMarker))+'\n})();';
async function settle(){for(let i=0;i<80;i++)await Promise.resolve();}
function harness({market=true,select=true,ownerRate=0.5,readerRate=2,credit='minute',echoRate,rejectStale=false,loseFirst='',uncertainResponse,legacyApi=false,cancelPending=false,foreign=false,storedAuthorization,existingStatus,routeReply}={}){
  const calls=[],warnings=[];
  const owner={id:'owner',slug:'business',name:'Business owner',avatar_url:'https://example.invalid/owner.jpg',rate_chat:ownerRate};
  const reader={id:'reader-7',display_name:'Selected reader',avatar_url:'https://example.invalid/reader.jpg',chat_pm:readerRate,chat_enabled:true,is_online:true};
  const marketData={enabled:market,experts:market?[reader]:[]};
  const h=createHarness({sources:{auth,controller,policy},session:{ob_t:token,...(storedAuthorization?{ob_live_authorization:storedAuthorization}:{})},
    beforeControllerSources:['window.obCreditEnhanceReceipt=function(){};',asset('stripe-payment-context.js'),asset('stripe-payment-client.js'),rate,request],
    fetchImpl:async(url,init={})=>{
      const path=new URL(url,'https://example.invalid').pathname, body=init.body?JSON.parse(init.body):null;
      calls.push({path,body});
      if(loseFirst===path && calls.filter(call=>call.path===path).length===1){
        if(uncertainResponse)return uncertainResponse();
        throw Error('network timeout');
      }
      if(routeReply){const reply=await routeReply(path,init,body);if(reply)return reply;}
      let data;
      if(path==='/api/payments/config')data=config;
      else if(path==='/api/payments/methods/status')data={has_saved_payment_method:true,mode:'test'};
      else if(path==='/api/payments/methods/setup')data={client_secret:'seti_synthetic_secret',mode:'test'};
      else if(path==='/api/payments/authorize' && rejectStale && body.quoted_rate_cents!==Math.round(reader.chat_pm*100)){
        return {ok:false,status:409,json:async()=>({code:'marketplace_reader_requote_required',error:'Reopen the reader profile and review the current rate.'})};
      }
      else if(path==='/api/payments/authorize/cancel')data=cancelPending?{pending:true,canceled:false}:{canceled:true};
      else if(path==='/api/payments/authorize')data={quoted_rate_cents:legacyApi?undefined:echoRate??body.quoted_rate_cents,marketplace_expert_id:foreign?'different-reader':body.marketplace_expert_id,payment_intent_id:'pi_synthetic',authorization_request_id:body.authorization_request_id,status:'requires_capture',amount_authorized_cents:500,currency:'usd',mode:'test'};
      else if(path==='/api/sessions/request')data={existing:!!existingStatus,session:{id:body.authorization_request_id||'session-1',status:existingStatus||'pending'}};
      else throw Error('Unexpected request '+path);
      return {ok:true,status:200,json:async()=>data};
    }});
  const w=h.sandbox;w.crypto.randomUUID=randomUUID;
  const put=(tag,id)=>{const n=new FakeElement(tag);n.id=id;h.body.append(n);return n;};
  for(const id of ['ob-wait-title','ob-wait-sub','ob-waiting-overlay','presess-expert-avatar','presess-expert-name','presess-expert-title','bov-wallet-section','bov-wallet-button','bov-card-error','bov-pay-btn'])put('div',id);
  const disclose=put('div','bov-pay-explainer');disclose.setAttribute('data-ob-session-authorization-copy','disclosure');w.OB_SESSION_AUTHORIZATION_POLICY.render(disclose);
  const state={ownerBase:owner};
  Object.assign(w,{state,_currentExpert:owner,_currentExpertId:owner.id,_obSelectedPaymentMode:credit,_obPendingChannel:'chat',selectedChannel:{id:'chat'},BASE:'https://example.invalid',
    tok:()=>token,myRole:()=>'client',obCancelWait(){},toast:m=>warnings.push(m),alert:m=>warnings.push(m),startStatusPoll(){},ensureClientWS(){},
    marketplacePayload:()=>marketData,obMarketplaceSiteEnabled:()=>market,ownerBase:()=>state.ownerBase,publicOwnerKey:o=>o.slug,
    marketplaceChannelFree:()=>0,syncPublicChannelCards(){},syncPublicNames(){},syncOwnerSiteIdentity(){},restoreOwnerForSite(){},n:x=>Number(x)||0,available:()=>0,
    firstClean:values=>values.find(Boolean),expertProfessionLabel:()=>'',trustedImageUrl:x=>x,expertCardImage:e=>e.avatar_url,expertInitials:()=>'',setText:(id,v)=>{h.document.getElementById(id).textContent=v;}});
  vm.runInContext(between('function clean(v){ return String(v == null','function safeSlug(v)')+between('  function miniPhoto(mini){','  function marketplacePhotoInner(mini){')+mini+between('  function channelRate(owner, mini, ch){','  function channelFree(owner, mini, ch){')+projection+merge+avatar+liveRate,w);
  if(select&&market){w.applySelectedMini(reader.id);w.chooseLiveReaderRate(reader,'chat');}
  const begin=()=>{w._userClickedBegin=true;w._beginSession();};
  const hold=(options={})=>w.obAuthorizeSessionHold({token,disclosedPolicy:w.OB_SESSION_AUTHORIZATION_POLICY.disclosedSnapshot(disclose),...options});
  const posts=name=>calls.filter(c=>c.path===name).map(c=>c.body);
  function assertRequest(paid=true){
    const [body]=posts('/api/sessions/request');assert.equal(posts('/api/sessions/request').length,1);
    assert.equal(body.marketplace_expert_id,market?reader.id:undefined);
    assert.equal(body.credit_mode,credit);
    assert.equal(body.quoted_rate_cents,market?Math.round(readerRate*100):undefined);
    assert.equal(body.currency,market?'usd':undefined);
    if(paid){const [auth]=posts('/api/payments/authorize');assert.equal(posts('/api/payments/authorize').length,1);assert.equal(auth.marketplace_expert_id,body.marketplace_expert_id);assert.equal(body.authorization_request_id,auth.authorization_request_id);assert.equal(body.authorization_payment_intent_id,'pi_synthetic');}
    else {assert.equal(posts('/api/payments/authorize').length,0);assert.equal(body.authorization_request_id,undefined);}
  }
  return {h,w,begin,hold,assertRequest,posts,owner,reader,warnings,calls};
}
test('explicit reader authorization, Begin and request carry the same target',async()=>{const h=harness();await h.hold();h.begin();h.assertRequest();assert.deepEqual(h.warnings,[]);});
test('no selected reader stops before authorization or request',async()=>{const h=harness({select:false});assert.equal(h.w.obMarketplaceSelectedId(),'');await assert.rejects(h.hold(),/Choose a reader/);h.begin();assert.deepEqual(h.warnings,['Choose a reader to continue.']);assert.equal(h.posts('/api/sessions/request').length,0);});
test('paid reader remains paid after a free owner refresh',async()=>{const h=harness({ownerRate:0});h.w.applyExpert(h.owner);assert.equal(h.w.obLiveBookingRate('chat'),2);h.begin();assert.equal(h.posts('/api/sessions/request').length,0);await h.hold();h.begin();h.assertRequest();});
test('refresh preserves the reader identity, image and quoted rate',()=>{const h=harness();h.w.applyExpert(h.owner);h.w.refreshPreSessionExpertIdentity();assert.equal(h.h.document.getElementById('presess-expert-name').textContent,h.reader.display_name);assert(h.h.document.getElementById('presess-expert-avatar').style.backgroundImage.includes(h.reader.avatar_url));assert.equal(h.w.OB_RATE_POLICY.ownerRate(h.w._currentExpert,'chat'),2);});
test('saved card checkout authorizes once then Begin sends the reader request',async()=>{const h=harness();h.w.Stripe=()=>({});await h.w.bovAuthorize();h.begin();h.assertRequest();assert.equal(h.posts('/api/payments/methods/setup').length,0);});
test('wallet checkout authorizes once then Begin sends the reader request',async()=>{
  const h=harness(),handlers={};
  const stripe={elements:()=>({submit:async()=>({}),create:()=>({on:(event,fn)=>{handlers[event]=fn;},mount(){},destroy(){},unmount(){}})}),confirmSetup:async()=>({setupIntent:{payment_method:'pm_test'}})};
  h.w.Stripe=()=>stripe;
  const owner={principal:h.w.OB_CLIENT_CONTEXT.capture('test').principal,expertId:'owner'};
  const bound=h.w.OB_STRIPE_PAYMENT_CLIENT.create(h.w.Stripe,config,owner,{allowLegacyPlatform:true});
  vm.runInContext(wallet,h.w);
  h.w._obSaveDefaultPaymentMethod=async()=>{};
  h.w._obMountBovWallet(bound);await settle();handlers.click({expressPaymentType:'apple_pay',resolve(){},reject(){}});
  handlers.confirm({expressPaymentType:'apple_pay',paymentFailed:e=>h.warnings.push(e)});await settle();
  h.begin();h.assertRequest();
});
test('prepaid reader sends reader and credit mode without a hold',()=>{const h=harness({credit:'prepaid'});h.begin();h.assertRequest(false);});
test('paid single-expert business keeps owner authorization and request',async()=>{const h=harness({market:false});await h.hold();h.begin();h.assertRequest();});

test('the originally selected per-minute price survives a catalog refresh between card verification and Begin',async()=>{
  const h=harness({readerRate:1});await h.hold();
  assert.equal(h.posts('/api/payments/authorize')[0].quoted_rate_cents,100);
  h.reader.chat_pm=2;h.w.applyExpert(h.owner);assert.equal(h.w.obLiveBookingRate('chat'),1);
  h.begin();h.assertRequest();assert.equal(h.posts('/api/sessions/request')[0].quoted_rate_cents,100);
});
test('a stale checkout asks for review without a second verification or an admission request',async()=>{
  const h=harness({readerRate:1,rejectStale:true});h.reader.chat_pm=2;
  await assert.rejects(h.hold(),{code:'marketplace_reader_requote_required'});
  h.begin();assert.equal(h.posts('/api/payments/authorize').length,1);assert.equal(h.posts('/api/sessions/request').length,0);
  h.w.chooseLiveReaderRate(h.reader,'chat');await h.hold();
  assert.equal(h.posts('/api/payments/authorize')[1].quoted_rate_cents,200);
  assert.notEqual(h.posts('/api/payments/authorize')[1].authorization_request_id,h.posts('/api/payments/authorize')[0].authorization_request_id);
});
test('mismatched provider authorization response cannot establish a session or silently change its rate',async()=>{
  const h=harness({readerRate:1,echoRate:200});
  await assert.rejects(h.hold());assert.equal(h.posts('/api/payments/authorize/cancel').length,1);
  h.begin();assert.equal(h.posts('/api/sessions/request').length,0);
});
test('free and prepaid admission carry the selected price without creating a card authorization',()=>{
  for(const opts of [{ownerRate:0,readerRate:0},{credit:'prepaid',readerRate:1}]){
    const h=harness(opts);h.reader.chat_pm=2;h.w.applyExpert(h.owner);
    h.begin();h.assertRequest(false);
  }
});

test('public reader tiles and directory icons reflect mixed and full channel capacity without marking the reader offline',()=>{
  const reader={id:'r',is_online:true,reader_presence_status:'available',chat_enabled:true,voice_enabled:true,video_enabled:true,
    reader_channel_available:{chat:true,voice:false,video:false}};
  const ui={attr:String,esc:String,actionSvg:()=>'',channelSvg:()=>'',channelPrice:()=>'$1.00/min',marketplaceFreeCopy:()=>'',miniName:()=>'Reader'};
  vm.runInNewContext(between('  function miniEnabled(mini, key){','  function activeMiniExperts(){')+
    between('  function channelIcon(ch, mini){','  function channelPrice(mini, ch){')+
    between('  function profileLiveAction(mini, channel, label){','  function profileSecondaryAction(opts){'),ui);
  for(const channel of ['chat','voice','video']){
    assert.equal(ui.profileLiveAction(reader,channel,channel).includes(' disabled'),channel!=='chat');
    assert.equal(ui.channelIcon(channel,reader).includes(' off'),channel!=='chat');
  }
  assert.equal(ui.miniStatus(reader).label,'Online');
  reader.reader_channel_available.chat=false;
  for(const channel of ['chat','voice','video']){
    assert.match(ui.profileLiveAction(reader,channel,channel),/disabled/);
    assert.match(ui.channelIcon(channel,reader),/ off/);
  }
  assert.equal(ui.miniStatus(reader).label,'Online · unavailable');
  reader.is_online=false;assert.equal(ui.miniStatus(reader).label,'Offline');
});

test('lost authorization response retries only its original reader, request ID and displayed rate',async()=>{
  const h=harness({readerRate:1,loseFirst:'/api/payments/authorize'});
  await assert.rejects(h.hold());const first=h.posts('/api/payments/authorize')[0];
  h.reader.chat_pm=2;h.w.chooseLiveReaderRate(h.reader,'chat');assert.equal(h.w.obLiveBookingRate('chat'),1);
  await h.hold();const second=h.posts('/api/payments/authorize')[1];
  assert.deepEqual(second,first);assert.equal(second.quoted_rate_cents,100);
  h.begin();assert.equal(h.posts('/api/sessions/request')[0].authorization_request_id,first.authorization_request_id);
});
test('lost Begin response retains the original card ID and quote after a price change',async()=>{
  const h=harness({readerRate:1,loseFirst:'/api/sessions/request'});await h.hold();
  h.begin();await settle();const first=h.posts('/api/sessions/request')[0];
  h.reader.chat_pm=0;h.w.chooseLiveReaderRate(h.reader,'chat');assert.equal(h.w.obLiveBookingRate('chat'),1);
  h.begin();await settle();assert.deepEqual(h.posts('/api/sessions/request')[1],first);
  assert.equal(h.posts('/api/payments/authorize').length,1);assert.equal(first.quoted_rate_cents,100);
});
test('legacy response without quote releases only its returned hold and blocks another attempt while release is pending',async()=>{
  const h=harness({readerRate:1,legacyApi:true,cancelPending:true});
  await assert.rejects(h.hold(),{code:'session_authorization_release_pending'});
  const [issued]=h.posts('/api/payments/authorize'),[release]=h.posts('/api/payments/authorize/cancel');
  assert.equal(release.authorization_request_id,issued.authorization_request_id);assert.equal(release.payment_intent_id,'pi_synthetic');
  await assert.rejects(h.hold(),{code:'session_authorization_release_pending'});h.begin();
  assert.equal(h.posts('/api/payments/authorize').length,1);assert.equal(h.posts('/api/sessions/request').length,0);
});

test('a mismatched reader returned from authorization is held for reconciliation without canceling its intent',async()=>{
  const h=harness({foreign:true});
  await assert.rejects(h.hold(),{code:'reader_payment_reconciliation_required'});
  await assert.rejects(h.hold(),/support/);h.begin();
  assert.equal(h.posts('/api/payments/authorize').length,1);assert.equal(h.posts('/api/payments/authorize/cancel').length,0);
  assert.equal(h.posts('/api/sessions/request').length,0);
});
test('profile CTA binds the displayed price before checkout and rechecks channel capacity after a queued click',()=>{
  const h=harness(),w=h.w,timers=[],opened=[],notices=[];
  Object.assign(w,{marketplaceSiteEnabled:()=>true,miniName:m=>m.display_name,notify:msg=>notices.push(msg),
    renderPublicPicker(){},selectCoreChannel(){},scheduleMarketplaceOverlaySync(){},setTimeout:fn=>timers.push(fn),
    openBookingOverlay:channel=>opened.push(channel)});
  w.state.publicActionSequence=0;w.state.publicGeneration=1;w.state.publicOwnerKey='business';
  vm.runInContext(between('  function advancePublicActionIntent(){','  function publicShellRenderPending(){')+
    between('  function miniEnabled(mini, key){','  function activeMiniExperts(){')+
    between('window.obMarketplaceStartMini = function(id, channel){','window.obMarketplaceBookLater ='),w);
  h.reader.reader_channel_available={chat:false};w.obMarketplaceStartMini(h.reader.id,'chat');
  assert.equal(timers.length,0);assert.match(notices.at(-1),/currently unavailable/);
  h.reader.reader_channel_available.chat=true;w.obMarketplaceStartMini(h.reader.id,'chat');
  h.reader.reader_channel_available.chat=false;timers.shift()();assert.equal(opened.length,0);
  h.reader.reader_channel_available.chat=true;w.obMarketplaceStartMini(h.reader.id,'chat');h.reader.chat_pm=3;
  timers.shift()();assert.deepEqual(opened,['chat']);assert.equal(w.obMarketplaceLiveQuote(h.reader.id,'chat').cents,200);
});

test('same-account reload recovers the acknowledged rate and deterministic request after an ambiguous Begin',async()=>{
  const previous=harness({readerRate:1,loseFirst:'/api/sessions/request'});await previous.hold();previous.begin();await settle();
  const saved=previous.w.sessionStorage.getItem('ob_live_authorization'),prior=previous.posts('/api/sessions/request')[0];
  const restored=harness({readerRate:3,storedAuthorization:saved});
  assert.equal(restored.w.obLiveBookingRate('chat'),1);restored.begin();await settle();
  assert.deepEqual(restored.posts('/api/sessions/request')[0],prior);assert.equal(restored.posts('/api/payments/authorize').length,0);
});
test('scheduled booking and package selection keep their established payment paths with a reader selected',async()=>{
  const booked=harness();await booked.hold({bookingId:'booked-1'});
  const [auth]=booked.posts('/api/payments/authorize');
  assert.equal(auth.booking_id,'booked-1');assert.equal(auth.quoted_rate_cents,undefined);assert.equal(auth.currency,undefined);
  const pkg=harness({credit:'session_package'});pkg.w.obCreditCurrentSessionRequestMode=()=>'session_package';
  pkg.begin();assert.equal(pkg.posts('/api/sessions/request').length,0);assert.equal(pkg.posts('/api/payments/authorize').length,0);
});

const uncertainResponses={
  '502 HTML':()=>({ok:false,status:502,json:async()=>{throw new SyntaxError('HTML gateway body');}}),
  '500 with JSON error':()=>({ok:false,status:500,json:async()=>({code:'session_authorization_failed',error:'Upstream unavailable'})}),
  'truncated success':()=>({ok:true,status:200,json:async()=>{throw new SyntaxError('truncated');}}),
  'incomplete success':()=>({ok:true,status:200,json:async()=>({status:'requires_capture',session:{status:'pending'}})})
};
for(const [label,uncertainResponse] of Object.entries(uncertainResponses)){
  test(label+' after Verify retains the same request and quote through a fresh selection and retry',async()=>{
    const h=harness({readerRate:1,loseFirst:'/api/payments/authorize',uncertainResponse});
    await assert.rejects(h.hold(),{code:'reader_checkout_outcome_unknown'});
    const [original]=h.posts('/api/payments/authorize');
    assert.equal(h.w.obSessionAuthorizationState.phase,'retryable');assert.ok(original.authorization_request_id);
    h.reader.chat_pm=3;h.w.chooseLiveReaderRate(h.reader,'chat');
    await h.hold();const requests=h.posts('/api/payments/authorize');assert.equal(requests.length,2);assert.deepEqual(requests[1],original);
    assert.equal(requests[1].quoted_rate_cents,100);assert.equal(h.posts('/api/payments/authorize/cancel').length,0);
  });
  test(label+' after Begin retains the original authorization and amount across a changed price',async()=>{
    const h=harness({readerRate:1,loseFirst:'/api/sessions/request',uncertainResponse});
    await h.hold();h.begin();await settle();
    assert.match(h.warnings.at(-1),/same reader, price and payment request/);
    h.reader.chat_pm=3;h.w.chooseLiveReaderRate(h.reader,'chat');
    assert.equal(h.w.obLiveBookingRate('chat'),1);
    assert.equal((await h.w.obCancelSessionAuthorization('page_closed_before_session')).confirmed,false);
    h.begin();await settle();const attempts=h.posts('/api/sessions/request');
    assert.equal(attempts.length,2);assert.deepEqual(attempts[1],attempts[0]);assert.equal(attempts[1].quoted_rate_cents,100);
    assert.equal(h.posts('/api/payments/authorize').length,1);assert.equal(h.posts('/api/payments/authorize/cancel').length,0);
  });
}
test('uncertain reader payment prevents a different target or prepaid session from bypassing resolution',async()=>{
  const h=harness({readerRate:1,loseFirst:'/api/sessions/request',uncertainResponse:uncertainResponses['502 HTML']});
  await h.hold();h.begin();await settle();h.w.obMarketplaceSelectedId=()=>'other-reader';
  h.w.obCreditCurrentSessionRequestMode=()=>'prepaid';h.begin();await settle();
  assert.match(h.warnings.at(-1),/original reader/);assert.equal(h.posts('/api/sessions/request').length,1);
  assert.equal(h.posts('/api/payments/authorize').length,1);assert.equal(h.posts('/api/payments/authorize/cancel').length,0);
});

test('a delayed retry recognizes its already completed session without a new charge or request',async()=>{
  const h=harness({readerRate:1,loseFirst:'/api/sessions/request',uncertainResponse:uncertainResponses['502 HTML'],existingStatus:'ended'});
  await h.hold();h.begin();await settle();h.reader.chat_pm=2;h.w.chooseLiveReaderRate(h.reader,'chat');h.begin();await settle();
  const starts=h.posts('/api/sessions/request');assert.equal(starts.length,2);assert.deepEqual(starts[0],starts[1]);
  assert.match(h.warnings.at(-1),/Open My Sessions/);assert.equal(h.w.obSessionAuthorizationState.phase,'idle');
  assert.equal(h.posts('/api/payments/authorize').length,1);assert.equal(h.posts('/api/payments/authorize/cancel').length,0);
});

function deferred(){let resolve;const promise=new Promise(done=>{resolve=done;});return {resolve,promise};}
const json=(data,status=200)=>({ok:status>=200&&status<300,status,json:async()=>data});
function readerSession(id,status,extra={}){
  return {id,status,channel:'chat',client_id:'client-a',expert_id:'owner',marketplace_expert_id:'reader-7',
    payment_authorization:{amount_cents:500,currency:'usd',status:'approved'},...extra};
}
const waitingCancel=html.match(/class="ob-cancel-wait" onclick="([^"]+)"/)[1];
const clickWaitingCancel=w=>vm.runInContext(waitingCancel,w);
test('normal waiting Cancel retains an unresolved Begin across 502, profile changes, and unproven cancellation',async()=>{
  const reply=deferred();const h=harness({readerRate:1,loseFirst:'/api/sessions/request',uncertainResponse:()=>reply.promise,
    routeReply:path=>path.startsWith('/api/sessions/')&&path!=='/api/sessions/request'?json({error:'gateway'},503):null});
  await h.hold();h.begin();await settle();await clickWaitingCancel(h.w);
  assert.equal(h.w.obSessionAuthorizationState.phase,'binding');assert.equal(h.w.obSessionAuthorizationState.cancelRequested,true);
  assert.equal(h.posts('/api/payments/authorize/cancel').length,0);
  reply.resolve(uncertainResponses['502 HTML']());await settle();h.reader.chat_pm=3;h.w.chooseLiveReaderRate(h.reader,'chat');
  await assert.rejects(h.hold());h.begin();await settle();
  assert.equal(h.posts('/api/payments/authorize').length,1);assert.equal(h.posts('/api/sessions/request').length,1);
  assert.equal(h.w.obSessionAuthorizationState.requestId,h.posts('/api/sessions/request')[0].authorization_request_id);
  assert.equal(h.w.obSessionAuthorizationState.readerQuote.cents,100);
});
test('busy Verify cannot be bypassed by prepaid Begin, and quarantine cannot be cleared by generic Cancel',async()=>{
  const reply=deferred(),h=harness({readerRate:1,loseFirst:'/api/payments/authorize',uncertainResponse:()=>reply.promise});
  const work=h.hold();await settle();h.w.obCreditCurrentSessionRequestMode=()=>'prepaid';h.begin();await settle();
  assert.equal(h.posts('/api/sessions/request').length,0);reply.resolve(uncertainResponses['502 HTML']());await assert.rejects(work);
  const bad=harness({foreign:true});await assert.rejects(bad.hold());const heldId=bad.w.obSessionAuthorizationState.requestId;
  const result=await bad.w.obCancelSessionAuthorization('client_abandoned');
  assert.equal(result.confirmed,false);assert.equal(bad.w.obSessionAuthorizationState.phase,'reconciliation');
  assert.equal(bad.w.obSessionAuthorizationState.requestId,heldId);assert.equal(bad.posts('/api/payments/authorize/cancel').length,0);
});
test('unrelated receipt, 31-minute age and temporary account change preserve only the original client payment operation',async()=>{
  const h=harness({readerRate:1,loseFirst:'/api/sessions/request',uncertainResponse:uncertainResponses['502 HTML']});
  await h.hold();h.begin();await settle();const id=h.w.obSessionAuthorizationState.requestId;
  const screen=h.h.document.createElement('div');screen.id='screen-A5';h.h.body.append(screen);
  h.w.obCreditEnhanceReceipt({id:'unrelated',status:'ended'});assert.equal(h.w.obSessionAuthorizationState.requestId,id);
  const saved=JSON.parse(h.w.sessionStorage.getItem('ob_live_authorization'));saved.savedAt=Date.now()-31*60*1000;
  const old=harness({readerRate:3,storedAuthorization:JSON.stringify(saved)});assert.equal(old.w.obSessionAuthorizationState.requestId,id);
  assert.equal(old.w.obLiveBookingRate('chat'),1);
  const other='e30.'+Buffer.from(JSON.stringify({id:'client-b',role:'client'})).toString('base64url')+'.synthetic';
  h.w.OB_CLIENT_CONTEXT.install(other,null);assert.equal(h.w.obSessionAuthorizationState.requestId,'');
  assert.equal(h.w.sessionStorage.getItem('ob_live_authorization'),null);assert.equal(h.posts('/api/payments/authorize/cancel').length,0);
  h.w.OB_CLIENT_CONTEXT.install(token,null);assert.equal(h.w.obSessionAuthorizationState.requestId,id);
  assert.equal(h.w.obSessionAuthorizationState.interruptedBinding,true);
});
for(const status of ['pending','active','ended']){
  test('waiting Cancel reconciles a late '+status+' session by its exact authorized ID and scope',async()=>{
    const joined=deferred(),opens=[];let id;
    const h=harness({loseFirst:'/api/sessions/request',uncertainResponse:()=>joined.promise,routeReply:(path)=>{
      if(path==='/api/sessions/'+id)return json({session:readerSession(id,status),messages:[]});
      if(path==='/api/sessions/'+id+'/decline')return json({success:true});
    }});
    h.w.openClientChat=(sessionId)=>opens.push(sessionId);await h.hold();id=h.w.obSessionAuthorizationState.requestId;h.begin();await settle();
    h.w._obPendingSessId='stale-global';await clickWaitingCancel(h.w);
    joined.resolve(json({existing:status==='ended',session:readerSession(id,status)}));await settle();
    assert.equal(h.posts('/api/sessions/request').length,1);assert.equal(h.posts('/api/sessions/stale-global/decline').length,0);
    assert.equal(h.posts('/api/sessions/'+id+'/decline').length,status==='pending'?1:0);
    assert.equal(h.posts('/api/payments/authorize/cancel').length,0);assert.deepEqual(opens,status==='active'?[id]:[]);
    assert.equal(h.w.obSessionAuthorizationState.phase,status==='active'?'bound':'idle');
  });
}
test('unmatched or unproven detail cannot decline a session, release its card, or forget the request',async()=>{
  for(const extra of [{client_id:'client-b'},{expert_id:'foreign-business'},{marketplace_expert_id:'foreign-reader'},{payment_authorization:null},{channel:'video'}]){
    const h=harness({loseFirst:'/api/sessions/request',uncertainResponse:uncertainResponses['502 HTML'],
      routeReply:path=>path.startsWith('/api/sessions/')&&path!=='/api/sessions/request'?json({session:readerSession(path.split('/').at(-1),'pending',extra)}):null});
    await h.hold();h.begin();await settle();const id=h.w.obSessionAuthorizationState.requestId;await clickWaitingCancel(h.w);
    assert.equal(h.w.obSessionAuthorizationState.requestId,id);assert.equal(h.posts('/api/sessions/'+id+'/decline').length,0);
    assert.equal(h.posts('/api/payments/authorize/cancel').length,0);assert.equal(h.w.obSessionAuthorizationState.cancelRequested,true);
  }
});
test('real participant detail and authorization projection provide sufficient ownership proof to cancel only a matching reader session',
  {skip:!process.env.TEST_BACKEND_ROOT},async()=>{
  const root=resolve(process.env.TEST_BACKEND_ROOT),load=createRequire(import.meta.url);
  const api=readFileSync(root+'/routes/sessions.js','utf8');
  const start=api.indexOf("router.get('/:id', requireAuth, async (req, res) => {");
  const end=api.indexOf("\nrouter.post('/:id/messages/read'",start);
  assert.ok(start>0&&end>start);
  const projection=load(root+'/lib/externalPayloads.js'),authProject=load(root+'/lib/clientSessionAuthorization.js').project;
  let source,authRecord,handler,reads=[];
  const dependencies={router:{get:(route,middleware,fn)=>{assert.equal(route,'/:id');handler=fn;}},requireAuth(){},
    miniScope:()=>null,cache:{get:()=>null,set(){}},HOT_READ_CACHE_TTL_MS:500,
    sessionRepository:{getSessionDetailById:id=>{reads.push(id);return id===source.id?source:null;},getSessionHistory:()=>assert.fail('history was requested')},
    userIsSessionParticipant:(row,user)=>row.client_id===user.id,userIsSessionExpert:()=>false,
    paidSessionMoney:()=>0,toNumber:x=>Number(x)||0,withSessionRequestExpiry:x=>x,enrichFreeIntroEligibility:x=>x,
    externalPayloads:projection,require:name=>{assert.equal(name,'../lib/clientSessionAuthorization');return {forSession:row=>authProject(row,authRecord)};},
    logSessionFailure:()=>assert.fail('session detail failed')};
  vm.runInNewContext(api.slice(start,end),dependencies);
  const h=harness({loseFirst:'/api/sessions/request',uncertainResponse:uncertainResponses['502 HTML'],
    routeReply:async(path,init)=>{
      if(path==='/api/sessions/'+source?.id){
        let code=200,body;
        await handler({params:{id:source.id},query:{include_messages:'0'},user:{id:'client-a',role:'client'}},
          {status:s=>{code=s;},json:d=>{body=d;}});
        return json(body,code);
      }
      if(path==='/api/sessions/'+source?.id+'/decline'){assert.equal(init.method,'POST');return json({success:true});}
    }});
  await h.hold();const id=h.w.obSessionAuthorizationState.requestId;
  source={id,client_id:'client-a',expert_id:'owner',marketplace_expert_id:'reader-7',channel:'chat',status:'pending',
    payment_authorization_id:id,stripe_pi_id:'pi_synthetic',stripe_mode:'test',rate_per_min:2};
  authRecord={id,session_id:id,client_id:'client-a',expert_id:'owner',marketplace_expert_id:'reader-7',channel:'chat',
    payment_intent_id:'pi_synthetic',stripe_mode:'test',currency:'usd',amount_cents:500,status:'consumed'};
  h.begin();await settle();authRecord.payment_intent_id='not-this-hold';
  await clickWaitingCancel(h.w);assert.equal(h.posts('/api/sessions/'+id+'/decline').length,0);
  authRecord.payment_intent_id='pi_synthetic';await clickWaitingCancel(h.w);
  assert.deepEqual(reads,[id,id]);assert.equal(h.posts('/api/sessions/'+id+'/decline').length,1);assert.equal(h.w.obSessionAuthorizationState.phase,'idle');
});
test('missing session can release only the exact unconsumed hold, and unconfirmed release keeps every alternative blocked',async()=>{
  const cancel=deferred();let id;
  const h=harness({loseFirst:'/api/sessions/request',uncertainResponse:uncertainResponses['502 HTML'],
    routeReply:(path)=>path==='/api/sessions/'+id?json({error:'Session not found'},404):
      path==='/api/payments/authorize/cancel'?cancel.promise:undefined});
  await h.hold();id=h.w.obSessionAuthorizationState.requestId;h.begin();await settle();
  const pending=clickWaitingCancel(h.w);await settle();
  h.w.obCreditCurrentSessionRequestMode=()=>'prepaid';h.begin();
  assert.equal(h.posts('/api/sessions/request').length,1);
  h.w.obCreditCurrentSessionRequestMode=()=>'minute';await assert.rejects(h.hold());
  const [release]=h.posts('/api/payments/authorize/cancel');assert.equal(release.authorization_request_id,id);assert.equal(release.payment_intent_id,'pi_synthetic');
  cancel.resolve(json({canceled:false,already_final:false,pending:true}));await pending;
  assert.equal(h.w.obSessionAuthorizationState.requestId,id);assert.equal(h.w.obSessionAuthorizationState.phase,'cancel_retry');
  assert.equal(h.posts('/api/payments/authorize').length,1);
});
test('late cancellation completion from a signed-out account cannot clear a different client’s newer authorization',async()=>{
  const released=deferred();let a,scope;
  const h=harness({routeReply:(path)=>path==='/api/payments/authorize/cancel'?released.promise:undefined});
  await h.hold();a=h.w.obSessionAuthorizationState.requestId;scope=h.w.obSessionAuthorizationState.accountKey;
  const waiting=clickWaitingCancel(h.w);await settle();assert.equal(h.w.obSessionAuthorizationState.phase,'cancelling');
  const b='e30.'+Buffer.from(JSON.stringify({id:'client-b',role:'client'})).toString('base64url')+'.synthetic';
  h.w.OB_CLIENT_CONTEXT.install(b,null);await h.hold({token:b});const second=h.w.obSessionAuthorizationState.requestId;assert.notEqual(second,a);
  released.resolve(json({canceled:true}));await waiting;
  assert.equal(h.w.obSessionAuthorizationState.requestId,second);assert.equal(h.w.obSessionAuthorizationState.phase,'ready');
  assert.equal(h.w.obReleaseLocalSessionAuthorization(a),false);
  const durable=JSON.parse(h.w.sessionStorage.getItem('ob_reader_checkout_v1:'+scope));
  assert.equal(durable.requestId,a);assert.equal(durable.cancelRequested,true);
  h.w.OB_CLIENT_CONTEXT.install(token,null);
  assert.equal(h.w.obSessionAuthorizationState.requestId,a);assert.equal(h.w.obSessionAuthorizationState.phase,'cancel_retry');
});
test('a matching authoritative receipt resolves only its own bound session',async()=>{
  const h=harness();const screen=h.h.document.createElement('div');screen.id='screen-A5';h.h.body.append(screen);
  await h.hold();h.begin();await settle();const id=h.w.obSessionAuthorizationState.requestId;assert.equal(h.w.obSessionAuthorizationState.phase,'bound');
  h.w.obCreditEnhanceReceipt({id:'previous',status:'ended'});assert.equal(h.w.obSessionAuthorizationState.requestId,id);
  h.w.obCreditEnhanceReceipt({id,status:'ended'});assert.equal(h.w.obSessionAuthorizationState.phase,'idle');
  assert.equal(h.posts('/api/payments/authorize/cancel').length,0);
});

test('an unrecognized 404 while locating the original session leaves the unresolved hold untouched',async()=>{
  let id;
  const h=harness({loseFirst:'/api/sessions/request',uncertainResponse:uncertainResponses['502 HTML'],
    routeReply:path=>path==='/api/sessions/'+id?json({error:'proxy route not found'},404):null});
  await h.hold();id=h.w.obSessionAuthorizationState.requestId;h.begin();await settle();await clickWaitingCancel(h.w);
  assert.equal(h.posts('/api/payments/authorize/cancel').length,0);assert.equal(h.w.obSessionAuthorizationState.requestId,id);
});
