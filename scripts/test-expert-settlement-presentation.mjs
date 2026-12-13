import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import path from 'node:path';

const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const baseline=process.env.OB_SETTLEMENT_UI_BASELINE || path.dirname(new URL('../index.html',import.meta.url).pathname);
const require=createRequire(import.meta.url);
const terms=require(path.join(baseline,'assets/international-direct-payment-terms.js'));
let checks=0;
const equal=(a,b,label)=>{checks++;assert.equal(a,b,label);};
const match=(a,b,label)=>{checks++;assert.match(a,b,label);};
const absent=(a,b,label)=>{checks++;assert.doesNotMatch(a,b,label);};
function declaration(name,last=false){
  const start=last?html.lastIndexOf('function '+name+'('):html.indexOf('function '+name+'(');
  assert(start>=0,name+' exists');let level=0,open=html.indexOf('{',start);
  for(let i=open;i<html.length;i++){
    if(html[i]==='{')level++;
    if(html[i]==='}'&&--level===0)return html.slice(start,i+1);
  }
  assert.fail(name+' body');
}
function harness(){
  let clock=0,timers=[],next=0;
  const nodes=new Map();
  function element(id=''){
    return {id,dataset:{},style:{},textContent:'',innerHTML:'',parentNode:null,attributes:{},
      setAttribute(k,v){this.attributes[k]=v;},querySelector(){return null;},
      insertBefore(node){if(node.parentNode)node.parentNode.removeChild(node);node.parentNode=this;nodes.set(node.id,node);this.firstChild=node;},
      removeChild(node){node.parentNode=null;nodes.delete(node.id);if(this.firstChild===node)this.firstChild=null;},
      remove(){if(this.parentNode)this.parentNode.removeChild(this);}};
  }
  const panel=element('db-panel-sessions');nodes.set(panel.id,panel);
  const sandbox={window:null,console,Object,Number,JSON,Math,Set,Date,Intl,URL,document:{getElementById:id=>nodes.get(id)||null,createElement:()=>element(),
    querySelector:()=>null,querySelectorAll:()=>[]},
    expertSettlementNotices:Object.create(null),expertSettlementNoticeSid:'',
    expertRealtime:{ingest(){},focusedRoomId:'',roomsById:{}},
    activeExpertSessionId:()=>'',expertLiveSurfaceActive:()=>false,
    money:n=>'$'+Number(n||0).toFixed(2),fmt$:n=>'$'+Number(n||0).toFixed(2),
    esc:v=>String(v).replace(/[<>&]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;'}[c])),
    clr:()=>'',ini:()=>'',dt:()=>'',
    toastMsg(message){sandbox.toasts.push(message);},toasts:[],
    markExpertLivePanelEnded(message){sandbox.liveMessage=message;},
    goExpertSessionsPage(){sandbox.navigations++;},navigations:0,
    scheduleExpertPrivateTimer(fn,delay){timers.push({id:++next,at:clock+delay,fn});return next;},
    OB_INTERNATIONAL_DIRECT_PAYMENT_TERMS:terms,
  };
  sandbox.window=sandbox;
  vm.createContext(sandbox);
  for(const name of ['obExpertRecordedSessionPayment','rememberExpertSettlementNotice','renderExpertSettlementNotice','showExpertEndedNotice','applyFinalizedExpertSettlement','_fmtSessionDurationLabel','_renderSessionsList','_renderRecentSessions'])
    vm.runInContext(declaration(name),sandbox);
  sandbox.applyExpertEnded=()=>assert.fail('History finalization must not depend on reopening the live panel');
  return {sandbox,nodes,panel,element,advance(ms){const end=clock+ms;while(true){timers.sort((a,b)=>a.at-b.at||a.id-b.id);if(!timers.length||timers[0].at>end)break;const timer=timers.shift();clock=timer.at;timer.fn();}clock=end;}};
}
const fee={version:'ownly-international-direct-fees-v1-r7',catalog_revision:7,basis_points:160,fixed_cents:0,currency:'usd',processing_included:false,rounding:'nearest_cent_half_up'};
const policy={schema:'ownly-international-direct-payment-v1',mode:'test',expert_id:'expert-ca',connected_account_id:'acct_testCA',account_namespace:'v2',business_country:'CA',charge_currency:'usd',charge_type:'direct',processor_fee_payer:'connected_account',ownlybiz_fee:fee};
const session={id:'ca-paid',status:'ended',settlement_pending:false,channel:'chat',duration_secs:35,total_charged:.58,platform_fee:.01,expert_earned:.57,payment_fee_policy_json:JSON.stringify(policy)};
const initial=JSON.stringify(session);
const {sandbox:s}=harness();
const record=s.obExpertRecordedSessionPayment(session,s.money);
equal(record.amount,'$0.57 USD before Stripe costs','stored share not claimed as final net');
match(record.detail,/after the Ownlybiz fee/);match(record.detail,/Stripe processing, currency conversion/);
absent(record.detail,/Recorded expert earnings|net earnings|payout: /);
equal(JSON.stringify(session),initial,'presentation leaves immutable records unchanged');
for(const amount of [0,.01,15.49,1000])equal(s.obExpertRecordedSessionPayment({...session,expert_earned:amount},s.money).amount,'$'+amount.toFixed(2)+' USD before Stripe costs');
for(const value of [null,undefined,NaN,-1,Infinity,'',false,'0.57'])equal(s.obExpertRecordedSessionPayment({...session,expert_earned:value},s.money).amount,'Payment amount unavailable');
for(const bad of ['{"schema":"ownly-international-direct-payment-v1"',JSON.stringify({...policy,processor_fee_payer:'platform'}),JSON.stringify({...policy,ownlybiz_fee:null})])equal(s.obExpertRecordedSessionPayment({...session,payment_fee_policy_json:bad},s.money).amount,'Payment amount unavailable');
s.OB_INTERNATIONAL_DIRECT_PAYMENT_TERMS=null;
equal(s.obExpertRecordedSessionPayment(session,s.money).amount,'Payment amount unavailable','missing validator never treats direct as legacy');
s.OB_INTERNATIONAL_DIRECT_PAYMENT_TERMS=terms;
const us={id:'us',status:'ended',expert_earned:95.2,payment_fee_policy_json:JSON.stringify({currency:'usd',basis_points:450,fixed_cents:30,processing_included:true})};
equal(s.obExpertRecordedSessionPayment(us,s.money).amount,'$95.20','US amount unchanged');
equal(s.obExpertRecordedSessionPayment(us,s.money).detail,'Recorded expert earnings: $95.20. Bank-payout status stays in Stripe.','US copy unchanged');
equal(s.obExpertRecordedSessionPayment({...us,payment_fee_policy_json:null},s.money).amount,'$95.20','historical legacy unchanged');
for(const mode of ['session_package','prepaid','credit','topup']){
  const item=s.obExpertRecordedSessionPayment({...session,credit_mode:mode},s.money);
  match(item.amount,mode==='session_package'?/Paid upfront/:/Prepaid credit used/);
  absent(item.detail,/Recorded expert earnings|before Stripe costs|\$0\.57/,'redemptions do not invent new card proceeds');
}
const list={innerHTML:''};s._renderSessionsList(list,[session,us]);
match(list.innerHTML,/0\.57 USD before Stripe costs/);match(list.innerHTML,/95\.20/);absent(list.innerHTML,/NaN/);

// Finalization before delayed navigation renders the final state, never its
// earlier pending closure. Finalization after rendering updates immediately.
for(const beforeRender of [true,false]){
  const h=harness(),p={...session,status:'settling',settlement_pending:true,expert_earned:0};
  h.sandbox.showExpertEndedNotice(p,'client');
  if(!beforeRender){h.advance(1550);match(h.nodes.get('ob-client-ended-session-banner').textContent,/finalizing/);}
  h.sandbox.applyFinalizedExpertSettlement(session,session.id);
  if(beforeRender)h.advance(1550);
  const banner=h.nodes.get('ob-client-ended-session-banner');
  match(banner.textContent,/0\.57 USD before Stripe costs/);absent(banner.textContent,/finalizing/);
  equal(banner.dataset.sessionId,session.id);equal(banner.attributes.role,'status');equal(banner.attributes['aria-live'],'polite');
  const previous=h.sandbox.expertSettlementNotices[session.id];
  h.sandbox.rememberExpertSettlementNotice(p,'client');
  equal(h.sandbox.expertSettlementNotices[session.id],previous,'late pending cannot regress terminal');
  h.advance(14000);equal(h.nodes.has('ob-client-ended-session-banner'),false,'final notice expires');
}
{
  const h=harness();h.sandbox.showExpertEndedNotice({...session,status:'settling',settlement_pending:true},'client');h.advance(1550);h.advance(5000);
  h.sandbox.applyFinalizedExpertSettlement(session,session.id);
  h.advance(9000);equal(h.nodes.has('ob-client-ended-session-banner'),true,'old pending timeout cannot remove newer final notice');
  h.advance(5000);equal(h.nodes.has('ob-client-ended-session-banner'),false,'new final timeout removes its own notice');
}
{
  const h=harness(),other={...us,id:'us-new',status:'settling',settlement_pending:true};
  h.sandbox.showExpertEndedNotice({...session,status:'settling',settlement_pending:true},'client');
  h.sandbox.showExpertEndedNotice(other,'client');h.advance(1550);
  const banner=h.nodes.get('ob-client-ended-session-banner');equal(banner.dataset.sessionId,'us-new');
  h.sandbox.applyFinalizedExpertSettlement(session,session.id);
  equal(banner.dataset.sessionId,'us-new','old session final cannot replace another session notice');
  match(banner.textContent,/finalizing/,'newer pending session retains its own truth');
}
{
  const h=harness();h.sandbox.showExpertEndedNotice({...session,status:'settling',settlement_pending:true},'client');
  h.sandbox.expertSettlementNoticeSid='';h.sandbox.expertSettlementNotices=Object.create(null);h.advance(20000);
  equal(h.nodes.size,1,'identity/reset invalidation cannot recreate a private banner');equal(h.sandbox.navigations,0);
}
const ended=declaration('applyExpertEnded',true);
{
  const h=harness();h.sandbox.showExpertEndedNotice({...session,status:'settling',settlement_pending:true},'client');
  h.sandbox.applyFinalizedExpertSettlement({id:session.id,status:'ended',settlement_pending:false,expert_earned:.57},session.id);
  match(h.sandbox.toasts.at(-1),/0\.57 USD before Stripe costs/,'partial final payload retains immutable policy for its toast');
  equal(h.sandbox._obExpertLastSettledSession.payment_fee_policy_json,session.payment_fee_policy_json,'remembered final snapshot retains route authority');
}
{
  const h=harness(),ctx=h.sandbox,labels={};
  Object.assign(ctx,{expertSettlementTracker:{track(){},stop(){}},clearInterval(){},stopExpertTimerKeepDisplay(){},
    setText:(key,value)=>{labels[key]=value;},nextExpertRoomAfterEnd:()=>''});
  ctx.expertRealtime.focusRoom=()=>{};
  vm.runInContext(ended,ctx);
  ctx.showExpertEndedNotice({...session,status:'settling',settlement_pending:true},'client');h.advance(1550);
  ctx._obExpertSettlementUiSid=session.id;
  ctx.applyFinalizedExpertSettlement(session,session.id);
  equal(labels['expert-session-earnings'],'$0.57 USD before Stripe costs','native cleared-live finalization amount');
  equal(labels['expert-net-earnings'],'$0.57 USD before Stripe costs','legacy element id never implies net');
  absent(h.nodes.get('ob-client-ended-session-banner').textContent,/finalizing/,'native final handler updates existing history banner');
  ctx.applyExpertEnded({...session,status:'settling',settlement_pending:true},'late_pending');
  equal(labels['expert-session-earnings'],'$0.57 USD before Stripe costs','native late pending never regresses final labels');
  for(const item of [us,{...session,id:'pkg',credit_mode:'session_package'},{...session,id:'pre',credit_mode:'prepaid'}]){
    ctx.applyExpertEnded(item,'client');
    equal(labels['expert-session-earnings'],ctx.obExpertRecordedSessionPayment(item,ctx.money).amount,'native US/funded session label');
  }
}
match(ended,/rememberExpertSettlementNotice/);match(ended,/renderExpertSettlementNotice\(notice,false\)/);
match(ended,/obExpertRecordedSessionPayment\(sess,money\)\.amount/);
match(declaration('scrubExpertPrivateUi'),/expertSettlementNotices = Object\.create\(null\)/);
match(declaration('resetExpertLivePanelForActiveSession'),/expertSettlementNoticeSid = ''/);
absent(html,/Session ended · Earned:|Session ended - earned:/,'old ended copy removed');
match(html,/All-time recorded share/);absent(html,/>All-time earnings</);
match(html,/After Ownlybiz fees and recorded refunds; separately charged Stripe costs are not deducted\. Not a bank payout\./);
match(html,/Recorded session share/);match(html,/Separately charged Stripe costs are not deducted; check Stripe for final proceeds and payouts\./);
absent(html,/Net expert revenue · last 30 days/,'analytics does not imply Stripe-net');
{
  const h=harness(),label={textContent:'All-time recorded share'},amount={},note={};
  h.sandbox.$$=()=>[{querySelector:selector=>selector==='.kpi-label'?label:selector==='.kpi-value'?amount:note}];
  vm.runInContext(declaration('_applyDashStats'),h.sandbox);
  for(const rows of [[session],[us],[session,us],[]]){
    h.sandbox._applyDashStats({stats:{total_earnings:rows.reduce((sum,row)=>sum+row.expert_earned,0)},recent_sessions:rows});
    match(note.textContent,/separately charged Stripe costs are not deducted/,'US/direct/mixed/unknown aggregation is route-neutral');
    absent(note.textContent,/net earnings|All-time earnings/);
  }
  equal(amount.textContent,'$0.00','empty aggregate remains zero');
}
// Parse every inline classic script in the complete candidate, without running
// the app or opening a browser/network connection.
for(const matchScript of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){
  if(/\bsrc\s*=|\btype\s*=\s*["'](?:application\/ld\+json|application\/json|module)/i.test(matchScript[1]))continue;
  new vm.Script(matchScript[2]);
}
console.log(JSON.stringify({status:'PASS',checks,providerCalls:0,browserActions:0,financialCalculationsChanged:false}));
