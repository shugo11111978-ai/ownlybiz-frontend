(function () {
  'use strict';
  function esc(value) { return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) { return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function decimal(value, max, label) {
    var raw = String(value).trim();
    if (!/^\d+(?:\.\d{1,2})?$/.test(raw)) throw new Error(label + ': enter a non-negative number with at most two decimal places.');
    var parts = raw.split('.'), n = Number(parts[0]) * 100 + Number((parts[1] || '').padEnd(2, '0'));
    if (!Number.isSafeInteger(n) || n > max) throw new Error(label + ' exceeds the supported limit.');
    return n;
  }
  function runtimeMode() {
    return window.OWNLYBIZ_IS_STAGING === true ? 'test' : window.OWNLYBIZ_IS_STAGING === false ? 'live' : null;
  }
  function matchingCatalog(data) { return !!(runtimeMode() && data && data.catalog && data.catalog.mode === runtimeMode() && data.publish_mode === runtimeMode()); }
  function internationalEnabled(data) {
    return matchingCatalog(data)
      && data.features && data.features.international_fee_controls === true;
  }
  function planModelEnabled(data) {
    return matchingCatalog(data)
      && data.features && data.features.plan_model_controls === true;
  }
  function directFeeEnabled(data) {
    return matchingCatalog(data)&&data.features&&data.features.international_direct_fee_controls===true;
  }
  function usDirectFeeEnabled(data) {
    return matchingCatalog(data)&&data.features&&data.features.us_direct_fee_controls===true;
  }
  function directDefaultsText(data) {
    var fee=data&&data.direct_fee_defaults;
    return fee&&fee.currency==='usd'&&fee.processing_included===false&&Number.isSafeInteger(fee.basis_points)&&fee.basis_points>=0&&fee.basis_points<=10000&&Number.isSafeInteger(fee.fixed_cents)&&fee.fixed_cents>=0&&fee.fixed_cents<=100000
      ?'Suggested initial setting: '+(fee.basis_points/100).toFixed(2)+'%'+(fee.fixed_cents>0?' + $'+(fee.fixed_cents/100).toFixed(2)+' USD':'')+'. These reference values are not published fees. ':'';
  }
  function directFeeValid(policy,country) {
    return policy===null||!!(policy&&Object.keys(policy).length===7&&Number.isSafeInteger(policy.catalog_revision)&&policy.catalog_revision>=1
      &&policy.version===(country==='US'?'ownly-us-direct-fees-v1-r':'ownly-international-direct-fees-v1-r')+policy.catalog_revision&&policy.currency==='usd'
      &&policy.processing_included===false&&policy.rounding==='nearest_cent_half_up'
      &&Number.isSafeInteger(policy.basis_points)&&policy.basis_points>=0&&policy.basis_points<=10000
      &&Number.isSafeInteger(policy.fixed_cents)&&policy.fixed_cents>=0&&policy.fixed_cents<=100000);
  }
  function registryValid(data) {
    var r=data.plan_model_registry;
    if(!r||['plan-model-v1','plan-model-v2','plan-model-v3'].indexOf(r.version)===-1||!r.features||!r.quantities||!r.trial||r.trial.min_calendar_months!==0||r.trial.max_calendar_months!==12)return false;
    return Object.keys(r.features).length>0&&Object.keys(r.features).every(function(id){return /^[a-z][a-z0-9_]*$/.test(id)&&typeof r.features[id].label==='string';})
      &&Object.keys(r.quantities).every(function(id){var q=r.quantities[id];return /^[a-z][a-z0-9_]*$/.test(id)&&typeof q.label==='string'&&q.min===0&&Number.isSafeInteger(q.max)&&q.max>=0&&typeof q.supports_unlimited==='boolean';})
      &&(r.version==='plan-model-v2'||data.catalog.plans.launch?['launch','starter','pro','scale']:['starter','pro','scale']).every(function(id){var p=data.catalog.plans[id];return p&&p.features&&p.quantities&&Object.keys(r.features).every(function(key){return typeof p.features[key]==='boolean';})&&Object.keys(r.quantities).every(function(key){var n=p.quantities[key],q=r.quantities[key];return n==='unlimited'?q.supports_unlimited:Number.isSafeInteger(n)&&n>=0&&n<=q.max;});})
      &&data.catalog.software_trial&&Number.isSafeInteger(data.catalog.software_trial.calendar_months)&&data.catalog.software_trial.calendar_months>=0&&data.catalog.software_trial.calendar_months<=12;
  }
  function launchValid(plan){return !plan||!!(window.OB_SUBSCRIPTION_OFFER&&plan.billing_model==='no_subscription'&&plan.monthly_cents===0&&plan.annual_cents===0&&typeof plan.enabled==='boolean'&&window.OB_SUBSCRIPTION_OFFER.launchPolicyValid(plan.fee_policy)&&window.OB_SUBSCRIPTION_OFFER.commerceLimitsValid(plan.commerce_limits));}
  function internationalValid(policy) {
    return !!(policy && Number.isSafeInteger(policy.catalog_revision) && policy.catalog_revision >= 0
      && policy.version === 'ownly-international-fees-v1-r' + policy.catalog_revision
      && policy.currency === 'usd' && policy.processing_country === 'US'
      && ['international_card_basis_points','payment_conversion_basis_points'].every(function (key) {
        return Number.isSafeInteger(policy[key]) && policy[key] >= 0 && policy[key] <= 10000;
      }));
  }
  function percentPath(path) { return path === 'payment_fee.basis_points' || path === 'us_direct_payment_fee.basis_points' || path === 'international_direct_payment_fee.basis_points' || path.indexOf('international_payment_fee.') === 0; }
  function examples(catalog, proposed) {
    function fee(c, foreign, conversion) {
      var base = Math.min(10000, c.payment_fee.basis_points + c.payment_fee.fixed_cents);
      return base + (foreign ? c.international_payment_fee.international_card_basis_points : 0)
        + (conversion ? c.international_payment_fee.payment_conversion_basis_points : 0);
    }
    function result(c, foreign, conversion) {
      var total = fee(c, foreign, conversion);
      return '$' + (total / 100).toFixed(2) + ' total fee; ' + (total <= 10000 ? '$' + ((10000 - total) / 100).toFixed(2) + ' before excluded costs' : 'exceeds the $100 payment');
    }
    return '<div class="ob-commercial-examples"><h4>$100 USD examples</h4><p>US processing only. The base fixed fee is included once. Connect, bank-payout and cross-border payout costs are excluded; these are not final bank payouts.</p><div class="ob-commercial-plans">'
      + [['US card',false,false],['International card',true,false],['International card + payment FX',true,true]].map(function (row) {
        return '<div><strong>' + row[0] + '</strong><p>Current: ' + result(catalog,row[1],row[2]) + '</p>'
          + (proposed ? '<p>Proposed: ' + result(proposed,row[1],row[2]) + '</p>' : '') + '</div>';
      }).join('') + '</div></div>';
  }
  function warnings(catalog) {
    var p = catalog.international_payment_fee, messages = [];
    if (catalog.payment_fee.basis_points + p.international_card_basis_points + p.payment_conversion_basis_points >= 10000
      || Math.min(10000,catalog.payment_fee.basis_points + catalog.payment_fee.fixed_cents) + p.international_card_basis_points + p.payment_conversion_basis_points >= 10000) {
      messages.push('For an international card with payment FX, these rates reach or exceed 100% of the $100 example. Quotes whose fees exceed the payment are rejected. Review all components before publishing.');
    }
    if (p.international_card_basis_points < 150 || p.payment_conversion_basis_points < 100) {
      messages.push('At least one adjustment is below the illustrative reference of 1.50% international card / 1.00% payment FX. Provider costs are not reduced by lowering these values and may not be covered. These references are not a guaranteed provider quote.');
    }
    return messages.map(function (message) { return '<p class="ob-commercial-warning">' + message + '</p>'; }).join('');
  }
  function mount(options) {
    var container = options.container, model, preview, operation, busy = false, uncertain = false;
    function current() { return container.isConnected && options.isCurrent(); }
    function node(key) { return container.querySelector('[data-catalog="' + key + '"]'); }
    function status(message, error) { if (current()) { node('status').textContent = message; node('status').setAttribute('role', error ? 'alert' : 'status'); } }
    function locked(value) {
      busy = value;
      container.querySelectorAll('input,select,button').forEach(function (el) { el.disabled = value || uncertain || el.getAttribute('data-catalog-fixed')==='1'; });
      node('publish').disabled = value || !preview;
    }
    function invalidate() {
      if (busy || uncertain || !current()) return;
      preview = null; operation = null; node('publish').disabled = true; node('review').textContent = '';
    }
    function field(path, label, value) {
      return '<label>' + esc(label) + '<input type="text" inputmode="decimal" autocomplete="off" data-catalog-field="' + path + '" value="' + (value==null?'':(value / 100).toFixed(2)) + '"></label>';
    }
    function modelFields(id) {
      if(!planModelEnabled(model))return '';
      var plan=model.catalog.plans[id],r=model.plan_model_registry;
      return '<details class="ob-commercial-plan-model"><summary>Features and usage limits</summary><div class="ob-commercial-feature-list">'+Object.keys(r.features).map(function(key){
        return '<label class="ob-commercial-feature"><input type="checkbox" data-model-field="plans.'+id+'.features.'+key+'"'+(id==='launch'&&['website','bookings','chat','voice','video','prepaid_credit','custom_domain','promotions','creation_ai','ai_credit_topups','reply_assistant','support_ai_replies'].indexOf(key)===-1?' data-catalog-fixed="1" disabled':'')+(plan.features[key]?' checked':'')+'><span>'+esc(r.features[key].label)+'</span></label>';
      }).join('')+'</div><p>Enabling a feature grants plan eligibility, not operational readiness. Account verification, service configuration and required consent still apply.</p>'+Object.keys(r.quantities).map(function(key){var q=r.quantities[key];
        return '<label>'+esc(q.label)+'<input type="text" inputmode="'+(q.supports_unlimited?'text':'numeric')+'" autocomplete="off" data-model-field="plans.'+id+'.quantities.'+key+'"'+(id==='launch'&&['creation_ai_credits','free_intro_minutes','group_capacity','group_participant_minutes'].indexOf(key)!==-1?' data-catalog-fixed="1" disabled':'')+' value="'+esc(plan.quantities[key])+'"><small>0–'+q.max+(q.supports_unlimited?' or unlimited':'')+'.'+(q.enable_feature?' Requires '+esc(r.features[q.enable_feature]?r.features[q.enable_feature].label:q.enable_feature)+'.':'')+'</small></label>';
      }).join('')+'</details>';
    }
    function sharedCoreTools() {
      if(!planModelEnabled(model))return '';
      var items=model.plan_model_registry.shared_core_tools;
      if(!Array.isArray(items)||!items.length||!items.every(function(item){return item&&typeof item.id==='string'&&typeof item.label==='string'&&typeof item.description==='string';}))return '';
      return '<details class="ob-commercial-plan-model"><summary>Shared account tools — not plan switches</summary><p>These tools are shared account capabilities, not editable plan entitlements. Access to your own records and existing client obligations remains subject to account security and service availability.</p><ul>'+items.map(function(item){return '<li><strong>'+esc(item.label)+'</strong>: '+esc(item.description)+'</li>';}).join('')+'</ul></details>';
    }
    function accept(data) {
      var c = data && data.catalog;
      if (!matchingCatalog(data) || !c || ['test','live'].indexOf(c.mode)<0 || data.publish_mode!==c.mode || typeof data.admission_enabled!=='boolean' || c.currency !== 'usd' || !Number.isSafeInteger(c.revision) || !c.plans || !c.payment_fee || !data.limits) throw new Error('Pricing response is incomplete. Reload before editing.');
      if (internationalEnabled(data) && (!internationalValid(c.international_payment_fee) || data.limits.international_basis_points_max !== 10000)) throw new Error('International preview pricing is incomplete. Reload before editing.');
      if (planModelEnabled(data) && !registryValid(data)) throw new Error('Plan features or limits could not be verified. Reload before editing.');
      if(directFeeEnabled(data)&&!directFeeValid(c.international_direct_payment_fee))throw new Error('International service-fee terms could not be verified. Reload before editing.');
      if(usDirectFeeEnabled(data)&&!directFeeValid(c.us_direct_payment_fee,'US'))throw new Error('US service-fee terms could not be verified. Reload before editing.');
      if(!launchValid(c.plans.launch))throw new Error('Launch terms could not be verified. Reload before editing.');
      return data;
    }
    function launchFields(){
      var plan=model.catalog.plans.launch;if(!plan)return '';
      return '<fieldset data-catalog="launch"><legend>Launch — Pay as you earn</legend><p>No monthly subscription. Stripe processing is paid by the expert separately. Each UTC calendar-month revenue portion uses its own band.</p><label><input type="checkbox" data-launch-field="enabled"'+(plan.enabled?' checked':'')+'> Available for new enrollment</label><div class="ob-commercial-plans">'+plan.fee_policy.bands.map(function(band,index){return '<div><strong>Band '+(index+1)+'</strong><label>Ownlybiz fee (%)<input type="text" inputmode="decimal" data-launch-band="'+index+'" data-launch-key="basis_points" value="'+(band.basis_points/100).toFixed(2)+'"></label>'+(band.up_to_cents===null?'<p>Remaining volume above the previous threshold</p>':'<label>Cumulative monthly threshold (USD)<input type="text" inputmode="decimal" data-launch-band="'+index+'" data-launch-key="up_to_cents" value="'+(band.up_to_cents/100).toFixed(2)+'"></label>')+'</div>';}).join('')+'</div><label>Maximum discount (%)<input type="text" inputmode="decimal" data-launch-field="max_discount_bps" value="'+(plan.commerce_limits.max_discount_bps/100).toFixed(2)+'"></label><label>Minimum final rate after discounts (USD/minute, before fees)<input type="text" inputmode="decimal" data-launch-field="min_effective_per_minute_cents" value="'+(plan.commerce_limits.min_effective_per_minute_cents/100).toFixed(2)+'"></label><label><input type="checkbox" data-launch-field="promotions_enabled"'+(plan.commerce_limits.promotions_enabled?' checked':'')+'> Promotions available</label>'+modelFields('launch')+'<p>Paid-only sessions, no recordings, no free introductory minutes and zero included AI credits are fixed Launch terms. Eligible AI tools use purchased credits. Publishing affects new accepted Launch contracts; existing paid and Launch contracts keep their terms.</p></fieldset>';
    }
    function render() {
      var c = model.catalog;
      container.innerHTML = '<div class="admin-card ob-commercial-card"><h3>Plans and payment fees</h3>'
        + '<p>' + (c.mode==='live'?'Live':'Test') + ' · USD · revision ' + c.revision + '. Edit only the amounts you want to change. Preview shows exactly what will apply.</p>'
        + '<p>Admin enrollment is ' + (model.admission_enabled?'enabled':'disabled') + '. Public signup has a separate control. Publishing prices does not enroll or charge an expert.</p>'
        + '<div class="ob-commercial-plans">' + ['starter','pro','scale'].map(function (id) { return '<fieldset><legend>' + esc(id[0].toUpperCase() + id.slice(1)) + '</legend>' + field('plans.' + id + '.monthly_cents', 'Monthly subscription ($)', c.plans[id].monthly_cents) + field('plans.' + id + '.annual_cents', 'Annual subscription ($ per year)', c.plans[id].annual_cents) + modelFields(id) + '</fieldset>'; }).join('') + '</div>'
        + launchFields()
        + sharedCoreTools()
        + (planModelEnabled(model)?'<fieldset><legend>Initial software trial · new subscriptions</legend><label>Calendar months<input type="number" min="0" max="12" step="1" data-model-field="software_trial.calendar_months" value="'+c.software_trial.calendar_months+'"></label><p>0 means no trial: checkout begins a paid subscription. A payment method remains required and trials cannot be repeated. Included trial AI credits and group-usage safety caps remain separately controlled; increasing a paid allowance does not bypass those safeguards.</p></fieldset>':'')
        + (usDirectFeeEnabled(model)?'<fieldset data-catalog="us-direct"><legend>US experts · Ownlybiz service fee only</legend><p>Stripe charges the expert its actual processing, currency-conversion and other applicable provider costs separately. This fee is not an all-in processing rate or a guaranteed final payout.</p><div class="ob-commercial-plans">'
          + field('us_direct_payment_fee.basis_points','US Ownlybiz percentage (%)',c.us_direct_payment_fee&&c.us_direct_payment_fee.basis_points)
          + field('us_direct_payment_fee.fixed_cents','US Ownlybiz fixed amount (USD per successful payment)',c.us_direct_payment_fee&&c.us_direct_payment_fee.fixed_cents)
          + '</div><p>'+(c.us_direct_payment_fee?'Published terms: '+esc(c.us_direct_payment_fee.version)+'.':'Not configured. '+esc(directDefaultsText(model))+'Enter both amounts, including an explicit zero if intended. No default is published automatically.')+' New direct payments use these US terms; accepted payments retain their saved fee and routing. Country admission and verified account readiness remain separate.</p></fieldset>':'')
        + '<fieldset><legend>Legacy US combined payment fee · same across these plans</legend><div class="ob-commercial-plans">'
        + field('payment_fee.basis_points', 'Percentage (%)', c.payment_fee.basis_points) + field('payment_fee.fixed_cents', 'Fixed amount ($ per successful payment)', c.payment_fee.fixed_cents) + '</div>'
        + '<p>Applies only where the legacy inclusive payment model remains in use for supported standard US domestic-card payments. Includes ordinary processing and Ownlybiz payment services. This does not set the US direct service fee or change Stripe’s charges to Ownlybiz. Either component can be zero; provider costs still apply.</p></fieldset>'
        + (directFeeEnabled(model)?'<fieldset data-catalog="international-direct"><legend>International experts · Ownlybiz service fee only</legend><p>Configured separately from the US direct service fee and legacy combined fee. Stripe charges the expert its actual applicable processing, currency-conversion and other provider costs under the connected account’s terms. These amounts are not an all-in fee or a guaranteed final payout.</p><div class="ob-commercial-plans">'
          + field('international_direct_payment_fee.basis_points','Ownlybiz percentage (%)',c.international_direct_payment_fee&&c.international_direct_payment_fee.basis_points)
          + field('international_direct_payment_fee.fixed_cents','Ownlybiz fixed amount (USD per successful payment)',c.international_direct_payment_fee&&c.international_direct_payment_fee.fixed_cents)
          + '</div><p>'+(c.international_direct_payment_fee?'Published terms: '+esc(c.international_direct_payment_fee.version)+'.':'Not configured. Leave both fields empty to keep it unconfigured, or explicitly enter both amounts, including zero if intended.')+' Country admission and verified payment routing are separate controls. Publishing this fee alone does not enable countries, migrate existing experts, or collect a payment. Existing accepted payments keep their saved fee terms.</p></fieldset>':'')
        + (internationalEnabled(model) ? '<fieldset data-catalog="international"><legend>International adjustments · estimates only</legend><p>These extra percentages apply to the same US-processing, USD base above. The base fixed charge is applied only once. They do not enable countries, overseas expert accounts or international charging.</p><div class="ob-commercial-plans">'
          + field('international_payment_fee.international_card_basis_points','International-card adjustment (%)',c.international_payment_fee.international_card_basis_points)
          + field('international_payment_fee.payment_conversion_basis_points','Payment currency-conversion adjustment (%)',c.international_payment_fee.payment_conversion_basis_points)
          + '</div><p>Applies only when a card was issued outside the US or payment currency conversion is explicitly assumed. Publishing changes estimates, not actual payment collection. Version: ' + esc(c.international_payment_fee.version) + '.</p><p>To save: enter a reason, choose Preview changes, review the totals, then Publish reviewed pricing. The saved version applies immediately to new estimates; it does not activate international charging.</p>' + examples(c) + warnings(c) + '</fieldset>' : '')
        + '<p>Publishing updates new offers, marketing, guides and signup disclosures. Existing subscribers retain accepted features, limits and trial terms, as well as their Stripe price. Expert-specific overrides and purchased sessions remain protected. Already accepted payments keep their saved fee. Operational safeguards are not changed.</p>'
        + '<label>Reason for change<input data-catalog="reason" maxlength="500" placeholder="For example: revised annual pricing"></label>'
        + '<div class="ob-commercial-actions"><button type="button" class="admin-action-btn" data-catalog="preview">Preview changes</button><button type="button" class="admin-action-btn" data-catalog="publish" disabled>Publish reviewed pricing</button><button type="button" class="admin-action-btn" data-catalog="reload">Reload saved pricing</button></div>'
        + '<p data-catalog="status" role="status" aria-live="polite"></p><div data-catalog="review"></div>'
        + '<details><summary>Pricing history</summary><button type="button" class="admin-action-btn" data-catalog="history">Load history</button><div data-catalog="history-list"></div></details></div>';
      container.querySelectorAll('input').forEach(function (el) { el.addEventListener('input', invalidate); });
      node('preview').onclick = review; node('publish').onclick = publish; node('reload').onclick = load; node('history').onclick = history;
    }
    function draft() {
      var changes = {}, c = model.catalog, limits = model.limits;
      container.querySelectorAll('[data-catalog-field]').forEach(function (el) {
        var path = el.getAttribute('data-catalog-field').split('.');
        if(['us_direct_payment_fee','international_direct_payment_fee'].includes(path[0])&&!c[path[0]]&&!el.value.trim())return;
        var max = path[0] === 'plans' ? limits.subscription_max_cents : path[0] === 'international_payment_fee' ? limits.international_basis_points_max : path[1] === 'basis_points' ? limits.basis_points_max : limits.fixed_cents_max;
        var value = decimal(el.value, max, el.parentNode.firstChild.textContent);
        if (path[0] === 'plans' && value < limits.subscription_min_cents) throw new Error('Subscription prices must be at least $' + (limits.subscription_min_cents / 100).toFixed(2) + '. Use an expert’s complimentary access setting to waive billing.');
        var old = path.length === 3 ? c[path[0]][path[1]][path[2]] : c[path[0]]&&c[path[0]][path[1]];
        if (old === value) return;
        if (!changes[path[0]]) changes[path[0]] = {};
        if (path.length === 3) { if (!changes.plans[path[1]]) changes.plans[path[1]] = {}; changes.plans[path[1]][path[2]] = value; }
        else changes[path[0]][path[1]] = value;
      });
      if(changes.international_direct_payment_fee&&!c.international_direct_payment_fee
        &&(!Object.prototype.hasOwnProperty.call(changes.international_direct_payment_fee,'basis_points')||!Object.prototype.hasOwnProperty.call(changes.international_direct_payment_fee,'fixed_cents')))throw new Error('Enter both the international Ownlybiz percentage and fixed amount before its first publication. Zero must be entered explicitly.');
      if(changes.us_direct_payment_fee&&!c.us_direct_payment_fee
        &&(!Object.prototype.hasOwnProperty.call(changes.us_direct_payment_fee,'basis_points')||!Object.prototype.hasOwnProperty.call(changes.us_direct_payment_fee,'fixed_cents')))throw new Error('Enter both the US Ownlybiz percentage and fixed amount before its first publication. Zero must be entered explicitly.');
      container.querySelectorAll('[data-model-field]').forEach(function(el){
        if(el.getAttribute('data-catalog-fixed')==='1')return;
        if(!planModelEnabled(model))throw new Error('Plan-model editing is not available in this environment.');
        var path=el.getAttribute('data-model-field').split('.'),value,old;
        if(path[0]==='software_trial'){
          if(!/^\d+$/.test(el.value.trim()))throw new Error('Trial duration must be a whole number from 0 to 12.');
          value=Number(el.value);if(value<0||value>12)throw new Error('Trial duration must be from 0 to 12 calendar months.');
          old=c.software_trial.calendar_months;if(value!==old)changes.software_trial={calendar_months:value};return;
        }
        var plan=c.plans[path[1]],key=path[3];old=plan[path[2]][key];
        if(path[2]==='features')value=el.checked;
        else{var rule=model.plan_model_registry.quantities[key],raw=el.value.trim();
          if(raw==='unlimited'&&rule.supports_unlimited)value=raw;
          else{if(!/^\d+$/.test(raw))throw new Error(rule.label+': enter a whole number'+(rule.supports_unlimited?' or unlimited':'')+'.');value=Number(raw);if(!Number.isSafeInteger(value)||value<0||value>rule.max)throw new Error(rule.label+': maximum '+rule.max+'.');}
        }
        if(value===old)return;
        if(!changes.plans)changes.plans={};if(!changes.plans[path[1]])changes.plans[path[1]]={};if(!changes.plans[path[1]][path[2]])changes.plans[path[1]][path[2]]={};changes.plans[path[1]][path[2]][key]=value;
      });
      if(c.plans.launch){
        var launchChanges={},oldLaunch=c.plans.launch;
        container.querySelectorAll('[data-launch-field]').forEach(function(el){var key=el.getAttribute('data-launch-field'),value=el.type==='checkbox'?el.checked:decimal(el.value,key==='max_discount_bps'?5000:100000000,el.parentNode.firstChild.textContent),old=key==='enabled'?oldLaunch.enabled:oldLaunch.commerce_limits[key];if(key==='min_effective_per_minute_cents'&&value<100)throw new Error('Launch final rates must be at least $1/minute.');if(value===old)return;if(key==='enabled')launchChanges.enabled=value;else{if(!launchChanges.commerce_limits)launchChanges.commerce_limits={};launchChanges.commerce_limits[key]=value;}});
        var bands=oldLaunch.fee_policy.bands.map(function(band){return Object.assign({},band);});
        container.querySelectorAll('[data-launch-band]').forEach(function(el){var key=el.getAttribute('data-launch-key'),index=Number(el.getAttribute('data-launch-band'));bands[index][key]=decimal(el.value,key==='basis_points'?9999:10000000000,el.parentNode.firstChild.textContent);});
        if(bands[0].up_to_cents<=0||bands[1].up_to_cents<=bands[0].up_to_cents)throw new Error('Launch thresholds must increase and start above zero.');
        if(bands[1].basis_points>bands[0].basis_points||bands[2].basis_points>bands[1].basis_points)throw new Error('Launch percentages must stay the same or decrease in later bands.');
        if(JSON.stringify(bands)!==JSON.stringify(oldLaunch.fee_policy.bands))launchChanges.fee_policy={bands:bands};
        if(Object.keys(launchChanges).length){if(!changes.plans)changes.plans={};changes.plans.launch=Object.assign(changes.plans.launch||{},launchChanges);}
      }
      return {expected_revision:c.revision, changes:changes};
    }
    function pathLabel(path) {
      if (path === 'payment_fee.basis_points') return 'Payment percentage';
      if (path === 'payment_fee.fixed_cents') return 'Fixed payment amount';
      if(path==='us_direct_payment_fee.basis_points')return 'US Ownlybiz percentage (Stripe fees separate)';
      if(path==='us_direct_payment_fee.fixed_cents')return 'US Ownlybiz fixed amount (USD; Stripe fees separate)';
      if(path==='international_direct_payment_fee.basis_points')return 'International Ownlybiz percentage (Stripe fees separate)';
      if(path==='international_direct_payment_fee.fixed_cents')return 'International Ownlybiz fixed amount (USD; Stripe fees separate)';
      if (path === 'international_payment_fee.international_card_basis_points') return 'International-card adjustment';
      if (path === 'international_payment_fee.payment_conversion_basis_points') return 'Payment currency-conversion adjustment';
      if(path==='plans.launch.enabled')return 'Launch availability';
      if(path==='plans.launch.fee_policy.bands')return 'Launch marginal monthly fee bands';
      if(path.indexOf('plans.launch.commerce_limits.')===0)return {max_discount_bps:'Launch maximum discount',min_effective_per_minute_cents:'Launch minimum final rate (USD/minute)',promotions_enabled:'Launch promotion availability'}[path.split('.').pop()]||path;
      var parts = path.split('.');
      if(path==='software_trial.calendar_months')return 'Initial trial (calendar months)';
      if(parts.length===4&&model.plan_model_registry){var rules=model.plan_model_registry[parts[2]],rule=rules&&rules[parts[3]];return parts[1]+' · '+(rule?rule.label:parts[3]);}
      return parts[1][0].toUpperCase() + parts[1].slice(1) + (parts[2] === 'annual_cents' ? ' annual subscription' : ' monthly subscription');
    }
    function display(path, value) { if(path==='plans.launch.fee_policy.bands')return Array.isArray(value)?value.map(function(band){return (band.basis_points/100)+'% '+(band.up_to_cents===null?'above the previous threshold':'up to $'+(band.up_to_cents/100).toFixed(2));}).join('; '):'Unavailable';if(path.endsWith('.max_discount_bps'))return (value/100).toFixed(2)+'%'; if(value==null)return 'Not configured';if(typeof value==='boolean')return value?'Included':'Not included';if(path==='software_trial.calendar_months'||path.indexOf('.quantities.')!==-1)return String(value);return percentPath(path) ? (value / 100).toFixed(2) + '%' : '$' + (value / 100).toFixed(2); }
    async function review() {
      if (!current() || busy || uncertain) return;
      try {
        preview = null; operation = null;
        var body = draft(), reason = node('reason').value.trim();
        if (reason.length < 3) throw new Error('Add a short reason for this change.');
        locked(true); status('Checking pricing changes…');
        var result = await options.request('/api/commercial-catalog/admin/preview', {method:'POST', body:body});
        if (!current()) return;
        if (!result.preview_hash || !result.proposed || result.proposed.mode!==model.catalog.mode || result.publish_mode!==model.catalog.mode || typeof result.admission_enabled!=='boolean' || !Array.isArray(result.changes)) throw new Error('Preview could not be verified.');
        if (internationalEnabled(model) && !internationalValid(result.proposed.international_payment_fee)) throw new Error('International preview could not be verified.');
        if (planModelEnabled(model) && !registryValid(Object.assign({},model,{catalog:result.proposed}))) throw new Error('Plan-model preview could not be verified.');
        if(directFeeEnabled(model)&&!directFeeValid(result.proposed.international_direct_payment_fee))throw new Error('International service-fee preview could not be verified.');
        if(usDirectFeeEnabled(model)&&!directFeeValid(result.proposed.us_direct_payment_fee,'US'))throw new Error('US service-fee preview could not be verified.');
        if(!launchValid(result.proposed.plans&&result.proposed.plans.launch))throw new Error('Launch preview could not be verified.');
        preview = {body:body, reason:reason, hash:result.preview_hash}; operation = null;
        node('review').innerHTML = '<h4>Revision ' + esc(result.proposed.revision) + '</h4><ul>' + result.changes.map(function (change) { return '<li>' + esc(pathLabel(change.path)) + ': ' + esc(display(change.path, change.before)) + ' → <strong>' + esc(display(change.path, change.after)) + '</strong></li>'; }).join('') + '</ul>'
          + (!result.changes.length ? '<p>Publish the initial catalog with the displayed amounts.</p>' : '')
          + (internationalEnabled(model) ? examples(model.catalog,result.proposed) + warnings(result.proposed) + '<p>International card and currency-conversion adjustments govern estimates only; they are not the Ownlybiz service fee for international direct payments. Publishing these adjustments does not change country admission, verified payment routing or actual payment collection.</p>' : '')
          + (directFeeEnabled(model)||usDirectFeeEnabled(model)?'<p>US and international direct Ownlybiz service fees exclude Stripe’s actual charges. No total processing fee, exchange rate or final net payout is promised. Country access still requires separate admission and verified provider readiness; each fee changes only when its own fields are edited.</p>':'')
          + '<p>Applies to future offers in this ' + esc(model.catalog.mode) + ' pricing catalog. Existing subscriptions and accepted payments keep their agreed terms. No expert is enrolled or charged by publishing this catalog.</p>';
        status('Preview ready. Publish to activate these reviewed amounts.');
      } catch (e) { status(e.message, true); } finally { busy = false; if (current()) locked(false); }
    }
    async function publish() {
      if (!current() || busy || !preview) return;
      if (!operation) operation = Object.assign({}, preview.body, {reason:preview.reason, preview_hash:preview.hash, operation_id:'catalog_' + crypto.randomUUID()});
      locked(true); status('Publishing pricing…');
      try {
        var result = await options.request('/api/commercial-catalog/admin/publish', {method:'PUT', body:operation});
        if (!current()) return;
        model = accept(result); preview = null; operation = null; uncertain = false; render();
        status('Pricing published. Revision ' + model.catalog.revision + ' is active for future offers.');
        if (options.onPublished) { try { options.onPublished(); } catch (_) {} }
      } catch (e) {
        if (!current()) return;
        if (!e.status || e.status >= 500 || (e.data && e.data.publication_status === 'not_confirmed')) {
          uncertain = true; status('Publication could not be confirmed. Retry this same publication to reconcile the result. ' + e.message, true);
          node('publish').textContent = 'Retry same publication';
        } else { preview = null; operation = null; uncertain = false; status(e.message + ' Reload pricing and review again.', true); }
      } finally { busy = false; if (current()) locked(false); }
    }
    async function load() {
      if (!current() || busy || uncertain) return;
      container.innerHTML = '<div class="admin-card ob-commercial-card"><h3>Current subscription pricing</h3><p data-catalog="status" role="status">Loading pricing…</p></div>';
      busy = true;
      try {
        var data = await options.request('/api/commercial-catalog/admin', {method:'GET'});
        if (!current()) return;
        model = accept(data); preview = null; operation = null; render(); status('Saved pricing loaded.');
      } catch (e) {
        if (current()) {
          status(e.message, true);
          var retry = document.createElement('button'); retry.type = 'button'; retry.className = 'admin-action-btn'; retry.textContent = 'Retry loading pricing'; retry.onclick = load;
          container.firstElementChild.appendChild(retry);
        }
      } finally { busy = false; }
    }
    async function history() {
      if (!current() || busy || uncertain) return;
      try {
        var result = await options.request('/api/commercial-catalog/admin/history', {method:'GET'});
        if (!current()) return;
        node('history-list').innerHTML = (result.history || []).map(function (row) { return '<p><strong>Revision ' + esc(row.new_revision == null ? row.revision : row.new_revision) + '</strong> · ' + esc(row.actor_user_id || row.actor_id || row.published_by || '') + '<br>' + esc(row.reason || '') + '</p>'; }).join('') || '<p>No publications yet.</p>';
      } catch (e) { status(e.message, true); }
    }
    load();
  }
  window.OB_ADMIN_COMMERCIAL_CATALOG = {mount:mount};
})();
