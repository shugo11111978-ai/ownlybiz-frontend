/* One owned Checkout Session view for written answers, tickets and packages.
 * Server reconciliation, never a client confirmation event, establishes payment. */
(function(root){
  'use strict';
  var active=null,sequence=0;
  function fail(message){return new Error(message||'The payment account could not be confirmed. Please reopen checkout.');}
  function node(state,name){return state.overlay.querySelector('[data-commerce="'+name+'"]');}
  function owned(state){try{return active===state&&!state.disposed&&state.path===root.location.pathname&&root.OB_CLIENT_CONTEXT.isCurrent(state.owner,{exactCredential:true})&&state.options.isCurrent();}catch(_){return false;}}
  function current(state){return !state.retired&&owned(state);}
  function status(state,message,kind){if(!current(state))return;var target=node(state,'status');target.textContent=message||'';target.className='ob-commerce-status'+(kind?' is-'+kind:'');}
  // Keep the original Elements mounted. This layer is local to its checkout,
  // so Stripe can still present any required authentication above the sheet.
  function progress(overlay,message){
    if(!overlay)return null;
    var panel=document.createElement('section');
    panel.className='ob-payment-progress';
    panel.setAttribute('role','status');
    panel.setAttribute('aria-live','polite');
    panel.innerHTML='<div><strong></strong><span>Please keep this page open.</span></div>';
    var label=panel.querySelector('strong');
    overlay.appendChild(panel);
    label.textContent=message;
    var sheet=overlay.firstElementChild;
    if(sheet && sheet!==panel)sheet.inert=true;
    return {update:function(copy){label.textContent=copy;},close:function(){
      panel.remove();
      if(sheet && !overlay.querySelector('.ob-payment-progress'))sheet.inert=false;
    }};
  }
  function checking(state,message){
    if(state.progress)state.progress.update(message);
    else state.progress=progress(state.overlay,message);
  }
  function finishCheck(state){
    if(state.progress){state.progress.close();state.progress=null;}
  }
  function destroyElements(state){(state.elements||[]).forEach(function(element){try{element.destroy();}catch(_){try{element.unmount();}catch(__){}}});state.elements=[];state.actions=null;state.checkout=null;state.stripe=null;}
  function lockPayment(state){
    // Stripe can resolve confirm before the native wallet finishes presenting
    // its result. Keep its iframe alive through the automatic summary return.
    if(state.walletConfirmation)node(state,'payment').inert=true;
    else{node(state,'payment').hidden=true;destroyElements(state);}
  }
  function notifyClose(state,reason){if(state.closeNotified)return;state.closeNotified=true;if(typeof state.options.onClose==='function')state.options.onClose(reason||'closed');}
  function releaseUnderlay(state){
    if(state.underlay){state.underlay.inert=false;state.underlay=null;}
  }
  function dispose(reason){var state=active;if(!state)return;state.disposed=true;active=null;finishCheck(state);destroyElements(state);if(state.owner.signal&&state.abortOwner)state.owner.signal.removeEventListener('abort',state.abortOwner);state.overlay.remove();releaseUnderlay(state);state.data=null;if(!state.retired&&state.restoreFocus&&state.restoreFocus.isConnected)state.restoreFocus.focus({preventScroll:true});notifyClose(state,reason);}
  function returnToSummary(state){
    if(!current(state)||!state.verified||state.options.returnOnVerified!==true)return;
    if(!state.walletConfirmation){dispose('verified');return;}
    // Return to the original summary without removing/hiding Stripe's iframe
    // while the native wallet is finishing. Ownership teardown still owns it.
    finishCheck(state);state.retired=true;state.busy=false;state.verifying=false;
    state.overlay.style.opacity='0';state.overlay.style.pointerEvents='none';state.overlay.inert=true;releaseUnderlay(state);
    if(state.restoreFocus&&state.restoreFocus.isConnected)state.restoreFocus.focus({preventScroll:true});
    state.overlay.setAttribute('aria-hidden','true');
    notifyClose(state,'verified');
  }
  function close(){var state=active;if(!state)return;if(state.busy){status(state,'Your payment is being checked. Please wait for the result.');return;}dispose('closed');}
  function assertResponse(data,owner){
    if(!data||!['embedded','hosted','complete'].includes(data.checkout_ui)||data.stripe_mode!==owner.mode||!/^cs_(test|live)_[A-Za-z0-9]+$/.test(data.checkout_session_id||'')||!data.checkout_session_id.startsWith('cs_'+owner.mode+'_'))throw fail();
    if(data.checkout_ui==='embedded'&&(typeof data.client_secret!=='string'||data.client_secret.length<1||data.client_secret.length>4096||/[\s\x00-\x1f\x7f]/.test(data.client_secret)))throw fail('Secure payment could not be opened. Please reopen checkout.');
    if(!data.payment_scope)throw fail();
    root.OB_STRIPE_PAYMENT_CONTEXT.validateScope(data.payment_scope,{expertId:owner.expertId,mode:owner.mode});return data;
  }
  function appearance(state){var styles=root.getComputedStyle(state.overlay),read=function(name,fallback){return styles.getPropertyValue(name).trim()||fallback;};return {theme:'stripe',variables:{fontFamily:root.getComputedStyle(state.overlay).fontFamily||'system-ui',borderRadius:'10px',colorPrimary:read('--commerce-action','#a64723'),colorBackground:read('--commerce-surface','#fff'),colorText:read('--commerce-text','#241813'),colorTextSecondary:read('--commerce-muted','#746a63'),colorDanger:'#b42318'}};}
  function total(state,session){
    if(!current(state))return false;
    if(!session||session.id!==state.data.checkout_session_id||session.livemode!==(state.owner.mode==='live')||typeof session.total?.total?.amount!=='string')throw fail('The payment total could not be confirmed. Reopen checkout.');
    node(state,'email-wrap').hidden=!!session.email;
    state.total=session.total.total.amount;node(state,'amount').textContent=state.total;node(state,'total').hidden=false;
    if(!state.busy&&!state.confirmed)node(state,'pay').textContent='Pay '+state.total;
    return true;
  }
  async function reconcile(state){
    if(!current(state)||state.verifying)return;
    state.verifying=true;state.busy=true;node(state,'pay').disabled=true;node(state,'retry').hidden=true;
    checking(state,'Checking your payment…');
    try{
      var result=await state.options.verify(state.data.checkout_session_id);
      if(!current(state))return;
      if(!result||result.verified!==true){state.confirmed=true;status(state,result&&result.message||'Payment confirmation is still processing. Check its status before paying again.');if(result&&result.terminal===true){lockPayment(state);node(state,'pay').hidden=true;node(state,'done').hidden=false;}else node(state,'retry').hidden=false;return;}
      state.confirmed=true;state.verified=true;lockPayment(state);node(state,'pay').hidden=true;node(state,'done').hidden=false;status(state,result.message||'Payment confirmed.','success');
      if(typeof state.options.onVerified==='function')state.options.onVerified(result);
      returnToSummary(state);
    }catch(error){if(current(state)){state.confirmed=true;status(state,error.message||'We could not confirm the payment yet. Check its status before paying again.','error');node(state,'retry').hidden=false;}}
    finally{finishCheck(state);if(current(state)){
      state.busy=false;state.verifying=false;
      var resultNode=node(state,'status');
      resultNode.scrollIntoView({block:'center'});
    }}
  }
  async function confirm(state,event){
    if(!current(state)||state.busy||!state.actions||state.confirmed)return;
    state.busy=true;node(state,'pay').disabled=true;status(state,'');
    var handedToStripe=false;
    try{
      total(state,state.actions.getSession());
      var options={redirect:'if_required'};if(event)options.expressCheckoutConfirmEvent=event;
      else if(!state.actions.getSession().email){var email=String(node(state,'email').value||'').trim();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)throw fail('Enter a valid email address for your payment.');options.email=email;}
      checking(state,'Confirming your payment…');
      handedToStripe=true;state.walletConfirmation=!!event;
      await state.actions.confirm(options);
      if(!current(state))return;
      // Even an SDK error is not fulfillment or cancellation authority. Check
      // the same purchase before enabling another attempt or showing failure.
      state.confirmed=true;state.busy=false;lockPayment(state);await reconcile(state);
    }catch(error){if(current(state)){
      if(handedToStripe){
        // Keep this purchase locked until the server checks the same Checkout.
        // Stripe owns the native wallet completion once confirm receives event.
        state.confirmed=true;state.busy=false;lockPayment(state);await reconcile(state);
      }else{
        if(event&&typeof event.paymentFailed==='function'){try{event.paymentFailed({reason:'fail'});}catch(_) {}}
        status(state,error.message||'Payment could not be started. Check your payment details.','error');
      }
    }}
    finally{finishCheck(state);if(current(state)){state.busy=false;node(state,'pay').disabled=state.confirmed||!state.actions||!state.cardReady;}}
  }
  async function initialize(state){
    try{
      if(state.data.checkout_ui==='hosted'){
        var url=root.OB_STRIPE_PAYMENT_CLIENT.hostedCheckoutUrl(state.data,{expertId:state.owner.expertId,mode:state.owner.mode},{allowLegacyPlatform:true});
        node(state,'loading').hidden=true;node(state,'pay').hidden=true;node(state,'existing').hidden=false;
        status(state,'This payment was already started in Stripe Checkout. Continue that existing checkout to keep the same purchase.');
        node(state,'existing').onclick=function(){if(current(state))root.location.assign(url);};return true;
      }
      if(state.data.checkout_ui==='complete'){node(state,'loading').hidden=true;state.confirmed=true;await reconcile(state);return true;}
      var factory=await root.obEnsureStripe();if(!current(state))return false;
      state.stripe=root.OB_STRIPE_PAYMENT_CLIENT.create(factory,state.data,state.owner,{allowLegacyPlatform:true});
      root.OB_STRIPE_PAYMENT_CLIENT.assertResponse(state.stripe,state.data,state.owner);
      if(typeof state.stripe.initCheckoutElementsSdk!=='function')throw fail('Secure checkout needs a page refresh. Please refresh and reopen your payment.');
      var identity=root.OB_STRIPE_PAYMENT_CLIENT.identity(state.stripe,state.owner),flags={};
      try{var config=await state.options.loadWalletConfig();flags=config&&config.client_payments||{};}catch(_){}
      if(!current(state))return false;
      var enabled=function(value){return ['1','true','yes','on',true].includes(value);};
      var apple=identity.walletMethods.applePay&&enabled(flags.apple_pay_enabled),google=identity.walletMethods.googlePay&&enabled(flags.google_pay_enabled);
      state.checkout=state.stripe.initCheckoutElementsSdk({clientSecret:state.data.client_secret,elementsOptions:{appearance:appearance(state)}});
      var loaded=await state.checkout.loadActions();if(!current(state))return false;
      if(!loaded||loaded.type!=='success'||!loaded.actions)throw fail('The payment form could not load. Close and reopen the same payment to try again.');
      state.actions=loaded.actions;total(state,state.actions.getSession());
      state.checkout.on('change',function(session){if(!current(state))return;try{total(state,session);}catch(error){status(state,error.message,'error');node(state,'pay').disabled=true;}});
      var session=state.actions.getSession();if(session.status&&['complete','expired'].includes(session.status.type)){node(state,'loading').hidden=true;state.confirmed=true;await reconcile(state);return true;}
      node(state,'payment').hidden=false;
      var card=state.checkout.createPaymentElement({layout:'tabs'});state.elements.push(card);
      card.on('ready',function(){if(current(state)){state.cardReady=true;node(state,'loading').hidden=true;node(state,'pay').disabled=state.busy||state.confirmed;status(state,'');}});
      card.on('loaderror',function(){if(current(state)){node(state,'pay').disabled=true;status(state,'The card form could not load. Close and reopen the same payment to try again.','error');}});
      card.mount(node(state,'card'));
      if(apple||google){
        var express=state.checkout.createExpressCheckoutElement({buttonHeight:44,buttonTheme:{applePay:'black',googlePay:'black'},layout:{maxColumns:1,maxRows:2,overflow:'auto'},paymentMethods:{applePay:apple?'always':'never',googlePay:google?'always':'never',link:'never',paypal:'never',amazonPay:'never',klarna:'never'}});state.elements.push(express);
        node(state,'wallets').hidden=false;
        express.on('ready',function(event){if(current(state)){var methods=event.availablePaymentMethods||{};node(state,'wallets').hidden=!((apple&&methods.applePay)||(google&&methods.googlePay));}});
        express.on('loaderror',function(){if(current(state))node(state,'wallets').hidden=true;});
        express.on('confirm',function(event){confirm(state,event);});express.mount(node(state,'express'));
      }
      return true;
    }catch(error){if(current(state)){node(state,'loading').hidden=true;status(state,error.message||'Payment could not load. Close and reopen the same payment to try again.','error');node(state,'pay').disabled=true;}return false;}
  }
  function open(options){
    if(!options||!options.owner||typeof options.isCurrent!=='function'||typeof options.verify!=='function'||typeof options.loadWalletConfig!=='function')return Promise.reject(fail());
    var owner=options.owner;if(!root.OB_CLIENT_CONTEXT||!root.OB_CLIENT_CONTEXT.isCurrent(owner,{exactCredential:true})||owner.role!=='client'||!options.isCurrent())return Promise.reject(fail());
    var data=assertResponse(options.data,owner);
    if(active&&current(active)&&active.data.checkout_session_id===data.checkout_session_id&&active.owner.principal===owner.principal)return active.ready;
    dispose('replaced');
    var overlay=document.createElement('div');overlay.className='ob-commerce-overlay';
    overlay.innerHTML='<section class="ob-commerce-sheet" role="dialog" aria-modal="true" aria-labelledby="ob-commerce-title"><div class="ob-commerce-heading"><div><p class="ob-commerce-kicker">Secure payment</p><h2 id="ob-commerce-title"></h2></div><button class="ob-commerce-close" data-commerce="close" type="button" aria-label="Close payment">×</button></div><p class="ob-commerce-copy" data-commerce="summary"></p><div class="ob-commerce-total" data-commerce="total" hidden><span>Total</span><strong data-commerce="amount"></strong></div><div class="ob-commerce-loading" data-commerce="loading">Preparing secure payment…</div><div class="ob-commerce-payment" data-commerce="payment" hidden><div data-commerce="wallets" hidden><div data-commerce="express"></div><div class="ob-commerce-divider">or pay by card</div></div><label class="ob-commerce-email" data-commerce="email-wrap" hidden>Email for your payment<input data-commerce="email" type="email" autocomplete="email" maxlength="254" placeholder="you@example.com"></label><span class="ob-commerce-label">Payment details</span><div data-commerce="card"></div></div><div class="ob-commerce-status" data-commerce="status" role="status" aria-live="polite"></div><button class="ob-commerce-primary" data-commerce="pay" type="button" disabled>Preparing payment…</button><button class="ob-commerce-primary" data-commerce="existing" type="button" hidden>Continue existing checkout</button><button class="ob-commerce-secondary" data-commerce="retry" type="button" hidden>Check payment status</button><button class="ob-commerce-primary" data-commerce="done" type="button" hidden>Done</button><div data-commerce="seller" hidden></div></section>';
    var themeSource=document.querySelector('#view-4.active');
    if(themeSource){var theme=root.getComputedStyle(themeSource);['bg','surface','text','muted','border','action','action-text'].forEach(function(key){var value=theme.getPropertyValue('--ob-site-'+key).trim();if(value)overlay.style.setProperty('--commerce-'+(key==='border'?'line':key),value);});}
    document.body.appendChild(overlay);
    var state={id:++sequence,options:options,data:data,owner:owner,path:root.location.pathname,overlay:overlay,elements:[],busy:false,confirmed:false,disposed:false,restoreFocus:document.activeElement};active=state;
    var reading=document.querySelector('#ob-od-public-modal.show');
    if(reading&&!reading.inert){state.underlay=reading;reading.inert=true;}
    overlay.querySelector('h2').textContent=options.title||'Complete your payment';node(state,'summary').textContent=options.summary||'Review your total and choose how to pay.';
    root.OB_EXPERT_CHECKOUT.showSummary(node(state,'seller'), data.checkout_disclosure);
    node(state,'close').onclick=close;node(state,'done').onclick=close;node(state,'pay').onclick=function(){confirm(state);};node(state,'retry').onclick=function(){reconcile(state);};
    overlay.addEventListener('click',function(event){if(event.target===overlay)close();});
    overlay.addEventListener('keydown',function(event){if(event.key==='Escape'){event.preventDefault();close();}if(event.key==='Tab'){var items=Array.from(overlay.querySelectorAll('button:not([disabled]):not([hidden]),input:not([disabled]),a[href],iframe')).filter(function(el){return !el.closest('[hidden]');}),first=items[0],last=items[items.length-1];if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}}});
    state.abortOwner=function(){dispose('account_changed');};if(owner.signal)owner.signal.addEventListener('abort',state.abortOwner,{once:true});
    node(state,'close').focus({preventScroll:true});state.ready=initialize(state);return state.ready;
  }
  function boot(){if(root.OB_CLIENT_CONTEXT&&root.OB_CLIENT_CONTEXT.register)root.OB_CLIENT_CONTEXT.register('commerce-checkout',{teardown:function(){dispose('account_changed');},credentialRotated:function(){dispose('account_changed');}});}
  root.addEventListener('popstate',function(){dispose('navigation');});root.addEventListener('pagehide',function(){dispose('navigation');});
  document.addEventListener('ownlybiz:expert-page-changed',function(){if(active&&!owned(active))dispose('navigation');});document.addEventListener('ownlybiz:expert-profile-rendered',function(){if(active&&!owned(active))dispose('navigation');});
  root.OB_COMMERCE_CHECKOUT=Object.freeze({open:open,close:close,progress:progress});
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})(window);
