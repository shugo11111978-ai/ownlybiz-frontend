import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
let checks=0;
const equal=(actual,expected)=>{checks++;assert.deepEqual(actual,expected);};
const ok=value=>{checks++;assert(value);};
function between(start,end){
  const first=html.indexOf(start),last=html.indexOf(end,first);
  ok(first>=0&&last>first);return html.slice(first,last);
}
const creditSource=between('  function setNodeVisible(node, visible){','  window.obBookingPaymentMode = function(mode){');
const modeSource=between('  function paymentMode(){','  function expertBillingLabel(sess,free){');
const savedStateSource=between('  var savedPayment={loaded:false','  function clearClientRtcMediaAndTimers(){');
const presentationSource=between('  function ensureSavedPaymentUi(){','  var mainLaunchTimers=[];');
const staticIds=['bov-pay-explainer','bov-wallet-section','bov-card-label','bov-card-element','bov-card-error','bov-pay-btn'];
for(const id of staticIds){
  const tag=html.match(new RegExp('<[^>]+\\bid="'+id+'"[^>]*>'))?.[0];
  ok(tag?.includes('data-ob-minute-payment-only'));
}
ok(/<label class="ob-save-payment-choice" data-ob-minute-payment-only><input id="bov-save-for-future" type="checkbox" autocomplete="off">/.test(html));
ok(html.includes('#booking-overlay.ob-credit-mode-topup [data-ob-minute-payment-only],#booking-overlay [data-ob-minute-payment-only][hidden]{display:none!important}'));
ok(presentationSource.includes("panel.setAttribute('data-ob-minute-payment-only','')"));
ok(creditSource.includes("window.obRenderBookingPaymentChoice==='function'"));

