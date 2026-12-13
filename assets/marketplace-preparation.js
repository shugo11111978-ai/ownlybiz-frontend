(function (root) {
  'use strict';
  var ownerMount = null, adminMounts = new Set();
  function escape(value) { return String(value == null ? '' : value).replace(/[&<>"']/g, function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];}); }
  var limitNames={reader_seats:'Reader places',human_concurrency:'Simultaneous human sessions',media_concurrency:'Simultaneous voice/video sessions',chat_concurrency:'Simultaneous chats across the business'};
  var workspaceTools = ['reader_accounts','reader_rates','reader_availability'];
  var keys = ['reviews','promotions','free_minutes','calendar_integrations','prepaid_credits','reader_earnings','commission_policies','manual_payouts','automatic_payouts','financial_exports','reader_accounts','chat','voice','video','bookings','written_readings','packages','groups','ai','reader_rates','reader_availability'];
  function valid(data, id) {
    return !!(data && data.version === 'marketplace-preparation.v5' && data.state && data.state.catalog_version === 5 && data.expert_id === id
      && Number.isSafeInteger(data.revision) && data.revision >= 0 && data.state && typeof data.state.enabled === 'boolean'
      && data.readiness && typeof data.readiness.ready === 'boolean' && data.catalog && data.features
      && data.readiness.readerWorkspace && typeof data.readiness.readerWorkspace.enabled === 'boolean'
      && data.readiness.readerWorkspace.code === (data.readiness.readerWorkspace.enabled ? 'ready' : 'ownlybiz_activation_required')
      && keys.every(function(key){return data.catalog[key] && typeof data.catalog[key].label === 'string' && typeof data.catalog[key].group === 'string'
        && data.state.admin_features && typeof data.state.admin_features[key] === 'boolean'
        && data.state.owner_features && typeof data.state.owner_features[key] === 'boolean'
        && data.features[key] && typeof data.features[key].ready === 'boolean' && data.features[key].effective === (data.features[key].selected && data.features[key].ready)
        && data.features[key].allowed === (data.state.enabled && data.state.admin_features[key])
        && data.features[key].selected === (data.state.enabled && data.state.admin_features[key] && data.state.owner_features[key]);}));
  }
  function mount(options) {
    var host = options.container, admin = options.role === 'admin', id = String(options.expertId || '');
    if (!host) return null;
    var endpoint = '/marketplace-access/' + (admin ? 'admin/experts/' + encodeURIComponent(id) : 'me');
    var disposed = false, model = null, busy = false, trusted = false, dirty = false, sequence = 0;
    function current() { return !disposed && host.isConnected && options.isCurrent(); }
    function node(name) { return host.querySelector('[data-mp="' + name + '"]'); }
    function status(text, error) { if (!current() || !node('status')) return; node('status').textContent = text; node('status').setAttribute('role', error ? 'alert' : 'status'); }
    function lock() {
      if (!current()) return;
      host.setAttribute('aria-busy', busy ? 'true' : 'false');
      host.querySelectorAll('input,button,textarea').forEach(function(element){element.disabled = busy || (!trusted && element.dataset.mp !== 'reload') || element.dataset.mpUnavailable==='true';});
      if (node('save')) node('save').disabled = busy || !trusted || !dirty || (!admin && (!model || !model.state.enabled));
    }
    function summary() {
      if (!current() || !node('summary')) return;
      var count = host.querySelectorAll('[data-mp-feature]:checked').length;
      node('summary').textContent = count + (count === 1 ? ' feature selected' : ' features selected');
    }
    function changed() {
      if (!model || !current()) return;
      dirty = (admin && (node('enabled').checked !== model.state.enabled || !!node('reason').value.trim()))
        || Array.from(host.querySelectorAll('[data-mp-feature]')).some(function(element){return element.checked !== (admin ? model.state.admin_features : model.state.owner_features)[element.dataset.mpFeature];});
      dirty=dirty||Array.from(host.querySelectorAll('[data-mp-limit]')).some(function(element){return Number(element.value)!==(admin?model.state.admin_limits:model.state.owner_limits)[element.dataset.mpLimit];});
      if(!admin)ownerStates();summary(); lock();
    }
    function render() {
      if(!admin)return renderOwner();
      if (!current()) return;
      var allowed = admin ? keys : keys.filter(function(key){return model.features[key].allowed;});
      var groups = [];
      allowed.forEach(function(key){if (!groups.includes(model.catalog[key].group)) groups.push(model.catalog[key].group);});
      host.hidden = false;
      host.innerHTML = '<section class="ob-mp-prep"><div class="ob-mp-prep-heading"><div><p class="ob-mp-prep-eyebrow">MARKETPLACE</p><h3>Your marketplace</h3></div><span class="ob-mp-prep-badge mp-chip">Availability by feature</span></div>'
        + '<p class="ob-mp-prep-intro">' + (admin ? 'Choose what this business can prepare for its future reader team. Only Ownlybiz administrators can grant this access.' : 'Shape the services your reader team will offer. Your saved choices stay within the access granted to your business.') + '</p>'
        + (!model.readiness.readerWorkspace.enabled ? '<div class="ob-mp-prep-note"><strong>Marketplace is off</strong><p>'+(admin?'Enable Marketplace below and save. This activates the owner dashboard and reader workspace access together; the owner separately chooses the live website.':'Ownlybiz must enable Marketplace for your business. Your saved setup and history remain available.')+'</p></div>' : '')
        + '<div class="ob-mp-prep-note"><strong>Choose what your team can use</strong><p>Each feature needs administrator permission, your selection and verified platform readiness. Existing work and earned statements remain available when new activity is disabled. Manage invitations and reader finances in the main Marketplace dashboard.</p></div>'
        + (admin ? '<label class="ob-mp-prep-enable"><input type="checkbox" data-mp="enabled"' + (model.state.enabled ? ' checked' : '') + '><span><strong>Enable Marketplace</strong><small>Adds Marketplace and My Practice to the owner dashboard. The owner controls what is published.</small></span></label>'
          : '<p class="ob-mp-prep-access">' + (model.state.enabled ? 'Preparation access is available for your business.' : 'Preparation access has not been granted yet. Contact the Ownlybiz team when you are ready to plan a reader marketplace.') + '</p>')
        + groups.map(function(group){return '<fieldset class="ob-mp-prep-group"><legend>' + escape(group) + '</legend><div class="ob-mp-prep-choices">'
          + allowed.filter(function(key){return model.catalog[key].group === group;}).map(function(key){var checked = admin ? model.state.admin_features[key] : model.state.owner_features[key];return '<label class="ob-mp-prep-choice"><input type="checkbox" data-mp-feature="' + key + '"' + (checked ? ' checked' : '') + '><span>' + escape(model.catalog[key].label) + '</span><small>'+ (!model.readiness.readerWorkspace.enabled && workspaceTools.includes(key) ? 'Ownlybiz activation required' : model.features[key].effective?'Available':model.features[key].ready?'Not selected or allowed':(key==='calendar_integrations'?'Unavailable — not implemented':'Awaiting readiness'))+'</small></label>';}).join('') + '</div></fieldset>';}).join('')
        + (!allowed.length && !admin && model.state.enabled ? '<div class="ob-mp-prep-empty">Your preparation access is ready. The Ownlybiz team has not added any service choices yet.</div>' : '')
        + (!admin && allowed.length && allowed.length < keys.length ? '<p class="ob-mp-prep-muted">Other marketplace features are not included in your preparation access.</p>' : '')
        + '<fieldset class="ob-mp-prep-group"><legend>Team limits</legend><p>These are selected ceilings, not a capacity guarantee. Your plan, rollout and verified media capacity may reduce the effective session limit. Reader places include invitations, active and suspended members.</p>'
        + Object.keys(limitNames).map(function(key){var maximum=admin?20:model.state.admin_limits[key],value=(admin?model.state.admin_limits:model.state.owner_limits)[key];return '<label>'+escape(limitNames[key])+'<input type="number" min="1" max="'+maximum+'" step="1" data-mp-limit="'+key+'" value="'+Math.min(value,maximum)+'"><small>Selected effective limit: '+model.effective_limits[key]+'; administrator allowance: '+model.state.admin_limits[key]+'</small></label>';}).join('')+'</fieldset>'
        + (admin || model.state.enabled ? '<p data-mp="summary" class="ob-mp-prep-summary"></p>' : '')
        + (admin ? '<label class="ob-mp-prep-reason">Reason for this change<textarea data-mp="reason" rows="2" maxlength="500" placeholder="For example, prepare the agreed reader services"></textarea></label>' : '')
        + '<div class="ob-mp-prep-actions">' + (admin || model.state.enabled ? '<button type="button" data-mp="save" class="ob-mp-prep-primary">Save Marketplace access</button>' : '')
        + '<button type="button" data-mp="reload" class="ob-mp-prep-secondary">Reload saved choices</button></div><p data-mp="status" class="ob-mp-prep-status mp-status-line" role="status" aria-live="polite"></p></section>';
      node('reload').addEventListener('click', reload);
      if (node('save')) node('save').addEventListener('click', save);
      host.querySelectorAll('input,textarea').forEach(function(element){element.addEventListener('input', changed);element.addEventListener('change', changed);});
      summary(); lock();
    }
    function ownerStates(){
      host.querySelectorAll('[data-mp-feature]').forEach(function(input){var key=input.dataset.mpFeature,feature=model.features[key],label=input.closest('label'),state=label.querySelector('[data-service-state]'),help=label.querySelector('[data-service-help]');var text=!feature.allowed?['Not in your Marketplace access','Ask and an admin can add it.']:!input.checked?['Not offered by your business','Turn it on whenever you like.']:!feature.ready?['Not available yet',"Ownlybiz hasn't switched this on for your environment. Nothing to do on your side."]:(['reader_accounts','reader_rates','reader_availability','reader_earnings','commission_policies','manual_payouts','automatic_payouts','financial_exports'].includes(key)?['Available to your business','Your business and readers can use this tool.']:['Available to clients','Readers who offer it can take it.']);state.textContent=text[0];help.textContent=text[1];state.className='mp-chip'+(feature.allowed&&input.checked&&feature.ready?' mp-chip--success':'');});
    }
    function renderOwner(){
      if(!current())return;var serviceOrder=['chat','voice','video','bookings','written_readings','packages','groups','ai','prepaid_credits','free_minutes','promotions','reviews'],visible=serviceOrder.concat(keys.filter(function(k){return k!=='calendar_integrations'&&!serviceOrder.includes(k);})),groups=['Live services','More ways to connect','Client offers','Business and reader tools'];function ownerGroup(k){return ['chat','voice','video'].includes(k)?groups[0]:['bookings','written_readings','packages','groups','ai'].includes(k)?groups[1]:['prepaid_credits','free_minutes','promotions','reviews'].includes(k)?groups[2]:groups[3];}host.hidden=false;
      host.innerHTML='<section class="ob-mp-prep mpo-service-settings"><h2>Services and Marketplace access</h2><p>Choose what your business offers. Each reader chooses which of those services they provide.</p>'+groups.map(function(group){return '<fieldset class="ob-mp-prep-group"><legend>'+escape(group)+'</legend>'+visible.filter(function(k){return ownerGroup(k)===group;}).map(function(k){return '<label class="mpo-service-choice"><input type="checkbox" role="switch" data-mp-feature="'+k+'" data-mp-unavailable="'+(!model.features[k].allowed)+'"'+(model.state.owner_features[k]?' checked':'')+'><span><strong>'+escape(model.catalog[k].label)+'</strong><span data-service-state class="mp-chip"></span><small data-service-help></small></span></label>';}).join('')+'</fieldset>';}).join('')+'<fieldset class="ob-mp-prep-group"><legend>Team limits</legend><p>Reader places include invitations and paused memberships. Session limits apply to new work and do not promise a tested media capacity.</p>'+Object.keys(limitNames).map(function(k){return '<label>'+escape(limitNames[k])+'<input type="number" min="1" max="'+model.state.admin_limits[k]+'" step="1" data-mp-limit="'+k+'" value="'+model.state.owner_limits[k]+'"><small>Current limit: '+model.effective_limits[k]+' · Up to '+model.state.admin_limits[k]+' in your access</small></label>';}).join('')+'</fieldset><p data-mp="summary"></p><div class="ob-mp-prep-actions"><button type="button" data-mp="save" class="ob-mp-prep-primary">Save service choices</button><button type="button" data-mp="reload" class="ob-mp-prep-secondary">Reload saved choices</button></div><p data-mp="status" role="status" aria-live="polite"></p></section>';
      node('reload').addEventListener('click',reload);node('save').addEventListener('click',save);host.querySelectorAll('input').forEach(function(n){n.addEventListener('input',changed);n.addEventListener('change',changed);});ownerStates();summary();lock();
    }
    async function reload(confirmed) {
      if (!current() || busy) return;
      if(dirty && confirmed!==true){
        if(options.confirmReload){options.confirmReload(function(){reload(true);});return;}
        if(!root.confirm('Discard your unsaved marketplace choices and reload?'))return;
      }
      var request = ++sequence;
      busy = true; trusted = false;
      if (!model) {
        host.hidden = false;
        host.innerHTML = '<section class="ob-mp-prep"><h3>Your marketplace</h3><p data-mp="status" role="status" aria-live="polite">Loading your saved choices…</p><button type="button" data-mp="reload" class="ob-mp-prep-secondary">Try again</button></section>';
        node('reload').addEventListener('click', reload);
      }
      lock(); status('Loading your saved choices…');
      try {
        var data = await options.request(endpoint);
        if (!current() || request !== sequence) return;
        if (!valid(data, id)) throw new Error('Your saved choices could not be verified. Please reload.');
        model = data; trusted = true; dirty = false; render(); status('Saved choices loaded. Review each feature’s availability below.');
      } catch (_) { if (current() && request === sequence) status('We could not load your marketplace choices. Please try again.', true); }
      finally { if (current() && request === sequence) { busy = false; lock(); } }
    }
    async function save() {
      if (!current() || busy || !trusted || !model || !dirty) return;
      var invalid=Array.from(host.querySelectorAll('[data-mp-limit]')).find(function(input){return !input.checkValidity();});
      if(invalid){invalid.reportValidity();status('Enter a whole number from 1 to '+invalid.max+' for '+limitNames[invalid.dataset.mpLimit]+'.',true);return;}
      var reason = admin ? node('reason').value.trim() : 'Owner updated marketplace preparation choices';
      if (reason.length < 3) { status('Add a short reason for this change.', true); node('reason').focus(); return; }
      var body = { expected_revision: model.revision, operation_id: root.crypto.randomUUID(), reason: reason };
      var selected = Object.assign({}, admin ? model.state.admin_features : model.state.owner_features);
      host.querySelectorAll('[data-mp-feature]').forEach(function(element){selected[element.dataset.mpFeature] = element.checked;});
      if (admin) { body.enabled = node('enabled').checked; body.admin_features = selected; } else body.owner_features = selected;
      var limits={};host.querySelectorAll('[data-mp-limit]').forEach(function(element){limits[element.dataset.mpLimit]=Number(element.value);});
      if(admin)body.admin_limits=limits;else body.owner_limits=limits;
      var request = ++sequence; busy = true; lock(); status('Saving your service choices…');
      try {
        var data = await options.request(endpoint, { method: 'PUT', body: body });
        if (!current() || request !== sequence) return;
        if (!valid(data, id) || data.revision !== model.revision + 1 || data.operation_revision !== data.revision || data.replayed !== false) throw new Error('Save not confirmed');
        model = data; dirty = false; render(); status('Service choices saved. Each service shows what clients can use.');
        node('status').tabIndex = -1; node('status').focus();
      } catch (error) {
        if (current() && request === sequence) { trusted = false; status(error.code === 'marketplace_revision_conflict' ? 'These choices were updated elsewhere. Reload the latest saved choices before editing again.' : 'The save could not be confirmed. Reload saved choices before making another change.', true); }
      } finally { if (current() && request === sequence) { busy = false; lock(); } }
    }
    reload();
    return { isDirty:function(){return current() && dirty;}, navigationManaged:options.navigationManaged===true, isCurrent:current, dispose: function(){disposed = true; sequence++; host.replaceChildren(); host.hidden = true;} };
  }
  function scrubOwner() { if (ownerMount) ownerMount.dispose(); ownerMount = null; }
  function scrubAll() { scrubOwner(); adminMounts.forEach(function(item){item.dispose();}); adminMounts.clear(); }
  function activeDirty() { return !!(ownerMount && !ownerMount.navigationManaged && ownerMount.isDirty()) || Array.from(adminMounts).some(function(item){return item.isDirty();}); }
  function confirmNavigation(onCommit) {
    if (!activeDirty()) return true;
    if (!root.confirm('Leave without saving your marketplace choices?')) return false;
    if(typeof onCommit==='function')onCommit(scrubAll);else scrubAll(); return true;
  }
  function loadOwner(targetHost, expectedExpertId, navigationManaged, confirmReload) {
    if (ownerMount && ownerMount.isCurrent()) return;
    scrubOwner();
    var context = root.OB_CLIENT_CONTEXT, host = targetHost || document.getElementById('ob-marketplace-preparation-owner');
    if (!context || !host || root._adminViewingExpertId || root.__OB_EXPERT_DELIVERY__ || root.obSupportSessionActive && root.obSupportSessionActive()) return;
    var captured, principal;
    try { captured = context.capture('marketplace-preparation'); principal = JSON.parse(captured.principal); } catch (_) { return; }
    if (captured.role !== 'expert' || !captured.token || !Array.isArray(principal) || principal[1] !== 'expert' || !principal[0] || !context.isCurrent(captured, {exactCredential:true})) return;
    if(expectedExpertId && String(principal[0])!==expectedExpertId)return;
    var base;
    try { base = new URL(root.OWNLYBIZ_API_URL || root._OB_BACKEND); if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash || base.pathname !== '/') return; } catch (_) { return; }
    ownerMount = mount({container:host, expertId:String(principal[0]), role:'owner',navigationManaged:navigationManaged===true,confirmReload:confirmReload,
      isCurrent:function(){return context.isCurrent(captured, {exactCredential:true});},
      request:function(path, options){options = options || {}; return root.fetch(base.origin + '/api' + path, {method:options.method || 'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer ' + captured.token},body:options.body ? JSON.stringify(options.body) : undefined,signal:captured.signal}).then(function(response){return response.json().then(function(data){if (!response.ok) throw Object.assign(new Error('Marketplace request failed'), {status:response.status,code:data.code}); return data;});});}
    });
    return ownerMount;
  }
  root.OB_MARKETPLACE_PREPARATION = { valid:valid, mountAdmin:function(options){adminMounts.forEach(function(item){if (!item.isCurrent()){item.dispose();adminMounts.delete(item);}});var item=mount(Object.assign({}, options, {role:'admin'}));if(item)adminMounts.add(item);return item;}, loadOwner:function(){return loadOwner();}, mountOwnerAt:function(host,id,options){scrubOwner();return loadOwner(host,id,options&&options.navigationManaged===true,options&&options.confirmReload);}, confirmNavigation:confirmNavigation };
  if (root.__OB_TEST_HOOKS__) root.__OB_TEST_HOOKS__.marketplacePreparation = {mount:mount, valid:valid};
  if (root.OB_CLIENT_CONTEXT && root.OB_CLIENT_CONTEXT.register) root.OB_CLIENT_CONTEXT.register('marketplace-preparation', {teardown:scrubAll, changed:scrubAll, credentialRotated:scrubAll});
  root.addEventListener('beforeunload',function(event){if(activeDirty()){event.preventDefault();event.returnValue='';}});
  root.addEventListener('ownlybiz:before-dashboard-panel-change',function(event){if(event.detail && event.detail.to !== 'settings' && !confirmNavigation(event.detail.onCommit))event.preventDefault();});
})(window);
