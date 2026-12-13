/* Shared signup plan/catalog services. Rendering and route ownership belong to
 * the caller; reading a displayed offer never grants payment authority. */
(function(root){
  'use strict';
  var state={selected:'starter',interval:'monthly',plans:[],current:null,signupPlanChosen:false,publicOffer:root.__OB_PUBLIC_OFFER__||null,publicOfferFailed:false};
  var listeners=new Set(),requests=new Map();
  function presentation(){return root.OB_SUBSCRIPTION_OFFER;}
  function matchesOffer(offer){
    var mode=root.OWNLYBIZ_IS_STAGING===true?'test':root.OWNLYBIZ_IS_STAGING===false?'live':null;
    return !!(mode&&offer&&offer.stripe_mode===mode);
  }
  function querySelection(url){
    try{
      var query=(url||new URL(location.href)).searchParams,plan=query.get('plan'),interval=query.get('interval');
      return {plan:query.getAll('plan').length===1&&['launch','starter','pro','scale'].indexOf(plan)!==-1?plan:null,interval:query.getAll('interval').length===1&&['monthly','annual'].indexOf(interval)!==-1?interval:null};
    }catch(_){return {};}
  }
  function normalizePlan(id){id=String(id||'starter').toLowerCase();return id==='free'?'starter':id;}
  function setPlan(plan,interval){
    var id=normalizePlan(plan),requested=(state.publicOffer&&state.publicOffer.plans||[]).find(function(item){return item.id===id;});
    if(presentation()&&presentation().valid(state.publicOffer)&&(!requested||requested.enabled===false))return false;
    state.selected=id;root._obSignupSelectedPlan=id;
    if(interval)state.interval=interval==='annual'?'annual':'monthly';
    try{sessionStorage.setItem('ob_signup_plan',state.selected);sessionStorage.setItem('ob_signup_interval',state.interval);}catch(_){}
    return true;
  }
  function applyRoute(url){
    var selected=querySelection(url);state.signupPlanChosen=!!selected.plan;
    try{
      if(selected.plan)sessionStorage.setItem('ob_signup_plan',selected.plan);
      if(selected.interval||selected.plan)sessionStorage.setItem('ob_signup_interval',selected.interval||'monthly');
      state.selected=sessionStorage.getItem('ob_signup_plan')||'starter';state.interval=sessionStorage.getItem('ob_signup_interval')==='annual'?'annual':'monthly';
    }catch(_){if(selected.plan)state.selected=selected.plan;if(selected.interval||selected.plan)state.interval=selected.interval||'monthly';}
    return state;
  }
  function notify(event){listeners.forEach(function(listener){listener(event);});}
  function aborted(){return Object.assign(new Error('Signup view closed.'),{name:'AbortError'});}
  function loadOffer(options){
    options=options||{};var signal=options.signal||null;
    if(signal&&signal.aborted)return Promise.reject(aborted());
    if(requests.has(signal))return requests.get(signal);
    var controller=new AbortController(),timer=setTimeout(function(){controller.abort();},20000);
    function cancel(){controller.abort();}if(signal)signal.addEventListener('abort',cancel,{once:true});
    var promise=(async function(){
      try{
        var response=await fetch(String(root.OWNLYBIZ_API_URL||root.OWNLY_API||'').replace(/\/+$/,'')+'/api/billing/public-offer',{headers:{accept:'application/json'},cache:'no-store',credentials:'omit',signal:controller.signal});
        var data=await response.json();if(signal&&signal.aborted)throw aborted();
        var ui=presentation();
        if(!response.ok||!ui||ui.mode(data)==='unknown'||ui.mode(data)!=='legacy'&&!matchesOffer(data))throw new Error('Current subscription prices could not be confirmed. Please reload.');
        data=ui.publicOffer(data);
        var previous=state.publicOffer,wasUnavailable=state.publicOfferFailed||ui.unavailable(previous);
        root.__OB_PUBLIC_OFFER__=data;state.publicOffer=data;state.publicOfferFailed=false;state.plans=ui.unavailable(data)?[]:ui.publicPlans(data);
        if(!state.plans.some(function(plan){return plan.id===state.selected;})){
          state.signupPlanChosen=false;
          if(state.plans.length)setPlan(state.plans[0].id,state.interval);
        }
        notify({offer:data,previous:previous,wasUnavailable:wasUnavailable,error:false});return data;
      }catch(error){
        if(signal&&signal.aborted)throw aborted();
        var ui=presentation(),previous=state.publicOffer,data=ui&&ui.unavailable(previous)?previous:null;
        root.__OB_PUBLIC_OFFER__=data;state.publicOffer=data;state.publicOfferFailed=true;state.plans=[];
        notify({offer:data,previous:previous,error:true});throw error;
      }finally{clearTimeout(timer);if(signal)signal.removeEventListener('abort',cancel);requests.delete(signal);}
    })();
    requests.set(signal,promise);return promise;
  }
  function hasAuth(){
    try{
      return !!(root.obResolveAuthToken&&root.obResolveAuthToken())||['ob_t','ownlybiz_token','ob_client_token'].some(function(key){return sessionStorage.getItem(key)||localStorage.getItem(key);});
    }catch(_){return true;}
  }
  function nativeRequired(){
    if(hasAuth())return true;
    try{return !!(sessionStorage.getItem('ob_signup_intent_v1')||sessionStorage.getItem('ob_signup_recovery_required_v1'));}catch(_){return true;}
  }
  root.OBSignupRuntime={state:state,matchesOffer:matchesOffer,querySelection:querySelection,applyRoute:applyRoute,setPlan:setPlan,loadOffer:loadOffer,hasAuth:hasAuth,nativeRequired:nativeRequired,subscribe:function(fn){listeners.add(fn);return function(){listeners.delete(fn);};}};
  root.obSignupPlanState=state;root.obSubscriptionOfferRuntimeMatches=matchesOffer;
})(window);
