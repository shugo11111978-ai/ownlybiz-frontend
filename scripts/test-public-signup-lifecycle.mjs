import assert from 'node:assert/strict';
import {harness,settle,fill,submit} from './test-signup-experience.mjs';
const create=f=>f.context.OB_SIGNUP_EXPERIENCE.create({scope:f.context.document,public:true});
const countWrites=f=>f.requests.filter(r=>r.method && r.method!=='GET').length;
let cases=0;
for(const [search,compact] of [['',false],['?plan=pro&interval=annual&entry=pricing',true]]){
  const f=harness({publicDocument:true});f.context.location.search=search;
  const owner=create(f);assert.equal(owner.start(),true);await settle();
  assert.equal(f.nodes.has('ob-join-entry-form'),compact);assert.equal(f.nodes.has('ob-join-details-form'),!compact);
  assert.equal(f.requests.filter(r=>r.path==='/api/billing/public-offer').length,1,'one initial authoritative catalog read');
  if(compact){assert.equal(f.stripeInstances.length,0);assert.equal(f.requests.some(r=>r.path.endsWith('/security')),false);assert.equal(f.context.OBSignupRuntime.state.selected,'pro');assert.equal(f.context.OBSignupRuntime.state.interval,'annual');}
  owner.leave();assert.equal(f.nodes.get('ob-signup-experience').innerHTML,'');assert.equal(countWrites(f),0);cases++;
}
// Retain credential nodes across removal: masked and Show-toggle states must clear.
for(const verification of [null,'password-required'])for(const shown of [false,true]){
  const f=harness({publicDocument:!verification,verification});
  const owner=verification?f.context.OB_SIGNUP_EXPERIENCE:create(f);
  if(verification)f.start();else owner.start();await settle();
  const ids=verification?['ob-join-verify-password','ob-join-verify-confirm']:['ob-join-password','ob-join-confirm'];
  const credentials=ids.map(id=>{const node=f.nodes.get(id);assert.ok(node);assert.equal(node.type,'password');node.value='Long fixture password';return node;});
  if(shown)for(const id of ids){const toggle=f.nodes.get('ob-signup-experience').querySelectorAll('[data-password-toggle]').find(button=>button.dataset.passwordToggle===id);assert.equal(typeof toggle.onclick,'function');toggle.onclick();assert.equal(f.nodes.get(id).type,'text');}
  owner.leave();for(const node of credentials)assert.equal(node.value,'','retired credential must clear regardless of visibility');
  assert.equal(f.nodes.get('ob-signup-experience').innerHTML,'');cases++;
}
for(const option of [{approval:true},{plan:'launch'}]){
  const f=harness({...option,publicDocument:true});f.context.location.search='?plan='+(option.plan||'pro')+'&entry=pricing';
  const owner=create(f);owner.start();await settle();assert.equal(f.stripeInstances.length,0);
  assert.equal(f.nodes.has('ob-join-entry-form'),!option.approval);owner.leave();cases++;
}
for(const path of ['/api/billing/public-offer','/api/billing/payout-countries','/api/auth/signup-intents/security','/api/auth/signup-intents/payment-config']){
  const f=harness({publicDocument:true,deferPaths:[path]});const owner=create(f);owner.start();await settle();
  assert.ok(f.requests.some(r=>r.path===path),'must reach deferred phase '+path);
  const before=countWrites(f);owner.leave();assert.ok(f.requests.filter(r=>r.path===path).every(r=>r.signal.aborted),'owned read must be aborted');
  f.context.location.pathname='/features';f.release(path);await settle();
  assert.equal(f.nodes.get('ob-signup-experience').innerHTML,'');assert.equal(countWrites(f),before);assert.equal(f.commits,0);assert.equal(f.confirms,0);cases++;
}
{
  const f=harness({publicDocument:true,deferStripe:true});const owner=create(f);owner.start();await settle();owner.leave();f.context.location.pathname='/features';f.release('stripe');await settle();
  assert.equal(f.stripeInstances.length,0);assert.equal(f.confirms,0);cases++;
}
{
  const f=harness({publicDocument:true,deferPrepare:true});const first=create(f);first.start();await settle();fill(f);
  const prepare=f.nodes.get('ob-join-account-email').onblur();await settle();assert.ok(f.session.getItem('ob_signup_intent_v1'));
  const password=f.nodes.get('ob-join-password');first.leave();assert.equal(password.value,'');assert.equal(f.session.getItem('ob_signup_recovery_required_v1'),null);assert.ok(f.session.getItem('ob_signup_view_departed_v1'));
  const after=countWrites(f);f.resolvePrepare();await prepare;await settle();
  assert.equal(countWrites(f),after);assert.equal(f.commits,0);assert.equal(f.confirms,0);assert.equal(create(f).start(),false,'reentry must hand off recovery, never replay');cases++;
}
{
  const f=harness({publicDocument:true,deferPaths:['/api/auth/signup-intents']});const owner=create(f);owner.start();await settle();fill(f);
  const pending=f.nodes.get('ob-join-account-email').onblur();await settle();owner.leave();const after=countWrites(f);f.release('/api/auth/signup-intents');await pending;await settle();
  assert.equal(f.session.getItem('ob_signup_recovery_required_v1'),'1');assert.equal(countWrites(f),after);assert.equal(f.confirms,0);assert.equal(create(f).start(),false);cases++;
}
{
  const f=harness({publicDocument:true,deferActions:true});const owner=create(f);owner.start();await settle();fill(f);await f.nodes.get('ob-join-account-email').onblur();
  const pending=submit(f);await settle();owner.leave();f.resolveActions();await pending;await settle();
  assert.equal(f.confirms,0);assert.equal(f.commits,0);assert.ok(f.checkoutInstances.every(item=>item.destroyed));assert.equal(create(f).start(),false);cases++;
}
{
  const f=harness({publicDocument:true,deferPaths:['/api/auth/signup-intents/security']});const first=create(f);first.start();await settle();first.leave();
  f.context.location.search='?plan=scale&interval=annual&entry=pricing';const second=create(f);assert.equal(second.start(),true);await settle();const html=f.nodes.get('ob-signup-experience').innerHTML;
  f.release('/api/auth/signup-intents/security');await settle();assert.equal(f.nodes.get('ob-signup-experience').innerHTML,html);assert.equal(f.context.OBSignupRuntime.state.selected,'scale');assert.equal(f.confirms,0);second.leave();cases++;
}
{
  const f=harness({publicDocument:true});f.session.setItem('ob_signup_entry_v1',JSON.stringify({email:'handoff@example.invalid',marketing:true}));const owner=create(f);owner.start();await settle();
  assert.equal(f.nodes.get('ob-join-account-email').value,'handoff@example.invalid');assert.equal(f.nodes.get('ob-join-marketing').checked,true);assert.equal(f.session.getItem('ob_signup_entry_v1'),null);owner.leave();cases++;
}
{
  const f=harness({publicDocument:true});f.session.setItem('ob_t','synthetic-existing-token');assert.equal(create(f).start(),false);assert.equal(f.requests.length,0);cases++;
}
for(const [search,approval] of [['',false],['?entry=pricing',false],['?entry=pricing',true]]){
  const f=harness({publicDocument:true,offerFailures:1,approval});f.context.location.search=search;const owner=create(f);owner.start();await settle();
  assert.equal(f.nodes.get('ob-join-retry-catalog').hidden,false);assert.equal(f.stripeInstances.length,0);
  f.nodes.get('ob-join-retry-catalog').onclick();await settle();
  assert.equal(f.nodes.get('ob-join-retry-catalog').hidden,true);
  assert.equal(f.nodes.has('ob-join-entry-form'),search!==''&&!approval);
  if(!search&&!approval)assert.equal(f.stripeInstances.length,1);
  owner.leave();cases++;
}
{
  const f=harness();f.start();await settle();f.context.OB_SIGNUP_EXPERIENCE.leave();
  f.context.location.search='?resume=1&native_signup=1';assert.equal(f.context.OB_SIGNUP_EXPERIENCE.ownsRoute(),true,'native classification independent of active lifecycle');
  f.context.OB_SIGNUP_EXPERIENCE.sync();await settle();assert.match(f.nodes.get('ob-signup-experience').innerHTML,/Welcome back/);f.context.OB_SIGNUP_EXPERIENCE.leave();cases++;
}
for(const [options,key] of [[{deferToken:true},'confirmation-token'],[{deferConfirm:true},'confirm'],[{deferPaths:['/api/auth/signup-intents/fixture/complete']},'/api/auth/signup-intents/fixture/complete']]){
  const f=harness({...options,publicDocument:true});const owner=create(f);owner.start();await settle();fill(f);await f.nodes.get('ob-join-account-email').onblur();const pending=submit(f);await settle();
  const confirms=f.confirms,writes=countWrites(f);owner.leave();f.release(key);await pending;await settle();
  assert.equal(f.confirms,confirms);assert.equal(countWrites(f),writes);assert.equal(f.commits,0);assert.equal(f.nodes.get('ob-signup-experience').innerHTML,'');assert.equal(create(f).start(),false);cases++;
}
for(const tokenKey of ['ob_t','ownlybiz_token','ob_client_token']){
  const f=harness({publicDocument:true,deferPaths:['/api/billing/public-offer']});let handed=0;const owner=f.context.OB_SIGNUP_EXPERIENCE.create({scope:f.context.document,public:true,onNative:()=>handed++});owner.start();await settle();f.session.setItem(tokenKey,'synthetic-changed-auth');f.release('/api/billing/public-offer');await settle();
  assert.equal(handed,1);assert.equal(countWrites(f),0);assert.equal(f.stripeInstances.length,0);assert.equal(f.nodes.get('ob-signup-experience').innerHTML,'');cases++;
}
{
  const f=harness({verification:'complete',deferPaths:['/api/auth/signup-intents/verify']});f.start();await settle();f.context.OB_SIGNUP_EXPERIENCE.leave();f.release('/api/auth/signup-intents/verify');await settle();assert.equal(f.commits,0);assert.equal(f.context.location.assigned,undefined);cases++;
}
{
  const f=harness({publicDocument:true,securityRequired:true});const owner=create(f);owner.start();await settle();assert.equal(f.scripts.length,1);owner.leave();assert.equal(f.scripts[0].removed,true);assert.equal(f.scripts[0].onload,null);assert.equal(countWrites(f),0);await settle();cases++;
}
{
  const f=harness({publicDocument:true,securityRequired:true});let callbacks,removed=0;f.context.turnstile={render:(_node,options)=>{callbacks=options;return 7;},remove:id=>{assert.equal(id,7);removed++;}};const owner=create(f);owner.start();await settle();assert.ok(callbacks);owner.leave();assert.equal(removed,1);callbacks.callback('late-token');callbacks['error-callback']();await settle();assert.equal(countWrites(f),0);assert.equal(f.nodes.get('ob-signup-experience').innerHTML,'');cases++;
}
{
  const f=harness({publicDocument:true});const owner=create(f);owner.start();await settle();fill(f);await f.nodes.get('ob-join-account-email').onblur();owner.leave();const before=countWrites(f);
  f.context.OB_SIGNUP_EXPERIENCE.sync();await settle();assert.match(f.nodes.get('ob-signup-experience').innerHTML,/Your signup is saved/);assert.equal(countWrites(f),before,'valid capability reentry only reads status');assert.equal(f.session.getItem('ob_signup_recovery_required_v1'),null);f.context.OB_SIGNUP_EXPERIENCE.leave();cases++;
}
{
  const f=harness({saved:true,serverState:'prepared'});f.start();await settle();f.context.OB_SIGNUP_EXPERIENCE.leave();assert.equal(f.session.getItem('ob_signup_recovery_required_v1'),null,'native idle exit never forces email recovery');assert.equal(f.session.getItem('ob_signup_view_departed_v1'),null);cases++;
}
for(const completePayload of [{state:'checkout'},{state:'verification_required',dashboard_available:false},{state:'complete',login_required:true}]){
  const f=harness({saved:true,resumeCheckout:true,serverState:'checkout',recoverySteps:[],completePayload});
  f.session.setItem('ob_signup_view_departed_v1',JSON.stringify({id:'fixture',confirmationAttempted:true}));
  f.start();await settle();assert.equal(countWrites(f),0);assert.equal(f.confirms,0);assert.ok(f.nodes.get('ob-join-continue-saved'));
  await f.nodes.get('ob-join-continue-saved').onclick();await settle();assert.equal(f.confirms,0,'uncertain prior confirmation must never repeat');assert.equal(f.requests.filter(r=>r.path.endsWith('/complete')).length,1,'explicit Continue performs one server reconciliation');
  assert.equal(f.requests.some(r=>r.path.endsWith('/checkout')),false);assert.equal(f.commits,0);
  assert.match(f.nodes.get('ob-signup-experience').innerHTML,completePayload.state==='checkout'?/Your signup is saved/:completePayload.state==='complete'?/Sign in to your account/:/Check your email/);
  f.context.OB_SIGNUP_EXPERIENCE.leave();cases++;
}
console.log('PASS public signup lifecycle: '+cases+' cases; entry modes, selected plan, owned cancellation, late callbacks, recovery and no replay.');
