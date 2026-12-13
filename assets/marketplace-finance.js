(function () {
  'use strict';
  function node(tag, text, className) {
    var element = document.createElement(tag);
    if (text != null) element.textContent = text;
    if (className) element.className = className;
    return element;
  }
  function money(value) {
    return value == null ? 'Unavailable' : new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' }).format(value / 100);
  }
  function input(form, label, type, value) {
    var wrapper = node('label', label), field = node('input');
    field.type = type || 'text';
    field.value = value == null ? '' : value;
    wrapper.append(field); form.append(wrapper);
    return field;
  }
  function select(form, label, choices) {
    var wrapper = node('label', label), field = node('select');
    choices.forEach(function (choice) {
      var option = node('option', choice[1]); option.value = choice[0]; field.append(option);
    });
    wrapper.append(field); form.append(wrapper);
    return field;
  }

  function build(options, container) {
    var inline=!!container, disposed=false, section="overview", selectedMember=null, baseline=null,activeForm=null;
    var pendingCommands = new Map();
    var previous = document.activeElement;
    var dialog = node(inline?'section':'dialog', null, 'ob-finance'), main = node('div', null, 'ob-finance-inner');
    var heading = node('h1', options.membershipId ? 'Your reader earnings' : 'Reader finances');
    heading.id = 'ob-finance-heading'; dialog.setAttribute('aria-labelledby', heading.id);
    var close = node('button', 'Close finances', 'secondary'); close.type = 'button';
    close.onclick = function () { dialog.close(); };
    var status = node('p'); status.role = 'status'; status.setAttribute('aria-live', 'polite');
    var content = node('div'), mode = ['test','live'].includes(options.mode)?options.mode:(inline?null:'test'), model = null, busy = false;
    function amount(value){return (mode==='test'?'TEST · ':'')+money(value);}
    function formState(){return JSON.stringify(Array.from(content.querySelectorAll('form input,form select,form textarea')).map(function(n){return[n.name,n.type,n.value,n.checked];}));}
    function dirty(){return baseline!==null&&baseline!==formState();}
    if(!inline)main.append(close);
    main.append(heading, node('p', 'Clear statements for each reader. Test and live money are always separate.'), status, content);
    dialog.append(main);(container||document.body).append(dialog);
    if(!inline){dialog.addEventListener('close', function () { dialog.remove(); previous?.focus(); });dialog.showModal();}

    async function perform(task) {
      if (disposed || busy || !dialog.isConnected) return;
      busy = true; dialog.setAttribute('aria-busy', 'true');
      var disabledBefore = new Map();
      function lockControls() {
        dialog.querySelectorAll('button,input,select,textarea').forEach(function (control) {
          if (!disabledBefore.has(control)) disabledBefore.set(control, control.disabled);
          control.disabled = true;
        });
      }
      lockControls();
      var observer = new MutationObserver(lockControls);
      observer.observe(dialog, { childList: true, subtree: true });
      try { await task(); }
      catch (error) {
        var feedback = activeForm?.querySelector('[data-feedback]') || status;
        feedback.textContent = (error.code==='marketplace_payout_evidence_mismatch'||error.message==='marketplace_payout_evidence_mismatch')?'Enter the exact reserved payout amount and a payment date of today or earlier. Your entries are still here.':error.message || 'We could not complete that action. Your entries are still here.';
        feedback.role = 'alert';
      }
      finally {
        busy = false; dialog.removeAttribute('aria-busy');
        observer.disconnect();
        disabledBefore.forEach(function (disabled, control) { control.disabled = disabled; });
      }
    }
    function button(label, task, secondary) {
      var result = node('button', label, secondary ? 'secondary mp-btn' : 'mp-btn mp-btn--primary'); result.type = 'button';
      result.onclick = function () { perform(task); }; return result;
    }
    function allowed(key) { return model.capabilities[key]?.effective === true; }
    function memberName(id) { return model.members.find(function (m) { return m.id === id; })?.name || 'Former reader'; }
    function drafts(){return Array.from(content.querySelectorAll('form')).filter(function(f){return f!==activeForm;}).map(function(f){return{key:f.dataset.financeKey,fields:Array.from(f.querySelectorAll('input,select,textarea')).map(function(n){return{value:n.value,checked:n.checked};})};});}
    function restoreDrafts(saved){saved.forEach(function(d){var form=Array.from(content.querySelectorAll('form')).find(function(f){return f.dataset.financeKey===d.key;});if(form)Array.from(form.querySelectorAll('input,select,textarea')).forEach(function(n,i){if(d.fields[i]){n.value=d.fields[i].value;n.checked=d.fields[i].checked;}});});}
    async function refreshPreservingDrafts(){var preserved=drafts();await reload();restoreDrafts(preserved);}
    async function command(value) {
      var payload = Object.assign({ expertId: options.expertId, membershipId: options.membershipId || null, mode: mode }, value);
      var key = JSON.stringify(payload);
      if(!pendingCommands.has(key)) pendingCommands.set(key, crypto.randomUUID());
      await options.api('/marketplace-finance/command', Object.assign({ operationId: pendingCommands.get(key) }, payload));
      await refreshPreservingDrafts();
      pendingCommands.delete(key); status.textContent = 'Saved. Your statement reflects this action.';
    }
    function form(title, description) {
      var result = node('form', null, 'ob-finance-card mp-card');result.dataset.financeKey=title; result.append(node('h2', title), node('p', description)); return result;
    }
    function submit(form, label, task) {
      var action = node('button', label); action.type = 'submit'; var feedback=node('p'); feedback.dataset.feedback=''; feedback.role='status'; form.append(action,feedback);
      form.onsubmit = function (event) { event.preventDefault(); if (form.reportValidity()){activeForm=form;perform(task).finally(function(){activeForm=null;});} };
    }

    function renderPolicies() {
      var section = node('section'); section.append(node('h2', 'Commission terms'));
      model.policies.filter(function (p) { return p.mode === mode; }).forEach(function (policy) {
        var card = node('article', null, 'ob-finance-card mp-card');
        card.append(node('h3', (policy.membershipId ? memberName(policy.membershipId) : 'Business default') + ' · ' + (policy.service || 'All human services')),
          node('p', 'Reader receives ' + ((10000 - policy.marketplaceBps) / 100) + '%. Business retains ' + (policy.marketplaceBps / 100) + '% of fulfilled cash, before payment-provider and Ownlybiz fees. Reader amounts are rounded down to the cent. Any fraction stays with the business.'),
          node('p', 'Applies to new work from ' + new Date(policy.effectiveAt * 1000).toLocaleString() + '. Existing bookings keep their accepted terms.'));
        if (policy.withdrawnAt) card.append(node('p','Withdrawn before taking effect.'));
        else if (model.role === 'owner') {
          var eligibleMembers = model.members.filter(function(member){return member.status==='active' && (!policy.membershipId || member.id===policy.membershipId);});
          var acceptedMembers = new Set((model.acceptances||[]).filter(function(entry){return entry.policyId===policy.id;}).map(function(entry){return entry.membershipId;}));
          card.append(node('p',eligibleMembers.filter(function(member){return acceptedMembers.has(member.id);}).length+' of '+eligibleMembers.length+' current readers accepted.'));
          if(policy.effectiveAt*1000>Date.now() && allowed('commission_policies')){
            card.append(button('Withdraw scheduled terms',function(){
              var confirm=node('dialog',null,'mpo-dialog'), heading=node('h2','Withdraw these scheduled commission terms?');
              confirm.setAttribute('aria-label',heading.textContent);
              var cancel=node('button','Keep scheduled terms'),withdraw=node('button','Withdraw commission terms');
              cancel.onclick=function(){confirm.close();};
              withdraw.onclick=function(){confirm.close();perform(function(){return command({type:'withdrawPolicy',policyId:policy.id,membershipId:policy.membershipId||null});});};
              confirm.append(heading,node('p','The currently effective terms and previously accepted work keep their original shares.'),cancel,withdraw);
              confirm.addEventListener('close',function(){confirm.remove();},{once:true});dialog.append(confirm);confirm.showModal();cancel.focus();
            },true));
          }
        }
        else if (model.role === 'reader' && policy.effectiveAt*1000<=Date.now()) {
          var accepted = model.acceptances.some(function (a) { return a.policyId === policy.id && a.membershipId === options.membershipId; });
          if (accepted) card.append(node('p', 'You accepted these terms.'));
          else if (allowed('reader_earnings')) {
            var check = input(card, 'I understand and accept these terms for new work.', 'checkbox');
            card.append(button('Accept terms', async function () {
              if (!check.checked) throw Error('Please confirm that you accept these terms.');
              await command({ type: 'acceptPolicy', policyId: policy.id, confirm: true });
            }));
          }
        }
        section.append(card);
      });
      if (!section.querySelector('article')) section.append(node('p', 'No commission terms have been published for this mode yet.'));
      content.append(section);
      if (model.role !== 'owner' || !allowed('commission_policies')) return;
      var editor = form('Set prospective terms', 'Changes apply to new commitments only. Readers explicitly accept their terms. AI and no-show time do not create reader earnings.');
      var who = select(editor, 'Apply to', [['', 'Business default']].concat(model.members.filter(function (m) { return m.status === 'active'; }).map(function (m) { return [m.id, m.name]; })));
      var service = select(editor, 'Service', [['', 'All human services'], ['chat', 'Chat'], ['voice', 'Voice'], ['video', 'Video'], ['written', 'Written readings'], ['group', 'Groups']]);
      var percentage = input(editor, 'Marketplace share (%)', 'number', 20); percentage.min = '0'; percentage.max = '100'; percentage.step = '0.01'; percentage.required = true;
      var sharePreview = node('p');
      function renderSharePreview() {
        var share = Number(percentage.value);
        sharePreview.textContent = Number.isFinite(share) && share >= 0 && share <= 100
          ? 'Reader share: ' + (100-share) + '%. On $100 of fulfilled paid service, the reader earns ' + amount(Math.round((100-share)*100)) + ' and the marketplace retains ' + amount(Math.round(share*100)) + ' before separate fees.'
          : 'Enter a Marketplace share from 0% to 100%.';
      }
      percentage.addEventListener('input',renderSharePreview);renderSharePreview();editor.append(sharePreview);
      var zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      var effective = input(editor, 'Applies from (' + zone + ', leave blank for now)', 'datetime-local');
      function localTimestamp(date){return new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16);}
      effective.min=localTimestamp(new Date());
      effective.max=localTimestamp(new Date(Date.now()+730*86400000));
      submit(editor, 'Publish new terms', async function () {
        var bps = Math.round(Number(percentage.value) * 100), at = effective.value ? Math.floor(new Date(effective.value).getTime() / 1000) : null;
        if (at!==null && (!Number.isSafeInteger(at) || at*1000<Date.now() || at*1000>Date.now()+730*86400000)) throw Error('Choose a future time within two years, or leave it blank to apply now.');
        await command({ type: 'policy', membershipId: who.value || null, service: service.value || null, marketplaceBps: bps, effectiveAt: at });
      }); content.append(editor);
    }

    function payoutReady(balance){return Object.prototype.hasOwnProperty.call(balance,'payoutAvailableCents')?balance.payoutAvailableCents:balance.availableCents;}
    // The overview is a read-only projection of recorded statements. All payment
    // commands stay in the existing selected-reader statement and action forms.
    function renderOwnerOverview() {
      var rows=(model.statements||[]).filter(function(row){return row.mode===mode;}),overview=node('div',null,'mpo-money-overview');
      function cents(value){return Number.isSafeInteger(value)?value:null;}
      function total(key){if(!rows.length)return 0;var values=rows.map(function(row){return cents(row[key]);});if(values.some(function(value){return value===null;}))return null;var value=values.reduce(function(sum,n){return sum+n;},0);return cents(value);}
      function go(next,member){section=next;selectedMember=member||null;render();}
      function sectionCard(title,cls){var box=node('section',null,'mp-card '+cls),head=node('div',null,'mpo-money-card-head');head.append(node('h2',title));box.append(head);return{box:box,head:head};}
      function date(value){var at=Number(value);if(!Number.isFinite(at)||at<=0)return 'Date not recorded';var d=new Date(at*1000);return Number.isNaN(+d)?'Date not recorded':d.toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'});}
      var notice=node('p',mode==='test'?'You are looking at TEST money. These figures are separate from live money.':'You are looking at live money. TEST records are kept separate.','mpo-money-notice');notice.setAttribute('role','note');overview.append(notice);
      var tiles=node('div',null,'mpo-money-tiles');
      [['Client paid','grossCents','Before refunds'],['Business share after refunds, before fees','businessShareCents','After share reversals'],['Readers earned','earnedCents','Reversed: '+amount(total('reversedCents'))],['Owed to readers','dueCents','Recorded balance still owed'],['On hold','heldCents','Reserved: '+amount(total('reservedCents'))],['Ready to pay readers','payoutAvailableCents','After the saved payout controls']].forEach(function(item){var tile=node('section',null,'mp-card mpo-money-tile');tile.append(node('span',item[0],'mpo-money-label'),node('strong',amount(total(item[1])),'mpo-money-value'),node('small',item[2],'mpo-money-note'));tiles.append(tile);});overview.append(tiles);
      var readers=sectionCard('What you owe each reader','mpo-money-readers');readers.head.append(button('Payout controls',function(){go('controls');},true));
      var wrap=node('div',null,'mpo-money-table-wrap'),table=node('table',null,'mpo-money-table'),thead=node('thead'),header=node('tr');
      ['Reader','Earned','Paid','On hold','Owed','Ready to pay','Statement'].forEach(function(label){var th=node('th',label);th.scope='col';header.append(th);});thead.append(header);table.append(thead);var tbody=node('tbody');
      rows.forEach(function(row){var tr=node('tr'),identity=node('th',null,'mpo-money-reader');identity.scope='row';identity.dataset.label='Reader';identity.append(node('strong',memberName(row.membershipId)),node('small','Reserved: '+amount(cents(row.reservedCents)),'mpo-money-note'));tr.append(identity);
        [['Earned','earnedCents'],['Paid','paidCents'],['On hold','heldCents'],['Owed','dueCents'],['Ready to pay','payoutAvailableCents']].forEach(function(pair){var cell=node('td');cell.dataset.label=pair[0];cell.append(node('span',amount(cents(row[pair[1]]))));if(pair[1]==='earnedCents')cell.append(node('small','Reversed: '+amount(cents(row.reversedCents)),'mpo-money-note'));tr.append(cell);});
        var action=node('td',null,'mpo-money-row-action');action.dataset.label='Statement';action.append(button('View statement and payment',function(){go('statement',row.membershipId);}));tr.append(action);tbody.append(tr);
      });table.append(tbody);
      if(rows.length){var foot=node('tfoot'),tr=node('tr'),label=node('th','Total');label.scope='row';tr.append(label);[['Earned','earnedCents'],['Paid','paidCents'],['On hold','heldCents'],['Owed','dueCents'],['Ready to pay','payoutAvailableCents']].forEach(function(pair){var cell=node('td',amount(total(pair[1])));cell.dataset.label=pair[0];tr.append(cell);});tr.append(node('td'));foot.append(tr);table.append(foot);}
      wrap.append(table);readers.box.append(wrap);if(!rows.length)readers.box.append(node('p','No recorded reader statements in this mode yet.','mpo-money-empty'));
      readers.box.append(node('p','Recorded statement totals, with reversals shown separately. Ready to pay uses the saved payout controls; reservations and money on hold remain visible.','mpo-money-footnote'));overview.append(readers.box);
      var lower=node('div',null,'mpo-money-lower'),activity=sectionCard('Recent recorded activity','mpo-money-activity');activity.head.append(button('Reader payments',function(){go('payments');},true));
      var events=[];(model.sources||[]).filter(function(row){return row.mode===mode;}).forEach(function(row){var settled=Number.isFinite(Number(row.earnedAt))&&Number(row.earnedAt)>0,earned=cents(row.readerCents),reversed=cents(row.reversedReaderCents),net=settled&&earned!==null&&reversed!==null?cents(earned-reversed):null;events.push({at:settled?Number(row.earnedAt):0,name:memberName(row.membershipId),label:settled?'Reader earnings':'Earnings being prepared',value:net,detail:(row.service||row.work?.type||'Recorded work')+(settled&&reversed>0?' · reversal recorded':''),status:!settled?'Being prepared':row.heldCents>0?'On hold':reversed>0?'Adjusted':'Earned'});});
      (model.payouts||[]).filter(function(row){return row.mode===mode;}).forEach(function(row){var label=row.status==='owner_recorded'?'Paid outside Ownlybiz':row.status==='paid'?'Funds left business':row.status==='approved'?'Reserved':row.status==='record_reversed'?'Outside-payment record corrected':row.status==='canceled'?'Reservation canceled':row.statusLabel||'Payment status being checked';events.push({at:Number(row.correctedAt||row.recordedAt||row.paidAt||row.approvedAt)||0,name:memberName(row.membershipId),label:label,value:cents(row.amountCents),detail:row.status==='owner_recorded'?'Recorded by the business; bank receipt is not verified.':row.status==='paid'?'This does not verify receipt by the reader’s bank.':row.status==='approved'?'Reserved against recorded reader earnings.':'See the payment record for details.',status:label});});
      events.sort(function(a,b){return b.at-a.at;});var list=node('ol',null,'mpo-money-events');events.slice(0,6).forEach(function(event){var li=node('li',null,'mpo-money-event'),copy=node('div',null,'mpo-money-event-copy');copy.append(node('strong',event.label+' · '+event.name),node('small',event.detail,'mpo-money-note'));li.append(node('time',date(event.at),'mpo-money-event-date'),copy,node('strong',amount(event.value),'mpo-money-event-value'));list.append(li);});activity.box.append(list);if(!events.length)activity.box.append(node('p','Recorded earnings and payment activity will appear here.','mpo-money-empty'));lower.append(activity.box);
      var terms=sectionCard('Commission terms','mpo-money-terms'),current=new Map(),clock=Date.now()/1000;
      (model.policies||[]).filter(function(policy){return policy.mode===mode&&!policy.withdrawnAt&&Number(policy.effectiveAt)<=clock;}).forEach(function(policy){var key=JSON.stringify([policy.membershipId||null,policy.service||null,policy.currency||'usd']),prior=current.get(key);if(!prior||Number(policy.effectiveAt)>Number(prior.effectiveAt))current.set(key,policy);});
      var currentPolicies=Array.from(current.values()).sort(function(a,b){return Number(b.effectiveAt)-Number(a.effectiveAt);});currentPolicies.slice(0,3).forEach(function(policy){var copy=node('div',null,'mpo-money-term'),share=Number.isSafeInteger(policy.marketplaceBps)&&policy.marketplaceBps>=0&&policy.marketplaceBps<=10000?((10000-policy.marketplaceBps)/100)+'%':'Being prepared';copy.append(node('strong',policy.membershipId?memberName(policy.membershipId):'Business default'),node('p','Reader share: '+share+' · '+(policy.service||'All human services')),node('small','Effective '+date(policy.effectiveAt),'mpo-money-note'));terms.box.append(copy);});if(!currentPolicies.length)terms.box.append(node('p','No current commission terms in this mode.','mpo-money-empty'));if(currentPolicies.length>3)terms.box.append(node('p','More reader-specific terms are available in Commission terms.','mpo-money-note'));
      terms.box.append(node('p','New terms apply to new work. Existing commitments keep their accepted terms.','mpo-money-note'),button('Review commission terms',function(){go('terms');},true));lower.append(terms.box);overview.append(lower);content.append(overview);
    }
    function renderBalances() {
      var balancesSection = node('section'); balancesSection.append(node('h2', model.role === 'owner' ? 'What is owed' : 'Your statement'));
      var statements = model.statements.filter(function (s) { return s.mode === mode&&(!inline||!selectedMember||s.membershipId===selectedMember); });
      if (!statements.length) balancesSection.append(node('p', 'No earnings yet. Delivered, paid human work will appear here.'));
      if(model.role==='owner'&&statements.length){var totals=node('dl',null,'ob-finance-metrics');[['Ready to pay','payoutAvailableCents'],['Already reserved','reservedCents'],['On hold','heldCents'],['Recovery balance','recoveryCents']].forEach(function(item){var values=statements.map(function(balance){return balance[item[1]];});var total=values.every(Number.isSafeInteger)?values.reduce(function(sum,value){return sum+value;},0):null;totals.append(node('dt',item[0]),node('dd',amount(Number.isSafeInteger(total)?total:null)));});balancesSection.append(totals);}
      statements.forEach(function (balance) {
        var card = node('article', null, 'ob-finance-card mp-card'); card.append(node('h3', memberName(balance.membershipId)));if(inline&&section!=='statement')card.append(button('View statement and payment',function(){selectedMember=balance.membershipId;section='statement';render();},true));
        var grid = node('dl', null, 'ob-finance-metrics');
        [['Earned', balance.earnedCents], ['Reversed', balance.reversedCents], ['Paid', balance.paidCents], ['Owed', balance.dueCents], ['On hold', balance.heldCents],
          ['Reserved', balance.reservedCents], ['Ready to pay', payoutReady(balance)], ['Recovery balance', balance.recoveryCents]].forEach(function (item) {
          grid.append(node('dt', item[0]), node('dd', amount(item[1])));
        }); card.append(grid);
        var payoutAvailable=Object.prototype.hasOwnProperty.call(balance,'payoutAvailableCents')?balance.payoutAvailableCents:balance.availableCents;
        card.append(node('p','Payment method: '+(balance.preferredPayoutMethod==='automatic'?'Connected provider':'Outside payment recorded by business')+'. Minimum payment: '+amount(balance.minimumPayoutCents||0)+'. Retained balance: '+amount(balance.reserveCents||0)+'. Eligible for a new payment: '+amount(payoutAvailable)+'. These controls do not reduce what is owed.'));
        if ((!inline||section==='statement') && model.role === 'owner' && payoutAvailable > 0 && (allowed('manual_payouts') || allowed('automatic_payouts'))) {
          var payment = form('Reserve a payment', 'A reservation prevents a second payment of the same earnings. Recording an outside payment does not move money.');
          payment.dataset.financeKey='reserve:'+balance.membershipId;var reserveAmount = input(payment, 'Amount in USD', 'number', (payoutAvailable / 100).toFixed(2)); reserveAmount.min = (Math.max(1,balance.minimumPayoutCents||0) / 100).toFixed(2); reserveAmount.max = (payoutAvailable / 100).toFixed(2); reserveAmount.step = '0.01'; reserveAmount.required = true;
          var choices = [];
          if (allowed('manual_payouts')) choices.push(['manual', 'Record a payment made outside Ownlybiz']);
          if (allowed('automatic_payouts')) choices.push(['automatic', 'Review and send with connected provider']);
          var method = select(payment, 'How to pay', choices);
          var preferred=model.preferences?.find(function(p){return p.mode===mode;});if(preferred&&choices.some(function(c){return c[0]===preferred.payout_method;}))method.value=preferred.payout_method;
          submit(payment, 'Reserve amount', function () { return command({ type: 'approvePayout', membershipId: balance.membershipId,
            amountCents: Math.round(Number(reserveAmount.value) * 100), payoutMethod: method.value }); });
          card.append(payment);
        }
        balancesSection.append(card);
      }); content.append(balancesSection);
    }

    async function reviewProvider(payout,card){
      var result=await options.api('/marketplace-finance/provider/preview',{payoutId:payout.id});
      var review=node('div',null,'ob-finance-card mp-card');
      review.append(node('h3','Review this payment'),node('p',result.statusText),node('p','Business debit: '+amount(result.debitCents)+' · Reader credit: '+amount(result.creditCents)+' · Estimated fee: '+(result.feeCents==null?'Not yet known':amount(result.feeCents))));
      if(result.canRetry)review.append(button('Retry this same confirmed payment',async function(){await options.api('/marketplace-finance/provider/retry',{operationId:result.operationId,quoteHash:result.quoteHash,confirm:true});await refreshPreservingDrafts();}));
      if(result.state==='previewed')review.append(button('Confirm this exact payment',async function(){
        await options.api('/marketplace-finance/provider/confirm',{operationId:result.operationId,quoteHash:result.quoteHash,confirm:true});
        await refreshPreservingDrafts();status.textContent='Submitted to your provider. Its outcome will be reconciled before another payment can use these earnings.';
      }));card.append(review);
    }

    function renderPayments() {
      var section = node('section'); section.append(node('h2', 'Reader payments'));
      model.payouts.filter(function (p) { return p.mode === mode&&(!selectedMember||p.membershipId===selectedMember); }).forEach(function (payout) {
        var card = node('article', null, 'ob-finance-card mp-card');
        card.append(node('h3', memberName(payout.membershipId) + ' · ' + amount(payout.amountCents)), node('p',payout.status==='owner_recorded'?'Paid outside Ownlybiz':payout.payoutMethod==='automatic'&&payout.status==='paid'?'Sent through Stripe · '+payout.status:payout.status==='approved'?'Reserved':payout.statusLabel));
        if(model.role==='owner'&&payout.payoutMethod==='automatic'&&payout.status==='unknown'&&allowed('automatic_payouts'))card.append(button('Review reserved provider payment',function(){return reviewProvider(payout,card);}));
        if(model.role==='owner'&&payout.payoutMethod==='automatic'&&payout.status!=='approved')card.append(button('Refresh provider status',async function(){await options.api('/marketplace-finance/provider/refresh',{payoutId:payout.id});await refreshPreservingDrafts();},true));
        if (payout.status === 'paid') card.append(node('small', 'Funds left the business. This does not verify receipt by the reader’s bank.'));
        if (payout.status === 'owner_recorded') card.append(node('small', 'Recorded by the business from its outside-payment evidence.'));
        if (model.role === 'owner' && payout.status === 'approved') {
          card.append(button('Cancel reservation', function () { return command({ type: 'cancelPayout', payoutId: payout.id, reason: 'owner_canceled_reservation' }); }, true));
          if (payout.payoutMethod === 'manual') {
            var evidence = form('Record the completed payment', 'Enter the original payment reference. This evidence is retained; corrections add a new entry.');
            evidence.dataset.financeKey='record:'+payout.id;var reference = input(evidence, 'Bank or provider reference', 'text'); reference.required = true; reference.maxLength = 200;
            var method = select(evidence, 'Payment method', [['bank_transfer', 'Bank transfer'], ['check', 'Check'], ['other', 'Other outside payment']]);
            var paid = input(evidence, 'Payment date and time', 'datetime-local'); paid.required = true;
            submit(evidence, 'Record completed payment', function () { return command({ type: 'recordManual', payoutId: payout.id,
              amountCents: payout.amountCents, reference: reference.value, method: method.value, paidAt: Math.floor(new Date(paid.value).getTime() / 1000) }); }); card.append(evidence);
          } else if (allowed('automatic_payouts')) card.append(button('Review provider payment',function(){return reviewProvider(payout,card);}));
        }
        if (model.role === 'owner' && payout.status === 'owner_recorded') {
          var correction = form('Correct this record', 'Use this only when the recorded outside payment was incorrect. It does not reverse a real bank transfer.');
          correction.dataset.financeKey='correct:'+payout.id;var reason = select(correction, 'Correction reason', [['payment_not_completed', 'Payment did not complete'], ['incorrect_evidence', 'Incorrect evidence recorded']]);
          submit(correction, 'Add correcting entry', function () { return command({ type: 'correctManual', payoutId: payout.id, reason: reason.value }); }); card.append(correction);
        }
        section.append(card);
      });
      if(!section.querySelector('article')) section.append(node('p','No reader payments reserved or recorded yet.'));
      content.append(section);
    }

    function renderProvider() {
      if(model.role==='owner'){
        var connections=node('section');connections.append(node('h2','Provider connections'),button('View or disconnect saved connections',async function(){
          var result=await options.api('/marketplace-finance/provider/connections');
          result.connections.filter(function(c){return c.mode===mode;}).forEach(function(c){
            var row=node('article',null,'ob-finance-card mp-card');row.append(node('h3','Connection '+c.revision+' · '+c.mode),node('p',c.disabled?'Disabled for new submissions':c.webhookVerified?'Signed webhook verified':'Webhook verification needed'));
            if(!c.disabled)row.append(button('Disable new submissions',async function(){var result=await options.api('/marketplace-finance/provider/disconnect',{connectionId:c.id});status.textContent=result.message;await refreshPreservingDrafts();},true));connections.append(row);
          });
        },true));content.append(connections);
      }
      if (model.payoutSetup?.effective !== true) return;
      if (!model.payoutSetup.sendingEnabled) content.append(node('p', 'Set up provider payments now. Sending stays unavailable until Ownlybiz verifies support for this provider; your existing balances are unchanged.', 'ob-finance-notice'));
      if (model.role === 'reader') {
        var setup = form('Set up your reader payouts', 'Add your bank details securely with Stripe. Only you can manage your payout destination. Completing setup does not make a payment.');
        var country = select(setup, 'Bank account country', [['US', 'United States — USD bank account']]);
        submit(setup, 'Continue securely with Stripe', async function () {
          var result = await options.api('/marketplace-finance/provider/recipient', { expertId: options.expertId, membershipId: options.membershipId, mode: mode, country: country.value });
          var target = new URL(result.url); if (target.protocol !== 'https:' || !['accounts.stripe.com','connect.stripe.com'].includes(target.hostname)) throw Error('The secure setup link could not be verified.');
          location.assign(target.href);
        }); content.append(setup); return;
      }
      var connect = form('1. Connect your business payout account', 'Use the Stripe account that receives this marketplace’s client payments. It needs Global Payouts and a funded US or UK financial account in the selected mode. Reader payments currently support US bank accounts in USD. Your key is encrypted and never shown again. Ownlybiz’s fees stay separate from your reader commission.');
      var key = input(connect, 'Restricted key (' + mode + ')', 'password'); key.autocomplete = 'new-password'; key.required = true;
      var financial = input(connect, 'Stripe financial account ID', 'text'); financial.required = true;
      function webhookSetup(connection){
        var setup=form('2. Verify payment updates',connection.webhookVerified?'This webhook is verified. Existing operations keep this connection.':'Create the dedicated Stripe webhook first, then save its signing secret. Sending stays disabled until a signed canonical event is verified.');
        var base=String(window.OWNLYBIZ_API_URL||window._OB_BACKEND||'').replace(/\/$/,'');
        setup.append(node('p','Endpoint: '+base+connection.webhookPath),node('p','Select the PayoutIntent and OutboundPayment event families for this exact '+mode+' sender account.'));
        if(!connection.webhookVerified){var secret=input(setup,'Webhook signing secret','password');secret.autocomplete='new-password';secret.required=true;
          submit(setup,'Save webhook secret',async function(){var value=secret.value;secret.value='';var result=await options.api('/marketplace-finance/provider/webhook',{connectionId:connection.id||connection.connectionId,secret:value});value='';status.textContent=result.message;});}
        content.append(setup);
      }
      connect.append(node('p', '3. Each reader then opens Reader earnings in their own dashboard and adds their bank details with Stripe. You review and approve each payment before it is sent.'));
      connect.append(button('Manage saved connections',async function(){var result=await options.api('/marketplace-finance/provider/connections');result.connections.filter(function(c){return c.mode===mode;}).forEach(webhookSetup);},true));
      submit(connect, 'Verify and save connection', async function () {
        var values = { mode: mode, key: key.value, financialAccountId: financial.value };
        key.value = '';
        var result = await options.api('/marketplace-finance/provider/connect', values); values.key = '';webhookSetup(result);
        status.textContent = result.sendingEnabled ? 'Business identity verified. Payments still require a verified recipient and your exact confirmation.' : 'Business identity verified. Complete the webhook setup below; sending also requires provider contract verification.';
      }); content.append(connect);
    }

    function renderSources(){
      var box=node('section',null,'ob-finance-card mp-card');box.append(node('h2','Statement line items'),node('p','Each line comes from recorded work. Active session estimates are not settled earnings.'));
      var wrap=node('div',null,'mpo-table-wrap'), table=node('table',null,'mpo-statement-table'), head=node('thead'), headings=node('tr');
      ['Date','Work','Client paid','Reader share','Business share before refunds and fees','Refunded','Ownlybiz fee','Processing fee','Status'].forEach(function(label){headings.append(node('th',label));});
      head.append(headings); table.append(head);
      var body=node('tbody'), sources=(model.sources||[]).filter(function(line){return line.mode===mode&&line.membershipId===selectedMember;});
      sources.forEach(function(line){
        var row=node('tr'), date=line.earnedAt?new Date(line.earnedAt*1000).toLocaleDateString():'Pending';
        var status=line.reversedReaderCents>0?'Adjusted':line.heldCents>0?'On hold':line.earnedAt?'Earned':'Pending';
        [date,line.service||line.work?.type||'Recorded work',amount(line.grossCents ?? line.basisCents),amount(line.readerCents),amount(line.businessShareCents ?? line.ownerCents),amount(line.reversedBasisCents ?? line.grossReversedCents),amount(line.applicationFeeCents),line.processorFeeCents==null?'See payment provider':amount(line.processorFeeCents),status].forEach(function(value){row.append(node('td',value));});
        body.append(row);
      });
      table.append(body);wrap.append(table);box.append(wrap);
      var fees=(model.sessionFees||[]).filter(function(fee){return fee.mode===mode&&fee.membershipId===selectedMember&&fee.sourceCount>1;});
      if(fees.length){
        var list=node('ul');box.append(node('h3','Ownlybiz fees shared across line items'),list);
        fees.forEach(function(fee){list.append(node('li','Session '+fee.sessionId+' · '+amount(fee.applicationFeeCents)+' across '+fee.sourceCount+' line items'));});
      }
      if(!sources.length)box.append(node('p','Recorded paid work will appear here.'));
      content.append(box);
    }
    function render() {
      content.replaceChildren();
      if(!mode){content.append(node('p','The business payment mode is not yet known. Reload after payment setup is available.'));baseline=formState();return;}
      var controls = node('div', null, 'ob-finance-controls');
      var chooser = select(controls, 'Money mode', [['test', 'Test — no live money'], ['live', 'Live money']]); chooser.value = mode;
      chooser.onchange = function () {var next=chooser.value;function choose(){mode=next;selectedMember=null;render();}if(dirty()&&inline&&options.confirmDiscard){chooser.value=mode;options.confirmDiscard(choose);return;}if(dirty()&&!window.confirm('Discard unsaved Money changes?')){chooser.value=mode;return;}choose();};
      controls.append(button('Reload statement',function(){if(dirty()&&inline&&options.confirmDiscard){options.confirmDiscard(function(){perform(reload);});return;}return reload();},true));
      if (model.role === 'owner' && allowed('financial_exports')) controls.append(button('Download statement', async function () {
        var data = await options.api('/marketplace-finance/export?expertId=' + encodeURIComponent(options.expertId));
        var url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
        var link = node('a'); link.href = url; link.download = 'reader-finance-statement.json'; link.click(); setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      }, true)); content.append(controls);
      if(model.reconciliationNeedsSupport)content.append(node('p','Payment reconciliation needs support. Review the affected statement before making a payment.','ob-finance-notice'));
      if (model.reconciliationPending) content.append(node('p', 'Recent work or payment changes are being reconciled. Available balances and new payments are paused until that finishes.', 'ob-finance-notice'));
      content.append(node('p', model.feeStatus, 'ob-finance-note mp-status-line'));
      if((!inline||section==='controls')&&model.role==='owner'&&(allowed('manual_payouts')||allowed('automatic_payouts'))){
        var preference=form('Payout controls · '+mode,'Choose defaults for new reservations. The retained balance stays owed to each reader. Existing reservations are unchanged, and every send still needs your explicit confirmation.');
        var choices=[];
        if(allowed('manual_payouts'))choices.push(['manual','Outside payment recorded by business']);
        if(allowed('automatic_payouts'))choices.push(['automatic','Connected provider — requires verified setup']);
        var method=select(preference,'Default method',choices);
        var saved=model.preferences?.find(function(p){return p.mode===mode;});
        if(saved&&choices.some(function(c){return c[0]===saved.payout_method;}))method.value=saved.payout_method;
        var minimum=input(preference,'Minimum payment per reader (USD)','number',(Number(saved?.minimum_payout_cents||0)/100).toFixed(2));
        var reserve=input(preference,'Reader balance to retain (USD)','number',(Number(saved?.reserve_cents||0)/100).toFixed(2));
        [minimum,reserve].forEach(function(field){field.min='0';field.step='0.01';field.required=true;});
        preference.append(node('p','Example: with $100 available, a $20 retained balance allows up to $80 to be reserved. A $25 minimum keeps smaller amounts owed until you change these controls or enough earnings accumulate.'));
        submit(preference,'Save payout controls',async function(){
          await options.api('/marketplace-finance/preferences',{mode:mode,payoutMethod:method.value,
            minimumPayoutCents:Math.round(Number(minimum.value)*100),reserveCents:Math.round(Number(reserve.value)*100),
            expectedRevision:Number(saved?.revision||0),operationId:crypto.randomUUID()});
          await refreshPreservingDrafts();
        });content.append(preference);
      }
      if(inline){
        var nav=node('nav',null,'mpo-finance-tabs');nav.setAttribute('aria-label','Money sections');[['overview','Overview'],['payments','Reader payments'],['terms','Commission terms'],['controls','Payout controls'],['provider','Provider setup']].forEach(function(pair){var b=button(pair[1],function(){function choose(){section=pair[0];selectedMember=null;render();}if(dirty()&&options.confirmDiscard){options.confirmDiscard(choose);return;}choose();},true);b.setAttribute('aria-pressed',String(section===pair[0]));nav.append(b);});controls.after(nav);
        if(section==='overview'&&model.role==='owner')renderOwnerOverview();else if(section==='overview'||section==='statement')renderBalances();
        if(section==='statement')renderSources();
        if(section==='payments'||section==='statement')renderPayments();
        if(section==='terms')renderPolicies();
        if(section==='provider')renderProvider();
      }else{renderBalances();if(window.OB_MARKETPLACE_PAYOUT_BATCHES)window.OB_MARKETPLACE_PAYOUT_BATCHES.mount({root:content,model:model,mode:mode,expertId:options.expertId,api:options.api,perform:perform,reload:reload});renderPolicies();renderPayments();renderProvider();}
      baseline=formState();
    }
    async function reload() {
      status.role = 'status'; status.textContent = 'Loading your statement…';
      var result = await options.api('/marketplace-finance/statement?expertId=' + encodeURIComponent(options.expertId)
        + (options.membershipId ? '&membershipId=' + encodeURIComponent(options.membershipId) : ''));
      if (disposed||!dialog.isConnected) return;
      model = result;if(!mode&&['test','live'].includes(result.paymentMode))mode=result.paymentMode;render(); status.textContent = 'Statement updated.';
    }
    perform(reload);
    return {isDirty:dirty,dispose:function(){disposed=true;dialog.remove();}};
  }
  function open(options){return build(options,null);}
  function mount(container,options){return build(options,container);}
  function closeAll(){document.querySelectorAll('dialog.ob-finance').forEach(function(dialog){dialog.close();});}
  window.addEventListener('pagehide',closeAll);
  function registerContext(){if(window.OB_CLIENT_CONTEXT&&typeof window.OB_CLIENT_CONTEXT.register==='function')window.OB_CLIENT_CONTEXT.register('marketplace-finance',{teardown:closeAll,changed:closeAll,credentialRotated:closeAll});}
  registerContext();if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',registerContext,{once:true});
  window.OB_MARKETPLACE_FINANCE = { open: open, mount:mount, closeAll:closeAll };
})();
