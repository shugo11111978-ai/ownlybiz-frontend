(function(root) {
  'use strict';
  var expertMount = null, expertOwner = null;
  var states = ['invited','creating','onboarding','ready','activated','cancelled'];
  function esc(value) { return String(value == null ? '' : value).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];}); }
  function expectedMode(){return root.OWNLYBIZ_IS_STAGING===true?'test':root.OWNLYBIZ_IS_STAGING===false?'live':'';}
  function apiBase() {
    if(!expectedMode()) return '';
    try {
      var url = new URL(root.OWNLYBIZ_API_URL || root._OB_BACKEND || '');
      return url.origin === 'https://ownlybiz-backend-production.up.railway.app' && url.pathname === '/' && !url.search && !url.hash && !url.username && !url.password ? url.origin : '';
    } catch(_) { return ''; }
  }
  function termsValid(terms) {
    return !!(terms && typeof terms.version === 'string' && terms.version && Number.isSafeInteger(terms.catalog_revision) && terms.catalog_revision >= 0
      && Number.isSafeInteger(terms.basis_points) && terms.basis_points >= 0 && terms.basis_points <= 10000
      && Number.isSafeInteger(terms.fixed_cents) && terms.fixed_cents >= 0 && terms.fixed_cents <= 100000
      && terms.currency === 'usd' && terms.processing_included === false && terms.rounding === 'nearest_cent_half_up');
  }
  function digestValid(value) { return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value); }
  function referenceValid(value) { return typeof value === 'string' && value.length > 0 && value.length <= 200; }
  function statusValid(data,id,mode) {
    mode=mode||'live';
    if(!data || data.version !== 'expert-payment-upgrade.v1' || data.mode !== mode || String(data.expert_id || '') !== id
      || typeof data.eligible !== 'boolean' || typeof data.can_onboard !== 'boolean' || typeof data.can_approve !== 'boolean'
      || !Array.isArray(data.blockers) || !data.blockers.every(function(item){return item && typeof item.code === 'string' && typeof item.message === 'string';})) return false;
    if(data.offer && (!/^[A-Z]{2}$/.test(data.offer.business_country || '') || !termsValid(data.offer.terms) || !digestValid(data.offer.terms_digest))) return false;
    var value = data.upgrade;
    return value === null || !!(value && referenceValid(value.id) && Number.isSafeInteger(value.revision) && value.revision >= 0 && states.includes(value.state)
      && /^[A-Z]{2}$/.test(value.business_country || '') && termsValid(value.terms) && digestValid(value.terms_digest)
      && value.acceptance_source==='admin_attested_expert_approval' && Number.isSafeInteger(value.accepted_at) && value.accepted_at>0
      && typeof value.can_set_contact_email === 'boolean' && (value.creation_contact_email === null || typeof value.creation_contact_email === 'string')
      && referenceValid(value.previous_account_id) && (value.pending_account_id == null || referenceValid(value.pending_account_id)));
  }
  function stripeUrl(value) {
    try { var url = new URL(value);return url.protocol === 'https:' && ['connect.stripe.com','onboarding.stripe.com'].includes(url.hostname) && !url.port && !url.username && !url.password ? url.href : ''; }
    catch(_) { return ''; }
  }
  function dashboardUrl(value) { return value === 'https://dashboard.stripe.com/' ? value : ''; }
  function date(value) {
    if(!value) return 'Not recorded';
    var parsed = new Date(typeof value === 'number' ? value * 1000 : value);
    return Number.isFinite(parsed.getTime()) ? parsed.toLocaleString() : 'Not recorded';
  }
  function termsHtml(terms,admin) {
    if(!termsValid(terms)) return '<p>Payment terms could not be verified. Refresh before continuing.</p>';
    return '<div class="ob-upgrade-terms"><h4>Payment terms for this upgrade</h4><p><strong>Ownlybiz service fee: '
      + esc(String(terms.basis_points / 100) + '%' + (terms.fixed_cents ? ' + $' + (terms.fixed_cents / 100).toFixed(2) + ' USD' : ''))
      + ' per successful client payment.</strong> Stripe processing costs are charged separately at their actual amount. Additional Stripe currency-conversion, cross-border or bank-payout charges may apply. The amount after the Ownlybiz fee is not your final net proceeds.</p>'
      + (admin ? '<p class="ob-upgrade-meta">Catalog revision ' + esc(terms.catalog_revision) + ' · ' + esc(terms.version) + '</p>' : '') + '</div>';
  }
  function mount(options) {
    var host = options.container, admin = options.role === 'admin', id = String(options.expertId || ''), model = null, trusted = false, busy = false, disposed = false, sequence = 0;
    var origin=apiBase(),mode=expectedMode(),preview=null,historyReviewRequired=false;
    if(!host || !origin || !mode) return null;
    var path = admin ? '/admin/experts/' + encodeURIComponent(id) + '/payment-upgrade' : '/experts/payment-upgrade';
    function current() { return !disposed && apiBase()===origin && expectedMode()===mode && host.isConnected && options.isCurrent(); }
    function node(key) { return host.querySelector('[data-upgrade="' + key + '"]'); }
    function message(text,error) { var target=node('status');if(current() && target){target.textContent=text;target.setAttribute('role',error?'alert':'status');} }
    function reason() { return node('reason') ? node('reason').value.trim() : ''; }
    function confirmed(key) { return !!(node(key) && node(key).checked); }
    function usableReason() { return reason().length >= 8 && reason().length <= 1000; }
    function contactEmail() { return node('stripe-contact-email') ? node('stripe-contact-email').value.trim() : ''; }
    function usableContactEmail() { var input=node('stripe-contact-email');return !!(input && contactEmail() && contactEmail().length<=254 && input.validity.valid); }
    function approvable() {
      var upgrade=model && model.upgrade,ready=upgrade && upgrade.readiness;
      return !!(model && model.can_approve && upgrade && upgrade.state==='ready' && referenceValid(upgrade.pending_account_id)
        && ready && ready.ready===true && ready.merchant_card_payments_status==='active' && ready.bank_payouts_status==='active');
    }
    function lock() {
      if(!current()) return;
      host.setAttribute('aria-busy',busy?'true':'false');
      host.querySelectorAll('button,input,textarea').forEach(function(el){el.disabled=busy || !trusted;});
      if(node('reload')) node('reload').disabled=busy;
      if(node('invite')) node('invite').disabled=busy || !trusted || !model || !model.eligible || !model.offer || !confirmed('consent') || !usableReason();
      if(node('approve')) node('approve').disabled=busy || !trusted || !approvable() || !confirmed('final') || !usableReason();
      if(node('cancel')) node('cancel').disabled=busy || !trusted || !usableReason() || !confirmed('cancel-confirm');
      if(node('onboarding')) node('onboarding').disabled=busy || !trusted || !model || !model.can_onboard || model.upgrade.can_set_contact_email && !usableContactEmail();
      if(node('refresh')) node('refresh').disabled=busy || !trusted || !model || !model.upgrade || !model.upgrade.pending_account_id;
    }
    function accept(data) { if(!statusValid(data,id,mode)) throw new Error('This payment-upgrade response could not be verified. Reload before continuing.');model=data;trusted=true; }
    function renderUnavailable(text,error) {
      if(!current()) return;
      host.hidden=false;host.classList.add('ob-payment-upgrade');
      host.innerHTML='<h3 class="pay-section-title">Payment upgrade</h3><p data-upgrade="status" role="'+(error?'alert':'status')+'" aria-live="polite"></p><div class="ob-upgrade-actions"><button type="button" class="'+(admin?'admin-action-btn':'btn btn-secondary btn-sm')+'" data-upgrade="reload">Reload saved status</button></div>';
      message(text,error);node('reload').addEventListener('click',reload);lock();
    }
    function render() {
      if(!current()) return;
      var upgrade = model && model.upgrade;
      if(!admin && (!upgrade || upgrade.state === 'cancelled')) {
        host.hidden=false;host.classList.add('ob-payment-upgrade');
        host.innerHTML='<h3 class="pay-section-title">Marketplace payment setup'+(mode==='test'?' · TEST':'')+'</h3><p>Review the payment terms before deciding whether to upgrade. Your current account and payment history stay unchanged.</p>'
          +(preview?'<p>Business country: <strong>'+esc(preview.business_country)+'</strong></p>'+termsHtml(preview.terms,false)+(historyReviewRequired?'<p role="status">Ownlybiz needs to review previous payment records before an upgrade can be activated. Your existing purchased work and payment history remain available.</p>':'')+'<p>This preview does not accept terms or create an account. An administrator must record your approval of these exact terms before a separate setup step is available.</p>':'')
          +'<button type="button" class="btn btn-secondary btn-sm" data-upgrade="preview">Review Marketplace payment terms</button><button type="button" class="btn btn-secondary btn-sm" data-upgrade="reload">Reload saved status</button><p data-upgrade="status" role="status" aria-live="polite"></p>';
        node('preview').addEventListener('click',reviewTerms);node('reload').addEventListener('click',reload);lock();return;
      }
      host.hidden=false;host.classList.add('ob-payment-upgrade');
      var complete = upgrade && upgrade.state === 'activated', cancelled = upgrade && upgrade.state === 'cancelled';
      var labels = {invited:'You’re invited to upgrade',creating:'New account setup is being prepared',onboarding:'Complete the new Stripe setup',ready:'Ready for final approval',activated:'Payment upgrade activated',cancelled:'Payment upgrade cancelled'};
      var html = '<h3 class="pay-section-title">Payment upgrade'+(mode==='test'?' · TEST':'')+'</h3><p><strong>' + esc(complete ? 'Your new payment setup is active.' : 'Current payment setup stays active until final approval.') + '</strong></p>'
        + '<p>' + (complete ? 'Your past transactions are still available.' : 'This creates a separate pending Stripe account. Completing Stripe setup or refreshing status does not switch your payment account or change your current features.') + '</p>'
        + (upgrade ? (complete ? '' : '<p class="ob-upgrade-state">' + esc(labels[upgrade.state]) + '</p>') : '<p>Invite this expert only after confirming their approval of the payment terms shown below.</p>');
      if(model) {
        if((!upgrade || cancelled) && model.offer) html += '<p>Business country for the proposed upgrade: <strong>' + esc(model.offer.business_country) + '</strong></p>';
        html += termsHtml(upgrade && !cancelled ? upgrade.terms : model.offer && model.offer.terms,admin);
        if(admin) html += '<p class="ob-upgrade-meta">Terms reference: ' + esc(upgrade && !cancelled ? upgrade.terms_digest : model.offer && model.offer.terms_digest || 'Unavailable') + '</p>';
      }
      if(upgrade) {
        html += '<p class="ob-upgrade-meta">' + (cancelled?'Cancelled invitation — ':'') + 'Business country: ' + esc(upgrade.business_country) + ' · Expert approval recorded ' + esc(date(upgrade.accepted_at)) + ' by an administrator.</p>';
        if(upgrade.readiness) html += '<p>New account card payments: <strong>' + esc(upgrade.readiness.merchant_card_payments_status || 'Not verified') + '</strong> · Bank payouts: <strong>' + esc(upgrade.readiness.bank_payouts_status || 'Not verified') + '</strong><br><span class="ob-upgrade-meta">Last checked: ' + esc(date(upgrade.readiness.checked_at)) + '.' + (complete ? '' : ' Readiness alone does not activate this account.') + '</span></p>';
        if(admin) html += '<dl class="ob-upgrade-accounts"><div><dt>' + (complete?'Previous account':'Current account') + '</dt><dd>' + esc(upgrade.previous_account_id) + '</dd></div><div><dt>' + (complete?'Activated account':'Pending account') + '</dt><dd>' + esc(upgrade.pending_account_id || 'Not created yet') + '</dd></div></dl>';
        if(!admin && complete) html += '<p>Current upgraded payment account: <strong>' + esc(upgrade.pending_account_id) + '</strong>. The Stripe controls above manage this account. Sign in to Stripe and select this account if prompted.</p><p>Previous payment account: <strong>' + esc(upgrade.previous_account_id) + '</strong>. Open it below to review earlier Stripe records; select this previous account in Stripe if prompted. Your Ownlybiz payment history remains available.</p>';
      }
      if(model && !complete && !cancelled && model.blockers.length) html += '<div class="ob-upgrade-blockers"><h4>Before final approval</h4><ul>' + model.blockers.map(function(item){return '<li>'+esc(item.message)+'</li>';}).join('')+'</ul></div>';
      if(admin && model && !complete && (!upgrade || cancelled)) html += '<label class="ob-upgrade-check"><input type="checkbox" data-upgrade="consent"><span>I confirm this expert has already approved the exact payment terms shown above.</span></label>';
      if(admin && model && !complete) {
        html += '<label class="ob-upgrade-reason">Approval reference or reason (8–1,000 characters)<textarea data-upgrade="reason" minlength="8" maxlength="1000" rows="2" placeholder="Record the expert’s approval or the reason for this action"></textarea></label>';
        if(upgrade && !cancelled) html += '<label class="ob-upgrade-check"><input type="checkbox" data-upgrade="final"><span>I reviewed the current and pending accounts, the payment terms and readiness. Activate this upgrade for this expert now.</span></label>';
      }
      if(!admin && upgrade && !complete && upgrade.can_set_contact_email) html += '<label class="ob-upgrade-reason">Email for the new Stripe account<input type="email" data-upgrade="stripe-contact-email" required maxlength="254" autocomplete="off" spellcheck="false" placeholder="Enter the email you want to use for Stripe"></label><p class="ob-upgrade-meta">Used for Stripe setup. Your Ownlybiz login and notification email stays unchanged.</p>';
      if(admin && upgrade && upgrade.creation_contact_email) html += '<p class="ob-upgrade-meta">Email used when this Stripe account was created: <strong>'+esc(upgrade.creation_contact_email)+'</strong>. This may differ from its current email in Stripe.</p>';
      if(!admin && upgrade && !complete && !upgrade.can_set_contact_email) html += '<p>Continue setup to review your details in Stripe. Your Ownlybiz login and notification email stays unchanged.</p>';
      html += '<div class="ob-upgrade-actions">';
      if(complete && dashboardUrl(model.dashboard_url)) html += '<a class="' + (admin?'admin-action-btn':'btn btn-primary btn-sm') + '" href="https://dashboard.stripe.com/" target="_blank" rel="noopener noreferrer">Open Stripe dashboard</a>';
      if(!admin && complete) html += '<button type="button" class="btn btn-secondary btn-sm" data-upgrade="previous-account-link">Previous payment account</button>';
      if(admin && model && (!upgrade || cancelled)) html += '<button type="button" class="admin-action-btn" data-upgrade="invite">Invite to payment upgrade</button>';
      if(!admin && upgrade && !complete) html += '<button type="button" class="btn btn-primary btn-sm" data-upgrade="onboarding">' + (upgrade.can_set_contact_email ? 'Start new Stripe setup' : 'Continue Stripe setup') + '</button><button type="button" class="btn btn-secondary btn-sm" data-upgrade="refresh">Refresh Stripe status</button>';
      if(admin && upgrade && !complete && !cancelled) html += '<button type="button" class="admin-action-btn" data-upgrade="approve">Approve and activate upgrade</button>';
      html += '<button type="button" class="' + (admin?'admin-action-btn':'btn btn-secondary btn-sm') + '" data-upgrade="reload">Reload saved status</button></div>';
      if(admin && upgrade && !complete && !cancelled) html += '<details class="ob-upgrade-cancel"><summary>Cancel this pending upgrade</summary><p>The current payment account remains active. The pending account will not be activated.</p><label class="ob-upgrade-check"><input type="checkbox" data-upgrade="cancel-confirm"><span>Cancel only this pending upgrade.</span></label><button type="button" class="admin-action-btn danger" data-upgrade="cancel">Cancel upgrade</button></details>';
      html += '<p data-upgrade="status" role="status" aria-live="polite"></p>';
      host.innerHTML = html;
      host.querySelectorAll('input,textarea').forEach(function(el){el.addEventListener('input',lock);el.addEventListener('change',lock);});
      ['invite','approve','cancel','onboarding','refresh','previous-account-link'].forEach(function(action){if(node(action)) node(action).addEventListener('click',function(){return mutate(action);});});
      node('reload').addEventListener('click',reload);lock();
    }
    async function reviewTerms(){
      if(!current()||busy||!trusted||admin||model.upgrade&&model.upgrade.state!=='cancelled')return false;
      var request=++sequence,binding=model;busy=true;trusted=false;lock();
      try{var result=await options.request(path+'/preview',{},origin);
        if(!current()||request!==sequence||model!==binding)return false;
        if(!result||result.version!=='expert-payment-upgrade.v1'||result.expert_id!==id||result.mode!==mode||result.preview_only!==true||result.terms_accepted!==false||result.account_created!==false||typeof result.history_review_required!=='boolean'||result.can_onboard!==false
          ||!result.offer||!/^[A-Z]{2}$/.test(result.offer.business_country||'')||!termsValid(result.offer.terms)||!digestValid(result.offer.terms_digest))throw new Error('The payment terms could not be verified. Reload before continuing.');
        preview=result.offer;historyReviewRequired=result.history_review_required;trusted=true;render();return true;
      }catch(error){if(current()&&request===sequence){trusted=false;message(error.message||'Payment terms are unavailable.',true);}return false;}
      finally{if(current()&&request===sequence){busy=false;lock();}}
    }
    async function reload() {
      if(!current() || busy) return false;
      preview=null;historyReviewRequired=false;busy=true;trusted=false;if(!node('status'))renderUnavailable('Checking your saved payment-upgrade status…');else message('Checking your saved payment-upgrade status…');lock();var request=++sequence;
      try { var result=await options.request(path,{},origin);if(!current() || request !== sequence) return false;accept(result);render();return true; }
      catch(error) { if(current() && request === sequence){var text=error.message || 'Upgrade status is unavailable. Reload to try again.';if(!node('status'))renderUnavailable(text,true);else message(text,true);}return false; }
      finally { if(current() && request === sequence){busy=false;lock();} }
    }
    async function mutate(action) {
      if(!current() || busy || !trusted || !model) return false;
      var upgrade=model.upgrade, body, binding=model, nextUrl='';
      if(action==='invite') {
        if(!admin || !model.eligible || !model.offer || !confirmed('consent') || !usableReason()) return false;
        body={business_country:model.offer.business_country,expected_terms_digest:model.offer.terms_digest,expert_approval_confirmed:true,reason:reason()};
      } else if(action==='previous-account-link') {
        if(admin || !upgrade || upgrade.state!=='activated') return false;
        body={upgrade_id:upgrade.id};
      } else {
        if(!upgrade || ['activated','cancelled'].includes(upgrade.state)) return false;
        body={upgrade_id:upgrade.id};
        if(action==='onboarding') { if(admin || !model.can_onboard || upgrade.can_set_contact_email && !usableContactEmail()) return false;body.expected_revision=upgrade.revision;body.return_url=root.location.origin+root.location.pathname;if(upgrade.can_set_contact_email)body.stripe_contact_email=contactEmail(); }
        else if(action==='refresh') { if(admin) return false; }
        else if(action==='cancel') { if(!admin || !usableReason() || !confirmed('cancel-confirm')) return false;body.expected_revision=upgrade.revision;body.reason=reason(); }
        else if(action==='approve') {
          if(!admin || !approvable() || !confirmed('final') || !usableReason()) return false;
          body={upgrade_id:upgrade.id,expected_revision:upgrade.revision,expected_previous_account_id:upgrade.previous_account_id,expected_pending_account_id:upgrade.pending_account_id,expected_terms_digest:upgrade.terms_digest,reason:reason(),payment_upgrade_confirm:'ACTIVATE PAYMENT UPGRADE'};
        } else return false;
      }
      busy=true;lock();message(action==='approve'?'Verify your admin passkey to approve this exact upgrade…':'Saving this upgrade step…');
      try {
        if(action==='approve') {
          if(typeof options.verify !== 'function') throw new Error('Admin passkey verification is unavailable. Reload before approving.');
          body.stripe_stepup_token=await options.verify();
          if(!current() || model !== binding || !body.stripe_stepup_token) return false;
        }
        if(!current()) return false;
        var result=await options.request(path+'/'+action,{method:'POST',body:body},origin);
        if(!current() || model !== binding) return false;
        if(action==='previous-account-link') {
          nextUrl=stripeUrl(result && result.url) || dashboardUrl(result && result.url);
          if(!nextUrl || result.mode!==mode || String(result.expert_id||'')!==id || result.upgrade_id!==upgrade.id || result.account_id!==upgrade.previous_account_id) throw new Error('The previous payment account link could not be verified.');
          message('Opening your previous payment account. The upgraded account stays active.');options.navigate(nextUrl);return true;
        }
        var saved=action==='onboarding'?result && result.status:result;
        if(!statusValid(saved,id,mode) || !saved.upgrade || (upgrade && action!=='invite' && saved.upgrade.id!==upgrade.id)
          || (body.expected_terms_digest && saved.upgrade.terms_digest!==body.expected_terms_digest)
          || (action==='approve' && (saved.upgrade.state!=='activated' || saved.upgrade.previous_account_id!==body.expected_previous_account_id || saved.upgrade.pending_account_id!==body.expected_pending_account_id))
          || (action==='cancel' && saved.upgrade.state!=='cancelled')
          || (action==='invite' && (saved.upgrade.state!=='invited' || saved.upgrade.acceptance_source!=='admin_attested_expert_approval' || !saved.upgrade.accepted_at))) throw new Error('The requested upgrade step was not confirmed.');
        if(action==='onboarding') { nextUrl=stripeUrl(result.url);if(!nextUrl) throw new Error('The Stripe setup link could not be verified. Reload status before trying again.'); }
        accept(saved);
        render();message(model.upgrade.state==='activated'?'Payment upgrade activated after final approval.':action==='cancel'?'Upgrade cancelled. Your previous payment account remains active.':action==='invite'?'Invitation saved with the expert’s recorded approval. Their current payment setup remains active.':'Status updated. Final approval is still required before switching accounts.');
        if(nextUrl && current()) options.navigate(nextUrl);
        return true;
      } catch(error) {
        if(current()){trusted=false;message((error.message || 'This upgrade step could not be verified.')+' Reload saved status before trying again.',true);}return false;
      } finally { if(current()){busy=false;lock();} }
    }
    if(admin) render();
    reload();
    return {reload:reload,dispose:function(){disposed=true;sequence++;host.hidden=true;host.replaceChildren();}};
  }
  function captureExpert() {
    if(!apiBase() || root._adminViewingExpertId || root.__OB_EXPERT_DELIVERY__ || root.obSupportSessionActive && root.obSupportSessionActive()) return null;
    var context=root.OB_CLIENT_CONTEXT, panel=document.getElementById('db-panel-payments');
    if(!context || !context.capture || !panel || !panel.classList.contains('active') || panel.classList.contains('show-pricing') || !/^\/dash\/[^/]+\/payments\/?$/.test(root.location.pathname)) return null;
    try { var owner=context.capture('expert-payment-upgrade'),principal=JSON.parse(owner.principal);return owner.role==='expert' && owner.token && Array.isArray(principal) && principal[1]==='expert' && principal[0] && context.isCurrent(owner,{exactCredential:true}) ? {context:owner,id:String(principal[0])} : null; }
    catch(_) { return null; }
  }
  function scrub() { if(expertMount) expertMount.dispose();expertMount=null;expertOwner=null; }
  function loadExpert(options) {
    var owner=captureExpert();if(owner)owner.origin=apiBase();if(!owner){scrub();return;}
    if(expertOwner && root.OB_CLIENT_CONTEXT.isCurrent(expertOwner.context,{exactCredential:true}) && expertMount && !(options && options.fresh===true)) return;
    scrub();expertOwner=owner;
    expertMount=mount({container:document.getElementById('ob-expert-payment-upgrade'),role:'expert',expertId:owner.id,
      isCurrent:function(){return expertOwner===owner && !!captureExpert() && root.OB_CLIENT_CONTEXT.isCurrent(owner.context,{exactCredential:true});},
      request:function(path,options,origin){options=options||{};if(origin!==owner.origin||apiBase()!==origin)return Promise.reject(new Error('Payment setup origin changed.'));return root.fetch(origin+'/api'+path,{method:options.method||'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer '+owner.context.token},body:options.body?JSON.stringify(options.body):undefined,signal:owner.context.signal}).then(function(response){return response.json().then(function(data){if(!response.ok)throw new Error(data.error || 'Payment upgrade request failed.');return data;});});},
      navigate:function(url){root.location.assign(url);}
    });
  }
  root.OB_PAYMENT_UPGRADE={loadExpert:loadExpert,mountAdmin:function(options){return mount(Object.assign({},options,{role:'admin'}));}};
  if(root.__OB_TEST_HOOKS__) root.__OB_TEST_HOOKS__.paymentUpgrade={mount:mount,statusValid:statusValid,termsValid:termsValid,stripeUrl:stripeUrl,dashboardUrl:dashboardUrl,apiBase:apiBase,expectedMode:expectedMode};
  if(root.OB_CLIENT_CONTEXT && root.OB_CLIENT_CONTEXT.register) root.OB_CLIENT_CONTEXT.register('expert-payment-upgrade',{teardown:scrub,changed:loadExpert,credentialRotated:function(){scrub();loadExpert();}});
  root.addEventListener('ownlybiz:dashboard-panel-changed',function(){if(!captureExpert())scrub();root.setTimeout(function(){loadExpert();},0);});
  root.addEventListener('pageshow',function(event){loadExpert({fresh:!!(event && event.persisted)});});
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',loadExpert,{once:true});else loadExpert();
})(window);
