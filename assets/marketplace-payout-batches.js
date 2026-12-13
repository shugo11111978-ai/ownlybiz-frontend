(function(){
 'use strict';
 function node(tag,text,cls){var n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;}
 function money(cents){return new Intl.NumberFormat(undefined,{style:'currency',currency:'USD'}).format(cents/100);}
 function amount(value){if(!/^\d+(?:\.\d{1,2})?$/.test(value))throw Error('Use a dollar amount with up to two decimal places.');var cents=Math.round(Number(value)*100);if(!Number.isSafeInteger(cents)||cents<1)throw Error('Choose an amount greater than zero.');return cents;}
 function payable(balance){return Object.prototype.hasOwnProperty.call(balance,'payoutAvailableCents')?balance.payoutAvailableCents:balance.availableCents;}
 function mount(options){
  var model=options.model;if(model.role!=='owner')return;
  var history=node('section',null,'ob-finance-card');history.append(node('h2','Payment batches'),node('p','Loading recent batches…'));options.root.append(history);
  function loadHistory(){
   return options.api('/marketplace-finance/batches?expertId='+encodeURIComponent(options.expertId)).then(function(batches){
    if(!history.isConnected)return;history.replaceChildren(node('h2','Payment batches'));var visible=batches.filter(function(batch){return batch.mode===options.mode;});
    if(!visible.length)history.append(node('p','No payment batches yet. Select reader balances below when you are ready.'));
    var labels={approved:'Reserved — needs your action',processing:'Processing with provider',unknown:'Awaiting provider reconciliation',paid:'Sent by provider',owner_recorded:'Outside payment recorded',record_reversed:'Outside payment record corrected',canceled:'Reservation cancelled',failed:'Payment failed',returned:'Payment returned'};
    visible.forEach(function(batch){var details=node('details');details.append(node('summary',money(batch.totalCents)+' · '+batch.items.length+' readers · '+new Date(batch.approvedAt*1000).toLocaleString()));var list=node('ul');batch.items.forEach(function(item){var name=model.members.find(function(member){return member.id===item.membershipId;})?.name||'Former reader';list.append(node('li',name+' · '+money(item.amountCents)+' · '+(labels[item.status]||item.status)));});details.append(list);history.append(details);});
   }).catch(function(){if(!history.isConnected)return;history.replaceChildren(node('h2','Payment batches'),node('p','Batch history is temporarily unavailable. Your current statement is still shown.'));var retry=node('button','Retry batch history','secondary');retry.type='button';retry.onclick=function(){options.perform(loadHistory);};history.append(retry);});
  }
  loadHistory();
  var rows=model.statements.filter(function(s){return s.mode===options.mode&&payable(s)>0;});
  if(!rows.length||model.reconciliationPending)return;
  var methods=[];if(model.capabilities.manual_payouts?.effective)methods.push(['manual','Record an outside payment']);if(model.capabilities.automatic_payouts?.effective)methods.push(['automatic','Review a provider payment']);if(!methods.length)return;
  var section=node('section',null,'ob-finance-card'),editor=node('div'),review=node('div');review.hidden=true;
  section.append(node('h2','Prepare reader payments'),node('p','Select readers and review one total. Approval reserves every selected amount together. You send or record each payment separately afterward.'),editor,review);
  var selected=[],reviewed=null;
  rows.forEach(function(balance){
   var name=model.members.find(function(m){return m.id===balance.membershipId;})?.name||'Former reader';
   var card=node('fieldset',null,'ob-finance-card');card.append(node('legend',name));
   var checkLabel=node('label','Include '+name),check=node('input');check.type='checkbox';checkLabel.prepend(check);card.append(checkLabel);
   var amountLabel=node('label','Amount for '+name+' (USD)'),field=node('input');field.type='number';field.min=(Math.max(1,balance.minimumPayoutCents||0)/100).toFixed(2);field.max=(payable(balance)/100).toFixed(2);field.step='0.01';field.value=field.max;amountLabel.append(field);card.append(amountLabel);
   var methodLabel=node('label','Payment method for '+name),method=node('select');methods.forEach(function(m){var option=node('option',m[1]);option.value=m[0];method.append(option);});
   var preference=model.preferences?.find(function(p){return p.mode===options.mode;});if(preference&&methods.some(function(m){return m[0]===preference.payout_method;}))method.value=preference.payout_method;
   methodLabel.append(method);card.append(methodLabel,node('p',money(payable(balance))+' eligible for a new payment; '+money(balance.reserveCents||0)+' remains owed as the retained balance.'));editor.append(card);
   selected.push({name: name,balance:balance,check:check,amount:field,method:method});
  });
  var error=node('p');error.setAttribute('role','status');section.append(error);
  var next=node('button','Review selected payments');next.type='button';editor.append(next);
  next.onclick=function(){
   try{
    var items=selected.filter(function(row){return row.check.checked;}).map(function(row){var cents=amount(row.amount.value);if(cents>payable(row.balance))throw Error('The amount for '+row.name+' exceeds the amount eligible under your payout controls.');if(cents<(row.balance.minimumPayoutCents||0))throw Error('The amount for '+row.name+' is below your minimum payment.');return {membershipId:row.balance.membershipId,amountCents:cents,payoutMethod:row.method.value};});
    if(!items.length)throw Error('Select at least one reader.');if(items.length>20)throw Error('Choose up to twenty readers in one batch.');
    var total=items.reduce(function(sum,item){return sum+item.amountCents;},0);if(!Number.isSafeInteger(total))throw Error('This total is too large.');
    reviewed={expertId:options.expertId,mode:options.mode,operationId:crypto.randomUUID(),expectedRevision:model.revision,totalCents:total,items:items,confirm:true};
    review.replaceChildren(node('h3','Review '+items.length+' reader payments'),node('p',options.mode==='test'?'Test mode — no live money':'Live money'),node('p','Total to reserve: '+money(total)));
    items.forEach(function(item){var row=selected.find(function(r){return r.balance.membershipId===item.membershipId;});review.append(node('p',row.name+' · '+money(item.amountCents)+' · '+(item.payoutMethod==='manual'?'Outside payment':'Connected provider')));});
    var back=node('button','Edit selection','secondary');back.type='button';back.onclick=function(){editor.hidden=false;review.hidden=true;reviewed=null;};
    var approve=node('button','Approve and reserve '+money(total));approve.type='button';
    approve.onclick=function(){options.perform(async function(){await options.api('/marketplace-finance/batches',reviewed);await options.reload();});};
    review.append(back,approve);editor.hidden=true;review.hidden=false;error.textContent='';
   }catch(e){error.textContent=e.message;}
  };
  options.root.append(section);
 }
 window.OB_MARKETPLACE_PAYOUT_BATCHES={mount:mount};
})();