function pending(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}
function harness(){
  const nodes=new Map(),requests=[],timers=new Map(),calls={focus:0,wallet:0,reset:0,promo:0};
  let timerId=0,identity={token:'token-client-a',expertId:'expert-ca',generation:1};
  function node(tag='DIV',id=''){
    let nodeId='';const attributes=new Map(),classes=new Set();
    const value={tagName:tag,hidden:false,disabled:false,textContent:'',style:{display:''},dataset:{},children:[],
      classList:{toggle(name,enabled){if(enabled)classes.add(name);else classes.delete(name);},contains:name=>classes.has(name)},
      setAttribute(name,content){attributes.set(name,String(content));},getAttribute:name=>attributes.get(name),
      hasAttribute:name=>attributes.has(name),addEventListener(){},append(...items){value.children.push(...items);},
      insertBefore(item,before){value.children.splice(value.children.indexOf(before),0,item);},
      querySelectorAll(selector){assert.equal(selector,'[data-ob-minute-payment-only]');return [...nodes.values()].filter(item=>item.hasAttribute('data-ob-minute-payment-only'));},
      focus(){calls.focus++;},replaceChildren(){value.children=[];value.textContent='';}
    };
    Object.defineProperty(value,'id',{get:()=>nodeId,set(next){if(nodeId)nodes.delete(nodeId);nodeId=next;if(next)nodes.set(next,value);}});
    value.id=id;return value;
  }
  const step=node('DIV','bov-step2');
  for(const id of [...staticIds,'minute-footer']){const item=node(id==='bov-card-label'?'LABEL':'DIV',id);item.setAttribute('data-ob-minute-payment-only','');step.append(item);}
  const choice=node('LABEL','save-choice-label');choice.setAttribute('data-ob-minute-payment-only','');step.append(choice);
  const optIn=node('INPUT','bov-save-for-future');optIn.parentElement=choice;optIn.checked=false;choice.append(optIn);
  nodes.get('bov-card-element').previousElementSibling=nodes.get('bov-card-label');
  nodes.get('bov-card-error').style.display='none';
  node('DIV','booking-overlay');node('H2','bov-pay-title');node('DIV','ob-credit-booking-empty-note');
  node('DIV','bov-wallet-button');
  const prepaid=node('DIV','ob-credit-booking-topup');prepaid.textContent='Due today $10.00 · Pay $10.00';step.append(prepaid);
  const window={_bovStripe:{},_bovCardElement:{focus(){calls.focus++;}},_obMountBovWallet(){calls.wallet++;},
    OB_STRIPE_PAYMENT_CLIENT:{scopeForResponse(data){if(data.invalid)throw Error('invalid payment scope');return data.payment_scope||null;}}};
  const document={getElementById:id=>nodes.get(id)||null,querySelectorAll:()=>[],createElement:tag=>node(tag.toUpperCase())};
  const context=vm.createContext({window,document,AbortController,BASE:'https://fixture.invalid',
    SAVED_PAYMENT_READINESS_TIMEOUT_MS:8000,DISCLOSURE_TITLE:'Pay only for the time you use.',
    authorizationPolicy:{copy:()=>'$5.00 is a temporary authorization'},
    setTimeout(fn,ms){timers.set(++timerId,{fn,ms});return timerId;},clearTimeout(id){timers.delete(id);},
    resetCreditPaymentMount(){calls.reset++;},sessionPromoStatus(){calls.promo++;},renderCancellationRecovery(){throw Error('unexpected recovery');},
    authToken:()=>identity.token,currentExpertId:()=>identity.expertId,
    accountKeyForToken:token=>token,currentAccountKey:()=>identity.token,
    captureClientContext:(_name,extra)=>({...identity,...extra}),
    clientContextCurrent:owner=>owner.token===identity.token&&owner.generation===identity.generation&&owner.expertId===identity.expertId,
    responseJson:response=>Promise.resolve(response.data),
    fetch(url,options){const request=pending();requests.push({url,options,...request});return request.promise;}
  });
  vm.runInContext('(function(){var state={bookingPayMode:"minute",promoRequest:0};'+creditSource+'\nwindow.testChoose=setBookingPaymentMode;})();',context);
  vm.runInContext('(function(){var state={phase:"idle"};'+modeSource+savedStateSource+presentationSource+
    '\nwindow.testPayment={refresh:refreshSavedPaymentStatus,sync:syncPaymentCopy,reset:resetSavedPaymentState,saved:savedPayment};})();',context);
  const api=window.testPayment;
  return {window,nodes,requests,calls,timers,api,choose:window.testChoose,
    async respond(index,{saved=true,ok=true,invalid=false}={}){
      requests[index].resolve({ok,data:{mode:'test',has_saved_payment_method:saved,invalid}});await Promise.resolve();await Promise.resolve();
    },
    async reject(index){requests[index].reject(Error('offline fixture'));await Promise.resolve();await Promise.resolve();},
    identity(next){identity={...identity,...next,generation:identity.generation+1};},
    flush(ms){for(const [id,timer]of [...timers])if(timer.ms===ms){timers.delete(id);timer.fn();}},
    hidden(id){const item=nodes.get(id);return item.hidden||item.style.display==='none'||(nodes.get('booking-overlay').classList.contains('ob-credit-mode-topup')&&item.hasAttribute('data-ob-minute-payment-only'));}
  };
}

function prepaidOnly(h){
  equal(h.nodes.get('bov-pay-title').textContent,'Add prepaid credit');
  for(const id of [...staticIds,'minute-footer','ob-saved-payment-option'])equal(h.hidden(id),true);
  equal(h.nodes.get('ob-credit-booking-topup').hidden,false);
  equal(h.nodes.get('ob-credit-booking-topup').textContent,'Due today $10.00 · Pay $10.00');
}
function minute(h,saved){
  equal(h.nodes.get('bov-pay-title').textContent,'Confirm payment method');
  equal(h.hidden('minute-footer'),false);equal(h.hidden('bov-pay-explainer'),false);
  equal(h.hidden('bov-pay-btn'),false);equal(h.hidden('ob-saved-payment-option'),!saved);
  equal(h.hidden('bov-card-label'),saved);equal(h.hidden('bov-card-element'),saved);
  equal(h.nodes.get('bov-pay-btn').textContent,saved?'Verify saved payment & Continue →':'Verify payment & Continue →');
}

