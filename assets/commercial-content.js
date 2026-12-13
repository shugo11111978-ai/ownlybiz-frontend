/* Materialize explicit article bindings from the published commercial offer.
 * Results are plain text, not trusted HTML. Renderers must escape for their
 * HTML, attribute or JSON-script context exactly as for other editorial text.
 */
(function(root,factory){
  var api=factory(typeof module==='object'&&module.exports?require('./subscription-offer.js'):root.OB_SUBSCRIPTION_OFFER);
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.OB_COMMERCIAL_CONTENT=api;
})(typeof window!=='undefined'?window:globalThis,function(offerUi){
  'use strict';
  var UNAVAILABLE='Current pricing and plan details could not be confirmed. Check the Pricing page and your account before relying on these terms.';
  var IDS=['starter','pro','scale'];
  var QUANTITIES={extra_pages:'Additional website pages',creation_ai_credits:'Creation AI credits',chat_concurrency:'Simultaneous client chats',group_capacity:'Group attendees, excluding the host',free_intro_minutes:'Free introductory minutes per new client',one_to_one_call_minutes:'1:1 voice/video minutes',group_participant_minutes:'Group participant-minutes, including the host'};
  var FEATURES=['Expert website','Bookings','Human chat','Client chats','Human voice','Voice sessions','Human video','Video sessions','Prepaid client credit','Connect owned domain','Additional website pages','Promotions','Email campaigns and journeys','Website and email creation AI','Creation AI credit top-ups','Group sessions','Fixed-session packages','Written answers','Reply Assistant','Human Reply Assistant'];
  function plain(value){return value&&typeof value==='object'&&!Array.isArray(value)&&[Object.prototype,null].indexOf(Object.getPrototypeOf(value))!==-1;}
  function keys(value,allowed){return plain(value)&&Object.keys(value).every(function(key){return allowed.indexOf(key)!==-1;});}
  function money(cents){return offerUi.money(cents);}
  function launch(offer){return offerUi.publicPlans(offer).find(function(item){return item.billing_model==='no_subscription';});}
  function plan(offer,id){return IDS.indexOf(id)!==-1?offerUi.publicPlans(offer).find(function(item){return item.id===id;}):null;}
  function name(item){return typeof item.name==='string'&&item.name.length>0&&item.name.length<=100?item.name:item.id[0].toUpperCase()+item.id.slice(1);}
  function plans(offer,fn){return offerUi.publicPlans(offer).filter(function(item){return IDS.indexOf(item.id)!==-1;}).map(fn).join('; ');}
  function quantity(item,key,period){
    if(!item)return null;
    var source=period==='trial'?item.trial_quantities:item.quantities,value=source&&source[key];
    if(value==='unlimited'&&['extra_pages','one_to_one_call_minutes'].indexOf(key)!==-1)return 'unlimited';
    return Number.isSafeInteger(value)&&value>=0&&value<=1000000?value:null;
  }
  function quantityText(value){return value==='unlimited'?'unlimited':value.toLocaleString('en-US');}
  function example(binding,offer){
    var amount=binding.amountCents,count=binding.count;
    if(!Number.isSafeInteger(amount)||amount<1||amount>100000000||!Number.isSafeInteger(count)||count<1||count>1000000)return null;
    var terms=offerUi.paymentTerms(offer),quote=offerUi.paymentExample(offer,amount);
    if(!terms||!quote)return null;
    var fee=terms.policy,percentage=Number((BigInt(amount)*BigInt(fee.basis_points)+5000n)/10000n);
    var perPayment=quote.fee,gross=amount*count,total=perPayment*count;
    return {amount:amount,count:count,gross:gross,fees:total,net:gross-total,perPayment:perPayment,percentage:percentage,fixed:fee.fixed_cents,direct:terms.direct};
  }
  function resolveBinding(binding,offer,depth){
    if(depth>20||!plain(binding)||typeof binding.$commercial!=='string')return null;
    var kind=binding.$commercial,item,value,period,result,ex;
    if(kind==='text'){
      if(!keys(binding,['$commercial','parts'])||!Array.isArray(binding.parts)||!binding.parts.length||binding.parts.length>100)return null;
      result=[];
      for(var part of binding.parts){
        value=typeof part==='string'?part:resolveBinding(part,offer,depth+1);
        if(value===null||typeof value!=='string'||value.length>20000)return null;
        result.push(value);
      }
      return result.join('');
    }
    if(kind==='planPrice'){
      if(!keys(binding,['$commercial','plan','interval'])||['monthly','annual'].indexOf(binding.interval)===-1||!(item=plan(offer,binding.plan)))return null;
      return money(offerUi.amount(item,binding.interval));
    }
    if(kind==='planPrices'){
      if(!keys(binding,['$commercial']))return null;
      return (launch(offer)?'Launch: $0 per month, no monthly subscription; graduated client-payment fees apply. ':'')+plans(offer,function(p){return name(p)+': '+money(offerUi.amount(p,'monthly'))+' per month or '+money(offerUi.amount(p,'annual'))+' per year';})+'. Prices are in USD. Annual subscriptions cover twelve months and are billed once yearly; compare the actual upfront amount.';
    }
    if(kind==='usFee')return keys(binding,['$commercial'])?(launch(offer)?'For paid subscription plans, ':'')+offerUi.feeText(offer)+(offerUi.paymentTerms(offer).direct?' as the Ownlybiz service fee for supported USD payments to US businesses':' for supported US domestic-card payments in USD'):null;
    if(kind==='paymentFeeLabel')return keys(binding,['$commercial','plural'])&&(binding.plural===undefined||typeof binding.plural==='boolean')?(offerUi.paymentTerms(offer).direct?'Ownlybiz service fee':'Combined payment fee')+(binding.plural?'s':''):null;
    if(kind==='paymentSubtotalLabel')return keys(binding,['$commercial'])?(offerUi.paymentTerms(offer).direct?'Subtotal before Stripe and other costs':'Subtotal before other costs'):null;
    if(kind==='paymentCostsNote')return keys(binding,['$commercial'])?(offerUi.paymentTerms(offer).direct?'This is the Ownlybiz service fee only. Stripe deducts its actual processing, currency-conversion and other applicable charges from the expert’s connected account separately. Do not treat the Ownlybiz fee as an all-in rate or the amount before Stripe costs as final proceeds.':'This combined fee includes ordinary processing and Ownlybiz payment services. Count it once; do not add a second ordinary processing charge. Account-specific terms and other applicable costs still need their own review.'):null;
    if(kind==='paymentScope')return keys(binding,['$commercial'])?(offerUi.paymentTerms(offer).direct?'These examples cover supported client payments in USD to US-based expert businesses. Stripe determines applicable processing costs and payment-method eligibility. Business-country admission, account verification and accepted payment terms remain required. They are not a take-home-income guarantee.':'These terms cover US-based expert businesses accepting eligible US-issued cards in USD. International cards, other currencies and unsupported methods are outside this inclusive offer. Stripe account verification and account approval still apply. They are not a take-home-income guarantee.'):null;
    if(kind==='paymentCostFormula')return keys(binding,['$commercial'])?(offerUi.paymentTerms(offer).direct?'For Ownlybiz under the current offer, budget for the software subscription + Ownlybiz service fee + Stripe’s actual applicable charges + retained services + optional purchases + other applicable costs. Stripe costs are separate; the examples do not predict final net proceeds or bank payouts.':'For Ownlybiz under the current inclusive offer, budget for the software subscription + combined supported-payment fee + retained services + optional purchases + other applicable costs. Ordinary processing is included in that combined fee.'):null;
    if(kind==='paymentExample'||kind==='monthlySubtotal'){
      if(!keys(binding,kind==='paymentExample'?['$commercial','amountCents','count','metric']:['$commercial','amountCents','count','plan'])||!(ex=example(binding,offer)))return null;
      if(kind==='monthlySubtotal')return (item=plan(offer,binding.plan))?money(offerUi.amount(item,'monthly')+ex.fees):null;
      return ['gross','fees','net','perPayment','percentage','fixed'].indexOf(binding.metric)!==-1?money(ex[binding.metric]):null;
    }
    if(kind==='paymentExampleSummary'){
      if(!keys(binding,['$commercial','amountCents','count'])||!(ex=example(binding,offer)))return null;
      return (launch(offer)?'Paid subscription plan example only; Launch uses monthly marginal bands instead. ':'')+'Illustrative arithmetic, not a customer result: '+ex.count+' successful supported payments of '+money(ex.amount)+' total '+money(ex.gross)+'. At '+offerUi.feeText(offer)+', each '+(ex.direct?'Ownlybiz service fee':'combined fee')+' is '+money(ex.perPayment)+' and the total is '+money(ex.fees)+(ex.direct?'. The Ownlybiz fee is rounded to cents per payment. Stripe’s actual processing, currency-conversion and other applicable costs are additional and are not estimated here. Amounts before Stripe costs are not final proceeds.':'. Fees are rounded to cents per payment and capped at that payment amount. Ordinary processing is already included.')+' No refunds, disputes or other adjustments are assumed.';
    }
    if(kind==='monthlySubtotalSummary'){
      if(!keys(binding,['$commercial','amountCents','count'])||!(ex=example(binding,offer)))return null;
      return 'For one paid month with monthly billing, subscription plus these '+(ex.direct?'Ownlybiz service fees':'payment fees')+' is '+plans(offer,function(p){return name(p)+': '+money(offerUi.amount(p,'monthly'))+' + '+money(ex.fees)+' = '+money(offerUi.amount(p,'monthly')+ex.fees);})+'. These are illustrative subtotals before '+(ex.direct?'Stripe’s actual charges, ':'')+'retained services, optional purchases and other applicable costs, not net profit or a payout forecast.';
    }
    if(kind==='quantitySummary'){
      period=binding.period;
      if(!keys(binding,['$commercial','quantity','period'])||!Object.hasOwn(QUANTITIES,binding.quantity)||['paid','trial'].indexOf(period)===-1)return null;
      if(period==='trial'){
        var months=offerUi.trialMonths(offer);
        if(months===null)return null;
        if(months===0)return 'There is no trial period in the current published offer; trial allowances are not available.';
      }
      if(!offerUi.publicPlans(offer).filter(function(item){return IDS.indexOf(item.id)!==-1;}).every(function(item){return quantity(item,binding.quantity,period)!==null;}))return null;
      return QUANTITIES[binding.quantity]+(['creation_ai_credits','one_to_one_call_minutes','group_participant_minutes'].includes(binding.quantity)?' per '+(period==='trial'?'trial':'paid')+' month':'')+' — '+plans(offer,function(p){return name(p)+': '+quantityText(quantity(p,binding.quantity,period));})+'. Feature eligibility, account setup and operational limits still apply.';
    }
    if(kind==='featureAvailability'){
      if(!keys(binding,['$commercial','feature'])||FEATURES.indexOf(binding.feature)===-1)return null;
      if(!offerUi.publicPlans(offer).every(function(p){return Array.isArray(p.features)&&p.features.every(function(f){return typeof f==='string';});}))return null;
      var eligible=offerUi.publicPlans(offer).filter(function(p){return p.features.indexOf(binding.feature)!==-1;});
      return binding.feature+': '+(eligible.length?'included in the published '+eligible.map(name).join(', ')+' plan'+(eligible.length===1?'':'s'):'not included in the current published plans')+'. Account eligibility and setup requirements still apply.';
    }
    if(kind==='planFeatureSummary'){
      if(!keys(binding,['$commercial','plan'])||!(item=plan(offer,binding.plan))||!Array.isArray(item.features)||!item.features.every(function(f){return typeof f==='string';}))return null;
      return name(item)+' — '+(offerUi.planFeatures(item,offer).join('; ')||'no included features are currently listed')+'. Confirm account setup and operational requirements before advertising a service.';
    }
    if(kind==='trialDuration'||kind==='trialSummary'){
      var trial=offer.software_trial;
      if(!keys(binding,['$commercial'])||!trial||!Number.isSafeInteger(trial.calendar_months)||trial.calendar_months<0||trial.calendar_months>12||trial.payment_method_required!==true||trial.repeat_trial!==false)return null;
      if(kind==='trialDuration')return trial.calendar_months===0?'no free software trial':trial.calendar_months+'-calendar-month software trial';
      return (launch(offer)?'Launch has no monthly subscription and no software trial. Paid subscription terms: ':'')+(trial.calendar_months===0?'The current published offer has no free software trial. A payment method is required; Checkout confirms the subscription charge and billing schedule before you agree.':
        'The current offer includes a one-time '+trial.calendar_months+'-calendar-month software trial. A card is required. Checkout confirms the exact first-charge date and recurring amount; cancel renewal before that date to avoid the first subscription charge. Changing plans does not restart the trial. Client-payment fees still apply.');
    }
    if(kind==='sessionLimit'){
      value=offer.usage_allowances&&offer.usage_allowances.max_session_minutes;
      return keys(binding,['$commercial'])&&Number.isSafeInteger(value)&&value>0&&value<=1440?'Individual sessions have a maximum of '+value+' minutes and remain subject to access, payment and service safeguards.':null;
    }
    return null;
  }
  // Editorial next steps are shared by the client and server article renderers.
  // The commercial note always comes from the currently published offer.
  function articleCta(post,offer){
    var slug=String(post&&post.slug||'');
    var title='Put your service plan into practice';
    var copy='Compare the tools, allowances and setup requirements for your independent practice, then choose a plan.';
    var label='Choose your Ownlybiz plan',href='/signup',secondaryLabel='Review plans and fees',secondaryHref='/pricing';
    if(['pay-per-minute-consulting-walkthrough','pay-by-minute-sessions-guide','multiple-paid-live-chat-sessions-guide','free-intro-minutes-without-undervaluing-work','consultation-promotions-discounts-intro-minutes-prepaid-credit'].indexOf(slug)!==-1){
      title='Work out the price of one consultation';
      copy='Use your own rate and session length to explore a client charge. Then review the plans and requirements for offering paid sessions.';
      label='Try the consultation pricing calculator';href='/tools/consultation-pricing-calculator';secondaryLabel='See plans and start setup';
    }else if(['coaching-packages-paid-follow-up-walkthrough','packages-fixed-sessions-per-minute-pricing','repeat-client-system-packages-credit-email'].indexOf(slug)!==-1){
      title='Build your coaching offer';
      copy='Start with the appointments and support your offer includes. Review package availability and plan allowances before setting up paid follow-up.';
      label='Choose a plan for your coaching offer';
    }else if(['custom-domain-expert-website','expert-service-pages-that-convert'].indexOf(slug)!==-1){
      title='Create a website for your services';
      copy='Bring your introduction, service scope and booking information together. Compare website and domain options before choosing your plan.';
      label='Choose your website plan';
    }else if(['turn-social-followers-into-paid-sessions','linkedin-content-plan-independent-experts','human-expertise-value-ai-answers'].indexOf(slug)!==-1){
      title='Give your next post a clear destination';
      copy='Shape one useful paid offer and a service page that explains it. Review the plans before setting up your own expert website.';
      label='Start your expert website';
    }else if(['email-marketing-for-independent-experts','ai-drafting-for-expert-marketing'].indexOf(slug)!==-1){
      title='Plan your client follow-up workflow';
      copy='Check which plans include the email and creation tools you need, along with their allowances and provider setup requirements.';
      label='Compare plans for client follow-up';href='/pricing';secondaryLabel='Choose your Ownlybiz plan';secondaryHref='/signup';
    }else if(['ownlybiz-transparent-platform-fees-expert-keep-rate','expert-business-tool-stack-vs-ownlybiz','stripe-apple-pay-google-pay-expert-checkout'].indexOf(slug)!==-1){
      title='Check the costs for your practice';
      copy='Review current subscription prices, client-payment fees and business eligibility together before deciding on your setup.';
      label='Compare current plans and fees';href='/pricing';secondaryLabel='Try the consultation pricing calculator';secondaryHref='/tools/consultation-pricing-calculator';
    }else if(slug==='paid-live-tarot-chat-walkthrough'){
      title='Plan your paid live chat offer';
      copy='Define your reading scope and availability, then compare chat allowances, prices and setup requirements.';
      label='Choose a plan for live chat';
    }else if(slug==='astrology-consultation-booking-walkthrough'){
      title='Plan your booked consultation offer';
      copy='Decide what clients should prepare and what the appointment covers. Review plans before setting up your consultation website.';
      label='Choose a plan for booked consultations';
    }else if(slug==='chat-voice-video-written-session-formats'){
      title='Choose a format you can deliver well';
      copy='Compare currently included session channels and their allowances before offering a new service to clients.';
      label='Compare session plans';href='/pricing';secondaryLabel='Explore pay-per-minute consulting';secondaryHref='/solutions/pay-per-minute-consulting';
    }
    var available=!!offerUi&&offerUi.valid(offer)&&!offerUi.unavailable(offer);
    var note=available?(resolveBinding({$commercial:'trialSummary'},offer,0)||UNAVAILABLE):UNAVAILABLE;
    if(!available){
      if(href==='/signup'){href='/pricing';label='Review current plans';}
      if(secondaryHref==='/signup'){secondaryHref='/features';secondaryLabel='Explore Ownlybiz features';}
    }
    return {title:title,copy:copy,label:label,href:href,secondaryLabel:secondaryLabel,secondaryHref:secondaryHref,note:note};
  }
  function resolvePosts(posts,offer){
    var available=!!offerUi&&offerUi.valid(offer)&&!offerUi.unavailable(offer);
    function walk(value){
      if(Array.isArray(value))return value.map(walk);
      if(plain(value)){
        if(Object.hasOwn(value,'$commercial'))return available?(resolveBinding(value,offer,0)||UNAVAILABLE):UNAVAILABLE;
        return Object.fromEntries(Object.entries(value).map(function(entry){return [entry[0],walk(entry[1])];}));
      }
      return value;
    }
    return walk(posts);
  }
  return {resolvePosts:resolvePosts,articleCta:articleCta,unavailableText:UNAVAILABLE};
});
