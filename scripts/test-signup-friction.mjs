import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const base=new URL('../',import.meta.url);
const source=fs.readFileSync(new URL('assets/signup-experience.js',base),'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const settle=async()=>{for(let i=0;i<12;i++)await tick();};
function storage(){const map=new Map();return {getItem:key=>map.get(key)||null,setItem:(key,v)=>map.set(key,String(v)),removeItem:key=>map.delete(key)};}
function harness({mode='test',keyMode=mode,descriptorMode=mode,admissionClosed=false,approval=false,saved=false,serverState='prospect',plan='starter',failComplete=false,deferPrepare=false,setupAction=false,checkoutCurrency='usd',checkoutTotal=0,checkoutDivisor=100,legacyCheckoutOnly=false,verification=null,resumeApplication=null,deferActions=false,resumeCheckout=false,failure=null,recoverySaved=false,responseName='Fixture Expert',responseEmail='fixture@example.invalid',responseCountry='US',recoverySteps=null,completeFailure=null,completePayload=null,dashboardFailure=null,onRecovery=null,onWait=null,dashboardPayload=null,authComplete=false,commitRejected=false,loginRequired=false}={}){
  let clock=0,timerSequence=0;const timers=new Map(),focused=!!recoverySteps;
  const setTimer=(fn,ms)=>{const id=++timerSequence;timers.set(id,{fn:()=>{if(onWait&&[500,1000].includes(ms))onWait(context);fn();},at:clock+ms});return id;};
  const advance=ms=>{const end=clock+ms;while(true){const next=[...timers.entries()].filter(([,t])=>t.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;clock=next[1].at;timers.delete(next[0]);next[1].fn();}clock=end;};
  const nodes=new Map(),events={},requests=[],stripeInstances=[],checkoutInstances=[],checkoutInitializers=[],mounts=[],session=storage();let confirms=0,commits=0,prepared=false,finalized=resumeCheckout,resolvePrepare,resolveActions,nextActions=0;
  class Node{
    constructor(id){this.id=id;this.value='';this.checked=false;this.hidden=false;this.disabled=false;this.dataset={};this.textContent='';this.classes=new Set();this.classList={toggle:(name,on)=>on?this.classes.add(name):this.classes.delete(name)};this.parentElement={hidden:false};}
    set innerHTML(html){this.renderCount=(this.renderCount||0)+1;this._html=html;if(this.id==='ob-signup-experience')for(const key of nodes.keys())if(key.startsWith('ob-join-'))nodes.delete(key);this.buttons=[];for(const match of html.matchAll(/<(?:input|textarea|select|button|form|p|div|h1|h2|section|details)[^>]*>/g)){const tag=match[0],id=tag.match(/\bid="([^"]+)"/)?.[1];let node=id?new Node(id):new Node('anonymous');node.value=tag.match(/\bvalue="([^"]*)"/)?.[1]||'';node.checked=/\schecked(?:\s|>)/.test(tag);node.hidden=/\shidden(?:\s|>)/.test(tag);node.required=/\srequired(?:\s|>)/.test(tag);node.action=/data-join-action/.test(tag);node.dataset.joinPlan=tag.match(/data-join-plan="([^"]*)"/)?.[1];node.dataset.joinCycle=tag.match(/data-join-cycle="([^"]*)"/)?.[1];if(id)nodes.set(id,node);if(node.dataset.joinPlan||node.dataset.joinCycle)this.buttons.push(node);}}
    get innerHTML(){return this._html||'';}setAttribute(){}focus(){}setCustomValidity(value){this.error=value;}checkValidity(){return !this.error&&(this.id!=='ob-join-account-email'||this.value.includes('@'));}reportValidity(){return !this.error;}closest(){return {hidden:false};}querySelector(){return null;}querySelectorAll(selector){if(selector.includes('[data-join-action]'))return [...nodes.values()].filter(node=>node.action);if(selector==='[data-join-plan]')return this.buttons.filter(n=>n.dataset.joinPlan);if(selector==='[data-join-cycle]')return this.buttons.filter(n=>n.dataset.joinCycle);return [];}
  }
  nodes.set('ob-signup-experience',new Node('ob-signup-experience'));nodes.set('page',new Node('page'));
  if(recoverySaved)session.setItem('ob_signup_recovery_required_v1','1');
  if(saved)session.setItem('ob_signup_intent_v1',JSON.stringify({intent_id:'fixture',intent_token:'fixture-cap'}));
  const plans=['starter','pro','scale','launch'].map((id,i)=>({id,name:id[0].toUpperCase()+id.slice(1),monthly_price:[39,99,159,0][i],annual_price:[351,891,1431,0][i]}));
  const location={origin:'https://fixture.invalid',pathname:'/signup',search:verification?'?signup_verify=fixture-link':'',assign(path){this.assigned=path;},replace(path){this.replaced=path;}};
  const data={signup_available:!admissionClosed,signup_requires_approval:approval,stripe_mode:mode,catalog_revision:10,country_policy_revision:1,plans};
  const response=()=>({intent_id:'fixture',admission_complete:finalized,checkout_session_id:finalized?'cs_test_fixture':null,state:serverState,login_required:loginRequired,email:responseEmail,name:responseName,payout_country:responseCountry,terms_accepted:true,terms_current:true,application_approved:serverState==='application_approved',password_required:resumeCheckout||finalized?false:serverState!=='application_approved',subscription_plan:context.obSignupPlanState.selected,interval:context.obSignupPlanState.interval,subscription_interval:context.obSignupPlanState.interval,requires_checkout:context.obSignupPlanState.selected!=='launch',...(serverState==='checkout'?{checkout_session_id:'cs_test_fixture',client_secret:'cs_test_fixture_secret',payment_method_id:'pm_fixture'}:{}),publishable_key:'pk_'+keyMode+'_fixture',stripe_mode:mode,currency:'usd',amount_due_today_cents:0,amount_cents:Math.round(plans.find(p=>p.id===context.obSignupPlanState.selected)[context.obSignupPlanState.interval==='annual'?'annual_price':'monthly_price']*100),trial_end:1798761600,...(authComplete&&serverState==='complete'?{token:'fixture-auth',user:{id:'fixture-user',role:'expert',is_verified:0},email_verification:{required:true,verified:false}}:{}),dashboard_available:serverState==='verification_required'});
  function initializeCheckout(options){
    assert.equal(finalized,true,'no confirmable Checkout session before final server admission');assert.match(options.clientSecret,/^cs_/);
    const checkout={destroyed:false,async loadActions(){
      if(deferActions&&checkoutInstances.indexOf(checkout)===0)await new Promise(resolve=>{resolveActions=resolve;});
      let reads,summaryRevision;
      return {type:'success',actions:{getSession(){
        reads=new Set();summaryRevision=nodes.get('ob-join-plan-summary')?.renderCount;
        return {get currency(){reads.add('currency');return checkoutCurrency;},get minorUnitsAmountDivisor(){reads.add('divisor');return checkoutDivisor;},total:{total:{get minorUnitsAmount(){reads.add('minor');return checkoutTotal;}}}};
      },confirm:async options=>{
        assert.deepEqual([...reads].sort(),['currency','divisor','minor'],'Stripe confirmation requires all three fresh numeric-total reads');
        const displayed=(checkoutTotal/checkoutDivisor).toLocaleString('en-US',{style:'currency',currency:checkoutCurrency,minimumFractionDigits:0,maximumFractionDigits:2}),summary=nodes.get('ob-join-plan-summary');
        if(summary){assert.ok(summary.renderCount>summaryRevision,'actual Checkout total must be rendered after the session read');assert.ok(summary.innerHTML.includes('<strong>'+displayed+'</strong>'),'actual Checkout total must be visible before confirm');}
        else {const totalLabel=nodes.get('ob-join-checkout-total');assert.equal(totalLabel?.hidden,false,'resumed confirmation must display its actual total');assert.equal(totalLabel.textContent,'Subscription due today (USD): '+displayed);} 
        assert.equal(options.paymentMethod,'pm_fixture');assert.equal(options.expressCheckoutConfirmEvent,undefined,'deferred wallet event cannot move to unrelated Checkout');assert.equal(options.redirect,'if_required');confirms++;return {type:'success'};
      }}};
    },destroy(){this.destroyed=true;}};
    checkoutInstances.push(checkout);return checkout;
  }
  const context={URLSearchParams,AbortController,setTimeout:focused?setTimer:setTimeout,clearTimeout:focused?id=>timers.delete(id):clearTimeout,Date:focused?class extends Date{static now(){return clock;}}:Date,console,location,sessionStorage:session,localStorage:storage(),history:{replaceState(_a,_b,url){const parsed=new URL(url,'https://fixture.invalid');location.pathname=parsed.pathname;location.search=parsed.search;}},document:{getElementById:id=>nodes.get(id)||null,querySelector:s=>s==='#view-2 .signup-page'?nodes.get('page'):null,querySelectorAll:()=>[],addEventListener:(name,fn)=>events[name]=fn},OWNLYBIZ_IS_STAGING:mode==='test',OB_OPS_TARGET_POLICY:{target:{runtime_classification:descriptorMode==='test'?'staging':'production'},matchesApi:api=>api==='https://fixture.invalid'},OWNLYBIZ_API_URL:'https://fixture.invalid',addEventListener(){},confirm:()=>true,obSignupPlanState:{selected:plan,interval:'monthly'},__OB_PUBLIC_OFFER__:data,OBPasswordPolicy:{hint:'At least 15 characters.',error:p=>p.length<15?'Use at least 15 characters.':''},OB_PAYMENT_COUNTRY_POLICY:{signupHtml:()=>'<p>Fees apply.</p>'},obSubscriptionOfferRuntimeMatches:()=>true,obLoadPublicOffer:async()=>data,obSetSignupPlan(id,cycle){this.obSignupPlanState={selected:id,interval:cycle};},OB_SUBSCRIPTION_OFFER:{valid:()=>true,noSubscription:p=>p.id==='launch',amount:(p,cycle)=>Math.round(p[cycle==='annual'?'annual_price':'monthly_price']*100),money:c=>'$'+c/100,businessCountries:()=>['US'],launchFeesHtml:()=>'<p>Launch fees</p>'},obBeginAuthAttempt:()=>({}),obAuthAttemptCurrent:()=>true,obCommitAuthAttempt:()=>{commits++;return commitRejected?null:{token:'token'};},obUpdateSignupApproval(){},obEnsureStripe:async()=>()=>({
    elements(options){
      if(Object.hasOwn(options,'paymentMethodTypes'))throw new Error('Invalid value for elements(): paymentMethodTypes is no longer supported. Use allowedPaymentMethodTypes instead.');
      assert.equal(options.mode,'setup');assert.ok(Array.isArray(options.allowedPaymentMethodTypes),'deferred collection must explicitly allow card');assert.deepEqual(Array.from(options.allowedPaymentMethodTypes),['card']);const instance={destroyed:false,express:{},payment:{}};stripeInstances.push(instance);return {submit:async()=>({}),create(type){return {mount(target){mounts.push(target);},on(name,fn){if(type==='expressCheckout')instance.express[name]=fn;else instance.payment[name]=fn;},destroy(){instance.destroyed=true;}};}};},
    createConfirmationToken:async()=>({confirmationToken:{id:'ctoken_fixture'}}),handleNextAction:async options=>{assert.equal(options.clientSecret,'seti_fixture_secret');nextActions++;return {};},
    initCheckoutElementsSdk:legacyCheckoutOnly?undefined:function(options){checkoutInitializers.push('elements-sdk');return initializeCheckout(options);},
    initCheckout(options){checkoutInitializers.push('legacy');return initializeCheckout(options);} 


  }),fetch:async(url,options={})=>{
    const path=new URL(url).pathname,body=options.body?JSON.parse(options.body):undefined;requests.push({path,body,method:options.method,headers:options.headers,at:clock});let result;
    if(focused&&confirms&&path==='/api/auth/signup-intents/fixture'){
      const step=recoverySteps.shift()||{state:'checkout'};if(onRecovery)onRecovery({context,step,requests});
      if(step.elapsed)advance(Math.min(step.elapsed,Math.min(...[...timers.values()].map(t=>t.at))-clock));if(options.signal.aborted)throw Object.assign(new Error('aborted'),{name:'AbortError'});
      if(step.network)throw new TypeError('fetch failed');
      if(step.status)return {ok:false,status:step.status,json:async()=>({code:step.code,error:'Controlled status failure'})};
      serverState=step.state||'verification_required';return {ok:true,json:async()=>({...response(),...(step.payload||{})})};
    }
    if(focused&&path.endsWith('/complete')&&completePayload)return {ok:true,json:async()=>({...response(),...completePayload})};
    if(focused&&path.endsWith('/complete')&&completeFailure){const item=completeFailure;completeFailure=null;if(item.bodyAbort)return {ok:true,json:async()=>{advance(8000);assert.equal(options.signal.aborted,true);throw Object.assign(new Error('body aborted'),{name:'AbortError'});}};if(item.network)throw new TypeError('fetch failed');if(item.elapsed)advance(Math.min(item.elapsed,Math.min(...[...timers.values()].map(t=>t.at))-clock));if(options.signal.aborted)throw Object.assign(new Error('aborted'),{name:'AbortError'});return {ok:false,status:item.status,json:async()=>({code:item.code,error:'Controlled completion failure'})};}
    if(focused&&path.endsWith('/dashboard')&&dashboardFailure){const item=Array.isArray(dashboardFailure)?dashboardFailure.shift():dashboardFailure; if(!Array.isArray(dashboardFailure))dashboardFailure=null;if(item){if(item.elapsed)advance(Math.min(item.elapsed,Math.min(...[...timers.values()].map(t=>t.at))-clock));if(options.signal.aborted)throw Object.assign(new Error('aborted'),{name:'AbortError'});if(item.network)throw new TypeError('fetch failed');return {ok:false,status:item.status,json:async()=>({code:item.code,error:'Controlled dashboard failure'})};}}
    if(failure&&path===failure.path)return {ok:false,status:failure.status,json:async()=>({code:failure.code,error:'Signup link is invalid.'})};
    if(path==='/api/auth/signup-intents/payment-config'&&admissionClosed)return {ok:false,status:403,json:async()=>({code:'subscription_offer_admission_closed',error:'New enrollment closed'})};
    if(path.endsWith('/payment-config'))result={...(path.includes('/fixture/')?{intent_id:'fixture',admission_complete:true}:{}),publishable_key:'pk_'+keyMode+'_fixture',stripe_mode:mode,currency:'usd',signup_requires_approval:approval};
    else if(path.endsWith('/security'))result={turnstile_enabled:false,turnstile_configured:false,turnstile_actions:[]};
    else if(path.endsWith('/payout-countries'))result={mode,environment:mode==='test'?'staging':'production',catalog_revision:10,country_policy_revision:1,countries:[{code:'US',label:'United States',supported:true}]};
    else if(path==='/api/auth/signup-intents'){result={intent_id:'fixture',intent_token:'fixture-cap',state:'prospect'};}
    else if(path.endsWith('/prepare')){prepared=true;serverState='prepared';if(deferPrepare)await new Promise(resolve=>{resolvePrepare=resolve;});result=response();}
    else if(path.endsWith('/verify'))result=verification==='email_verified'?{state:'email_verified',login_required:true}:verification==='resume'?{...response(),state:'resume',intent_id:'fixture',intent_token:'rotated-fixture-cap',password_required:true,application:{status:resumeApplication}}:{state:'complete',token:'fixture-auth',user:{role:'expert'}};
    else if(path.endsWith('/application')){assert.equal(prepared,false);assert.equal(stripeInstances.length,0);serverState='application_pending';result=response();}
    else if(path.endsWith('/checkout')){if(body.subscription_plan!=='launch')assert.equal(body.confirmation_token,'ctoken_fixture');finalized=true;serverState=body.subscription_plan==='launch'?(authComplete?'complete':'verification_required'):setupAction&&!nextActions?'payment_action_required':'checkout';result=response();if(serverState==='payment_action_required')Object.assign(result,{setup_client_secret:'seti_fixture_secret',setup_intent_id:'seti_fixture'});}
    else if(path.endsWith('/complete')){if(failComplete){failComplete=false;return {ok:false,status:503,json:async()=>({error:'Fixture confirmation pending.'})};}serverState=authComplete?'complete':'verification_required';result=response();}
    else if(path.endsWith('/dashboard'))result={...response(),...(dashboardPayload||{}),setup_draft:body?.setup_draft||{title:'Career coach',bio:'',specialty:'',tagline:''}};
    else result=response();
    return {ok:true,json:async()=>result};
  }};context.window=context;const evaluated=focused?source.replace('  root.OB_SIGNUP_EXPERIENCE=', '  root.__focusedState=state;\n  root.OB_SIGNUP_EXPERIENCE='):source;vm.runInNewContext(evaluated,context,{filename:'signup-experience.js'});
  return {get clock(){return clock;},nextTimer:()=>Math.min(...[...timers.values()].map(t=>t.at)),advance,nodes,requests,mounts,stripeInstances,checkoutInstances,checkoutInitializers,context,session,start:()=>events.DOMContentLoaded(),get confirms(){return confirms;},get commits(){return commits;},get nextActions(){return nextActions;},resolvePrepare:()=>resolvePrepare?.(),resolveActions:()=>resolveActions?.(),openVerifiedResume(email){if(email){responseEmail=email;responseName=null;responseCountry=null;}failure=null;verification='resume';resumeApplication='approved';context.OB_SIGNUP_EXPERIENCE.leave();location.search='?signup_verify=fixture-link';context.OB_SIGNUP_EXPERIENCE.sync();}};
}
function fill(f){for(const [key,value]of Object.entries({first:'Fixture',last:'Expert','account-email':'fixture@example.invalid',password:'Long fixture password','confirm':'Long fixture password',country:'US'}))f.nodes.get('ob-join-'+key).value=value;f.nodes.get('ob-join-terms').checked=true;}
const submit=f=>f.nodes.get('ob-join-details-form').onsubmit({preventDefault(){}});

// The production contract provisions the account only after verified billing
// success, and returns auth without claiming the email is already verified.
for(const plan of ['starter','launch']){
  const f=harness({mode:'live',plan,authComplete:true});f.start();await settle();fill(f);
  const markup=f.nodes.get('ob-signup-experience').innerHTML;
  assert.ok(markup.indexOf('Why we ask')<markup.indexOf('id="ob-join-terms"'));
  assert.ok(markup.indexOf('id="ob-join-terms"')<markup.indexOf('id="ob-join-marketing"'));
  assert.ok(markup.indexOf('id="ob-join-marketing"')<markup.indexOf('id="ob-join-express-section"'));
  assert.ok(markup.indexOf('id="ob-join-marketing"')<markup.indexOf('id="ob-join-payment-section"'));
  await f.nodes.get('ob-join-account-email').onblur();await submit(f);await settle();
  assert.equal(f.commits,1);assert.equal(f.context.location.replaced,'/dash');
  assert.equal(f.session.getItem('ob_signup_intent_v1'),null);
  assert.equal(f.nodes.has('ob-join-draft-form'),false);
  assert.ok(f.nodes.get('page').classes.has('ob-join-finalizing'));
  assert.equal(f.requests.filter(r=>r.path.endsWith('/checkout')).length,1);
}
const busy=harness({mode:'live',authComplete:true,deferActions:true});busy.start();await settle();fill(busy);await busy.nodes.get('ob-join-account-email').onblur();
const first=submit(busy);await settle();
assert.equal(busy.nodes.get('ob-join-submit-progress').hidden,false);
assert.match(busy.nodes.get('ob-join-submit-progress').textContent,/Confirming/);
assert.equal(busy.nodes.get('ob-join-submit').disabled,true);
await submit(busy);assert.equal(busy.requests.filter(r=>r.path.endsWith('/checkout')).length,1,'duplicate submission never creates another checkout');
busy.resolveActions();await first;await settle();assert.equal(busy.confirms,1);assert.equal(busy.commits,1);
const resume=harness({mode:'live',saved:true,serverState:'complete',authComplete:true});resume.start();await settle();
assert.equal(resume.context.location.replaced,'/dash');assert.equal(resume.commits,1);
assert.equal(resume.requests.some(r=>/\/(checkout|prepare)$/.test(r.path)),false,'refresh uses status instead of a new checkout');
const rejected=harness({saved:true,serverState:'complete',authComplete:true,commitRejected:true});rejected.start();await settle();
assert.equal(rejected.context.location.replaced,undefined);assert.ok(rejected.session.getItem('ob_signup_intent_v1'));
assert.match(rejected.nodes.get('ob-join-status-error').textContent,/securely open your dashboard/);
assert.equal(rejected.nodes.has('ob-join-details-form'),false);
const noAuth=harness({saved:true,serverState:'complete'});noAuth.start();await settle();assert.equal(noAuth.commits,0);assert.equal(noAuth.context.location.replaced,undefined);assert.ok(noAuth.session.getItem('ob_signup_intent_v1'));
const application=harness({approval:true});application.start();await settle();fill(application);await submit(application);await settle();
assert.match(application.nodes.get('ob-signup-experience').innerHTML,/Your application is in review/);assert.equal(application.commits,0);assert.equal(application.stripeInstances.length,0);
const verification=harness({verification:'complete'});verification.start();await settle();assert.equal(verification.nodes.has('ob-join-verify-password-form'),false);assert.equal(verification.commits,1);
const expired=harness({saved:true,serverState:'complete',loginRequired:true});expired.start();await settle();assert.match(expired.nodes.get('ob-signup-experience').innerHTML,/Sign in with the password you chose/);assert.equal(expired.nodes.has('ob-join-details-form'),false);assert.equal(expired.commits,0);
const oldLink=harness({verification:'email_verified'});oldLink.start();await settle();assert.match(oldLink.nodes.get('ob-signup-experience').innerHTML,/Your email is verified/);assert.equal(oldLink.nodes.has('ob-join-verify-password-form'),false);assert.equal(oldLink.commits,0);
console.log('PASS focused signup friction: consent order, paid and Launch authenticated completion, progress, duplicate submit, refresh, auth failure recovery, approval preservation, password-free verification.');