// The actual selected-mode owner controls all minute-only presentation. It does
// not clear a saved-card choice, modify the prepaid amount, or start a payment.
const known=harness(),ready=known.api.refresh(true);await known.respond(0);await ready;
known.choose('minute');minute(known,true);equal(known.requests.length,1);
known.choose('topup');prepaidOnly(known);equal(known.api.saved.useSaved,true);
known.choose('minute');minute(known,true);equal(known.requests.length,1);
known.window.obUseDifferentSessionCard();minute(known,false);known.flush(40);equal(known.calls.focus,1);
known.choose('topup');prepaidOnly(known);known.choose('minute');minute(known,false);
equal(known.api.saved.available,true);equal(known.requests.length,1);
const freshCheck=known.api.refresh(true);await known.respond(1);await freshCheck;
minute(known,false);equal(known.nodes.get('save-choice-label').hidden,false);
const choice=known.nodes.get('bov-save-for-future');choice.checked=true;
known.choose('topup');equal(choice.checked,false);equal(choice.parentElement.hidden,true);
known.choose('minute');choice.checked=true;known.window.obResetLiveCardChoice();equal(choice.checked,false);

// Late saved-method readiness (both outcomes, transport failure and malformed
// account context) must not resurrect authorization copy or the minute card.
for(const outcome of ['available','absent','http-error','invalid','reject']){
  const h=harness(),inflight=h.api.refresh(true);h.choose('topup');prepaidOnly(h);
  if(outcome==='reject')await h.reject(0);
  else await h.respond(0,{saved:outcome!=='absent',ok:outcome!=='http-error',invalid:outcome==='invalid'});
  await inflight;prepaidOnly(h);equal(h.calls.focus,0);
  h.api.sync();prepaidOnly(h);equal(h.requests.length,1);
  h.choose('minute');minute(h,outcome==='available');
}

// This is the actual syncPaymentCopy entry point used when entering step 2.
// Starting that refresh while prepaid is selected also stays in prepaid mode.
const sync=harness();sync.choose('topup');sync.api.sync();prepaidOnly(sync);
const syncPending=sync.api.saved.loading;await sync.respond(0);await syncPending;prepaidOnly(sync);
sync.choose('minute');minute(sync,true);

// Preserve the existing exact client/expert fencing, including a late success
// from a previous account while the new account has selected prepaid.
const stale=harness(),old=stale.api.refresh(true);stale.choose('topup');
stale.identity({token:'token-client-b'});stale.api.reset('token-client-b');
await stale.respond(0);await old;prepaidOnly(stale);equal(stale.api.saved.available,false);
equal(stale.api.saved.useSaved,false);stale.choose('minute');minute(stale,false);
const expert=harness(),expertOld=expert.api.refresh(true);expert.choose('topup');expert.identity({expertId:'expert-us'});
await expert.respond(0);await expertOld;prepaidOnly(expert);equal(expert.api.saved.available,false);

// A queued "different card" focus cannot focus a now-hidden minute form.
const focus=harness();focus.choose('minute');focus.window.obUseDifferentSessionCard();focus.choose('topup');
focus.flush(40);equal(focus.calls.focus,0);prepaidOnly(focus);
focus.window.obUseDifferentSessionCard();equal([...focus.timers.values()].filter(item=>item.ms===40).length,0);

// An existing verification operation retains its disabled button text. Package
// selection does not show minute authorization wording or change credit data.
const disabled=harness();disabled.nodes.get('bov-pay-btn').disabled=true;
disabled.nodes.get('bov-pay-btn').textContent='Verifying payment...';disabled.choose('topup');prepaidOnly(disabled);
disabled.choose('minute');equal(disabled.nodes.get('bov-pay-btn').textContent,'Verifying payment...');
disabled.window._obSelectedPaymentMode='session_package';disabled.window.obRenderBookingPaymentChoice();
equal(disabled.nodes.get('bov-pay-title').textContent,'Package session');equal(disabled.hidden('minute-footer'),true);
equal(disabled.nodes.get('ob-credit-booking-topup').textContent,'Due today $10.00 · Pay $10.00');

// Every mocked request above is readiness-only; these source owners neither
// create payments nor edit wallet amounts. No browser/provider calls are made.
for(const h of [known,sync,stale,expert,focus,disabled])for(const request of h.requests){
  ok(request.url.startsWith('https://fixture.invalid/api/payments/methods/status?expert_id='));
  equal(request.options.method,undefined);equal(request.options.cache,'no-store');
}
console.log(JSON.stringify({status:'PASS',checks,source:'actual isolated candidate index.html',externalProviderCalls:0,paymentWrites:0}));
