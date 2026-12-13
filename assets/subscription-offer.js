/* Shared subscription presentation. Pure functions are also used for server first paint. */
(function(root,factory){
  var api=factory(typeof module==='object'&&module.exports?require('./payment-country-policy.js'):root.OB_PAYMENT_COUNTRY_POLICY);
  if(typeof module==='object'&&module.exports)module.exports=api;
  else {root.OB_SUBSCRIPTION_OFFER=api;root.obSubscriptionOfferMode=function(){return api.mode(root.__OB_PUBLIC_OFFER__);};}
})(typeof window!=='undefined'?window:globalThis,function(countryPolicy){
  'use strict';
  var IDS=['starter','pro','scale'];
  function noSubscription(plan){return !!plan&&plan.billing_model==='no_subscription';}
  function launchPolicyValid(policy){
    if(!policy||policy.schema!=='ownly-launch-marginal-fee-v1'||!Number.isSafeInteger(policy.catalog_revision)||policy.catalog_revision<1||policy.version!=='ownly-launch-fees-v1-r'+policy.catalog_revision||policy.currency!=='usd'||policy.period!=='calendar_month_utc'||policy.processing_included!==false||policy.fixed_cents!==0||policy.month_basis!=='first_durable_capture_attempt_utc'||policy.volume_basis!=='net_captured_after_discounts'||policy.refund_volume_policy!=='original_month_net'||policy.rounding!=='cumulative_nearest_cent_half_up'||!Array.isArray(policy.bands)||policy.bands.length!==3)return false;
    var previous=0,previousBps=10000;
    return policy.bands.every(function(band,index){if(!band||!Number.isSafeInteger(band.basis_points)||band.basis_points<0||band.basis_points>=10000||band.basis_points>previousBps)return false;previousBps=band.basis_points;if(index===2)return band.up_to_cents===null;var valid=Number.isSafeInteger(band.up_to_cents)&&band.up_to_cents>previous;previous=band.up_to_cents;return valid;});
  }
  function commerceLimitsValid(limits){return !!limits&&limits.version==='launch-commerce-v1'&&Number.isSafeInteger(limits.max_discount_bps)&&limits.max_discount_bps>=0&&limits.max_discount_bps<=5000&&Number.isSafeInteger(limits.min_effective_per_minute_cents)&&limits.min_effective_per_minute_cents>=100&&typeof limits.promotions_enabled==='boolean';}
  function launchFeeText(plan){
    var policy=plan&&plan.fee_policy;if(!launchPolicyValid(policy))return 'Launch payment terms could not be confirmed. Reload before accepting payments.';
    var previous=0,parts=policy.bands.map(function(band,index){var label=band.up_to_cents===null?'on the portion above '+money(previous):index===0?'on the first '+money(band.up_to_cents):'on the next '+money(band.up_to_cents-previous);previous=band.up_to_cents;return (band.basis_points/100)+'% '+label;});
    return parts.join(', ')+'. Bands apply separately to each portion of captured client revenue after discounts in each UTC calendar month. Stripe processing and other applicable Stripe charges are paid by the expert separately. Refunds adjust the original payment month; other settled payments keep their saved fees.';
  }
  function publicFeature(label){return typeof label==='string'&&!/^(?:automatic[ _-]+ai[ _-]+chat|ai[ _-]+chat)$/i.test(label.trim());}
  function launchFeesHtml(plan){
    var policy=plan&&plan.fee_policy;
    if(!launchPolicyValid(policy))return '<p role="status">Launch payment terms could not be confirmed. Reload before accepting payments.</p>';
    var previous=0,rows=policy.bands.map(function(band,index){
      var portion=band.up_to_cents===null?'Above '+money(previous):index===0?'First '+money(band.up_to_cents):'Next '+money(band.up_to_cents-previous);
      previous=band.up_to_cents;
      return '<li><strong>'+esc((band.basis_points/100)+'%')+'</strong> · '+esc(portion)+'</li>';
    });
    return '<ul class="ob-launch-fee-tiers">'+rows.join('')+'</ul><p>Each rate applies only to that portion of monthly client payments after discounts. Stripe fees are separate.</p><details class="ob-launch-fee-details"><summary>Fee details, refunds and discount limits</summary><p>'+esc(launchFeeText(plan))+'</p><p>'+esc(launchLimitsText(plan))+'</p></details>';
  }
  function launchLimitsText(plan){var limits=plan&&plan.commerce_limits;return commerceLimitsValid(limits)?(limits.promotions_enabled?'Promotions up to '+(limits.max_discount_bps/100)+'%. ':'Promotions are unavailable. ')+'Discounts from prepaid credit and session promotions together cannot exceed '+(limits.max_discount_bps/100)+'%. The final paid rate after all discounts must be at least '+money(limits.min_effective_per_minute_cents)+'/minute, before fees.':'Current rate and promotion limits could not be confirmed.';}
  function launchConnectTerms(disclosure,country){
    var terms=disclosure&&disclosure.launch_disclosure;
    if(!terms||terms.schema!=='ownly-launch-connect-disclosure-v1'||terms.country!==country||! /^[A-Z]{2}$/.test(country||'')
      ||disclosure.country!==country||disclosure.scope!=='launch_direct_card_usd'||disclosure.status!=='available'
      ||disclosure.currency!=='usd'||disclosure.fee_policy!==null||typeof disclosure.charging_enabled!=='boolean'
      ||terms.billing_model!=='no_subscription'||terms.monthly_price!==0||['test','live'].indexOf(terms.mode)<0
      ||typeof terms.expert_id!=='string'||!terms.expert_id||typeof terms.enrollment_id!=='string'||!terms.enrollment_id
      ||! /^[a-f0-9]{64}$/.test(terms.contract_hash||'')||!Number.isSafeInteger(terms.contract_revision)||terms.contract_revision<1
      ||!launchPolicyValid(terms.fee_policy)||!commerceLimitsValid(terms.commerce_limits))return null;
    return {expertId:terms.expert_id,ready:disclosure.charging_enabled,version:terms.fee_policy.version,contractHash:terms.contract_hash,enrollmentId:terms.enrollment_id,contractRevision:terms.contract_revision,
      html:'<div class="ob-country-disclosure"><p><strong>Launch: $0 per month. No monthly subscription.</strong></p>'
        +launchFeesHtml(terms)+'<p>Client payments are in USD. Stripe separately verifies your business and payment eligibility. Connecting Stripe does not change your accepted Launch contract.</p></div>'};
  }
  // Public availability is separate from saved contracts and catalog validation.
  // Missing enabled flags retain compatibility with older paid-plan catalogs.
  function publicPlans(data){return data&&Array.isArray(data.plans)?data.plans.filter(function(plan){return plan&&plan.enabled!==false;}):[];}
  function launchPlan(data){return publicPlans(data).find(noSubscription)||null;}
  function publicOffer(data){
    if(!valid(data))return data;
    // Remove an unavailable optional plan from public bootstrap data as well as
    // visible copy. Keep the complete paid catalog for strict validation; every
    // public renderer selects its available plans through publicPlans().
    var plans=data.plans.filter(function(plan){return !noSubscription(plan)||plan.enabled!==false;});
    if(plans.length===data.plans.length)return data;
    var ids=plans.map(function(plan){return plan.id;});
    var result=Object.assign({},data,{plans:plans});
    ['comparison_rows','feature_comparison_rows'].forEach(function(key){
      if(Array.isArray(data[key]))result[key]=data[key].map(function(row){return row&&row.values?Object.assign({},row,{values:Object.fromEntries(Object.entries(row.values).filter(function(entry){return ids.indexOf(entry[0])!==-1;}))}):row;});
    });
    return result;
  }

  function esc(value){return String(value==null?'':value).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function money(cents){return '$'+(cents/100).toLocaleString('en-US',{minimumFractionDigits:cents%100?2:0,maximumFractionDigits:2});}
  function legacyFee(fee){return !!(fee&&fee.currency==='usd'&&fee.processing_included===true&&fee.quoted_scope==='standard_us_domestic_card'&&Number.isSafeInteger(fee.basis_points)&&fee.basis_points>=0&&fee.basis_points<=10000&&Number.isSafeInteger(fee.fixed_cents)&&fee.fixed_cents>=0&&fee.fixed_cents<=100000);}
  // Country disclosures are authoritative for current business payment terms.
  // The top-level inclusive policy remains a compatibility field for old offers.
  function paymentTerms(data){
    var disclosure=data&&data.country_disclosures&&data.country_disclosures.US;
    var declared=data&&data.payment_fee_model;
    if(disclosure&&Object.prototype.hasOwnProperty.call(disclosure,'international_direct_disclosure')){
      if(!countryPolicy||!countryPolicy.valid(disclosure,'US')||disclosure.status!=='available')return null;
      var fee=disclosure.international_direct_disclosure.ownlybiz_fee,explicit=data.us_direct_payment_fee;
      if(explicit&&Object.keys(fee).some(function(key){return explicit[key]!==fee[key];}))return null;
      return {direct:true,policy:fee,disclosure:disclosure};
    }
    if(declared==='processor_actual_plus_ownlybiz')return null;
    if(disclosure&&(!countryPolicy||!countryPolicy.valid(disclosure,'US')||disclosure.status!=='available'))return null;
    var legacy=disclosure?disclosure.fee_policy:data&&data.payment_fee_policy;
    return legacyFee(legacy)?{direct:false,policy:legacy,disclosure:disclosure||null}:null;
  }
  function valid(data){
    if(!data||data.available!==true||data.offer_version!=='subscription_v2'||!Number.isSafeInteger(data.catalog_revision)||data.catalog_revision<1||!Array.isArray(data.plans)||![3,4].includes(data.plans.length))return false;
    if(!legacyFee(data.payment_fee_policy)||!paymentTerms(data))return false;
    if(data.plans.some(function(plan){return IDS.indexOf(plan.id)===-1&&plan.id!=='launch';}))return false;
    var launch=data.plans.filter(function(plan){return plan.id==='launch';});
    if(launch.length>1||launch.length&&(launch[0].billing_model!=='no_subscription'||launch[0].monthly_price!==0||launch[0].annual_price!==0||launch[0].billing_interval!==null||!launchPolicyValid(launch[0].fee_policy)||!commerceLimitsValid(launch[0].commerce_limits)))return false;
    return IDS.every(function(id){var items=data.plans.filter(function(p){return p.id===id;});return items.length===1&&items[0].offer_version==='subscription_v2'&&items[0].currency==='usd'&&['monthly_price','annual_price'].every(function(k){var n=items[0][k];return typeof n==='number'&&Number.isFinite(n)&&n>=1&&n<=100000&&Math.abs(n*100-Math.round(n*100))<0.00001;});});
  }
  function mode(data){
    if(valid(data))return 'subscription_v2';
    if(data&&data.available===false&&data.signup_available===false&&typeof data.reason==='string'&&['legacy','subscription_v2'].indexOf(data.offer_version)>=0)return data.offer_version;
    return 'unknown';
  }
  function unavailable(data){return !!(data&&data.signup_available===false&&mode(data)!=='unknown');}
  function feeText(data){var terms=paymentTerms(data);if(!terms)return 'Payment fees unavailable';var f=terms.policy;return (f.basis_points/100)+'%'+(f.fixed_cents>0?' + '+money(f.fixed_cents):'')+' per successful payment';}
  function paymentNote(data){
    if(!valid(data))return 'Current payment fees could not be confirmed. Please reload before choosing a plan.';
    return paymentTerms(data).direct?feeText(data)+' is the Ownlybiz service fee for US businesses accepting supported client payments in USD. Stripe deducts its actual processing, currency-conversion and other applicable charges from the expert’s connected account separately; processing is not included. Payment fees apply during the software trial.':feeText(data)+' for standard US domestic-card payments in USD. This single combined fee includes ordinary processing and Ownlybiz payment services. Payment fees apply during the software trial.';
  }
  function paymentExample(data,amount){
    var terms=paymentTerms(data);if(!terms||!Number.isSafeInteger(amount)||amount<=0)return null;
    var fee=Number((BigInt(amount)*BigInt(terms.policy.basis_points)+5000n)/10000n)+terms.policy.fixed_cents;
    if(!Number.isSafeInteger(fee)||terms.direct&&fee>=amount)return null;
    return {fee:terms.direct?fee:Math.min(amount,fee),direct:terms.direct};
  }
  function amount(plan,interval){return Math.round(plan[interval==='annual'?'annual_price':'monthly_price']*100);}
  function annualSaving(data){return publicPlans(data).filter(function(plan){return !noSubscription(plan);}).every(function(p){return amount(p,'annual')===10*amount(p,'monthly');});}
  // Compare cash charged in the first twelve calendar months, including the trial.
  function firstYearMonthly(plan,data){var n=trialMonths(data);return n===null||n===12?null:(12-n)*amount(plan,'monthly');}
  function annualDiscount(data){
    var plans=publicPlans(data).filter(function(plan){return !noSubscription(plan);}),percent=null;
    if(!plans.length)return null;
    for(var i=0;i<plans.length;i++){
      var monthly=firstYearMonthly(plans[i],data),annual=amount(plans[i],'annual');
      if(monthly===null||annual>=monthly)return null;
      var value=(monthly-annual)*100/monthly,rounded=Math.round(value);
      if(Math.abs(value-rounded)>0.000001||rounded<=0||percent!==null&&percent!==rounded)return null;
      percent=rounded;
    }
    return percent;
  }
  function annualLabel(data,label){var discount=annualDiscount(data);return label+(discount===null?'':' · '+(trialMonths(data)>0?'extra ':'')+discount+'% off');}
  function annualComparison(plan,data){
    var monthly=firstYearMonthly(plan,data),annual=amount(plan,'annual');
    return monthly!==null&&annual<monthly?'First 12 calendar months: '+money(annual)+' with annual billing vs '+money(monthly)+' with monthly billing. Save '+money(monthly-annual)+'. ':'';
  }
  function unlimited(value){return value==='unlimited';}
  function trialMonths(data){var n=data&&data.software_trial&&data.software_trial.calendar_months;return Number.isSafeInteger(n)&&n>=0&&n<=12?n:null;}
  function trialDescription(data){
    var n=trialMonths(data);
    if(n===null)return 'Confirm the current trial and first-charge date in secure checkout before subscribing. A payment method is required.';
    if(n===0)return 'No software trial is included. A payment method is required; your subscription starts with a paid period at checkout.';
    return 'Start with '+n+' calendar month'+(n===1?'':'s')+' without a software subscription charge. A payment method is required. Cancel before your trial ends to avoid the first subscription charge. The trial is available once; plan changes do not restart it.';
  }
  function trialCta(data,name){if(data.signup_requires_approval===true)return 'Apply to join';var n=trialMonths(data);return n>0?'Start '+n+' month'+(n===1?'':'s')+' free':'Choose '+name;}
  function trialHighlight(data){var n=trialMonths(data);return n>0?'<p class="pricing-price">'+n+' month'+(n===1?'':'s')+' free</p><p class="ob-offer-billing">$0 subscription for your first '+n+' calendar month'+(n===1?'':'s')+'.</p>':'';}
  function websiteSummary(data){
    if(!valid(data))return 'Compare the current plans for website, custom-domain and additional-page availability. Current allowances could not be confirmed.';
    return publicPlans(data).map(function(plan){var items=planFeatures(plan).filter(function(label){return /website|domain|additional.*pages/i.test(label)&&!/AI/.test(label);});return plan.name+': '+(items.length?items.join('; '):'no website features included');}).join('. ')+'. Domain registration and renewal are separate costs.';
  }
  function hasFeature(plan,key){return !plan.feature_entitlements||plan.feature_entitlements[key]!==false;}
  function oneToOneLimitMode(data){
    if(!data||!Array.isArray(data.plans)||![IDS.length,IDS.length+1].includes(data.plans.length)||!publicPlans(data).length)return 'unknown';
    var values=publicPlans(data).map(function(plan){return plan&&plan.quantities&&plan.quantities.one_to_one_call_minutes;});
    if(values.every(unlimited))return 'unlimited';
    if(values.every(function(value){return Number.isSafeInteger(value)&&value>=0;}))return 'finite';
    if(values.every(function(value){return unlimited(value)||(Number.isSafeInteger(value)&&value>=0);}))return 'mixed';
    return 'unknown';
  }
  function oneToOneExplanation(data){
    var limitMode=oneToOneLimitMode(data);
    if(limitMode==='unlimited')return '1:1 voice and video have no monthly minute limit under the current plans.';
    if(limitMode==='finite'||limitMode==='mixed')return '1:1 voice and video use the monthly allowance shown for each plan. Access to each session type depends on the selected plan.';
    return 'Current 1:1 voice and video allowance details could not be confirmed. Reload before selecting a plan.';
  }
  function features(plan){
    return (Array.isArray(plan.features)?plan.features:[]).filter(publicFeature).map(function(f){var limit=plan.quantities&&plan.quantities.chat_concurrency;return (f==='Human chat'||f==='Client chats')&&Number.isSafeInteger(limit)&&limit>=0?chatLimit(limit):({'Human chat':'Client chats','Human voice':'Voice sessions','Human video':'Video sessions','Human chat, voice and video':'Chat, voice and video sessions'}[f]||f);});
  }
  function planFeatures(plan,data){
    var quantities=plan.quantities||{},items=features(plan),months=trialMonths(data||plan);
    if(plan.id==='pro'){
      var growth=['Promotions','Email campaigns and journeys','Website and email creation AI'];
      items=growth.filter(function(label){return items.indexOf(label)!==-1;}).concat(items.filter(function(label){return growth.indexOf(label)===-1;}));
    }
    function quantity(key){var value=quantities[key];return Number.isSafeInteger(value)&&value>0?value:null;}
    function replace(label,text){var index=items.indexOf(label);if(index!==-1)items[index]=text;}
    if(unlimited(quantities.extra_pages))replace('Additional website pages','Unlimited additional website pages');
    else if(quantity('extra_pages'))replace('Additional website pages','Up to '+quantity('extra_pages')+' additional website pages');
    replace('Reply Assistant','Human Reply Assistant · suggestions you review and send');
    if(quantity('creation_ai_credits'))replace('Website and email creation AI','Website and email AI · '+quantity('creation_ai_credits')+' credits per month'+(months===0?'':' after trial'));
    if(quantity('group_capacity'))replace('Group sessions','Group sessions · up to '+quantity('group_capacity')+' attendees');
    if((hasFeature(plan,'voice')||hasFeature(plan,'video'))&&unlimited(quantities.one_to_one_call_minutes))items.push('1:1 voice and video: no monthly minute limit');
    else if((hasFeature(plan,'voice')||hasFeature(plan,'video'))&&quantity('one_to_one_call_minutes'))items.push(quantity('one_to_one_call_minutes').toLocaleString('en-US')+' voice/video minutes per month'+(months===0?'':', including trial'));
    if(hasFeature(plan,'group_sessions')&&quantity('group_participant_minutes')){
      var trialGroup=plan.trial_quantities&&plan.trial_quantities.group_participant_minutes;
      items.push(quantity('group_participant_minutes').toLocaleString('en-US')+' group credits per paid month'+(months===0?'':Number.isSafeInteger(trialGroup)&&trialGroup>=0?'; '+trialGroup.toLocaleString('en-US')+' per month during trial':'; confirm the trial allowance before checkout'));
    }
    if(quantity('free_intro_minutes'))items.push('Up to '+quantity('free_intro_minutes')+' free intro minutes per new client');
    if(noSubscription(plan)){items=items.filter(function(label){return !/credits per month|after trial|free intro/i.test(label);});items.push('Eligible AI tools use purchased credits only; no included AI allowance');}
    return items;
  }
  function chatLimit(value){return value===0?'Client chats not included':'Up to '+value+' simultaneous client chat'+(value===1?'':'s');}
  function chatNote(){return '<p class="ob-offer-chat-note">Choose your chat limit in session settings; it starts at one. Voice and video remain one at a time.</p>';}
  // Benefits follow the published features as well as entitlement flags. A plan
  // name alone never promises a capability that an updated offer has removed.
  function offered(plan,key){
    var labels={website:['Expert website','Website'],bookings:['Bookings'],chat:['Client chats','Human chat'],voice:['Voice sessions','Human voice'],video:['Video sessions','Human video'],prepaid_credit:['Prepaid client credit'],fixed_session_packages:['Fixed-session packages'],promotions:['Promotions'],email_marketing:['Email campaigns and journeys'],creation_ai:['Website and email creation AI'],group_sessions:['Group sessions'],reply_assistant:['Reply Assistant','Human Reply Assistant'],support_ai_replies:['AI support replies']};
    if(plan.feature_entitlements&&plan.feature_entitlements[key]===false)return false;
    return (labels[key]||[]).some(function(label){return (Array.isArray(plan.features)?plan.features:[]).indexOf(label)!==-1;});
  }
  function planValue(plan,data){
    var q=plan.quantities||{},benefits=[],headline='Choose the tools for your practice',example='',upgrade='';
    var website=offered(plan,'website'),bookings=offered(plan,'bookings'),calls=offered(plan,'voice')||offered(plan,'video');
    var packages=offered(plan,'fixed_session_packages'),email=offered(plan,'email_marketing'),promotions=offered(plan,'promotions');
    var groups=offered(plan,'group_sessions')&&Number.isSafeInteger(q.group_capacity)&&q.group_capacity>0;
    if(noSubscription(plan))headline='Pay as you earn';
    if(plan.id==='starter'&&(website||bookings))headline='Launch your practice';
    if(plan.id==='pro'&&(packages||email||promotions))headline='Build repeat business';
    if(plan.id==='scale'&&(groups||Number.isSafeInteger(q.chat_concurrency)&&q.chat_concurrency>1))headline='Grow your capacity';
    if(plan.id==='scale'&&groups)benefits.push('Bring up to '+q.group_capacity+' guests together in one group session.');
    if(plan.id!=='starter'&&packages)benefits.push('Sell a series of sessions so clients can plan their next steps.');
    if(plan.id==='pro'&&email)benefits.push('Stay in touch with email campaigns and automated journeys.');
    if(plan.id==='pro'&&promotions)benefits.push('Create promotional offers to encourage clients to return.');
    if(plan.id==='scale'&&offered(plan,'chat')&&Number.isSafeInteger(q.chat_concurrency)&&q.chat_concurrency>0)benefits.push('Handle up to '+q.chat_concurrency+' client chats at once.');
    if(offered(plan,'support_ai_replies'))benefits.push('Draft or automate replies to your client inquiries. You choose when AI can send.');
    if(offered(plan,'reply_assistant'))benefits.push('Review suggested replies in live client chats; suggestions use AI credits at the bundle price shown in AI Settings.');
    if(offered(plan,'creation_ai')&&Number.isSafeInteger(q.creation_ai_credits)&&q.creation_ai_credits>0)benefits.push('Create website and email content with '+q.creation_ai_credits.toLocaleString('en-US')+' AI credits per paid month.');
    if(website&&bookings)benefits.push('Give clients a website where they can discover your work and book time.');
    else if(website)benefits.push('Give your practice a website of its own.');
    else if(bookings)benefits.push('Let clients book time with you.');
    if(calls)benefits.push('Work with clients through the included 1:1 session types.');
    if(offered(plan,'prepaid_credit'))benefits.push('Let clients buy credit ahead of future sessions.');
    if(plan.id==='starter'&&website&&bookings&&calls)example='A client discovers your website, books time and joins a 1:1 session.';
    if(plan.id==='pro'&&packages&&email)example='Offer a series of sessions, then follow up through your connected email provider.';
    if(plan.id==='scale'&&groups){
      var guests=Math.min(10,q.group_capacity),minutes=60,maximum=data.usage_allowances&&data.usage_allowances.max_session_minutes;
      example=Number.isSafeInteger(maximum)&&maximum>=minutes?'For example, '+guests+' guests plus you for '+minutes+' minutes uses '+((guests+1)*minutes)+' group credits.':'Group credits count every connected person, including you. Room capacity is a separate limit.';
    }
    var previousId=IDS[IDS.indexOf(plan.id)-1],previous=publicPlans(data).find(function(item){return item.id===previousId;});
    if(previous){
      var reasons=[],before=previous.quantities||{};
      [['fixed_session_packages','session packages'],['email_marketing','email campaigns and journeys'],['promotions','promotions'],['group_sessions','group sessions'],['reply_assistant','Human Reply Assistant'],['support_ai_replies','AI support replies']].forEach(function(pair){if(offered(plan,pair[0])&&!offered(previous,pair[0])&&(pair[0]!=='group_sessions'||groups))reasons.push(pair[1]);});
      if(offered(plan,'creation_ai')&&Number.isSafeInteger(q.creation_ai_credits)&&Number.isSafeInteger(before.creation_ai_credits)&&q.creation_ai_credits>before.creation_ai_credits)reasons.push('more monthly creation credits');
      if(offered(plan,'chat')&&Number.isSafeInteger(q.chat_concurrency)&&Number.isSafeInteger(before.chat_concurrency)&&q.chat_concurrency>before.chat_concurrency)reasons.push('more simultaneous client chats');
      if(reasons.length)upgrade='Choose '+plan.name+' over '+previous.name+' for '+reasons.join(', ')+'.';
    }
    return {headline:headline,benefits:benefits.slice(0,4),example:example,upgrade:upgrade,growth:plan.id==='pro'&&(packages||email||promotions)};
  }
  function signupBenefits(plan,data){
    var q=plan.quantities||{},items=[],lead='',previousId=IDS[IDS.indexOf(plan.id)-1];
    var previous=publicPlans(data).find(function(item){return item.id===previousId;});
    function allowancesInclude(before,after){return Object.keys(before||{}).every(function(key){var a=before[key],b=(after||{})[key];return a===b||unlimited(b)||(Number.isSafeInteger(a)&&Number.isSafeInteger(b)&&b>=a);});}
    // Only promise an inherited tier when its published features and allowances
    // are still included; the catalog can change independently of these labels.
    var inherits=previous&&Array.isArray(previous.features)&&previous.features.length>0
      &&previous.features.filter(publicFeature).every(function(label){return (plan.features||[]).indexOf(label)!==-1;})
      &&Object.keys(previous.feature_entitlements||{}).every(function(key){return previous.feature_entitlements[key]!==true||plan.feature_entitlements&&plan.feature_entitlements[key]===true;})
      &&allowancesInclude(previous.quantities,q)&&allowancesInclude(previous.trial_quantities,plan.trial_quantities);
    if(inherits)lead='Everything in '+previous.name+', plus:';
    function add(key,label){if(offered(plan,key))items.push(label);}
    if(!inherits||!offered(previous,'support_ai_replies'))add('support_ai_replies','AI support replies for client inquiries');
    if(plan.id==='pro'){
      add('email_marketing','Email campaigns and automated journeys');
      add('promotions','Promotional offers for your clients');
      add('fixed_session_packages','Packages of sessions to sell together');
    }
    if(plan.id==='scale'){
      if(Number.isSafeInteger(q.group_capacity)&&q.group_capacity>0)add('group_sessions','Group sessions for up to '+q.group_capacity+' guests');
      if(Number.isSafeInteger(q.chat_concurrency)&&q.chat_concurrency>0)add('chat','Up to '+q.chat_concurrency+' simultaneous client chats');
    }
    if(Number.isSafeInteger(q.creation_ai_credits)&&q.creation_ai_credits>0)add('creation_ai',q.creation_ai_credits.toLocaleString('en-US')+' website and email AI credits per paid month');
    if(!inherits){
      add('website','Your own expert website');
      add('bookings','Bookings in one place');
      var sessions=[['chat','chat'],['voice','voice'],['video','video']].filter(function(pair){return offered(plan,pair[0]);}).map(function(pair){return pair[1];});
      if(sessions.length)items.push('Paid '+sessions.join(', ')+' sessions');
      if(noSubscription(plan)&&commerceLimitsValid(plan.commerce_limits)&&plan.commerce_limits.promotions_enabled)add('promotions','Client promotions within Launch discount limits');
      add('prepaid_credit','Prepaid client credit');
    }
    if(!items.length)items=planFeatures(plan,data).slice(0,4);
    return {lead:lead,items:items.slice(0,4)};
  }
  function card(plan,data,interval,choose,selected,kind){
    var entry=kind==='pricing'?'&entry=pricing':'';
    if(noSubscription(plan)){
      var launchItems=planFeatures(plan,data).map(function(f){return '<li>'+esc(f)+'</li>';}).join('');
      var launchCta=data.signup_available===true&&plan.enabled!==false?(choose?'<button type="button" class="btn ob-plan-cta" data-ob-choose-plan="launch" onclick="window.obChooseSignupPlan(\'launch\',\'monthly\')">'+(data.signup_requires_approval===true?'Apply to join':'Choose Launch')+'</button>':'<a class="btn ob-plan-cta" href="/signup?plan=launch'+entry+'">'+(data.signup_requires_approval===true?'Apply to join':'Choose Launch')+'</a>'):'<button class="btn ob-plan-cta" disabled>Launch unavailable</button>';
      return '<article class="pricing-card ob-launch-card" data-ob-plan-card="launch"><div class="ob-plan-card-summary"><div class="pricing-tier">Launch</div><h2 class="ob-plan-value">Pay as you earn</h2><div class="pricing-price">$0<sub>/month</sub></div><p class="ob-offer-billing">Pay a platform fee when clients pay you. No monthly subscription.</p>'+launchFeesHtml(plan)+'</div>'+launchCta+'<ul class="pricing-features">'+launchItems+'</ul></article>';
    }
    var suffix=interval==='annual'?'/year':'/month';
    var price=money(amount(plan,interval));
    var items=planFeatures(plan,data).map(function(f){return '<li>'+esc(f)+'</li>';}).join('');
    var href='/signup?plan='+encodeURIComponent(plan.id)+'&interval='+interval+entry;
    var value=planValue(plan,data),comparison=annualComparison(plan,data);
    var cta=data.signup_available===true?(choose?'<button type="button" class="btn ob-plan-cta" data-ob-choose-plan="'+plan.id+'" onclick="window.obChooseSignupPlan(\''+plan.id+'\',\''+interval+'\')">'+esc(trialCta(data,plan.name))+'</button>':'<a class="btn ob-plan-cta" href="'+href+'">'+esc(trialCta(data,plan.name))+'</a>'):'<button class="btn ob-plan-cta" disabled>Signup temporarily unavailable</button>';
    return '<article class="pricing-card ob-paid-card'+(plan.id==='pro'?' popular':'')+'" data-ob-plan-card="'+plan.id+'"><div class="ob-plan-card-summary"><div class="pricing-tier">'+esc(plan.name)+'</div>'+'<div class="ob-plan-badge-slot">'+(value.growth?'<p class="ob-plan-badge">For a growing practice</p>':'')+'</div>'+'<h2 class="ob-plan-value">'+esc(value.headline)+'</h2>'+trialHighlight(data)+'<div class="pricing-price">'+(trialMonths(data)>0?'<span class="ob-offer-billing">Then </span>':'')+price+'<sub>'+suffix+'</sub></div><p class="ob-offer-billing">'+(interval==='annual'?'Billed once yearly for 12 paid months':'Billed monthly')+(trialMonths(data)>0?' after your trial.':'.')+'</p>'+(interval==='annual'&&comparison?'<p class="ob-plan-annual-saving">'+esc(comparison)+'</p>':'')+(trialMonths(data)>0?'<p class="ob-offer-billing">Card required. Cancel before your trial ends to avoid subscription charges. Payment fees apply.</p>':'')+'</div>'+cta+'<div class="ob-plan-card-details">'+'<ul class="ob-plan-benefits">'+value.benefits.map(function(text){return '<li>'+esc(text)+'</li>';}).join('')+'</ul>'+(value.example?'<p class="ob-plan-example"><strong>In practice:</strong> '+esc(value.example)+'</p>':'')+(value.upgrade?'<p class="ob-plan-upgrade">'+esc(value.upgrade)+'</p>':'')+'<ul class="pricing-features">'+items+'</ul></div></article>';
  }
  function intervals(data,interval,signup){return '<div class="ob-plan-interval-group" role="group" aria-label="Subscription billing interval">'+['monthly','annual'].map(function(i){var text=i==='monthly'?'Monthly':annualLabel(data,'Annual');return '<button type="button" class="ob-plan-interval-btn '+(i===interval?'active':'')+'"'+(signup?' data-ob-choice-interval="'+i+'"':'')+' aria-pressed="'+(i===interval)+'" onclick="'+(signup?'obSetSignupPlan((window.obSignupPlanState&&window.obSignupPlanState.selected)||\'starter\',\''+i+'\')':'obSetPublicOfferInterval(\''+i+'\')')+'">'+text+'</button>';}).join('')+'</div>';}
  function businessCountries(data){
    var countries=data&&data.payout_scope&&data.payout_scope.business_countries;
    return Array.isArray(countries)&&countries.length&&countries.every(function(code,index){return typeof code==='string'&&/^[A-Z]{2}$/.test(code)&&countries.indexOf(code)===index;})?countries.slice():[];
  }
  function businessCountryScope(data){
    var countries=businessCountries(data);
    if(!countries.length)return 'Business-country availability could not be confirmed.';
    return 'Currently eligible business locations: '+countries.map(function(code){var disclosure=data.country_disclosures&&data.country_disclosures[code];return disclosure&&countryPolicy&&countryPolicy.valid(disclosure,code)?disclosure.country_label:code==='US'?'United States':code;}).join(', ')+'. Payment terms depend on your business country; confirm them during signup.';
  }
  function internationalPaymentRows(data){
    return businessCountries(data).filter(function(code){return code!=='US';}).map(function(code){
      var disclosure=data.country_disclosures&&data.country_disclosures[code],verified=countryPolicy&&countryPolicy.valid(disclosure,code);
      var message=countryPolicy?countryPolicy.message(disclosure,code):null;
      return {country:code,label:verified?disclosure.country_label:code,text:message?message.headline:'Payment terms could not be confirmed; no fee amount is assumed.'};
    });
  }
  function internationalPaymentNote(data){
    var rows=internationalPaymentRows(data);
    if(!rows.length)return 'Other business-country availability and fee terms are confirmed during signup. A fee for one business country must not be assumed for another.';
    return rows.map(function(row){return row.label+': '+row.text;}).join(' ')+' Under international direct-payment terms, client payments are in USD. The published Ownlybiz service fee excludes Stripe’s actual processing, currency conversion and other applicable Stripe charges, which the expert pays separately. Country and account eligibility remain required; subscription billing is separate.';
  }
  function paymentCountriesHtml(data){
    var rows=internationalPaymentRows(data);
    return '<details class="ob-offer-international-payments"><summary>International business payment terms</summary>'+(rows.length?'<ul>'+rows.map(function(row){return '<li><strong>'+esc(row.label)+'</strong> — '+esc(row.text)+'</li>';}).join('')+'</ul><p>Client payments under these international terms are in USD. The Ownlybiz service fee is separate from Stripe’s actual processing, currency-conversion and other applicable Stripe charges, which the expert pays. Published terms do not replace account verification or establish a guaranteed net payout.</p>':'<p>'+esc(internationalPaymentNote(data))+'</p>')+'</details>';
  }
  function signupParts(data,interval,chosen,review,countrySelection){
    if(noSubscription(chosen))return {
      summary:'<div><span class="ob-signup-summary-label">Your selected plan</span><strong>Launch — Pay as you earn</strong><span class="ob-signup-summary-cycle">No monthly subscription</span></div><div class="ob-signup-summary-price"><strong>$0<span>/month</span></strong><span>Client-payment fees apply</span></div>',
      total:review?'<dt>Monthly subscription</dt><dd>$0</dd>':'',trialNote:'No software subscription or software trial. Stripe Connect setup is required to accept client payments.',
      approval:data.signup_requires_approval===true?'Account approval is required before offering services. No subscription checkout is needed.':'',
      included:'<ul>'+planFeatures(chosen,data).map(function(f){return '<li>'+esc(f)+'</li>';}).join('')+'</ul>',
      allowances:'<p>Eligible AI tools use purchased credits only. No included AI credits. '+esc(launchLimitsText(chosen))+'</p>',
      payments:launchFeesHtml(chosen)+'<p>'+esc(businessCountryScope(data))+' Account verification and payment setup still apply.</p>'
    };
    var suffix=interval==='annual'?'/year':'/month',months=trialMonths(data),trial=months===0?chosen.quantities:chosen.trial_quantities;
    var items=planFeatures(chosen,data).map(function(f){return '<li>'+esc(f)+'</li>';}).join('');
    var allowances=[];
    if(trial&&unlimited(trial.one_to_one_call_minutes))allowances.push('<li><strong>1:1 voice and video:</strong> no monthly minute limit.</li>');
    else if(trial&&Number.isSafeInteger(trial.one_to_one_call_minutes))allowances.push('<li><strong>Voice and video sessions:</strong> '+esc(trial.one_to_one_call_minutes)+' minutes per month, shared across your 1:1 calls.</li>');
    if(trial&&trial.group_participant_minutes)allowances.push('<li><strong>Group sessions:</strong> '+esc(trial.group_participant_minutes)+' participant-minutes per month. Each connected person, including you, uses one minute per minute.</li>');
    if(trial&&hasFeature(chosen,'creation_ai')&&Number.isSafeInteger(trial.creation_ai_credits))allowances.push('<li><strong>Website and email creation:</strong> '+(trial.creation_ai_credits===0&&months!==0?'no included AI credits during the trial':trial.creation_ai_credits+' included AI credits per month')+'. Eligible experts can add credits separately where available.</li>');
    return {
      summary:'<div>'+(months>0?'<strong>'+months+' month'+(months===1?'':'s')+' free</strong><span class="ob-signup-summary-cycle">$0 subscription for your first '+months+' calendar month'+(months===1?'':'s')+'.</span>':'')+'<span class="ob-signup-summary-label">Your selected plan</span><strong>'+esc(chosen.name)+'</strong><span class="ob-signup-summary-cycle">'+(interval==='annual'?'Annual billing':'Monthly billing')+'</span></div><div class="ob-signup-summary-price"><strong>'+money(amount(chosen,interval))+'<span>'+suffix+'</span></strong><span>'+(months>0?'after your '+months+'-month trial':months===0?'starting at checkout':'first-charge date confirmed at checkout')+'</span></div>',
      total:review?'<dt>Subscription due at checkout</dt><dd>'+(months>0?'$0':months===0?money(amount(chosen,interval)):'Confirmed at checkout')+'</dd>':'',
      trialNote:esc('Subscription prices are in USD. '+trialDescription(data)+(interval==='annual'?' '+annualComparison(chosen,data)+'The annual payment covers 12 paid months'+(months>0?' after your trial':'')+'.':'')+' Renews automatically unless canceled. Payment fees still apply to client payments.'),
      approval:data.signup_requires_approval===true?'We review new expert accounts before checkout. Your subscription starts after approval, when you finish checkout.':'',
      included:(items?'<ul>'+items+'</ul>':'')+'<p><a href="/pricing" target="_blank" rel="noopener">Compare all plan features</a></p>',
      allowances:allowances.length?'<p>The allowances shown below apply '+(months===0?'to your paid plan':'during your trial')+'.</p><ul>'+allowances.join('')+'</ul><p>Your dashboard shows usage and any purchased or granted balance that remains. Free and discounted group sessions count toward group usage. There are no automatic overage charges.</p>':'<p>Confirm the applicable usage allowances before checkout.</p>',
      payments:countryPolicy?countryPolicy.signupHtml(data,countrySelection):'<p role="status">Payment terms could not be confirmed. Reload before continuing.</p>'
    };
  }
  function signupSummary(data,interval,chosen,review,countrySelection){
    var suffix=interval==='annual'?'/year':'/month',parts=signupParts(data,interval,chosen,review,countrySelection);
    var billing='<div class="ob-signup-intervals" role="group" aria-label="Billing frequency"'+(noSubscription(chosen)?' hidden':'')+'>'+['monthly','annual'].map(function(i){return '<button type="button" data-ob-signup-interval="'+i+'" aria-pressed="'+(i===interval)+'" onclick="obSetSignupPlan((window.obSignupPlanState&&window.obSignupPlanState.selected)||\'starter\',\''+i+'\')">'+(i==='annual'?annualLabel(data,'Yearly'):'Monthly')+'</button>';}).join('')+'</div>';
    var choices=publicPlans(data).map(function(plan){return '<button type="button" class="ob-signup-choice" data-ob-signup-plan="'+plan.id+'"'+(plan.enabled===false?' disabled':'')+' aria-pressed="'+(plan.id===chosen.id)+'" onclick="obSetSignupPlan(\''+plan.id+'\')"><span data-ob-signup-name>'+esc(plan.name)+'</span><span data-ob-signup-price>'+(noSubscription(plan)?'$0/month · no subscription':money(amount(plan,interval))+suffix)+'</span></button>';}).join('');
    return '<div class="ob-signup-selection" data-ob-signup-kind="'+(review?'review':'signup')+'">'
      +'<div class="ob-signup-summary" data-ob-signup-part="summary">'+parts.summary+'</div>'
      +(review?'<details class="ob-signup-change-controls"><summary>Change plan or billing cycle</summary>'+billing+'<div class="ob-signup-choices" role="group" aria-label="Choose your plan">'+choices+'</div></details>':'<button type="button" class="ob-signup-change-plan" onclick="obShowSignupPlanComparison()">Change plan</button>')
      +(review?'<dl class="ob-signup-total" data-ob-signup-part="total">'+parts.total+'</dl>':'')
      +'<p class="ob-signup-trial-note" data-ob-signup-part="trialNote">'+parts.trialNote+'</p>'
      +'<p class="ob-signup-approval-note" data-ob-signup-part="approval"'+(parts.approval?'':' hidden')+'>'+parts.approval+'</p>'
      +'<details class="ob-signup-included"><summary>What’s included</summary><div data-ob-signup-part="included">'+parts.included+'</div></details>'
      +'<details class="ob-signup-limits"><summary>Included usage</summary><div data-ob-signup-part="allowances">'+parts.allowances+'</div></details>'
      +'<details class="ob-signup-payment-note"><summary>Platform fees apply when you accept payments with Ownlybiz.</summary><div data-ob-signup-part="payments">'+parts.payments+'</div></details>'
      +'<p class="ob-signup-country-eligibility-note"></p></div>';
  }
  // The signup component owns these controls. Keep their nodes mounted while
  // updating selection and disclosures, so a click never detaches its target.
  function updateSignup(target,data,kind,interval,selected,loadFailed,countrySelection){
    if(!target)return;
    var markup=render(data,kind,interval,selected,loadFailed,countrySelection);
    var existing=target.querySelector('[data-ob-signup-kind="'+kind+'"]');
    var choiceIds=publicPlans(data).map(function(plan){return plan.id;}).join(',');
    if(loadFailed||!valid(data)||unavailable(data)||!existing||target._obSignupChoiceIds!==choiceIds){if(target.innerHTML!==markup)target.innerHTML=markup;target._obSignupParts=null;target._obSignupChoiceIds=choiceIds;return;}
    interval=interval==='annual'?'annual':'monthly';
    var chosen=publicPlans(data).find(function(plan){return plan.id===selected;})||publicPlans(data)[0];
    var parts=signupParts(data,interval,chosen,kind==='review',countrySelection);
    var previous=target._obSignupParts||{};
    Object.keys(parts).forEach(function(key){var node=target.querySelector('[data-ob-signup-part="'+key+'"]');if(!node)return;if(previous[key]!==parts[key]&&node.innerHTML!==parts[key])node.innerHTML=parts[key];if(key==='approval')node.hidden=!parts[key];});
    target._obSignupParts=parts;
    var cycle=target.querySelector('.ob-signup-intervals');if(cycle)cycle.hidden=noSubscription(chosen);
    publicPlans(data).forEach(function(plan){
      var button=target.querySelector('[data-ob-signup-plan="'+plan.id+'"]');
      if(!button)return;button.disabled=plan.enabled===false;
      var pressed=String(plan.id===chosen.id);if(button.getAttribute('aria-pressed')!==pressed)button.setAttribute('aria-pressed',pressed);
      var name=button.querySelector('[data-ob-signup-name]');if(name&&name.textContent!==plan.name)name.textContent=plan.name;
      var price=button.querySelector('[data-ob-signup-price]'),text=noSubscription(plan)?'$0/month · no subscription':money(amount(plan,interval))+(interval==='annual'?'/year':'/month');if(price&&price.textContent!==text)price.textContent=text;
    });
    ['monthly','annual'].forEach(function(value){var button=target.querySelector('[data-ob-signup-interval="'+value+'"]');if(!button)return;var pressed=String(value===interval);if(button.getAttribute('aria-pressed')!==pressed)button.setAttribute('aria-pressed',pressed);var label=value==='annual'?annualLabel(data,'Yearly'):'Monthly';if(button.textContent!==label)button.textContent=label;});
  }
  function loading(){return '<div class="ob-offer-unavailable" role="status"><h2>Current plans are loading</h2><p>Prices and payment fees must be confirmed before checkout. Please reload if this message remains.</p></div>';}
  function closed(){return '<div class="ob-offer-unavailable" role="status"><h2>Plans are being updated</h2><p>New signups are temporarily unavailable while we finish updating our plans. Existing experts can sign in to their dashboard.</p><a class="btn btn-secondary" href="/login">Existing expert? Sign in</a></div>';}
  function failed(){return '<div class="ob-offer-unavailable" role="status"><h2>Plans are temporarily unavailable</h2><p>We could not confirm the current plans. Please try again before creating an account.</p><button type="button" class="btn btn-secondary" onclick="obLoadPublicOffer().catch(function(){})">Try again</button> <a class="btn btn-secondary" href="/login">Existing expert? Sign in</a></div>';}
  function comparisonRows(data){
    var comparisonIds=publicPlans(data).map(function(plan){return plan.id;});
    var featureRows=(Array.isArray(data.feature_comparison_rows)?data.feature_comparison_rows:[]).filter(function(row){return row&&publicFeature(row.label)&&publicFeature(row.id||'')&&row.values&&comparisonIds.every(function(id){return typeof row.values[id]==='boolean';});}).map(function(row){return {id:row.id,label:row.label,values:Object.fromEntries(comparisonIds.map(function(id){return [id,row.values[id]?'Included':'Not included'];}))};});
    var rows=featureRows.concat((data.comparison_rows||[]).filter(function(row){return row&&publicFeature(row.label)&&publicFeature(row.id||'');}));
    if(trialMonths(data)!==0&&publicPlans(data).every(function(p){return p.trial_quantities&&Number.isSafeInteger(p.trial_quantities.group_participant_minutes)&&p.trial_quantities.group_participant_minutes>=0;}))rows.push({label:'Group credits per month · initial trial (including host)',values:Object.fromEntries(publicPlans(data).map(function(p){return [p.id,p.trial_quantities.group_participant_minutes.toLocaleString('en-US')];}))});
    if(trialMonths(data)!==0&&publicPlans(data).every(function(p){return p.trial_quantities&&Number.isSafeInteger(p.trial_quantities.creation_ai_credits);}))rows.push({label:'Included creation credits · initial trial',values:Object.fromEntries(publicPlans(data).map(function(p){return [p.id,p.trial_quantities.creation_ai_credits+' included'];}))});
    return rows.filter(function(row){return row&&row.label&&row.values;});
  }
  function allowanceValue(row,p){
    var value=row.values[p.id];return value==null?'—':row.id==='one_to_one_call_minutes'&&unlimited(value)?'No monthly limit':row.id==='extra_pages'&&unlimited(value)?'Unlimited':row.id==='chat_concurrency'&&Number.isSafeInteger(value)&&value>=0?chatLimit(value):value;
  }
  function comparison(data){
    var rows=comparisonRows(data);
    if(!rows.length)return '';
    return '<p>Feature rows describe plan eligibility. Provider readiness, expert configuration, identity verification and required consent still apply.</p><div class="ob-offer-table-wrap"><table class="ob-offer-table"><caption>Compare what is included</caption><thead><tr><th scope="col">Feature or allowance</th>'+publicPlans(data).map(function(p){return '<th scope="col">'+esc(p.name)+'</th>';}).join('')+'</tr></thead><tbody>'+rows.map(function(row){if(!row||!row.label||!row.values)return '';return '<tr><th scope="row">'+esc(row.id==='chat_concurrency'?'Simultaneous client chats':row.label)+'</th>'+publicPlans(data).map(function(p){var display=allowanceValue(row,p);return '<td>'+esc(display)+'</td>';}).join('')+'</tr>';}).join('')+'</tbody></table></div>';
  }
  function faq(data,kind){
    var example=paymentExample(data,10000),direct=paymentTerms(data).direct;
    var exampleNote=example?' For a supported $100 payment, the '+(direct?'Ownlybiz service fee':'combined fee')+' is '+money(example.fee)+(direct?'; Stripe’s actual costs are additional. This is not a final net payout.':'. International cards, other currencies and unsupported methods are outside that US inclusive offer.'):' A payment example could not be confirmed for these terms.';
    var qs=[
      ['How does the software trial work?',trialDescription(data)+' Stripe Checkout shows the exact first-charge date and recurring amount before confirmation.'],
      ['What do I pay when a client pays me?',paymentNote(data)+exampleNote+' Spending prepaid credit does not charge the payment fee a second time. '+internationalPaymentNote(data)],
      ['What is included in annual billing?','The annual amount covers twelve paid months and is billed once yearly'+(trialMonths(data)>0?' after the initial trial':'')+'. '+(annualDiscount(data)!==null?'The '+annualDiscount(data)+'% annual discount compares subscription charges in the first 12 calendar months with monthly billing, including the same trial on both options. ':'')+'Any offered trial is separate from the annual price.'],
      ['How are live sessions and AI usage handled?',oneToOneExplanation(data)+' Individual sessions still follow duration, access, payment and service safeguards. Group sessions use credits for each connected person, including the host. Host-led workshops and Interactive sessions with host-controlled speakers follow the limits shown in your dashboard. Optional group credit packs add live usage without increasing room capacity. Group and AI credit balances are separate, and there are no automatic overage charges.'],
      ['How does Human Reply Assistant work?','Check the plan comparison above for eligibility. When you opt in, new client messages in active human text chats can prepare reply suggestions. You review a suggestion, apply it to your composer, then explicitly send. Suggestions use AI credits at the bundle price shown in AI Settings; applying or sending adds no extra AI charge. In AI Settings you can choose tone, reply length, saved guidance and optional style matching from your previous replies.'],
      ['How do creation AI credits work?','See the included paid and trial allowances for your selected plan. AI credits used by eligible website, email and Human Reply Assistant tools refresh by calendar-month allowance periods, including on annual subscriptions. Changing plans does not refill spent usage. Purchased credits are separate and require eligible access; generation can consume more than one credit depending on the action.'],
      ['Who can sign up for this offer?',businessCountryScope(data)+' Stripe Connect identity and business verification, account approval and service setup still apply. Your software subscription and Stripe payout setup are separate steps.'],
      ['What happens to an existing account?','Existing subscriptions and accepted payments keep their agreed terms. The prices here apply to new subscriptions or an explicitly confirmed plan change; they do not silently reprice an existing contract.'],
      ['Are additional pages separate from AI credits?','Yes. Additional website pages are separate from the six built-in pages: Home, About, Services, Reviews, Book a Session and Contact. See each plan’s additional-page allowance above. Unlimited pages do not include unlimited AI generation, media usage or file uploads; those retain their separate allowances and safeguards.'],
      ['Do I need another email service or a domain?','Your Ownlybiz site address is included. '+(publicPlans(data).every(function(plan){return features(plan).indexOf('Connect owned domain')!==-1;})?'Every current plan can connect a domain you own':'Plans with the domain feature can connect a domain you own')+', with DNS and SSL verification. Domain registration and renewal are separate costs. Email Center uses your connected email provider and its limits, costs and recipient consent requirements.']
    ];
    var launch=launchPlan(data);if(launch)qs.unshift(['How does Launch work?','Launch has no monthly software subscription. '+launchFeeText(launch)+' '+launchLimitsText(launch)+' Eligible AI tools use purchased credits only, with no included monthly allowance.']);
    var help=kind==='pricing'?'<div class="ob-growth-links"><a href="https://chatgpt.com/b/ownlybiz" target="_blank" rel="noopener noreferrer" aria-label="Ask Ownlybiz in ChatGPT (opens in a new tab)">Ask Ownlybiz in ChatGPT ↗</a><a href="/contact">Contact Ownlybiz</a></div>':'';
    return '<section class="ob-offer-faq"><h2>Questions about plans and payments</h2>'+qs.map(function(pair){return '<details><summary>'+esc(pair[0])+'</summary><p>'+esc(pair[1])+'</p></details>';}).join('')+help+'</section>';
  }
  function coreTools(data){
    var tools=Array.isArray(data.shared_core_tools)?data.shared_core_tools:[];
    var items=tools.filter(function(tool){return tool&&typeof tool.label==='string'&&typeof tool.description==='string';}).map(function(tool){return '<li><strong>'+esc(tool.label)+'</strong> — '+esc(tool.description)+'</li>';}).join('');
    return items?'<section class="ob-offer-core-tools"><h2>Shared account tools</h2><ul>'+items+'</ul><p>Every plan includes these tools to help you run your practice. Some tools become available after you finish account setup or enable the related service.</p></section>':'';
  }
  function render(data,kind,interval,selected,loadFailed,countrySelection){
    if(unavailable(data))return closed();
    if(loadFailed)return failed();
    if(!valid(data))return loading();
    if(!publicPlans(data).length)return closed();
    interval=interval==='annual'?'annual':'monthly';
    var chosen=publicPlans(data).find(function(p){return p.id===selected;})||publicPlans(data)[0];
    if(kind==='signup'||kind==='review')return signupSummary(data,interval,chosen,kind==='review',countrySelection);
    var choose=kind==='choose',heading=trialMonths(data)>0?(kind==='home'?'<h2>':'<h1>')+'Your first '+trialMonths(data)+' month'+(trialMonths(data)===1?' is':'s are')+' free on subscription plans'+(kind==='home'?'</h2>':'</h1>'):kind==='home'?'<h2>Build your practice. Choose your plan.</h2>':choose?'<h1>Choose the plan for your next step.</h1>':'<h1>Tools for your practice. Room to grow.</h1>';
    return '<div class="ob-public-offer'+(choose?' ob-plan-selection':'')+'" data-catalog-revision="'+data.catalog_revision+'"><header class="ob-offer-heading"><p class="section-tag">Ownlybiz plans</p>'+heading+'<p>'+esc(trialDescription(data))+' Payment fees still apply. Prices are in USD.</p>'+(choose&&data.signup_requires_approval===true?'<p>Choose your plan, then create your expert account. Account approval applies. '+(launchPlan(data)?'Launch needs no subscription checkout; paid plans start after confirmed checkout.':'Your subscription starts after confirmed checkout.')+'</p>':'')+intervals(data,interval,choose)+'</header><div class="pricing-grid">'+publicPlans(data).filter(function(p){return !noSubscription(p);}).map(function(p){return card(p,data,interval,choose,selected,kind);}).join('')+'</div>'+(launchPlan(data)?'<section class="ob-launch-alternative" aria-label="Launch alternative"><header><p class="section-tag">Another way to begin</p><h2>Prefer to start without a monthly subscription?</h2><p>Start with Launch and pay as you earn.</p></header>'+card(launchPlan(data),data,interval,choose,selected,kind)+'</section>':'')+chatNote()+'<aside class="ob-offer-payment">'+'<strong>Paid-plan client-payment fees by business country</strong><p>'+esc(paymentNote(data))+'</p>'+paymentCountriesHtml(data)+'<p>'+esc(businessCountryScope(data))+' Your subscription and payment fees are separate. <a href="/legal/independent-professional-terms">Read the payment and subscription terms</a>.</p></aside>'+(kind==='home'?'<p class="ob-offer-more"><a href="/pricing">Compare allowances and read plan details →</a></p>':comparison(data)+coreTools(data)+faq(data,kind))+'</div>';
  }
  function usage(value,plan){
    if(value&&value.managed===false)return '';
    if(!value||value.managed!==true)return '<section class="ob-media-usage" role="status"><h3>Live usage</h3><p>Current usage is unavailable. Refresh billing before starting a new session.</p></section>';
    var launch=noSubscription(plan)||value.billing_model==='no_subscription'||value.plan_id==='launch';
    var group=value.group,noGroupCredits=group&&['included_minutes','used_minutes','reserved_minutes','remaining_minutes'].every(function(key){return group[key]===0;});
    var oneToOneMode='unknown';
    var rows=['one_to_one','group'].map(function(key){
      var item=value[key];if(key==='group'&&(launch||noGroupCredits))return '';
      if(key==='one_to_one'&&item&&item.limit_mode==='unlimited'&&item.unit==='call_minutes'&&['used_minutes','reserved_minutes'].every(function(k){return typeof item[k]==='number'&&Number.isFinite(item[k])&&item[k]>=0;})){oneToOneMode='unlimited';return '<h4>1:1 voice and video</h4><p>No monthly minute limit.</p>';}
      if(!item||(item.limit_mode!=null&&item.limit_mode!=='limited')||!['included_minutes','used_minutes','reserved_minutes','remaining_minutes'].every(function(k){return typeof item[k]==='number'&&Number.isFinite(item[k])&&item[k]>=0;}))return '<p>Current usage could not be confirmed.</p>';
      if(key==='one_to_one')oneToOneMode='limited';
      var label=key==='one_to_one'?'1:1 audio/video call minutes':'Group participant-minutes';
      return '<h4>'+label+'</h4><dl><dt>Included</dt><dd>'+esc(item.included_minutes)+'</dd><dt>Used</dt><dd>'+esc(item.used_minutes)+'</dd><dt>Reserved</dt><dd>'+esc(item.reserved_minutes)+'</dd><dt>Available</dt><dd>'+esc(item.remaining_minutes)+'</dd></dl>';
    }).join('');
    var period=value.period||{},ends=Number.isSafeInteger(period.ends_at)&&period.ends_at>0?new Date(period.ends_at*1000).toISOString().slice(0,10)+' UTC':'not yet confirmed';
    var oneToOneDetails=oneToOneMode==='unlimited'?'1:1 voice and video have no monthly minute limit. Individual sessions still follow duration, access and payment safeguards. ':oneToOneMode==='limited'?'Voice and video share one monthly allowance. ':'';
    if(launch||noGroupCredits)return '<section class="ob-media-usage"><h3>Your session usage</h3>'+rows+'<p>'+esc(oneToOneDetails)+'Paid delivery remains subject to account, service and payment requirements.</p></section>';
    return '<section class="ob-media-usage"><h3>Your session usage</h3>'+rows+'<p>'+(oneToOneMode==='limited'?'Included allowances renew ':'Included group credits renew ')+esc(ends)+'. Your current paid or trial allowance is shown above.</p><details><summary>How usage is counted</summary><p>'+oneToOneDetails+'One group credit covers one connected person-minute, including you. Free and discounted group sessions count too. Scheduled groups reserve enough time for their capacity and duration; unused time is released when they finish. Purchased group credits keep their disclosed expiry across monthly resets. No automatic overage charges.</p></details></section>';
  }
  function terms(data){var launch=launchPlan(data);return (launch?[['h2','Launch — Pay as you earn'],['p','No monthly software subscription. '+launchFeeText(launch)+' '+launchLimitsText(launch)+' Eligible AI tools use purchased credits only; no included AI allowance. Account approval and payment setup remain required.']]:[]).concat([['h2','Software subscriptions and payment services'],['p',trialDescription(data)+' Checkout confirms the exact first-charge date and recurring amount. Annual billing covers twelve months. Included usage follows the published paid and trial allowances for the selected plan. Purchased credits are separate and subject to eligibility.'],['p',paymentNote(data)+' '+businessCountryScope(data)+' '+internationalPaymentNote(data)+' Accepted payment commitments retain their saved fee terms.'],['p',oneToOneExplanation(data)+' Individual sessions remain subject to duration, access, payment and operational safeguards. Paid, free, promotional and discounted group sessions consume the applicable group allowance, as do sessions under an explicit finite 1:1 override. The dashboard shows applicable limits and remaining usage. Unused included allowances do not accumulate. There is no automatic overage billing. Existing paid obligations and separately agreed complimentary access remain subject to their own terms.']]);}
  return {comparisonRows:comparisonRows,allowanceValue:allowanceValue,publicPlans:publicPlans,publicOffer:publicOffer,launchConnectTerms:launchConnectTerms,noSubscription:noSubscription,launchPolicyValid:launchPolicyValid,commerceLimitsValid:commerceLimitsValid,launchFeeText:launchFeeText,launchFeesHtml:launchFeesHtml,launchLimitsText:launchLimitsText,mode:mode,valid:valid,unavailable:unavailable,paymentTerms:paymentTerms,paymentExample:paymentExample,businessCountries:businessCountries,businessCountryScope:businessCountryScope,internationalPaymentNote:internationalPaymentNote,updateSignup:updateSignup,money:money,feeText:feeText,paymentNote:paymentNote,planFeatures:planFeatures,signupBenefits:signupBenefits,render:render,terms:terms,amount:amount,annualSaving:annualSaving,usage:usage,trialMonths:trialMonths,trialDescription:trialDescription,websiteSummary:websiteSummary};
});
