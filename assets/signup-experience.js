/* New expert admission owns its form and Stripe Elements. Existing account login,
 * billing and authenticated signup-resume keep their original route handlers. */
(function(root){
  'use strict';
  function create(options){
  options=options||{};
  var scope=options.scope||document,active=!options.public,lifetime=new AbortController(),controllers=new Set(),waits=new Set(),writes=0;
  var KEY='ob_signup_intent_v1',RECOVERY_KEY='ob_signup_recovery_required_v1',DEPARTURE_KEY='ob_signup_view_departed_v1';
  var state={step:'details',email:'',firstName:'',lastName:'',entryComplete:false,marketing:false,approved:false,preparing:false,intent:null,checkout:null,stripe:null,actions:null,elements:[],busy:false,initialized:false,country:'',countries:[],countriesReady:false,generation:0,linkActive:false,verifyToken:null,challengeToken:'',challengeWidget:null,securityReady:false};
  function el(id){return active?scope.querySelector('#'+id):null;}
  function esc(value){return String(value==null?'':value).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function offer(){return root.__OB_PUBLIC_OFFER__;}
  function renderer(){return root.OB_SUBSCRIPTION_OFFER;}
  function selection(){return root.OBSignupRuntime.state;}
  function plan(){var data=offer();return renderer()&&renderer().publicPlans(data).find(function(p){return p.id===selection().selected;});}
  function launch(){return !!(plan()&&renderer().noSubscription(plan()));}
  function query(){return new URLSearchParams(location.search);}
  function runtimeMode(){
    var mode=root.OWNLYBIZ_IS_STAGING===true?'test':root.OWNLYBIZ_IS_STAGING===false?'live':null;
    var policy=root.OB_OPS_TARGET_POLICY,api=String(root.OWNLYBIZ_API_URL||root.OWNLY_API||'').replace(/\/$/,'');
    return mode&&policy&&policy.target&&policy.target.runtime_classification===(mode==='test'?'staging':'production')&&policy.matchesApi(api)?mode:null;
  }
  function paymentConfigMatches(config){
    var mode=runtimeMode();
    return !!(mode&&config&&config.stripe_mode===mode&&new RegExp('^pk_'+mode+'_').test(config.publishable_key||''));
  }
  async function requestPaymentConfig(){
    var admitted=state.checkout&&state.checkout.admission_complete===true;
    var owner=state.intent,token=owner&&owner.intent_token;
    if(!admitted)return request('/payment-config');
    if(!owner)throw new Error('Resume your signup securely before continuing.');
    var config=await request('/'+encodeURIComponent(owner.intent_id)+'/payment-config');
    if(state.intent!==owner||owner.intent_token!==token||config.intent_id!==owner.intent_id||config.admission_complete!==true){
      throw new Error('Signup payment configuration changed. Check signup status before continuing.');
    }
    return config;
  }
  function ownsRoute(){
    if(!runtimeMode())return false;
    if(!/^\/signup\/?$/.test(location.pathname))return false;
    var q=query();
    if(state.linkActive||q.has('signup_verify')||q.has('signup_intent')||q.has('signup_resume'))return true;
    if(options.public&&root.OBSignupRuntime.hasAuth())return false;
    try{return !(sessionStorage.getItem('ob_t')||localStorage.getItem('ob_t'));}catch(_){return true;}
  }
  function notice(message){var node=el('ob-join-error');if(!node)node=el('ob-join-status-error');if(node){node.textContent=message||'';node.hidden=!message;}}
  function focus(id){var node=el(id);if(node)node.focus({preventScroll:true});}
  function setBusy(value){
    if(state.navigating)value=true;
    state.busy=value;
    if(!value)submissionProgress('');
    var host=el('ob-signup-experience');if(!host)return;
    host.setAttribute('aria-busy',String(value));
    host.querySelectorAll('[data-join-action],[data-join-plan],[data-join-cycle]').forEach(function(node){node.disabled=value;});
  }
  function progressMarkup(){
    return '<button type="button" id="ob-join-retry-catalog" class="ob-join-link" hidden>Reload current plans</button><p id="ob-join-submit-progress" class="ob-join-submit-progress" role="status" aria-live="polite" aria-atomic="true" hidden></p>';
  }
  function submissionProgress(message){
    state.progress=message||'';
    var node=el('ob-join-submit-progress');if(node){node.textContent=state.progress;node.hidden=!state.progress;}
    var page=scope.querySelector('#view-2 .signup-page');if(page)page.classList.toggle('ob-join-finalizing',!!state.progress||['pending','confirmed-saved','dashboard','verification','complete','login-required','email-verified'].indexOf(state.step)>=0);
  }
  function current(generation){
    if(options.public&&active&&!state.navigating&&root.OBSignupRuntime.hasAuth()){leave();if(options.onNative)options.onNative();return false;}
    return active&&generation===state.generation&&ownsRoute();
  }
  function trackSignupEvent(name,details){
    try { if(root.OBPlatformTracking && root.OBPlatformTracking.track) Promise.resolve(root.OBPlatformTracking.track(name,details)).catch(function(){}); } catch(_){}
  }
  async function request(path,body,method,options){
    options=options||{};
    if(!ownsRoute())throw Object.assign(new Error('Signup view closed.'),{code:'signup_request_aborted'});
    var startingGeneration=state.generation;
    // These explicit signup writes carry only the tracker's verified consent
    // context. Marketing email opt-in remains a separate choice.
    if(body && (path==='' || /^\/[^/]+\/(application|checkout)$/.test(path))){
      var trackingContext=null,trackingOwner=state.intent,trackingGeneration=state.generation;
      try { if(root.OBPlatformTracking && root.OBPlatformTracking.prepareContext) trackingContext=await root.OBPlatformTracking.prepareContext(); } catch(_){}
      if(state.intent!==trackingOwner || state.generation!==trackingGeneration || !ownsRoute())throw Object.assign(new Error('Signup changed while preparing your request.'),{code:'signup_request_aborted'});
      body=Object.assign({},body,{tracking_context:trackingContext});
    }
    if(!current(startingGeneration))throw Object.assign(new Error('Signup view closed.'),{code:'signup_request_aborted'});
    var controller=new AbortController(),timedOut=false;controllers.add(controller);
    var writing=(method||(body===undefined?'GET':'POST'))!=='GET';if(writing)writes++;
    var timer=setTimeout(function(){timedOut=true;controller.abort();},options.timeout||20000);
    if(options.confirmed)options.confirmed.controller=controller;
    var headers={'Content-Type':'application/json'};
    var requestIntent=state.intent,requestGeneration=state.generation;
    if(requestIntent)headers['X-Signup-Token']=requestIntent.intent_token;
    try{
      var response;
      try{
        response=await fetch(String(root.OWNLYBIZ_API_URL||root.OWNLY_API||'').replace(/\/$/,'')+'/api/auth/signup-intents'+path,{
          method:method||(body===undefined?'GET':'POST'),headers:headers,
          body:body===undefined?undefined:JSON.stringify(body),
          cache:'no-store',signal:controller.signal,credentials:'omit'
        });
      }catch(error){
        if(error.name==='AbortError')throw error;
        var network=new Error('The connection was interrupted. Please check your connection.');
        network.code='signup_network_error';
        throw network;
      }
      var result=await response.json().catch(function(error){
        if(error.name==='AbortError')throw error;
        return {};
      });
      if(!current(requestGeneration))throw Object.assign(new Error('Signup view closed.'),{code:'signup_request_aborted'});
      if(!response.ok){
        var failure=new Error(result.error||'We could not complete that step. Please try again.');
        failure.code=result.code;failure.status=response.status;
        var ownedPath=requestIntent&&(path==='/'+encodeURIComponent(requestIntent.intent_id)||path.indexOf('/'+encodeURIComponent(requestIntent.intent_id)+'/')===0);
        if(ownedPath&&state.intent===requestIntent&&current(requestGeneration)&&({signup_unauthorized:401,signup_expired:410,signup_intent_missing:404})[failure.code]===failure.status){
          requireSecureResume();
        }
        throw failure;
      }
      return result;
    }catch(error){
      if(error.name!=='AbortError')throw error;
      var interrupted=new Error(timedOut?'The request timed out. Please check your connection.':'Signup status check stopped.');
      interrupted.code=timedOut?'signup_request_timeout':'signup_request_aborted';
      throw interrupted;
    }finally{
      clearTimeout(timer);controllers.delete(controller);if(writing)writes--;
      if(options.confirmed&&options.confirmed.controller===controller)options.confirmed.controller=null;
    }
  }
  function remember(result){
    if(typeof result.intent_id!=='string'||typeof result.intent_token!=='string')throw new Error('Your signup could not be saved. Please try again.');
    state.intent={intent_id:result.intent_id,intent_token:result.intent_token};
    // Only the opaque resume capability is persisted. Identity and passwords stay
    // in memory; Stripe owns payment fields, and no form data enters URLs.
    try{sessionStorage.setItem(KEY,JSON.stringify(state.intent));}catch(_){/* Same-page flow still works; email recovery remains available. */}
  }
  function restore(){try{var item=JSON.parse(sessionStorage.getItem(KEY)||'null');return item&&typeof item.intent_id==='string'&&typeof item.intent_token==='string'?item:null;}catch(_){return null;}}
  function retainNonsecretDetails(){
    // Keep only nonsecret form details in memory. Recovery never cancels or
    // recreates server billing state and never retains a password/card value.
    [['account-email','email'],['first','firstName'],['last','lastName'],['country','country']].forEach(function(pair){var node=el('ob-join-'+pair[0]);if(node)state[pair[1]]=pair[1]==='email'?node.value.trim().toLowerCase():node.value;});
    if(el('ob-join-account-email')||state.recoveryDraftEmail===undefined)state.recoveryDraftEmail=state.email.trim().toLowerCase();
    state.recoveryDraft=state.recoveryDraft||{};['practice-type','practice-description'].forEach(function(key){var node=el('ob-join-'+key);if(node)state.recoveryDraft[key]=node.value;});
    if(el('ob-join-marketing'))state.marketing=el('ob-join-marketing').checked;
  }
  function requireSecureResume(){
    stopConfirmedStatus();retainNonsecretDetails();
    ['password','confirm','verify-password','verify-confirm'].forEach(function(key){var node=el('ob-join-'+key);if(node)node.value='';});
    state.generation++;destroyPayment();state.intent=null;state.checkout=null;state.quote=null;state.pendingPayment=false;state.prepareAgain=false;state.preparing=false;state.approved=false;state.passwordRequired=true;state.verifyToken=null;state.recoveryRequired=true;state.step='recover';
    try{sessionStorage.removeItem(KEY);sessionStorage.setItem(RECOVERY_KEY,'1');}catch(_){}
    render();setBusy(false);focus('ob-join-account-email');
  }
  function recoveryMarkup(){
    var choice=state.step==='resume-choice';
    return '<div class="ob-join-status">'+heading(choice?'Welcome back.':'Resume your signup securely.')+'<p class="ob-join-lede">'+(choice?'Already have an account? Sign in to manage your subscription. If you are still applying or setting up your account, request a secure resume link below.':'This signup link is no longer valid. Request a fresh email link to continue your existing signup. This does not cancel or restart a subscription.')+'</p>'+(choice?'<p><a class="ob-join-primary" href="/dashboard/billing">Sign in to manage billing →</a></p>':'')+'<form id="ob-join-recovery-form"><label for="ob-join-account-email">Email address</label><input id="ob-join-account-email" type="email" autocomplete="email" required maxlength="254" value="'+esc(state.email)+'"><p id="ob-join-error" class="ob-join-error" role="alert" hidden></p><button type="submit" class="ob-join-primary" id="ob-join-send-resume" data-join-action>Email me a secure resume link</button></form>'+(choice?'':'<p class="ob-join-login"><a href="/login?resume=signup">Return to login</a></p>')+'</div>';
  }
  function clearRecovery(){state.recoveryRequired=false;try{sessionStorage.removeItem(RECOVERY_KEY);sessionStorage.removeItem(DEPARTURE_KEY);}catch(_){}}
  function destroyPayment(owner){
    owner=owner||state.paymentOwner;
    if(!owner)return;
    if(!owner.destroyed){
      owner.destroyed=true;
      owner.elements.forEach(function(element){try{element.destroy();}catch(_){}});
      if(owner.checkout&&typeof owner.checkout.destroy==='function'){try{owner.checkout.destroy();}catch(_){}}
    }
    if(state.paymentOwner===owner){state.paymentOwner=null;state.stripe=null;state.actions=null;state.elements=[];}
  }
  function paymentCurrent(owner){return state.paymentOwner===owner&&!owner.destroyed&&current(owner.generation);}
  function heading(text){return '<p class="ob-join-eyebrow">YOUR PRACTICE, YOUR WAY</p><h1 tabindex="-1" id="ob-join-heading">'+text+'</h1>';}
  function approvalMode(){return !!(offer()&&offer().signup_requires_approval===true&&!state.approved);}
  function entryMarkup(){
    return '<div class="ob-join-entry"><section class="ob-join-entry-card" aria-labelledby="ob-join-heading"><progress class="ob-join-progress" max="2" value="1" aria-label="Signup progress">Step 1 of 2</progress><p class="ob-join-step-label">Step 1 of 2 · Your details</p><h1 tabindex="-1" id="ob-join-heading">'+(launch()?'Start with Launch.':'Get your 2 months free.')+'</h1><p class="ob-join-lede">Your expertise deserves a business of its own. Let’s start with you.</p><form id="ob-join-entry-form"><label for="ob-join-entry-email">Email</label><input id="ob-join-entry-email" type="email" autocomplete="email" inputmode="email" autocapitalize="none" spellcheck="false" required maxlength="254" value="'+esc(state.email)+'" placeholder="you@example.com"><label for="ob-join-entry-first">First name</label><input id="ob-join-entry-first" autocomplete="given-name" required maxlength="100" value="'+esc(state.firstName)+'" placeholder="First name"><label for="ob-join-entry-last">Last name <span>(optional)</span></label><input id="ob-join-entry-last" autocomplete="family-name" maxlength="100" value="'+esc(state.lastName)+'" placeholder="Last name"><p id="ob-join-error" class="ob-join-error" role="alert" hidden></p><button type="submit" class="ob-join-primary" data-join-action>Continue</button></form><p class="ob-join-fine">'+(launch()?'Next: finish setting up your account. No monthly subscription.':'Next: secure your account and review your plan and payment details.')+'</p><p class="ob-join-login">Already have an account? <a href="/login">Log in</a></p></section></div>';
  }
  function detailMarkup(){
    var applying=approvalMode();
    return `<div class="ob-join-checkout${applying?' ob-join-application':''}"><div class="ob-join-main">
      <header>${state.entryComplete&&!applying?'<p class="ob-join-step-label">Step 2 of 2 · Account &amp; '+(launch()?'plan':'payment')+'</p>':''}<h1 tabindex="-1" id="ob-join-heading">${applying?'Apply to join Ownlybiz.':'Start your 2 months free.'}</h1><p class="ob-join-lede">${applying?'Tell us about your practice. We’ll email you after our review.':'$0 subscription today. Set up your practice at your own pace.'}</p></header>
      <form id="ob-join-details-form">
        <div id="ob-join-identity">
          <div class="ob-join-row"><div><label for="ob-join-first">First name <span class="ob-join-required">*</span></label><input id="ob-join-first" autocomplete="given-name" required maxlength="100" value="${esc(state.firstName)}" placeholder="First name"></div><div><label for="ob-join-last">Last name <span>(optional)</span></label><input id="ob-join-last" autocomplete="family-name" maxlength="100" value="${esc(state.lastName)}" placeholder="Last name"></div></div>
          <label for="ob-join-account-email">Email address</label><input id="ob-join-account-email" type="email" autocomplete="email" inputmode="email" autocapitalize="none" spellcheck="false" required value="${esc(state.email)}" placeholder="you@example.com"><button type="button" class="ob-join-link" id="ob-join-change-email" hidden>Use another email</button>
          <div class="ob-join-row"><div><label for="ob-join-password">Create password</label><div class="ob-join-password"><input id="ob-join-password" type="password" autocomplete="new-password" minlength="15" required aria-describedby="ob-join-password-hint ob-join-password-status"><button type="button" data-password-toggle="ob-join-password" aria-label="Show password">Show</button></div></div><div><label for="ob-join-confirm">Confirm password</label><div class="ob-join-password"><input id="ob-join-confirm" type="password" autocomplete="new-password" required aria-describedby="ob-join-confirm-status"><button type="button" data-password-toggle="ob-join-confirm" aria-label="Show confirmed password">Show</button></div></div></div>
          <details class="ob-join-disclosure"><summary>Password requirements</summary><p id="ob-join-password-hint">${esc(root.OBPasswordPolicy.hint)}</p></details><p id="ob-join-password-status" class="ob-join-validation" aria-live="polite"></p><p id="ob-join-confirm-status" class="ob-join-validation" aria-live="polite"></p>
          ${applying?'<label for="ob-join-practice-type">Practice type</label><select id="ob-join-practice-type" required><option value="">Choose your practice type</option><option>Coach</option><option>Consultant</option><option>Creator</option><option>Spiritual guide</option><option>Other independent expert</option></select><label for="ob-join-practice-description">Tell us about your practice</label><textarea id="ob-join-practice-description" required minlength="20" maxlength="2000" rows="3" placeholder="Who do you help, and what services do you offer?"></textarea>':''}
          <label for="ob-join-country">Business country <span class="ob-join-required">*</span></label><select id="ob-join-country" required disabled><option value="">Loading business countries…</option></select><p class="ob-join-fine">Where your business is legally based</p>
          <details class="ob-join-disclosure"><summary>Why we ask</summary><p>We use this to check whether Stripe supports payments and payouts for your business.</p></details><p id="ob-join-country-status" class="ob-join-fine" role="status"></p><button type="button" class="ob-join-link" id="ob-join-retry-countries" hidden>Try loading countries again</button>
        </div>
        <label class="ob-join-check ob-join-terms"><input type="checkbox" id="ob-join-terms" required><span>I agree to the <a href="/legal/independent-professional-terms" target="_blank" rel="noopener">Independent Professional Terms</a> and <a href="/legal/platform-policy" target="_blank" rel="noopener">Platform Policy</a>.</span></label>
        <details class="ob-join-legal-details"><summary>What this means</summary><p>I am an independent professional responsible for my own services, claims, compliance, taxes, disputes, refunds, and client outcomes. Ownlybiz is platform infrastructure. Ownlybiz does not guarantee clients, revenue, uptime, bookings, email delivery, video or audio quality, checkout availability, search placement, or lost profits. I will not offer prohibited, illegal, deceptive, adult sexual, gambling, high-risk financial, unlicensed medical/legal, hateful, violent, or otherwise restricted services through Ownlybiz.</p></details>
        <label class="ob-join-check"><input id="ob-join-marketing" type="checkbox"${state.marketing?' checked':''}><span>Send me tips and offers to help me grow my practice. (Optional)</span></label>
        <div id="ob-join-express-section" hidden><div class="ob-join-divider">Express checkout</div><div id="ob-join-express-element"></div><div class="ob-join-divider">Or continue with card</div></div>
        ${applying?'':'<section class="ob-join-payment-section" id="ob-join-payment-section"><p class="ob-join-secure">Payments secured by <strong>Stripe</strong></p><p id="ob-join-payment-status" class="ob-join-fine" role="status">Loading secure payment options…</p><div id="ob-join-payment-fields"><div id="ob-join-payment-element"></div></div><button type="button" class="ob-join-link" id="ob-join-retry-payment" data-join-action hidden>Reload payment options</button></section>'}
        <div id="ob-join-challenge"></div><p id="ob-join-security-status" class="ob-join-fine" role="status"></p><button type="button" class="ob-join-link" id="ob-join-security-retry" hidden>Retry security check</button>
        <p id="ob-join-error" class="ob-join-error" role="alert" hidden></p><button type="button" class="ob-join-link" id="ob-join-check-status" data-join-action hidden>Check signup status</button><p id="ob-join-recover" hidden><button type="button" class="ob-join-link" id="ob-join-send-resume" data-join-action>Email me a secure resume link</button></p>
        <button type="submit" class="ob-join-primary" id="ob-join-submit" data-join-action>${applying?'Apply to join':'Start my free trial'}</button><p id="ob-join-submit-note" class="ob-join-fine"></p>
      </form></div>
      <aside class="ob-join-summary" aria-label="${applying?'Your practice':'Your plan'}"><div class="ob-join-brand"><p class="ob-join-eyebrow">Independent expert infrastructure</p><h2>Your expertise.<br><em>Your business.</em></h2><p>For coaches, consultants, creators, spiritual guides, and independent experts.</p></div><div id="ob-join-plan-summary"></div>
      <div class="ob-join-brand-benefits"><article><h3>Your website. Your brand.</h3><p>Give clients one place to discover your services.</p></article><article><h3>Turn your expertise into paid services.</h3><p>Bookings and paid client conversations, under your brand.</p></article></div>
      <section class="ob-join-practice-benefits" aria-labelledby="ob-join-practice-title"><h3 id="ob-join-practice-title">More time for the work you do best.</h3><p>A simpler way to turn what you know into a practice.</p><div class="ob-join-practice-grid"><article><span aria-hidden="true">01</span><div><h4>Less back-and-forth.</h4><p>Give clients one place to explore your services and book time with you.</p></div></article><article><span aria-hidden="true">02</span><div><h4>Your time, clearly priced.</h4><p>Set your services and rates for paid chat, voice and video conversations.</p></div></article><article><span aria-hidden="true">03</span><div><h4>A practice that feels like you.</h4><p>Bring your website, bookings and client conversations together under your own brand.</p></div></article></div></section></aside></div>`;
  }
  function render(offerValidated){
    var host=el('ob-signup-experience');if(!host)return;
    destroyPayment();destroyChallenge();state.securityVersion=(state.securityVersion||0)+1;
    var page=scope.querySelector('#view-2 .signup-page');if(page)page.classList.toggle('ob-join-entry-active',state.step==='entry');
    host.innerHTML=progressMarkup()+((state.step==='recover'||state.step==='resume-choice')?recoveryMarkup():state.step==='saved-resume'?savedResumeMarkup():state.step==='loading'?'<div class="ob-join-status">'+heading('Opening signup…')+'<p id="ob-join-error" role="alert" hidden></p></div>':state.step==='entry'?entryMarkup():state.step==='details'?detailMarkup():state.step==='dashboard'?dashboardMarkup():state.step==='application-pending'?applicationMarkup():state.step==='application-declined'?'<div class="ob-join-status">'+heading('Application update')+'<p class="ob-join-lede">We’re unable to approve this application at this time.</p><a href="/">Back to home</a></div>':state.step==='verify-password'?verifyPasswordMarkup():['login-required','email-verified'].indexOf(state.step)>=0?signinMarkup():statusMarkup());
    bind();renderSummary();setBusy(state.busy);submissionProgress(state.progress);
    if(state.step==='details'&&state.offerReady){loadCountries(offerValidated!==true);loadSecurity();mountPayment(true);}
  }
  function savedResumeMarkup(){
    return '<div class="ob-join-status">'+heading('Your signup is saved.')+'<p class="ob-join-lede">Leaving the page did not cancel your signup or subscription. Review the saved status before continuing.</p><p id="ob-join-error" role="alert" hidden></p><button type="button" class="ob-join-primary" id="ob-join-continue-saved" data-join-action>Continue saved signup</button><button type="button" class="ob-join-link" id="ob-join-check-status" data-join-action>Check status</button></div>';
  }
  async function continueSaved(){
    if(state.busy||!state.intent)return;var generation=state.generation;setBusy(true);
    try{
      var payload=await request('/'+encodeURIComponent(state.intent.intent_id));if(!current(generation))return;
      state.readOnlyResume=false;state.noRepeatConfirmation=!!(state.departure&&state.departure.confirmationAttempted);
      if(state.noRepeatConfirmation&&['checkout','payment_action_required','payment_setup_pending','payment_setup_retry','reconciliation_pending'].indexOf(payload.state)>=0){state.checkout=payload;await reconcile();}
      else await applyStatus(payload);
    }catch(error){if(current(generation))notice(error.message);}
    finally{if(current(generation))setBusy(false);}
  }
  function signinMarkup(){
    var verified=state.step==='email-verified';
    return '<div class="ob-join-status">'+heading(verified?'Your email is verified.':'Your account is ready.')+'<p class="ob-join-lede">Sign in with the password you chose during signup to open your dashboard.</p><a class="ob-join-primary" href="/login">Sign in to your account →</a></div>';
  }
  function statusMarkup(){
    var saved=state.step==='confirmed-saved',pending=state.step==='pending',complete=state.step==='complete',canceled=state.step==='canceled';
    var checkout=state.checkout,renewal='';
    if(!pending&&!complete&&!canceled&&checkout&&checkout.requires_checkout!==false&&Number.isSafeInteger(checkout.trial_end)&&Number.isSafeInteger(checkout.amount_cents)){
      renewal='<p class="ob-join-fine">Your subscription renews for '+renderer().money(checkout.amount_cents)+' on '+esc(new Date(checkout.trial_end*1000).toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric',timeZone:'UTC'}))+' (UTC), then '+(checkout.interval==='annual'?'yearly':'monthly')+'. Email verification does not pause this trial. Cancel before that date to avoid the first subscription charge.</p>';
    }
    return '<div class="ob-join-status"><div class="ob-join-status-mark" aria-hidden="true">'+(complete?'✓':canceled?'—':pending?'◌':'↗')+'</div>'+heading(complete?'Your practice starts here.':canceled?'Your signup is canceled.':pending?(state.confirmationSucceeded?'Finishing your signup…':'Checking your signup…'):saved?'Your signup is saved.':'One last step.<br><em>Check your email.</em>')
      +'<p class="ob-join-lede">'+(complete?'Your email is verified. Continue to set up your website and services.':canceled?'Your signup and any associated subscription have been canceled.':pending?'We’re checking the latest account and payment status.':saved?'Payment setup is confirmed. Check account status to continue to your private workspace.':(checkout&&checkout.requires_checkout===false?'Your Launch signup is saved. ':'Your subscription setup is confirmed. ')+'Verify '+esc(state.email||'your email address')+' to finish creating your account.')+'</p>'+renewal
      +'<p id="ob-join-checkout-total" class="ob-join-fine" hidden></p><p id="ob-join-status-error" class="ob-join-error" role="alert" hidden></p>'
      +(complete?'<a class="ob-join-primary" href="/dash">Set up my practice →</a>':canceled?'<a class="ob-join-primary" href="/pricing">Explore plans →</a>':'<button type="button" class="ob-join-primary" id="ob-join-check-status" data-join-action>Check signup status</button>'+(state.intent?'<p class="ob-join-fine">'+(state.emailSent===false?'We could not send your verification email yet. Use “Send verification email” to retry.':'If your email hasn’t arrived, check your spam folder or request another email.')+'</p><button type="button" class="ob-join-link" id="ob-join-resend" data-join-action>Send verification email</button><p><button type="button" class="ob-join-link" id="ob-join-cancel" data-join-action>Cancel signup'+(checkout&&checkout.requires_checkout===false?'':' and subscription')+'</button></p>':''))
      +'<p class="ob-join-login"><a href="/login?resume=signup">Return to login</a></p></div>';
  }
  function showPlanDetails(){
    var data=offer(),r=renderer(),chosen=plan(),host=el('ob-signup-experience');
    if(!host||!chosen||!r.valid(data)||!root.obSubscriptionOfferRuntimeMatches(data))return;
    var plans=r.publicPlans(data),rows=r.comparisonRows(data),cycle=selection().interval;
    var dialog=document.createElement('dialog');
    dialog.className='ob-plan-guide';
    dialog.setAttribute('aria-labelledby','ob-plan-guide-title');
    dialog.innerHTML='<header><div><h2 id="ob-plan-guide-title">Features and allowances</h2><p>Compare plans without changing your selection.</p></div>'
      +'<button type="button" aria-label="Close plan details" autofocus>×</button></header>'
      +'<div class="ob-guide-options" role="group" aria-label="Preview a plan">'+plans.map(function(p){
        return '<button type="button">'+esc(p.name)+'</button>';
      }).join('')+'</div><div class="ob-guide-body" tabindex="0" role="region" aria-label="Plan details"></div>';
    var buttons=dialog.querySelectorAll('.ob-guide-options button'),body=dialog.querySelector('.ob-guide-body');
    function preview(p){
      buttons.forEach(function(b,i){b.setAttribute('aria-pressed',String(plans[i]===p));});
      var price=r.noSubscription(p)?'No monthly subscription':r.money(r.amount(p,cycle))+(cycle==='annual'?' / year':' / month')+(r.trialMonths(data)>0?' after trial':'');
      var list=rows.map(function(row){
        var value=r.allowanceValue(row,p),label=row.id==='chat_concurrency'?'Simultaneous client chats':row.label;
        var style=value==='Included'?' class="ob-guide-yes"':value==='Not included'?' class="ob-guide-no"':'';
        return '<div><dt>'+esc(label)+'</dt><dd'+style+'>'+esc(value)+'</dd></div>';
      }).join('');
      body.innerHTML='<div class="ob-guide-price" role="status"><strong>'+esc(p.name)+'</strong><span>'+esc(price)+'</span></div>'
        +(list?'<dl>'+list+'</dl>':'<ul>'+r.planFeatures(p,data).map(function(f){return '<li>'+esc(f)+'</li>';}).join('')+'</ul>')
        +(Array.isArray(data.shared_core_tools)?data.shared_core_tools:[]).filter(function(t){return t&&t.label;}).map(function(t){return '<p><strong>'+esc(t.label)+'</strong> '+esc(t.description)+'</p>';}).join('')
        +(r.noSubscription(p)?'<p>'+esc(r.launchLimitsText(p))+'</p>':'')
        +'<p>Prices are in USD. Client payment fees apply separately.</p>';
      body.scrollTop=0;
    }
    buttons.forEach(function(b,i){b.onclick=function(){preview(plans[i]);};});
    dialog.querySelector('header button').onclick=function(){dialog.close();};
    dialog.onclick=function(event){if(event.target===dialog)dialog.close();};
    dialog.onclose=function(){
      dialog.remove();
      var trigger=el('ob-join-features');
      if(trigger)trigger.focus({preventScroll:true});
    };
    preview(chosen);
    host.appendChild(dialog);
    dialog.showModal();
  }
  function renderSummary(){
    var target=el('ob-join-plan-summary');if(!target)return;
    var data=offer(),r=renderer(),p=plan();
    if(!r||!r.valid(data)||!p||data.signup_available!==true||!root.obSubscriptionOfferRuntimeMatches(data)){
      target.innerHTML='<h2>Your plan</h2><p>We couldn’t confirm current plans. Reload before continuing.</p><button type="button" class="ob-join-link" id="ob-join-reload-offer">Reload plans</button>';
      el('ob-join-reload-offer').onclick=retryInitialize;return;
    }
    if(approvalMode()){
      target.innerHTML='<section class="ob-join-plan-detail"><h3>A space for your expertise.</h3><p class="ob-join-plan-caption">Apply now. After approval, choose and activate the plan that fits your practice.</p><ul class="ob-join-benefits"><li>Your own expert website</li><li>Bookings in one place</li><li>Paid chat, voice and video</li></ul><p class="ob-join-fine">No subscription or payment details are required to apply.</p></section>';
      updateButton();return;
    }
    var restoreFeatureFocus=document.activeElement===el('ob-join-features')&&!!document.activeElement;
    var cycle=selection().interval,free=r.noSubscription(p),amount=r.amount(p,cycle);
    var paid=r.publicPlans(data).filter(function(item){return !r.noSubscription(item);});
    var trial=state.checkout&&['prepared','checkout'].indexOf(state.checkout.state)>=0&&state.checkout.subscription_plan===p.id&&state.checkout.interval===cycle?state.checkout:null;
    var date=trial&&Number.isSafeInteger(trial.trial_end)?new Date(trial.trial_end*1000).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}):null;
    var firstCharge=date?r.money(trial.amount_cents)+' on '+date+' (UTC)':'Confirmed when your secure payment options load';
    var benefits=r.signupBenefits(p,data);
    var countryFees=root.OB_PAYMENT_COUNTRY_POLICY.signupHtml(data,{country:state.country,revision:data.country_policy_revision,catalogRevision:data.catalog_revision,ready:state.countriesReady});
    target.innerHTML='<h3 class="ob-join-choose-title">Choose your plan</h3><div class="ob-join-plan-cards" role="group" aria-label="Choose your plan">'+paid.map(function(item){return '<button type="button" data-join-plan="'+esc(item.id)+'" aria-pressed="'+(p.id===item.id)+'"'+(state.busy||item.enabled===false?' disabled':'')+'><span>'+esc(item.name)+'</span><strong>'+r.money(r.amount(item,cycle))+'<small>/'+(cycle==='annual'?'yr':'mo')+'</small></strong><p>'+(item.id==='starter'?'Everything you need to get started.':item.id==='pro'?'More tools as you grow.':'For established practices.')+'</p></button>';}).join('')+'</div>'
      +'<div class="ob-join-cycle" role="group" aria-label="Billing frequency">'+['monthly','annual'].map(function(value){return '<button type="button" data-join-cycle="'+value+'" aria-pressed="'+(cycle===value)+'"'+(state.busy?' disabled':'')+'>'+(value==='annual'?'Annual · extra 10% off':'Monthly')+'</button>';}).join('')+'</div>'
      +(r.publicPlans(data).some(function(item){return r.noSubscription(item)&&item.enabled!==false;})?'<button type="button" class="ob-join-launch" data-join-plan="launch"'+(state.busy?' disabled':'')+'>Prefer no monthly subscription? Explore Launch</button><p class="ob-join-fine">Launch client-payment fees can be higher than on paid plans.</p>':'')
      +'<section class="ob-join-plan-detail"><p class="ob-join-eyebrow">Your plan</p><div class="ob-join-plan-title"><h2>'+esc(p.name)+'</h2><span class="ob-join-trial-pill">'+(free?'No subscription':'2 months free')+'</span></div>'+(benefits.lead?'<p class="ob-join-benefit-lead">'+esc(benefits.lead)+'</p>':'')+'<ul class="ob-join-benefits">'+benefits.items.map(function(item){return '<li>'+esc(item)+'</li>';}).join('')+'</ul><button type="button" class="ob-join-feature-link" aria-haspopup="dialog" id="ob-join-features">See all features and allowances</button>'
      +'<div class="ob-join-today"><span>Subscription due today (USD)</span><strong>'+(free?'$0':trial&&Number.isSafeInteger(trial.amount_due_today_cents)?(typeof trial.amount_due_today_display==='string'?esc(trial.amount_due_today_display):r.money(trial.amount_due_today_cents)):'To be confirmed')+'</strong></div>'
      +(!free?'<p class="ob-join-first-charge">First subscription charge: '+esc(firstCharge)+'</p><p class="ob-join-plan-caption">Then '+r.money(amount)+'/'+(cycle==='annual'?'year':'month')+'.</p>':'<p class="ob-join-plan-caption">No monthly subscription. Pay as you earn.</p>')+'</section>'
      +'<details class="ob-join-fees"><summary>'+(free?'Compare Launch and paid-plan payment fees':'Client-payment fees apply')+'</summary>'+(free?'<p><strong>Launch client-payment fees</strong></p>'+r.launchFeesHtml(p)+'<p><strong>Paid-plan client-payment fees</strong></p>'+countryFees:countryFees)+'<p>Prices in USD. Your subscription is separate from client-payment fees and Stripe payout setup.</p>'+(free?'<p>Compare fees for your business country and expected payment volume. Launch rates apply by monthly revenue band; paid-plan terms depend on your business country.</p>':'<p>2 calendar months free. Cancel before your trial ends to avoid the first subscription charge. Trial available once; changing plans does not restart it.</p>')+(cycle==='annual'&&!free?'<p>Annual billing covers 12 paid months. The extra 10% discount compares the first 12 calendar months with monthly billing, including the same trial.</p>':'')+'</details>';
    var features=el('ob-join-features');
    if(features)features.onclick=showPlanDetails;
    if(features&&restoreFeatureFocus)features.focus({preventScroll:true});
    target.querySelectorAll('[data-join-plan]').forEach(function(button){button.onclick=function(){changeSelection(button.dataset.joinPlan,selection().interval);};});
    target.querySelectorAll('[data-join-cycle]').forEach(function(button){button.onclick=function(){changeSelection(selection().selected,button.dataset.joinCycle);};});
    var pay=el('ob-join-payment-section');if(pay)pay.hidden=free;
    if(free&&el('ob-join-express-section'))el('ob-join-express-section').hidden=true;
    var title=el('ob-join-heading'),lede=scope.querySelector('.ob-join-main>header .ob-join-lede');if(title)title.textContent=free?'Start with Launch.':'Start your 2 months free.';if(lede)lede.textContent=free?'No monthly subscription. Set up your practice at your own pace.':'$0 subscription today. Set up your practice at your own pace.';
    updateButton();
  }
  function updateButton(){
    var button=el('ob-join-submit'),note=el('ob-join-submit-note');if(!button)return;
    button.textContent=state.busy?'Please wait…':approvalMode()?'Apply to join':launch()?'Create my Launch account':'Start my free trial';
    var checkout=state.checkout;
    if(note)note.textContent=approvalMode()?'We’ll email you an update after reviewing your application.':launch()?'No monthly subscription. Client-payment fees apply.':checkout&&Number.isSafeInteger(checkout.trial_end)&&Number.isSafeInteger(checkout.amount_cents)?'$0 subscription today. First charge '+new Date(checkout.trial_end*1000).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'})+': '+renderer().money(checkout.amount_cents)+'; then '+(checkout.interval==='annual'?'yearly':'monthly')+'. Cancel before your trial ends to avoid subscription charges. Payment fees apply.':'Your exact first-charge date and amount appear here before you start.';
  }
  function changeSelection(id,cycle){
    if(state.busy)return;
    state.checkout=null;state.quote=null;
    var before={plan_id:selection().selected,interval:selection().interval};
    root.OBSignupRuntime.setPlan(id,id==='launch'?'monthly':cycle);
    var after=selection();
    if(before.plan_id!==after.selected || before.interval!==after.interval)trackSignupEvent('plan_selected',{plan_id:after.selected,interval:after.interval,previous_plan_id:before.plan_id,previous_interval:before.interval,selection_surface:'signup',placement:'signup',page_type:'signup'});
    var q=query();q.set('plan',id);q.set('interval',id==='launch'?'monthly':cycle);history.replaceState({obRoute:true},'','/signup?'+q.toString());
    renderSummary();notice('');if(launch())destroyPayment();else if(!state.paymentOwner)mountPayment();preparePayment();
  }
  async function loadCountries(refresh){
    var select=el('ob-join-country');if(!select)return;
    var generation=state.generation,countryVersion=(state.countryVersion||0)+1;state.countryVersion=countryVersion;
    select.disabled=true;state.countriesReady=false;
    try{
      if(refresh!==false)await root.OBSignupRuntime.loadOffer({signal:lifetime.signal});if(!current(generation))return;
      var controller=new AbortController(),timer=setTimeout(function(){controller.abort();},10000),response,payload;controllers.add(controller);
      try{response=await fetch(String(root.OWNLYBIZ_API_URL||root.OWNLY_API||'').replace(/\/$/,'')+'/api/billing/payout-countries',{cache:'no-store',signal:controller.signal});payload=await response.json();}finally{clearTimeout(timer);controllers.delete(controller);}
      if(!current(generation)||state.countryVersion!==countryVersion||!el('ob-join-country'))return;
      var data=offer();
      if(!response.ok||!payload||!Array.isArray(payload.countries)||payload.mode!==data.stripe_mode||payload.environment!==(data.stripe_mode==='test'?'staging':'production')||payload.country_policy_revision!==data.country_policy_revision||payload.catalog_revision!==data.catalog_revision||!root.obSubscriptionOfferRuntimeMatches(data))throw new Error('Country and payment terms could not be confirmed. Try loading countries again.');
      state.countries=payload.countries;state.countriesReady=true;
      select=el('ob-join-country');select.innerHTML='<option value="">Choose your business country</option>'+payload.countries.map(function(item){return '<option value="'+esc(item.code)+'">'+esc(item.label)+'</option>';}).join('');
      select.value=state.country;select.disabled=false;el('ob-join-retry-countries').hidden=true;countryChanged();
    }catch(error){if(current(generation)&&state.countryVersion===countryVersion&&el('ob-join-country-status')){el('ob-join-country-status').textContent=error.message||'Could not load countries.';el('ob-join-retry-countries').hidden=false;}}
  }
  function countryChanged(){
    state.country=el('ob-join-country')?el('ob-join-country').value:state.country;
    var data=offer(),country=state.countries.find(function(item){return item.code===state.country;});
    var supported=state.countriesReady&&country&&country.supported===true&&renderer().businessCountries(data).indexOf(state.country)>=0;
    var status=el('ob-join-country-status');if(status)status.textContent=country?(supported?'Eligible to continue. Stripe separately verifies payment and payout setup.':'Signup is not currently available for this business country. Please keep your actual country selected.'):'';
    renderSummary();return !!supported;
  }
  function validatePassword(){
    var password=el('ob-join-password'),confirm=el('ob-join-confirm');if(!password)return;
    var error=root.OBPasswordPolicy.error(password.value);
    el('ob-join-password-status').textContent=password.value?(error||'Length requirement met. We’ll also check for common or compromised passwords.'):'';
    el('ob-join-password-status').dataset.valid=String(!error);
    var mismatch=confirm.value&&password.value!==confirm.value;
    confirm.setCustomValidity(mismatch?'Your passwords do not match.':'');
    el('ob-join-confirm-status').textContent=confirm.value?(mismatch?'Your passwords do not match.':'Passwords match.'):'';
    el('ob-join-confirm-status').dataset.valid=String(!mismatch&&!!confirm.value);
  }
  function paymentStatus(message,retry){var node=el('ob-join-payment-status');if(node){node.textContent=message||'';node.hidden=!message;}var button=el('ob-join-retry-payment');if(button)button.hidden=!retry;}
  function validOffer(){var data=offer(),p=plan();if(!state.offerReady||!current(state.generation)||!renderer()||!renderer().valid(data)||data.signup_available!==true||!root.obSubscriptionOfferRuntimeMatches(data)||!p||p.enabled===false)throw new Error('Current signup plans could not be confirmed. Reload plans before continuing.');return data;}
  function offerBody(){var data=validOffer();return {offer_version:'subscription_v2',catalog_revision:data.catalog_revision,country_policy_revision:data.country_policy_revision,subscription_plan:selection().selected,subscription_interval:launch()?null:selection().interval};}
  async function ensureIntent(){
    if(state.recoveryRequired)return false;
    var input=el('ob-join-account-email');if(!input||!input.checkValidity())return false;
    var email=input.value.trim().toLowerCase(),generation=state.generation;
    if(state.intent&&state.email===email)return true;
    if(!state.securityReady||state.challengeRequired&&!state.challengeToken)return false;
    if(state.intent)throw new Error('Use the email you started with, or choose Use another email to start again.');
    // An interrupted creation may have reached the server. Persist recovery, not
    // identity/passwords; leaving never automatically repeats that mutation.
    try{sessionStorage.setItem(RECOVERY_KEY,'1');}catch(_){}
    var result=await request('',{email:email,marketing_opt_in:el('ob-join-marketing').checked,consent_version:'signup-marketing-2026-11-01',turnstile_token:state.challengeToken||undefined});
    if(!current(generation))return false;remember(result);clearRecovery();state.email=email;state.challengeToken='';input.readOnly=true;if(el('ob-join-change-email'))el('ob-join-change-email').hidden=false;return true;
  }
  function validateQuote(payload,final){
    var p=plan(),cycle=selection().interval;
    if(!payload||!paymentConfigMatches(payload)||payload.currency!=='usd'||!Number.isSafeInteger(payload.trial_end)||payload.amount_due_today_cents!==0||payload.amount_cents!==renderer().amount(p,cycle)||payload.interval!==cycle||payload.subscription_plan!==p.id)throw new Error('Secure checkout terms could not be confirmed. Review your plan and try again.');
    if(final&&(!/^cs_/.test(payload.checkout_session_id||'')||typeof payload.client_secret!=='string'||!/^pm_/.test(payload.payment_method_id||'')))throw new Error('Your saved payment method could not be confirmed. Please check signup status.');
  }
  async function preparePayment(){
    if(state.recoveryRequired||state.step!=='details'||approvalMode()||state.busy)return;
    if(launch()){state.checkout=null;renderSummary();return;}
    if(state.preparing){state.prepareAgain=true;return;}
    if(!el('ob-join-account-email')||!el('ob-join-account-email').checkValidity())return;
    var generation=state.generation,id=selection().selected,cycle=selection().interval;state.preparing=true;
    try{
      validOffer();if(!await ensureIntent())return;if(!current(generation))return;
      var payload=await request('/'+encodeURIComponent(state.intent.intent_id)+'/prepare',offerBody());
      if(!current(generation))return;
      if(id!==selection().selected||cycle!==selection().interval){state.prepareAgain=true;return;}
      if(payload.state!=='prepared'){await applyStatus(payload);return;}
      validateQuote(payload,false);state.checkout=payload;state.quote=payload;renderSummary();
    }catch(error){if(current(generation)){notice(error.message);if(error.code==='signup_resume_required'&&el('ob-join-recover'))el('ob-join-recover').hidden=false;}}
    finally{if(current(generation)){state.preparing=false;if(state.prepareAgain){state.prepareAgain=false;preparePayment();}}}
  }
  function checkoutBody(){
    validOffer();if(!countryChanged())throw new Error('Please choose an eligible business country.');
    var password=el('ob-join-password').value,error=root.OBPasswordPolicy.error(password);
    if(state.passwordRequired!==false){if(error)throw new Error(error);if(password!==el('ob-join-confirm').value)throw new Error('Your passwords do not match.');}
    if(!el('ob-join-terms').checked)throw new Error('Please accept the Independent Professional Terms and Platform Policy.');
    return Object.assign(offerBody(),{name:(el('ob-join-first').value.trim()+' '+el('ob-join-last').value.trim()).trim(),password:state.passwordRequired===false?undefined:password,password_confirm:state.passwordRequired===false?undefined:el('ob-join-confirm').value,payout_country:state.country,terms_accepted:true,terms_version:'expert-independent-2026-06-23',marketing_opt_in:el('ob-join-marketing').checked,consent_version:'signup-marketing-2026-11-01'});
  }
  async function submitDetails(event,expressEvent){
    if(event)event.preventDefault();if(state.busy||state.recoveryRequired)return;
    var generation=state.generation;state.confirmationSucceeded=false;notice('');
    try{
      validatePassword();if(!el('ob-join-details-form').reportValidity()){if(expressEvent)expressEvent.paymentFailed({reason:'fail'});return;}
      if(state.preparing)throw new Error('Your plan terms are still loading. Please wait a moment.');
      if(state.intent&&state.email!==el('ob-join-account-email').value.trim().toLowerCase())throw new Error('Use the email you started with to complete this signup.');
      var body=checkoutBody();retainNonsecretDetails();
      trackSignupEvent('primary_cta_clicked',{cta_id:approvalMode()?'signup_apply':launch()?'signup_create_launch':'signup_start_trial',placement:'signup',destination:'signup',page_type:'signup'});
      if(!state.securityReady)throw new Error('Please wait for the security check, or retry it below.');
      if(!state.intent&&state.challengeRequired&&!state.challengeToken)throw new Error('Please complete the security check.');
      var owner=state.paymentOwner;
      if(!approvalMode()&&!launch()){
        if(!owner||!owner.group)throw new Error('Wait for secure payment options to load, or use Reload payment options.');
        if(state.pendingPayment||!state.checkout||state.checkout.state!=='prepared')throw new Error('Please check your signup status before starting another payment setup.');
        validateQuote(state.checkout,false);
      }
      setBusy(true);submissionProgress(approvalMode()?'Submitting your application…':launch()?'Creating your account…':'Securing your payment details…');updateButton();if(!await ensureIntent())throw new Error('Please confirm your email and complete the security check.');if(!current(generation))return;
      if(approvalMode()){
        var applied=await request('/'+encodeURIComponent(state.intent.intent_id)+'/application',{first_name:el('ob-join-first').value.trim(),last_name:el('ob-join-last').value.trim(),password:body.password,password_confirm:body.password_confirm,practice_type:el('ob-join-practice-type').value,practice_description:el('ob-join-practice-description').value.trim(),payout_country:body.payout_country,terms_accepted:true,terms_version:body.terms_version,marketing_opt_in:body.marketing_opt_in,consent_version:body.consent_version,country_policy_revision:body.country_policy_revision,preferred_plan:query().has('plan')?selection().selected:undefined,preferred_interval:query().has('plan')?selection().interval:undefined});
        if(current(generation))await applyStatus(applied);return;
      }
      if(!launch()){
        if(!paymentCurrent(owner))return;
        var submitted=await owner.group.submit();if(submitted.error)throw new Error(submitted.error.message||'Check your payment details.');if(!paymentCurrent(owner))return;
        var tokenized=await owner.stripe.createConfirmationToken({elements:owner.group,params:{return_url:location.origin+'/signup?signup_intent='+encodeURIComponent(state.intent.intent_id)}});
        if(tokenized.error)throw new Error(tokenized.error.message||'Your payment details could not be saved.');if(!paymentCurrent(owner))return;
        if(!tokenized.confirmationToken||!/^ctoken_/.test(tokenized.confirmationToken.id))throw new Error('Your payment details could not be confirmed.');body.confirmation_token=tokenized.confirmationToken.id;
      }
      if(!launch()){state.pendingPayment=true;var pendingStatus=el('ob-join-check-status');if(pendingStatus)pendingStatus.hidden=false;}
      submissionProgress(launch()?'Creating your account…':'Confirming your payment setup… Please keep this page open.');
      var prepared=await request('/'+encodeURIComponent(state.intent.intent_id)+'/checkout',body);if(!current(generation)||owner&&!paymentCurrent(owner))return;
      if(!launch()){state.pendingPayment=true;var statusButton=el('ob-join-check-status');if(statusButton)statusButton.hidden=false;}
      if(launch()){await applyStatus(prepared);return;}
      await continuePayment(prepared,body,owner);
    }catch(error){if(expressEvent&&current(generation)&&!state.confirmationSucceeded)expressEvent.paymentFailed({reason:'fail'});if(current(generation)&&(!owner||paymentCurrent(owner)||owner.confirmed===true)){if(['signup_application_required','signup_checkout_required'].indexOf(error.code)>=0)await refreshAdmissionMode();notice(error.message||'Could not complete signup. Please try again.');}}
    finally{if(current(generation)&&(!owner||paymentCurrent(owner)||owner.confirmed===true)){setBusy(false);updateButton();}}
  }
  async function continuePayment(payload,body,owner){
    var attempts=0,retried=false,actionAttempts=0;
    while(paymentCurrent(owner)){
      if(payload.state==='payment_action_required'){
        if(actionAttempts++>=1)throw new Error('Bank verification is still pending. Check signup status to continue.');
        if(!owner||!owner.stripe||typeof payload.setup_client_secret!=='string'||!/^seti_/.test(payload.setup_intent_id||''))throw new Error('Your bank verification could not be loaded. Check signup status to continue.');
        state.pendingPayment=true;submissionProgress('Complete your bank’s verification to continue…');
        var action=await owner.stripe.handleNextAction({clientSecret:payload.setup_client_secret});if(!paymentCurrent(owner))return;
        if(action.error)throw new Error(action.error.message||'Bank verification was not completed. Check signup status to continue.');
        payload=body?await request('/'+encodeURIComponent(state.intent.intent_id)+'/checkout',body):await request('/'+encodeURIComponent(state.intent.intent_id));if(!paymentCurrent(owner))return;continue;
      }
      if(payload.state==='payment_setup_retry'&&body&&!retried){retried=true;payload=await request('/'+encodeURIComponent(state.intent.intent_id)+'/checkout',body);continue;}
      if(payload.state==='payment_setup_pending'&&attempts++<3){state.pendingPayment=true;await pause(1000);if(!paymentCurrent(owner))return;payload=await request('/'+encodeURIComponent(state.intent.intent_id));continue;}
      if(payload.state==='payment_method_required'){
        state.pendingPayment=false;state.checkout=state.quote||state.checkout;
        throw new Error('Please check or change your payment details, then try again.');
      }
      if(payload.state!=='checkout'){
        if(payload.state==='verification_required'||payload.state==='complete'){await applyStatus(payload);return;}
        state.pendingPayment=true;var status=el('ob-join-check-status');if(status)status.hidden=false;throw new Error('Payment setup is still being confirmed. Check signup status before trying again.');
      }
      validateQuote(payload,true);
      var quote=state.quote||state.checkout;
      if(quote&&quote.trial_end&&new Date(quote.trial_end*1000).toISOString().slice(0,10)!==new Date(payload.trial_end*1000).toISOString().slice(0,10)){state.checkout=payload;state.quote=payload;renderSummary();state.pendingPayment=true;throw new Error('Your first-charge date changed. Review the updated terms and check signup status to continue.');}
      state.checkout=payload;renderSummary();
      if(!paymentCurrent(owner)||!owner.stripe)return;
      var stripe=owner.stripe;
      var initialize=typeof stripe.initCheckoutElementsSdk==='function'?stripe.initCheckoutElementsSdk:stripe.initCheckout;if(typeof initialize!=='function')throw new Error('Secure subscription confirmation is unavailable. Check signup status to retry.');
      var checkout=initialize.call(stripe,{clientSecret:payload.client_secret});owner.checkout=checkout;
      var loaded=await checkout.loadActions();if(!paymentCurrent(owner))return;if(loaded.type==='error')throw new Error(loaded.error.message||'Subscription confirmation could not load.');
      var session=loaded.actions.getSession(),total=session&&session.total&&session.total.total,minor=total&&total.minorUnitsAmount,currency=session&&session.currency,divisor=session&&session.minorUnitsAmountDivisor;
      if(currency!=='usd'||divisor!==100||!Number.isSafeInteger(minor)||minor!==payload.amount_due_today_cents)throw new Error('Your subscription total changed. Check signup status before continuing.');
      state.actions=loaded.actions;state.checkout.amount_due_today_cents=minor;state.checkout.currency=currency;state.checkout.amount_due_today_display=(minor/divisor).toLocaleString('en-US',{style:'currency',currency:currency,minimumFractionDigits:0,maximumFractionDigits:2});renderSummary();
      var totalLabel=el('ob-join-checkout-total');if(totalLabel){totalLabel.textContent='Subscription due today (USD): '+state.checkout.amount_due_today_display;totalLabel.hidden=false;}
      if(!paymentCurrent(owner))return;
      var confirmed={intent:state.intent,id:state.intent.intent_id,token:state.intent.intent_token,session:payload.checkout_session_id,generation:state.generation,used:false,controller:null};
      submissionProgress('Confirming your subscription… Please keep this page open.');
      state.confirmationAttempted=true;
      var result=await loaded.actions.confirm({paymentMethod:payload.payment_method_id,redirect:'if_required'});if(!paymentCurrent(owner)||state.intent!==confirmed.intent||state.intent.intent_id!==confirmed.id||state.intent.intent_token!==confirmed.token||state.checkout.checkout_session_id!==confirmed.session)return;if(result.type==='error')throw new Error(result.error.message||'Subscription confirmation failed. Check signup status to retry.');
      owner.confirmed=true;state.confirmationSucceeded=true;state.pendingPayment=false;
      confirmed.deadline=Date.now()+20000;state.confirmedStatus=confirmed;
      submissionProgress('Payment setup confirmed. Finishing your account…');
      state.step='pending';render();await completeConfirmed(confirmed);return;
    }
  }
  async function refreshAdmissionMode(){
    var saved={};['first','last','account-email','password','confirm','country','practice-type','practice-description'].forEach(function(key){var node=el('ob-join-'+key);if(node)saved[key]=node.value;});var terms=el('ob-join-terms').checked;state.marketing=el('ob-join-marketing').checked;state.country=saved.country||'';
    var generation=state.generation;await root.OBSignupRuntime.loadOffer({signal:lifetime.signal});if(!current(generation))return;state.pendingPayment=false;state.step='details';render();Object.keys(saved).forEach(function(key){var node=el('ob-join-'+key);if(node)node.value=saved[key];});el('ob-join-terms').checked=terms;
  }
  async function mountPayment(fromTransition){
    if(state.recoveryRequired||state.busy&&fromTransition!==true)return;
    if(approvalMode()||launch()||state.step!=='details')return;
    var generation=state.generation;destroyPayment();var owner={generation:generation,checkout:null,elements:[],destroyed:false};state.paymentOwner=owner;paymentStatus('Loading secure payment options…');
    try{
      var config=await requestPaymentConfig();if(!paymentCurrent(owner))return;
      if(!paymentConfigMatches(config)||config.currency!=='usd')throw new Error('Secure payment options could not be confirmed.');
      var factory=await root.obEnsureStripe();if(!paymentCurrent(owner))return;
      var stripe=factory(config.publishable_key),group=stripe.elements({mode:'setup',currency:'usd',allowedPaymentMethodTypes:['card'],appearance:{theme:'stripe',variables:{colorPrimary:'#FF6B47',colorBackground:'#FFFFFF',colorText:'#17171c',colorDanger:'#af3828',fontFamily:'system-ui, sans-serif',borderRadius:'4px',spacingUnit:'4px'}}});
      owner.stripe=stripe;owner.group=group;state.stripe=stripe;
      var payment=group.create('payment',{layout:'tabs'}),express=group.create('expressCheckout',{buttonHeight:46});owner.elements=[payment,express];state.elements=owner.elements;
      payment.on('ready',function(){if(paymentCurrent(owner))paymentStatus('');});payment.on('loaderror',function(){if(paymentCurrent(owner)){destroyPayment(owner);setBusy(false);updateButton();paymentStatus(state.pendingPayment?'Payment setup needs a status check before continuing.':'The payment form could not load. Reload payment options to retry.',!state.pendingPayment);}});
      express.on('ready',function(event){if(paymentCurrent(owner))el('ob-join-express-section').hidden=!event.availablePaymentMethods||!Object.keys(event.availablePaymentMethods).some(function(key){return event.availablePaymentMethods[key]===true;});});
      express.on('click',function(event){if(!paymentCurrent(owner)||state.busy){event.reject();return;}validatePassword();try{if(!el('ob-join-details-form').reportValidity()){event.reject();return;}checkoutBody();event.resolve();}catch(error){notice(error.message);event.reject();}});
      express.on('confirm',function(event){if(paymentCurrent(owner))submitDetails(null,event);else event.paymentFailed({reason:'fail'});});express.on('loaderror',function(){if(paymentCurrent(owner))el('ob-join-express-section').hidden=true;});
      payment.mount('#ob-join-payment-element');express.mount('#ob-join-express-element');
    }catch(error){if(paymentCurrent(owner)){destroyPayment(owner);paymentStatus(error.message||'Secure payment options could not load.',true);}}
  }
  function applicationMarkup(){return '<div class="ob-join-status">'+heading('Your application is in review.')+'<p class="ob-join-lede">We’ll email you an update. After approval, you can choose and activate your plan.</p><p class="ob-join-fine">No subscription has started and no payment details are needed during review.</p><p id="ob-join-status-error" class="ob-join-error" role="alert" hidden></p><button type="button" class="ob-join-primary" id="ob-join-check-status" data-join-action>Check application status</button><p class="ob-join-login"><a href="/">Back to home</a></p></div>';}
  function dashboardMarkup(){
    var draft=state.draft||{};
    return '<div class="ob-join-workspace"><aside class="ob-join-workspace-nav"><p class="ob-join-eyebrow">Your practice</p><h2>Welcome, '+esc((state.accountName||'').split(' ')[0]||'expert')+'.</h2><nav aria-label="Setup navigation"><a href="#ob-join-draft-form" aria-current="page">Website &amp; profile</a><span>Services <small>After email verification</small></span><span>Publish website <small>After email verification</small></span></nav></aside><main class="ob-join-workspace-main"><div class="ob-join-verification-banner"><div><strong>Verify your email when you’re ready.</strong><p>Keep building here. Verify '+esc(state.email)+' to unlock services and publishing.</p></div><button type="button" class="ob-join-link" id="ob-join-resend" data-join-action>Send verification email</button></div><header><p class="ob-join-eyebrow">Your private workspace</p><h1 tabindex="-1" id="ob-join-heading">Make it your own.</h1><p class="ob-join-lede">Start shaping your expert website. Your draft is private.</p></header><form id="ob-join-draft-form"><label for="ob-join-draft-title">Professional title</label><input id="ob-join-draft-title" maxlength="160" value="'+esc(draft.title)+'" placeholder="e.g. Career coach"><label for="ob-join-draft-specialty">Specialty</label><input id="ob-join-draft-specialty" maxlength="160" value="'+esc(draft.specialty)+'" placeholder="What do you help people with?"><label for="ob-join-draft-tagline">Website headline</label><input id="ob-join-draft-tagline" maxlength="240" value="'+esc(draft.tagline)+'" placeholder="A clear promise in your own words"><label for="ob-join-draft-bio">About your practice</label><textarea id="ob-join-draft-bio" maxlength="4000" rows="7" placeholder="Introduce yourself and your expertise">'+esc(draft.bio)+'</textarea><button type="submit" class="ob-join-primary" data-join-action>Save private draft</button><p id="ob-join-draft-status" class="ob-join-fine" role="status"></p></form><p id="ob-join-status-error" class="ob-join-error" role="alert" hidden></p><details class="ob-join-account-controls"><summary>Account &amp; subscription</summary><p class="ob-join-fine">'+esc(state.checkout&&state.checkout.requires_checkout===false?'Launch has no monthly subscription. Client-payment fees apply.':'Your trial is active. Email verification does not pause your trial. Check your subscription terms below and cancel before your first charge to avoid subscription charges.')+'</p>'+dashboardRenewal()+'<button type="button" class="ob-join-link" id="ob-join-check-status" data-join-action>Check account status</button><p><button type="button" class="ob-join-link" id="ob-join-cancel" data-join-action>Cancel signup'+(state.checkout&&state.checkout.requires_checkout===false?'':' and subscription')+'</button></p></details></main></div>';
  }
  function dashboardRenewal(){var checkout=state.checkout;if(!checkout||checkout.requires_checkout===false||!Number.isSafeInteger(checkout.trial_end)||!Number.isSafeInteger(checkout.amount_cents))return '';return '<p class="ob-join-fine">First subscription charge: '+renderer().money(checkout.amount_cents)+' on '+esc(new Date(checkout.trial_end*1000).toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric',timeZone:'UTC'}))+' (UTC), then '+(checkout.interval==='annual'?'yearly':'monthly')+'.</p>';}
  function showPrivateDashboard(payload,dashboard){
    state.checkout=payload;
    state.email=payload.email||state.email;
    state.accountName=payload.name||state.accountName;
    state.emailSent=payload.email_sent;
    state.draft=dashboard.setup_draft||{};
    state.step='dashboard';
    var q=query();q.delete('checkout_session_id');q.set('setup','private');
    history.replaceState({obRoute:true},'','/signup?'+q.toString());
    render();focus('ob-join-heading');
  }
  async function openPrivateDashboard(payload){
    var generation=state.generation;
    state.checkout=payload;state.step='pending';render();
    var dashboard=await request('/'+encodeURIComponent(state.intent.intent_id)+'/dashboard');
    if(current(generation))showPrivateDashboard(payload,dashboard);
  }
  function fillIdentity(payload){
    var parts=String(payload.name||state.accountName||[state.firstName,state.lastName].filter(Boolean).join(' ')||'').split(' ');el('ob-join-first').value=parts.shift()||'';el('ob-join-last').value=parts.join(' ');
    el('ob-join-terms').checked=payload.terms_current===true;
    if(state.intent){el('ob-join-account-email').readOnly=true;if(el('ob-join-change-email'))el('ob-join-change-email').hidden=state.approved;}
    state.passwordRequired=payload.password_required!==false;
    ['ob-join-password','ob-join-confirm'].forEach(function(id){var node=el(id);node.required=state.passwordRequired;node.closest('.ob-join-row').hidden=!state.passwordRequired;});
    if(!state.passwordRequired){var disclosure=el('ob-join-password-hint').parentElement;disclosure.hidden=true;}
  }
  async function applyStatus(payload){
    var generation=state.generation;
    if(state.readOnlyResume||state.noRepeatConfirmation&&['checkout','payment_action_required','payment_setup_pending','payment_setup_retry'].indexOf(payload.state)>=0){state.readOnlyResume=true;state.step='saved-resume';render();return;}
    if(payload.state==='resume'){remember(payload);var application=payload.application||{};if(application.status==='pending'||application.status==='pending_review')payload=Object.assign({},payload,{state:'application_pending'});else if(application.status==='declined')payload=Object.assign({},payload,{state:'application_declined'});else if(application.status==='approved')payload=Object.assign({},payload,{state:'application_approved'});}
    if(payload.email)state.email=payload.email;
    if(payload.name)state.accountName=payload.name;
    state.checkout=payload;state.emailSent=payload.email_sent;
    if(payload.state==='canceled'){state.step='canceled';sessionStorage.removeItem(KEY);state.intent=null;render();return;}
    if(payload.state==='application_pending'){state.step='application-pending';render();focus('ob-join-heading');return;}
    if(payload.state==='application_declined'){state.step='application-declined';render();return;}
    if(payload.state==='verification_required'){
      if(payload.dashboard_available===true){await openPrivateDashboard(payload);return;}
      state.step='verification';render();focus('ob-join-heading');return;
    }
    if(payload.state==='email_verified'||payload.state==='complete'&&payload.login_required===true){
      clearRecovery();state.verifyToken=null;state.step=payload.state==='email_verified'?'email-verified':'login-required';render();focus('ob-join-heading');return;
    }
    if(payload.state==='complete'){
      if(payload.token&&payload.user){
        var attempt=root.obBeginAuthAttempt('expert-signup-complete',{}),committed=root.obCommitAuthAttempt(attempt,payload.token,payload.user);
        if(committed){
          if(root.obUpdateSignupApproval)root.obUpdateSignupApproval(payload.approval,committed.token);
          clearRecovery();try{sessionStorage.removeItem(KEY);}catch(_){}
          state.intent=null;state.step='complete';state.navigating=true;submissionProgress('Your account is ready. Opening your dashboard…');
          location.replace('/dash');return;
        }
      }
      // Keep the capability for a status retry if authentication could not be
      // committed. Billing success alone must never send an unauthenticated
      // browser into the legacy signup wizard.
      state.step='confirmed-saved';render();notice('Your account is saved. Check signup status to securely open your dashboard.');return;
    }
    if(payload.subscription_plan)root.OBSignupRuntime.setPlan(payload.subscription_plan,payload.subscription_interval||payload.interval||'monthly');
    if(['checkout','payment_action_required','payment_setup_pending','payment_setup_retry'].indexOf(payload.state)>=0&&payload.password_required!==true){
      state.pendingPayment=true;state.step='pending';render();
      var resumeOwner={generation:generation,checkout:null,elements:[],destroyed:false};state.paymentOwner=resumeOwner;
      var factory=await root.obEnsureStripe();if(!paymentCurrent(resumeOwner))return;
      var config=await requestPaymentConfig();if(!paymentCurrent(resumeOwner))return;
      if(!paymentConfigMatches(config))throw new Error('Secure payment setup could not be confirmed.');
      resumeOwner.stripe=factory(config.publishable_key);state.stripe=resumeOwner.stripe;
      await continuePayment(payload,undefined,resumeOwner);return;
    }
    if(['prepared','checkout','payment_method_required','payment_action_required','payment_setup_pending','payment_setup_retry','prospect','resume','application_approved'].indexOf(payload.state)>=0){
      if(payload.state==='resume')remember(payload);
      state.approved=payload.application_approved===true||payload.state==='application_approved';
      var preference=payload.application||{};
      if(payload.subscription_plan||preference.preferred_plan)root.OBSignupRuntime.setPlan(payload.subscription_plan||preference.preferred_plan,payload.subscription_interval||payload.interval||preference.preferred_interval||'monthly');
      state.country=payload.payout_country||state.country||'';state.pendingPayment=false;state.step='details';render();fillIdentity(payload);if(state.recoveryDraft){Object.keys(state.recoveryDraft).forEach(function(key){var node=el('ob-join-'+key);if(node)node.value=state.recoveryDraft[key];});state.recoveryDraft=null;}preparePayment();return;
    }
    state.step='pending';render();notice('Confirmation is still pending. Use “Check signup status” to check again. No additional checkout is needed.');
  }
  // After Stripe success, status recovery never re-enters the payment state machine.
  function stopConfirmedStatus(){
    var saved=state.confirmedStatus;
    if(saved){
      saved.stopped=true;
      if(saved.controller)saved.controller.abort();
      if(saved.waitTimer)clearTimeout(saved.waitTimer);
      if(saved.finishWait)saved.finishWait(false);
    }
    state.confirmedStatus=null;
  }
  function confirmedCurrent(saved){
    return !!saved&&!saved.stopped&&state.confirmedStatus===saved
      &&current(saved.generation)&&state.intent===saved.intent
      &&state.intent.intent_id===saved.id&&state.intent.intent_token===saved.token
      &&state.checkout&&state.checkout.checkout_session_id===saved.session
      &&!state.recoveryRequired;
  }
  function transientStatus(error){
    return !!error&&(['signup_network_error','signup_request_timeout'].indexOf(error.code)>=0
      ||[502,503,504].indexOf(error.status)>=0);
  }
  function confirmedPayload(saved,payload){
    return payload&&payload.intent_id===saved.id&&payload.checkout_session_id===saved.session;
  }
  function savedConfirmation(saved){
    if(!confirmedCurrent(saved))return;
    state.step='confirmed-saved';render();
    notice('Your payment setup is confirmed and your signup is saved. We could not finish checking account status yet. Use “Check signup status” to continue; no additional checkout is needed.');
  }
  async function confirmedRequest(saved,path,body,deadline,limit){
    if(!confirmedCurrent(saved))return null;
    var remaining=deadline?deadline-Date.now():20000;
    if(remaining<=0)return null;
    var payload=await request(path,body,undefined,{
      timeout:deadline?Math.min(limit||4000,remaining):20000,confirmed:saved
    });
    return confirmedCurrent(saved)&&(!deadline||Date.now()<deadline)?payload:null;
  }
  async function acceptConfirmed(saved,payload,deadline){
    if(!confirmedCurrent(saved)||!confirmedPayload(saved,payload))return false;
    if(payload.state==='complete'||payload.state==='canceled'){
      await applyStatus(payload);return true;
    }
    if(payload.state!=='verification_required'||payload.dashboard_available!==true)return false;
    var dashboard=await confirmedRequest(saved,'/'+encodeURIComponent(saved.id)+'/dashboard',undefined,deadline);
    if(!confirmedCurrent(saved))return false;
    if(dashboard&&!confirmedPayload(saved,dashboard)){
      saved.mismatch=true;return false;
    }
    if(!dashboard||dashboard.state!=='verification_required'||dashboard.dashboard_available!==true)return false;
    showPrivateDashboard(payload,dashboard);
    return true;
  }
  async function waitConfirmed(saved,delay,deadline){
    if(!confirmedCurrent(saved)||Date.now()>=deadline)return false;
    await new Promise(function(resolve){
      saved.finishWait=resolve;
      saved.waitTimer=setTimeout(resolve,Math.min(delay,deadline-Date.now()));
    });
    saved.waitTimer=null;saved.finishWait=null;
    return confirmedCurrent(saved)&&Date.now()<deadline;
  }
  async function recoverConfirmed(saved){
    if(!confirmedCurrent(saved)||saved.used)return;
    saved.used=true;
    var deadline=saved.deadline;
    for(var attempt=0;attempt<3&&confirmedCurrent(saved)&&Date.now()<deadline;attempt++){
      if(attempt>0&&!await waitConfirmed(saved,attempt*500,deadline))break;
      try{
        var payload=await confirmedRequest(saved,'/'+encodeURIComponent(saved.id),undefined,deadline);
        if(!confirmedCurrent(saved))return;
        if(payload&&!confirmedPayload(saved,payload))break;
        if(payload&&await acceptConfirmed(saved,payload,deadline))return;
        if(saved.mismatch)break;
      }catch(error){
        if(!confirmedCurrent(saved))return;
        if(!transientStatus(error))throw error;
      }
    }
    savedConfirmation(saved);
  }
  async function completeConfirmed(saved){
    try{
      var payload=await confirmedRequest(saved,'/'+encodeURIComponent(saved.id)+'/complete',
        {checkout_session_id:saved.session},saved.deadline,8000);
      if(!confirmedCurrent(saved))return;
      if(payload&&await acceptConfirmed(saved,payload,saved.deadline))return;
      if(confirmedPayload(saved,payload)&&payload.state==='reconciliation_pending'&&payload.confirmation_pending===true){
        await recoverConfirmed(saved);return;
      }
      savedConfirmation(saved);
    }catch(error){
      if(!confirmedCurrent(saved))return;
      if(transientStatus(error)){
        await recoverConfirmed(saved);return;
      }
      throw error;
    }
  }
  async function reconcile(){
    if(!state.intent)throw new Error('Open the signup in the same browser, or use your secure resume email.');
    var generation=state.generation;
    var payload=await request('/'+encodeURIComponent(state.intent.intent_id)+'/complete',{checkout_session_id:state.checkout&&state.checkout.checkout_session_id||query().get('checkout_session_id')||undefined});
    if(current(generation))await applyStatus(payload);
  }
  async function checkStatus(){
    if(state.busy||state.recoveryRequired)return;var generation=state.generation;setBusy(true);submissionProgress('Checking your account… Please keep this page open.');notice('');
    try{if(!state.intent){if(state.verifyToken){await verify(state.verifyToken);return;}throw new Error('Enter your email to request a secure resume link, or return to login.');}if(state.confirmedStatus){if(!confirmedCurrent(state.confirmedStatus))return;var saved=state.confirmedStatus,payload=await confirmedRequest(saved,'/'+encodeURIComponent(saved.id));if(payload&&await acceptConfirmed(saved,payload))return;savedConfirmation(saved);return;}var payload=await request('/'+encodeURIComponent(state.intent.intent_id));if(current(generation))await applyStatus(payload);}
    catch(error){if(current(generation))notice(error.message);}
    finally{if(current(generation)){setBusy(false);updateButton();}}
  }
  function verifyPasswordMarkup(){
    return '<div class="ob-join-status">'+heading('Secure your account.')+'<p class="ob-join-lede">Your email link is valid. Choose a password you control to finish safely in this browser.</p><form id="ob-join-verify-password-form"><label for="ob-join-verify-password">Create a password</label><div class="ob-join-password"><input id="ob-join-verify-password" type="password" autocomplete="new-password" minlength="15" required><button type="button" data-password-toggle="ob-join-verify-password">Show</button></div><p class="ob-join-fine">'+esc(root.OBPasswordPolicy.hint)+'</p><label for="ob-join-verify-confirm">Confirm password</label><div class="ob-join-password"><input id="ob-join-verify-confirm" type="password" autocomplete="new-password" required><button type="button" data-password-toggle="ob-join-verify-confirm">Show</button></div><p id="ob-join-verify-validation" class="ob-join-fine" aria-live="polite"></p><p id="ob-join-error" class="ob-join-error" role="alert" hidden></p><button type="submit" class="ob-join-primary" data-join-action>Verify and continue</button></form><p class="ob-join-login"><a href="/login?resume=signup">Return to login</a></p></div>';
  }
  async function verify(token,password,confirm){
    state.linkActive=true;state.verifyToken=token;
    if(!password){state.step='pending';render();}setBusy(true);submissionProgress('Checking your signup… Please keep this page open.');
    var generation=state.generation,attempt=root.obBeginAuthAttempt('expert-signup-verification',{});
    try{
      var result=await request('/verify',{token:token,password:password,password_confirm:confirm});
      if(!current(generation)||!root.obAuthAttemptCurrent(attempt))return;
      if(result.state==='email_verified'||result.state==='complete'&&result.login_required===true){await applyStatus(result);return;}
      if(result.state==='password_required'){state.email=result.email||state.email;state.step='verify-password';render();focus('ob-join-verify-password');return;}
      if(result.state==='resume'){remember(result);if(typeof result.email!=='string'||result.email.trim().toLowerCase()!==state.recoveryDraftEmail){state.firstName='';state.lastName='';state.accountName='';state.country='';state.recoveryDraft=null;state.marketing=false;}clearRecovery();await applyStatus(result);return;}
      if(result.state!=='complete'||!result.token||!result.user)throw new Error('Email verification could not be confirmed. Please sign in to check your account.');
      var committed=root.obCommitAuthAttempt(attempt,result.token,result.user);if(!committed)return;
      if(root.obUpdateSignupApproval)root.obUpdateSignupApproval(result.approval,committed.token);
      clearRecovery();sessionStorage.removeItem(KEY);state.intent=null;state.verifyToken=null;state.step='complete';state.navigating=true;submissionProgress('Your account is ready. Opening your dashboard…');location.assign('/dash');
    }catch(error){if(current(generation))notice(error.message);}
    finally{if(current(generation))setBusy(false);}
  }
  var turnstilePromise=null,turnstileScript=null,turnstileReject=null;
  function destroyChallenge(){
    if(state.challengeWidget!==null&&root.turnstile){try{root.turnstile.remove(state.challengeWidget);}catch(_){}}state.challengeWidget=null;state.challengeToken='';state.securityReady=false;
  }
  function ensureTurnstile(){
    if(root.turnstile)return Promise.resolve(root.turnstile);
    if(turnstilePromise)return turnstilePromise;
    turnstilePromise=new Promise(function(resolve,reject){turnstileReject=reject;var script=document.createElement('script');turnstileScript=script;script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';script.async=true;script.onload=function(){if(root.turnstile)resolve(root.turnstile);else reject(new Error('Security check could not load.'));};script.onerror=function(){turnstilePromise=null;script.remove();reject(new Error('Security check could not load. Please retry.'));};document.head.appendChild(script);});
    return turnstilePromise;
  }
  async function loadSecurity(){
    var generation=state.generation,securityVersion=(state.securityVersion||0)+1;state.securityVersion=securityVersion;state.securityReady=false;state.challengeToken='';
    if(el('ob-join-security-status'))el('ob-join-security-status').textContent='Checking signup security…';
    if(el('ob-join-security-retry'))el('ob-join-security-retry').hidden=true;
    try{
      var policy=await request('/security');if(!current(generation)||state.securityVersion!==securityVersion||state.step!=='details')return;
      if(typeof policy.turnstile_enabled!=='boolean'||typeof policy.turnstile_configured!=='boolean'||!Array.isArray(policy.turnstile_actions))throw new Error('Signup security could not be confirmed. Please retry.');
      state.challengeRequired=policy.turnstile_enabled&&policy.turnstile_configured&&policy.turnstile_actions.indexOf('expert_signup')>=0;
      if(state.challengeRequired){
        var api=await ensureTurnstile();if(!current(generation)||state.securityVersion!==securityVersion||state.step!=='details')return;
        if(state.challengeWidget!==null)api.remove(state.challengeWidget);
        state.challengeWidget=api.render(el('ob-join-challenge'),{sitekey:policy.turnstile_site_key,action:'expert_signup',theme:'light',callback:function(token){if(current(generation)&&state.securityVersion===securityVersion){state.challengeToken=token;preparePayment();}},'expired-callback':function(){if(current(generation)&&state.securityVersion===securityVersion)state.challengeToken='';},'error-callback':function(){if(current(generation)&&state.securityVersion===securityVersion){state.challengeToken='';notice('The security check could not finish. Please retry it.');}}});
      }
      state.securityReady=true;el('ob-join-security-status').textContent='';preparePayment();
    }catch(error){if(current(generation)&&state.securityVersion===securityVersion&&el('ob-join-security-status')){el('ob-join-security-status').textContent=error.message;el('ob-join-security-retry').hidden=false;}}
  }
  function retryInitialize(){if(!current(state.generation)||state.busy)return;initialize();}
  function bind(){
    if(el('ob-join-continue-saved'))el('ob-join-continue-saved').onclick=continueSaved;
    if(el('ob-join-retry-catalog'))el('ob-join-retry-catalog').onclick=retryInitialize;
    if(el('ob-join-entry-form'))el('ob-join-entry-form').onsubmit=function(event){
      event.preventDefault();if(state.busy||!this.reportValidity())return;
      var first=el('ob-join-entry-first');first.setCustomValidity(first.value.trim()?'':'Enter your first name.');if(!this.reportValidity())return;
      try{validOffer();}catch(error){notice(error.message);return;}
      trackSignupEvent('primary_cta_clicked',{cta_id:'signup_continue',placement:'signup',destination:'signup',page_type:'signup'});
      state.email=el('ob-join-entry-email').value.trim();state.firstName=first.value.trim();state.lastName=el('ob-join-entry-last').value.trim();state.entryComplete=true;
      // This is a local form step. Account creation and subscription confirmation
      // retain their existing server-side admission and consent checks.
      state.step='details';render();focus('ob-join-heading');
    };
    if(el('ob-join-entry-first'))el('ob-join-entry-first').oninput=function(){this.setCustomValidity('');};
    if(el('ob-join-security-retry'))el('ob-join-security-retry').onclick=loadSecurity;
    if(el('ob-join-verify-password-form')){
      function validateVerify(){var password=el('ob-join-verify-password').value,confirm=el('ob-join-verify-confirm').value,error=root.OBPasswordPolicy.error(password);el('ob-join-verify-confirm').setCustomValidity(confirm&&confirm!==password?'Your passwords do not match.':'');el('ob-join-verify-validation').textContent=password?(error||(confirm?(confirm===password?'Passwords match.':'Your passwords do not match.'):'Confirm your password below.')):'';}
      el('ob-join-verify-password').oninput=validateVerify;el('ob-join-verify-confirm').oninput=validateVerify;
      el('ob-join-verify-password-form').onsubmit=function(event){event.preventDefault();if(state.busy)return;validateVerify();if(!this.reportValidity())return;var password=el('ob-join-verify-password').value,error=root.OBPasswordPolicy.error(password);if(error){notice(error);return;}verify(state.verifyToken,password,el('ob-join-verify-confirm').value);};
    }
    if(el('ob-join-details-form'))el('ob-join-details-form').onsubmit=submitDetails;
    if(el('ob-join-account-email')&&!state.recoveryRequired)el('ob-join-account-email').onblur=preparePayment;
    if(el('ob-join-change-email'))el('ob-join-change-email').onclick=async function(){if(state.busy||state.preparing||state.approved||!state.intent)return;var generation=state.generation;setBusy(true);try{await request('/'+encodeURIComponent(state.intent.intent_id)+'/cancel',{});if(!current(generation))return;destroyPayment();sessionStorage.removeItem(KEY);state.intent=null;state.checkout=null;state.email='';el('ob-join-account-email').value='';el('ob-join-account-email').readOnly=false;this.hidden=true;el('ob-join-express-section').hidden=true;paymentStatus('Loading secure payment options…');renderSummary();loadSecurity();mountPayment(true);focus('ob-join-account-email');}catch(error){if(current(generation))notice(error.message);}finally{if(current(generation))setBusy(false);}};
    if(el('ob-join-retry-payment'))el('ob-join-retry-payment').onclick=function(){if(state.busy||state.pendingPayment)return;mountPayment();preparePayment();};
    if(el('ob-join-password')){el('ob-join-password').oninput=validatePassword;el('ob-join-confirm').oninput=validatePassword;}
    scope.querySelectorAll('#ob-signup-experience [data-password-toggle]').forEach(function(button){button.onclick=function(){var input=el(button.dataset.passwordToggle),show=input.type==='password';input.type=show?'text':'password';button.textContent=show?'Hide':'Show';button.setAttribute('aria-label',(show?'Hide':'Show')+(input.id==='ob-join-confirm'?' confirmed password':' password'));};});
    if(el('ob-join-country'))el('ob-join-country').onchange=countryChanged;
    if(el('ob-join-retry-countries'))el('ob-join-retry-countries').onclick=loadCountries;
    if(el('ob-join-draft-form'))el('ob-join-draft-form').onsubmit=async function(event){event.preventDefault();if(state.busy||!state.intent)return;var generation=state.generation;setBusy(true);notice('');try{var draft={title:el('ob-join-draft-title').value,specialty:el('ob-join-draft-specialty').value,tagline:el('ob-join-draft-tagline').value,bio:el('ob-join-draft-bio').value};var result=await request('/'+encodeURIComponent(state.intent.intent_id)+'/dashboard',{setup_draft:draft},'PUT');if(current(generation)){state.draft=result.setup_draft||draft;el('ob-join-draft-status').textContent='Private draft saved.';}}catch(error){if(current(generation))notice(error.message);}finally{if(current(generation))setBusy(false);}};
    if(el('ob-join-check-status'))el('ob-join-check-status').onclick=checkStatus;
    if(el('ob-join-cancel'))el('ob-join-cancel').onclick=async function(){if(state.busy||!state.intent||!root.confirm('Cancel this signup and any associated subscription? This prevents future subscription charges and stops account setup.'))return;stopConfirmedStatus();var generation=state.generation;setBusy(true);try{var result=await request('/'+encodeURIComponent(state.intent.intent_id)+'/cancel',{});if(current(generation))await applyStatus(result);}catch(error){if(current(generation))notice(error.message);}finally{if(current(generation))setBusy(false);}};
    if(el('ob-join-resend'))el('ob-join-resend').onclick=async function(){if(state.busy||!state.intent)return;var generation=state.generation;setBusy(true);try{await request('/'+encodeURIComponent(state.intent.intent_id)+'/resend',{});if(current(generation))notice('Verification email requested. Check your inbox and spam folder.');}catch(error){if(current(generation))notice(error.message);}finally{if(current(generation))setBusy(false);}};
    async function sendResume(event){if(event)event.preventDefault();if(state.busy)return;var input=el('ob-join-account-email');if(input&&!input.reportValidity())return;var generation=state.generation;state.email=input?input.value.trim():state.email;setBusy(true);try{await request('/resume',{email:state.email});if(current(generation))notice('If signup can be resumed, a secure link is on its way. Check your inbox.');}catch(error){if(current(generation))notice(error.message);}finally{if(current(generation))setBusy(false);}}
    if(el('ob-join-recovery-form'))el('ob-join-recovery-form').onsubmit=sendResume;
    else if(el('ob-join-send-resume'))el('ob-join-send-resume').onclick=sendResume;
  }
  async function initialize(){
    state.initialized=true;var generation=state.generation;
    consumeHomeEntry();state.offerReady=false;
    var initial=offer(),canDisplay=renderer()&&renderer().valid(initial)&&root.OBSignupRuntime.matchesOffer(initial);
    var hadForm=!!(el('ob-join-entry-form')||el('ob-join-details-form'));
    state.busy=true;
    if(!hadForm){state.step=canDisplay?(query().get('entry')==='pricing'&&!approvalMode()?'entry':'details'):'loading';render();}
    else setBusy(true);
    if(el('ob-join-retry-catalog'))el('ob-join-retry-catalog').hidden=true;
    try{await root.OBSignupRuntime.loadOffer({signal:lifetime.signal});}
    catch(error){if(current(generation)){state.busy=false;setBusy(false);renderSummary();notice(error.message);if(el('ob-join-retry-catalog'))el('ob-join-retry-catalog').hidden=false;}return;}
    if(!current(generation))return;
    state.offerReady=true;state.busy=false;
    var q=query(),verifyToken=q.get('signup_verify');
    if(verifyToken){state.intent=restore();state.linkActive=true;q.delete('signup_verify');q.delete('signup_intent');q.delete('checkout_session_id');history.replaceState({obRoute:true},'','/signup'+(q.toString()?'?'+q.toString():''));await verify(verifyToken);return;}
    state.intent=restore();
    try{var departure=JSON.parse(sessionStorage.getItem(DEPARTURE_KEY)||'null');if(state.intent&&departure&&departure.id===state.intent.intent_id){state.departure=departure;state.readOnlyResume=true;}}catch(_){}
    try{state.recoveryRequired=sessionStorage.getItem(RECOVERY_KEY)==='1';}catch(_){}
    if(state.recoveryRequired){state.step='recover';render();return;}
    if(q.has('signup_intent')&&(!state.intent||state.intent.intent_id!==q.get('signup_intent'))){state.step='details';render();notice('Resume this signup in the browser where you started, or enter your email to request a secure resume link.');el('ob-join-recover').hidden=false;return;}
    if(state.intent){state.step='pending';render();await checkStatus();return;}
    var semanticQuery=new URLSearchParams(q);if(semanticQuery.getAll('native_signup').length===1&&semanticQuery.get('native_signup')==='1')semanticQuery.delete('native_signup');
    if(semanticQuery.toString()==='resume=1'){state.step='resume-choice';render();return;}
    var next=q.get('entry')==='pricing'&&!state.entryComplete&&!approvalMode()&&!q.has('signup_resume')&&q.get('resume')!=='1'?'entry':'details';
    if((canDisplay||hadForm)&&next===state.step){renderSummary();setBusy(false);if(next==='details'){loadCountries(false);loadSecurity();mountPayment(true);}}else{state.step=next;render(true);}
    if(q.has('signup_resume')||q.get('resume')==='1'){el('ob-join-recover').hidden=false;notice('Enter your email and request a secure resume link to continue your application.');}
  }
  function consumeHomeEntry(){try{var entry=JSON.parse(sessionStorage.getItem('ob_signup_entry_v1')||'null');sessionStorage.removeItem('ob_signup_entry_v1');if(entry&&typeof entry.email==='string'&&entry.email.length<=254){state.email=entry.email;state.marketing=entry.marketing===true;}}catch(_){}}
  function homeOfferChanged(){
    var applying=offer()&&offer().signup_requires_approval===true;
    var form=el('ob-home-trial-form');if(form){form.querySelector('button').textContent=applying?'Apply to join':'Start Free Trial';var note=form.querySelector('.ob-home-trial-note');if(note)note.textContent=applying?'Apply first. After approval, choose and activate your plan. No card needed to apply.':'2 months free on subscription plans. Card required. Payment fees apply.';}
    var nav=scope.querySelector('#mkt-nav-actions .btn');if(nav)nav.textContent=applying?'Apply to join':'Start Free Trial';
  }
  function bindHome(){
    var form=el('ob-home-trial-form');if(form)form.onsubmit=function(event){event.preventDefault();var input=el('ob-home-trial-email');if(!input.reportValidity())return;var entry={email:input.value.trim(),marketing:el('ob-home-marketing').checked};state.email=entry.email;state.marketing=entry.marketing;try{sessionStorage.setItem('ob_signup_entry_v1',JSON.stringify(entry));}catch(_){}location.assign('/signup');};
    homeOfferChanged();if(form&&location.pathname==='/'&&root.obLoadPublicOffer)root.OBSignupRuntime.loadOffer({signal:lifetime.signal}).then(homeOfferChanged).catch(function(){});
  }
  function sync(){
    if(!options.public&&!active){active=true;lifetime=new AbortController();}
    var routeActive=ownsRoute(),page=scope.querySelector('#view-2 .signup-page'),host=el('ob-signup-experience');
    if(!page||!host)return false;
    // A completed status without an auth exchange must remain recoverable.
    if(state.step==='complete'&&/^\/signup\/?$/.test(location.pathname))routeActive=true;
    page.classList.toggle('ob-join-active',routeActive);host.hidden=!routeActive;
    if(!routeActive){leave();return false;}
    if(!state.initialized)initialize();else renderSummary();
    return true;
  }
  function pause(delay){
    return new Promise(function(resolve){var item={timer:null,finish:resolve};item.timer=setTimeout(function(){waits.delete(item);resolve();},delay);waits.add(item);});
  }
  function leave(){
    if(!active)return;
    if(options.public&&state.intent){try{sessionStorage.setItem(DEPARTURE_KEY,JSON.stringify({id:state.intent.intent_id,confirmationAttempted:state.confirmationAttempted===true}));}catch(_){}}
    else if(writes&&!state.intent){try{sessionStorage.setItem(RECOVERY_KEY,'1');}catch(_){}}
    stopConfirmedStatus();state.generation++;active=false;lifetime.abort();
    controllers.forEach(function(controller){controller.abort();});controllers.clear();
    waits.forEach(function(item){clearTimeout(item.timer);item.finish();});waits.clear();
    destroyPayment();
    destroyChallenge();
    if(turnstileScript){turnstileScript.onload=null;turnstileScript.onerror=null;turnstileScript.remove();turnstileScript=null;}
    if(turnstileReject){turnstileReject(new Error('Signup view closed.'));turnstileReject=null;}
    state.initialized=false;state.busy=false;state.navigating=false;state.linkActive=false;state.verifyToken=null;state.progress='';
    var page=scope.querySelector('#view-2 .signup-page');if(page)page.classList.toggle('ob-join-finalizing',false);
    var host=scope.querySelector('#ob-signup-experience');if(host){
      ['ob-join-password','ob-join-confirm','ob-join-verify-password','ob-join-verify-confirm'].forEach(function(id){var input=host.querySelector('#'+id);if(input)input.value='';});
      host.querySelectorAll('input[type=password]').forEach(function(input){input.value='';});host.replaceChildren();
    }
  }
  function start(){
    if(options.public&&root.OBSignupRuntime.nativeRequired())return false;
    active=true;root.OBSignupRuntime.applyRoute(new URL(location.href));return sync();
  }
  return {offerChanged:homeOfferChanged,ownsRoute:ownsRoute,sync:sync,start:start,leave:leave,bindHome:bindHome};
  }
  var nativeController=null;
  function native(){if(!nativeController)nativeController=create({});return nativeController;}
  root.OB_SIGNUP_EXPERIENCE={create:create,offerChanged:function(){if(nativeController)nativeController.offerChanged();},ownsRoute:function(){return native().ownsRoute();},sync:function(){return native().sync();},leave:function(){if(nativeController)nativeController.leave();}};
  function publicDocument(){return document.documentElement.getAttribute('data-ob-marketing-public')==='1';}
  document.addEventListener('DOMContentLoaded',function(){if(!publicDocument()){native().bindHome();native().sync();}});
  root.addEventListener('popstate',function(){if(!publicDocument())native().sync();});
})(window);
