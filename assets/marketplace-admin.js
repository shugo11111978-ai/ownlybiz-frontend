(function(root){
  'use strict';
  var mounts=new Set(),limits={reader_seats:'Reader places',human_concurrency:'Human sessions',media_concurrency:'Voice / video sessions',chat_concurrency:'Simultaneous chats across business'};
  var order=['chat','voice','video','bookings','written_readings','packages','groups','ai','reader_accounts','reader_rates','reader_availability','reader_earnings','commission_policies','manual_payouts','automatic_payouts','financial_exports','prepaid_credits','reviews','promotions','free_minutes','calendar_integrations'];
  function esc(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function button(text,action,primary){return '<button type="button" data-admin-action="'+action+'" class="'+(primary?'mp-btn mp-btn--primary':'mp-btn')+'">'+esc(text)+'</button>';}
  function chip(text,tone){return '<span class="mp-chip'+(tone?' mp-chip--'+tone:'')+'">'+esc(text)+'</span>';}
  function date(v){var n=Number(v),d=new Date(n?n*(n<100000000000?1000:1):v);return Number.isFinite(d.getTime())?d.toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}):'Date unavailable';}
  function controller(options){
    mounts.forEach(function(m){if(!m.current())m.dispose();});var host=options.container,disposed=false;var view=host.closest('#view-6');if(view)view.dataset.obMarketplaceAdmin='true';var item={dirty:false,dispose:function(){disposed=true;item.dirty=false;mounts.delete(item);}};mounts.add(item);
    item.current=function(){return !disposed&&host.isConnected&&options.isCurrent();};
    item.status=function(text,error){if(!item.current())return;var n=host.querySelector('[data-admin-status]');if(n){n.textContent=text;n.setAttribute('role',error?'alert':'status');}};
    return item;
  }
  function confirmNavigation(onCommit){
    var active=[...mounts].filter(function(m){return m.current()&&m.dirty;});
    if(!active.length)return true;
    if(!root.confirm('Discard unsaved Marketplace access changes?'))return false;
    var discard=function(){active.forEach(function(m){m.dirty=false;});};
    if(typeof onCommit==='function')onCommit(discard);else discard();
    return true;
  }
  var accountLabels={
    application_review:'Application in review',application_declined:'Application declined',
    approved_awaiting_activation:'Approved · awaiting activation',waiting_approval:'Awaiting approval',
    approved_awaiting_checkout:'Approved · awaiting checkout',awaiting_checkout:'Awaiting checkout',
    suspended:'Suspended',approved:'Approved',live:'Live',review_needed:'Needs review'
  };
  var accountTones={live:'success',approved:'success',suspended:'danger',application_declined:'danger',application_review:'warning',waiting_approval:'warning',review_needed:'warning'};
  var subscriptionTones={past_due:'warning',unpaid:'danger',incomplete:'warning'};
  var stripeFailureLabels={
    account_access:'Stripe could not confirm access to this account',
    account_mismatch:'Saved account details do not match',
    temporarily_unavailable:'Stripe verification is temporarily unavailable',
    mode_not_allowed:'This environment cannot verify live payments'
  };
  var planLabels={launch:'Launch',starter:'Starter',pro:'Pro',scale:'Scale'};
  var subscriptionLabels={active:'Active',trialing:'Trial',past_due:'Past due',unpaid:'Unpaid',incomplete:'Incomplete',canceled:'Canceled',paused:'Paused',pending:'Pending',not_started:'Not started',no_subscription:'No subscription'};
  var reasonLabels={approval:'Review account approval',stripe_missing:'Connect Stripe',stripe_setup:'Finish Stripe setup',stripe_restricted:'Review Stripe restrictions',payout_blocked:'Review blocked payouts',subscription_payment:'Review subscription payment',payment_hold:'Review open payment holds'};
  function knownLabel(labels,key,fallback){
    return Object.prototype.hasOwnProperty.call(labels,key)?labels[key]:fallback;
  }
  function directoryDate(epoch){
    if(!Number.isSafeInteger(epoch)||epoch<=0)return '';
    var stamp=new Date(epoch*1000);
    if(!Number.isFinite(stamp.getTime()))return '';
    return '<time datetime="'+stamp.toISOString()+'">'+esc(stamp.toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'}))+'</time>';
  }
  function saleAmount(sale){
    if(!Number.isSafeInteger(sale.amount_cents)||sale.amount_cents<=0||!(/^[a-z]{3}$/i).test(sale.currency||''))return '';
    var currency=sale.currency.toUpperCase();
    return esc(new Intl.NumberFormat(undefined,{style:'currency',currency:currency,currencyDisplay:'code'}).format(sale.amount_cents/100));
  }
  function customerPayment(payment){
    if(!payment||payment.status!=='paid')return payment&&payment.status==='none'?'No live payments':'Payment history unavailable';
    var amount=saleAmount(payment),paid=directoryDate(payment.paid_at);
    return '<strong>'+(amount||'Live payment recorded')+'</strong><small>'+'Live payment · '+(paid||'date unavailable')+'</small>';
  }
  function subscriptionCell(sub){
    if(!sub)return 'Subscription unavailable';
    var plan=knownLabel(planLabels,sub.plan,''),status=knownLabel(subscriptionLabels,sub.status,'Status unavailable');
    var tone=knownLabel(subscriptionTones,sub.status,'');
    var shown=tone?chip(status,tone):esc(status);
    var first=plan?'<strong>'+plan+'</strong><small>'+shown+'</small>':shown;
    var invoice=sub.last_paid_invoice,paid=invoice&&invoice.status==='paid'&&directoryDate(invoice.paid_at);
    return first+(sub.cancel_scheduled?'<small>Cancellation scheduled'+(directoryDate(sub.ends_at)?' · '+directoryDate(sub.ends_at):'')+'</small>':'')+(paid?'<small>Invoice paid '+paid+'</small>':'');
  }
  function checkedAt(value){
    if(!Number.isSafeInteger(value)||value<=0)return '';
    var stamp=new Date(value*1000);
    if(!Number.isFinite(stamp.getTime()))return '';
    var label=stamp.toLocaleString(undefined,{year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
    return '<time datetime="'+stamp.toISOString()+'">'+esc(label)+'</time>';
  }
  function readinessResult(check,business){
    if(!check)return 'unavailable';
    if(check.status==='not_connected'||check.status==='other_mode')return 'notReady';
    if(!check.fresh||!checkedAt(check.checked_at))return 'unavailable';
    if(check.status==='ready'){
      if(check.mode==='live'){
        if(check.can_take_live_payments===true)return 'ready';
        return check.can_take_live_payments===false?'businessBlocked':'unavailable';
      }
      if(check.mode==='test'){
        if(typeof check.can_take_payments==='boolean')return check.can_take_payments?'ready':'businessBlocked';
        if(!business||typeof business.account_active!=='boolean'||!business.account_status)return 'unavailable';
        return business.account_active&&['approved','live'].includes(business.account_status)?'ready':'businessBlocked';
      }
    }
    return check.status==='setup_required'||check.status==='restricted'?'notReady':'unavailable';
  }
  function stripeCell(b,failed){
    var check=b.stripe_readiness||{},status=check.status,stamp=checkedAt(check.checked_at);
    var mode=check.mode==='live'?'Live':check.mode==='test'?'Test':'';
    var ready=readinessResult(check,b),stale=Boolean(stamp&&!check.fresh&&['ready','setup_required','restricted'].includes(status));
    var label='Not checked',tone='',details=[],canRetry=true;
    if(failed||status==='unavailable'){
      label='Check unavailable';tone='warning';
      details.push(failed?'The recheck could not be completed':knownLabel(stripeFailureLabels,check.reason,'Stripe verification is unavailable'));
    }else if(status==='not_connected'||(!status&&b.stripe_status==='not_connected')){
      label='No Stripe account';details.push('Cannot accept payments');canRetry=false;
    }else if(status==='other_mode'){
      label='Other mode only';details.push(mode?'Cannot accept '+mode.toLowerCase()+' payments':'No account in this mode');canRetry=false;
    }else if(stale){
      label='Check out of date';tone='warning';
      details.push(status==='ready'?'Previously ready':status==='restricted'?'Previously restricted':'Setup was required');
    }else if(ready==='ready'){
      label=mode==='Test'?'Can accept test payments':'Can accept live payments';tone='success';canRetry=false;
    }else if(ready==='notReady'||ready==='businessBlocked'){
      label=mode==='Test'?'Cannot accept test payments':mode==='Live'?'Cannot accept live payments':'Cannot accept payments';
      tone=status==='restricted'||b.account_status==='suspended'?'danger':'warning';canRetry=false;
      if(ready==='businessBlocked'){
        var account=b.account_status==='suspended'?'Ownlybiz account suspended':knownLabel(accountLabels,b.account_status,'');
        if(!account||['live','approved'].includes(b.account_status))account=b.account_active===false?'Ownlybiz account inactive':'Ownlybiz payments unavailable';
        details.push('Stripe ready · '+account);
      }else details.push(status==='restricted'?'Restricted by Stripe':'Setup required');
    }
    if(b.payout_status==='blocked')details.push(stale||failed||status==='unavailable'?'Payouts blocked at last verification':'Payouts blocked');
    var meta=[mode?mode+' mode':'',stamp?(failed?'Prior check ':status==='unavailable'?'Attempted ':'Checked ')+stamp:''].filter(Boolean).join(' · ');
    var previous=status==='unavailable'&&check.last_verified_at!==check.checked_at?checkedAt(check.last_verified_at):'';
    var action=status==='unavailable'||failed?'Retry':'Check';
    return '<div class="mp-stripe-cell">'+chip(label,tone)+details.map(function(item){return '<small>'+esc(item)+'</small>';}).join('')
      +(meta?'<small class="mp-stripe-meta">'+meta+'</small>':'')+(previous?'<small>Last verified '+previous+'</small>':'')
      +(canRetry?'<button type="button" class="mp-stripe-retry" data-stripe-expert="'+esc(b.expert_id)+'">'+action+'<span class="mp-admin-sr"> Stripe for '+esc(b.name||'business')+'</span></button>':'')+'</div>';
  }
  function directoryRow(b,failed){
    var joined=directoryDate(b.created_at);
    var reasons=Array.isArray(b.attention_reasons)?Array.from(new Set(b.attention_reasons.map(function(key){return knownLabel(reasonLabels,key,'Review business details');}))):[];
    var account=knownLabel(accountLabels,b.account_status,'Status unavailable');
    var business='<strong>'+esc(b.name||'Business')+'</strong><small>'+esc(b.slug||'Website address unavailable')+'</small><small>'+(joined?'Joined '+joined:'Join date unavailable')+'</small>'+(b.is_owned_qa?chip('QA fixture'):'');
    if(reasons.length)business+='<ul class="mp-directory-reasons" aria-label="Needs attention">'+reasons.map(function(reason){return '<li>'+esc(reason)+'</li>';}).join('')+'</ul>';
    function cell(label,html){return '<td role="cell" data-label="'+label+'"><div>'+html+'</div></td>';}
    return '<tr role="row">'+cell('Business',business)+cell('Account status',chip(account,knownLabel(accountTones,b.account_status,'')))+cell('Stripe status',stripeCell(b,failed))+cell('Last customer payment',customerPayment(b.last_customer_payment))+cell('Ownlybiz subscription',subscriptionCell(b.subscription))+cell('Details','<button type="button" class="mp-btn" data-business="'+esc(b.expert_id)+'">View<span class="mp-admin-sr"> '+esc(b.name||'business')+'</span></button>')+'</tr>';
  }
  function mountList(options){
    var host=options.container,m=controller(options),cursor='',next=null,seq=0,busy=false;
    var visibleBusinesses=[],checking=false,pendingCheck=null,failedChecks=new Set();
    host.innerHTML='<section class="mp-admin mp-admin-list"><div class="mp-directory-heading"><header class="mp-admin-heading"><h1>Businesses</h1></header>'
      +'<details class="mp-admin-account-setting"><summary>New account approval</summary><label><input type="checkbox" id="ob-starter-approval-toggle" data-admin-approval'+(options.approvalEnabled?' checked':'')+'> Require approval for new signups</label><p>Applies to future signups.</p></details></div>'
      +'<form class="mp-admin-filters"><div class="mp-directory-search"><label>Search businesses<input name="q" type="search" maxlength="200" placeholder="Name, email or website address"></label><button class="mp-btn" type="submit">Search</button></div>'
      +'<label>Sort by<select name="sort" aria-label="Sort by"><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="name_asc">Name A–Z</option><option value="name_desc">Name Z–A</option></select></label>'
      +'<button type="button" class="mp-btn mp-directory-attention" aria-pressed="false" data-admin-attention>Needs attention</button>'
      +'<details class="mp-directory-filters"><summary>More filters</summary><div>'
      +'<label>Account status<select name="status" aria-label="Account status"><option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select></label>'
      +'<label>Stripe account<select name="stripe" aria-label="Stripe account"><option value="all">All Stripe accounts</option><option value="linked">Account on file</option><option value="unlinked">No account on file</option></select></label>'
      +'<label>Marketplace<select name="marketplace" aria-label="Marketplace"><option value="all">All businesses</option><option value="on">Marketplace on</option><option value="off">Marketplace off</option></select></label>'
      +'<label>QA accounts<select name="qa" aria-label="QA accounts"><option value="exclude">Hide QA accounts</option><option value="include">Include QA accounts</option><option value="only">QA accounts only</option></select></label></div></details></form>'
      +'<div class="mp-stripe-tools"><button type="button" class="mp-btn" data-check-stripe-page aria-describedby="mp-stripe-help" disabled>Check Stripe on this page</button><small id="mp-stripe-help">Stripe status updates automatically whenever this page loads.</small><p data-stripe-progress role="status" aria-live="polite" aria-atomic="true"></p></div>'
      +'<p data-admin-status role="status" aria-live="polite"></p><div class="mp-card mp-admin-table-wrap" data-admin-businesses></div><div class="mp-admin-pagination">'+button('First page','first')+button('Next page','next')+'</div></section>';
    var form=host.querySelector('form'), table=host.querySelector('[data-admin-businesses]');
    var filters=new URLSearchParams(new FormData(form)),attention=form.querySelector('[data-admin-attention]');
    attention.addEventListener('click',function(){attention.setAttribute('aria-pressed',String(attention.getAttribute('aria-pressed')!=='true'));apply();});
    host.querySelector('[data-admin-approval]').addEventListener('change',function(e){if(m.current()&&options.onApprovalChange)options.onApprovalChange(e.target.checked);});
    function apply(){
      filters=new URLSearchParams(new FormData(form));
      filters.set('q',filters.get('q').trim());
      if(attention.getAttribute('aria-pressed')==='true')filters.set('attention','needed');
      cursor='';load();
    }
    form.addEventListener('submit',function(event){event.preventDefault();apply();});
    form.addEventListener('change',function(event){if(event.target.tagName==='SELECT')apply();});
    host.querySelector('[data-admin-action=first]').addEventListener('click',function(){cursor='';load();});
    host.querySelector('[data-admin-action=next]').addEventListener('click',function(){if(next){cursor=next;load();}});
    var pageCheck=host.querySelector('[data-check-stripe-page]'),progress=host.querySelector('[data-stripe-progress]');
    pageCheck.addEventListener('click',function(){refreshStripe(visibleBusinesses.slice(),pageCheck);});
    async function refreshStripe(rows,trigger,ticket,attempted){
      if(ticket===undefined)ticket=seq;
      if(!m.current()||busy||ticket!==seq||!rows.length)return;
      if(checking){pendingCheck={rows:rows,trigger:trigger,ticket:ticket,attempted:attempted};return;}
      attempted=attempted||new Set();
      checking=true;lock();
      var position=0,done=0,requestFailures=0,counts={ready:0,notReady:0,unavailable:0};
      function report(){if(m.current()&&ticket===seq)progress.textContent='Checking Stripe · '+done+' of '+rows.length;}
      report();
      async function worker(){
        while(m.current()&&ticket===seq&&position<rows.length){
          var row=rows[position++],id=row.expert_id;
          attempted.add(id);
          try{
            var result=await options.request('/marketplace-access/admin/experts/'+encodeURIComponent(id)+'/stripe-readiness/refresh',{method:'POST',body:{}});
            if(!result||!result.stripe_readiness||typeof result.stripe_readiness.status!=='string')throw Error('Missing Stripe check');
            if(ticket===seq)failedChecks.delete(id);
            var outcome=readinessResult(result.stripe_readiness,row);
            counts[outcome==='businessBlocked'?'notReady':outcome]++;
          }catch(_){if(ticket===seq)failedChecks.add(id);requestFailures++;}
          done++;if(m.current())report();
        }
      }
      await Promise.all([worker(),worker()]);
      checking=false;
      if(!m.current())return;
      if(ticket===seq){
        var summary=requestFailures?(done-requestFailures)+' of '+done+' checks completed':done+(done===1?' business checked':' businesses checked');
        progress.textContent=summary+' · '+counts.ready+' ready · '+counts.notReady+' not ready · '+counts.unavailable+' unavailable'
          +(requestFailures?' · '+requestFailures+(requestFailures===1?' request failed':' requests failed'):'');
        // Read the saved results without starting another Stripe check.
        var reloadTicket=seq+1;
        await load(false);
        if(m.current()&&seq===reloadTicket&&!trigger){
          // A refreshed filter can reveal businesses that were outside the previous page.
          var unchecked=visibleBusinesses.filter(function(row){return !attempted.has(row.expert_id);});
          if(unchecked.length)pendingCheck={rows:unchecked,trigger:null,ticket:seq,attempted:attempted};
        }
        if(m.current()&&seq===reloadTicket&&document.activeElement===document.body&&trigger){
          var replacement=Array.from(table.querySelectorAll('[data-stripe-expert]')).find(function(b){return b.dataset.stripeExpert===trigger.dataset.stripeExpert;});
          (replacement||pageCheck).focus({preventScroll:true});
        }
      }
      if(!m.current())return;
      lock();
      var pending=pendingCheck;pendingCheck=null;
      if(pending&&pending.ticket===seq)refreshStripe(pending.rows,pending.trigger,pending.ticket,pending.attempted);
    }
    function lock(){
      pageCheck.disabled=busy||checking||!visibleBusinesses.length;
      table.querySelectorAll('[data-stripe-expert]').forEach(function(b){b.disabled=busy||checking;});
      host.querySelector('[data-admin-action=next]').disabled=busy||!next;
      host.querySelector('[data-admin-action=first]').disabled=busy||!cursor;
    }
    async function load(autoCheck){
      if(!m.current())return;
      var ticket=++seq,params=new URLSearchParams(filters);
      params.set('limit','25');if(cursor)params.set('cursor',cursor);
      pendingCheck=null;if(autoCheck!==false)progress.textContent='';
      next=null;busy=true;visibleBusinesses=[];lock();table.replaceChildren();table.setAttribute('aria-busy','true');m.status('Loading businesses…');
      try{
      var data=await options.request('/marketplace-access/admin/businesses?'+params);if(!m.current()||ticket!==seq)return;
      if(!data||!Array.isArray(data.businesses)||data.businesses.length>100)throw Error('shape');next=data.next_cursor||null;visibleBusinesses=data.businesses;
      var headers=['Business','Account status','Stripe status','Last customer payment','Ownlybiz subscription','Details'];
      table.innerHTML=data.businesses.length?'<table role="table" aria-label="Businesses"><thead role="rowgroup"><tr role="row">'+headers.map(function(label){return '<th role="columnheader" scope="col">'+label+'</th>';}).join('')+'</tr></thead><tbody role="rowgroup">'+data.businesses.map(function(b){return directoryRow(b,failedChecks.has(b.expert_id));}).join('')+'</tbody></table>':'<p class="mp-directory-empty">No businesses match these filters.</p>';
      table.querySelectorAll('[data-stripe-expert]').forEach(function(n){n.addEventListener('click',function(){var row=visibleBusinesses.find(function(b){return b.expert_id===n.dataset.stripeExpert;});if(row)refreshStripe([row],n);});});
      host.querySelectorAll('[data-business]').forEach(function(n){n.addEventListener('click',function(){var b=data.businesses.find(function(b){return b.expert_id===n.dataset.business;});if(m.current()&&b)options.openBusiness(b.expert_id,b.slug||'',b.name||'Business');});});m.status(data.businesses.length+' businesses on this page'+(next?' · More results available.':'.'));
    }catch(_){if(m.current()&&ticket===seq)m.status('We could not load businesses. Try searching again.',true);}finally{if(m.current()&&ticket===seq){busy=false;table.removeAttribute('aria-busy');lock();}}
      if(m.current()&&ticket===seq&&autoCheck!==false)refreshStripe(visibleBusinesses.slice(),null,ticket);
    }
    return load().then(function(){return m;});
  }
  function mountDetail(options){
    var host=options.container,m=controller(options),id=String(options.expertId||''),endpoint='/marketplace-access/admin/experts/'+encodeURIComponent(id),model=null,base=null,busy=false,seq=0,previewSeq=0,preview=null,previewKey='',timer=null,historyCursor=null,turningOff=false,operation=null;
    var original=[...host.childNodes],overview=document.createElement('section');overview.className='mp-admin-overview';overview.id='mp-admin-overview';original.forEach(function(n){overview.appendChild(n);});
    host.classList.add('mp-admin');host.innerHTML='<header class="mp-admin-heading"><p>Ownlybiz admin · Business</p><h1>'+esc(options.businessName||'Business')+'</h1><p>'+esc(options.slug||'Manage this business')+'</p></header><div class="mp-admin-tabs" role="tablist" aria-label="Business sections"><button type="button" role="tab" id="mp-admin-overview-tab" aria-controls="mp-admin-overview" aria-selected="true" data-admin-tab="overview">Overview</button><button type="button" role="tab" id="mp-admin-access-tab" aria-controls="mp-admin-access" aria-selected="false" data-admin-tab="access">Marketplace access</button></div><section id="mp-admin-access" role="tabpanel" aria-labelledby="mp-admin-access-tab" hidden><p data-admin-status role="status" aria-live="polite">Loading Marketplace access…</p><div data-admin-editor></div></section>';
    overview.setAttribute('role','tabpanel');overview.setAttribute('aria-labelledby','mp-admin-overview-tab');host.appendChild(overview);
    function tab(name){var view=host.closest('#view-6');if(view){if(name==='access')view.dataset.obMarketplaceAdmin='true';else delete view.dataset.obMarketplaceAdmin;}host.querySelectorAll('[data-admin-tab]').forEach(function(n){var on=n.dataset.adminTab===name;n.setAttribute('aria-selected',String(on));n.tabIndex=on?0:-1;});overview.hidden=name!=='overview';host.querySelector('#mp-admin-access').hidden=name!=='access';}
    host.querySelectorAll('[data-admin-tab]').forEach(function(n){n.addEventListener('click',function(){tab(n.dataset.adminTab);});n.addEventListener('keydown',function(e){if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();var name=e.key==='Home'?'overview':e.key==='End'?'access':n.dataset.adminTab==='overview'?'access':'overview';tab(name);host.querySelector('[data-admin-tab='+name+']').focus();}});});
    function n(key){return host.querySelector('[data-admin-field="'+key+'"]');}
    function command(){var features={},ls={};order.forEach(function(k){features[k]=!!n(k).checked;});Object.keys(limits).forEach(function(k){ls[k]=Number(n(k).value);});return {expected_revision:model.revision,operation_id:operation,reason:String(n('reason').value||'').trim(),enabled:turningOff?false:!!n('enabled').checked,admin_features:features,admin_limits:ls};}
    function key(c){return JSON.stringify([c.expected_revision,c.enabled,c.admin_features,c.admin_limits]);}
    function label(k){var plain=String(k).replace(/^(admin_features|admin_limits)\./,'');return limits[plain]||(model&&model.catalog[plain]&&model.catalog[plain].label)||(plain==='enabled'?'Marketplace access':plain.replace(/_/g,' '));}
    function value(v){return typeof v==='boolean'?(v?'On':'Off'):String(v==null?'Not set':v);}
    function changeText(c){return label(c.key)+': '+value(c.before)+' → '+value(c.after);}
    function lock(){if(!m.current()||!model)return;host.querySelectorAll('[data-admin-editor] input,[data-admin-editor] textarea,[data-admin-editor] button,dialog input,dialog textarea,dialog button').forEach(function(e){e.disabled=busy||e.dataset.unavailable==='true';});var save=host.querySelector('[data-admin-action=save]');if(save)save.disabled=busy||!m.dirty||!n('reason').value.trim()||!preview||previewKey!==key(command());var off=host.querySelector('[data-admin-action=turnoff]');if(off)off.disabled=busy||!model.state.enabled;var confirm=host.querySelector('[data-admin-action=confirm-off]');if(confirm)confirm.disabled=busy||!preview||previewKey!==key(command())||!n('reason').value.trim()||n('confirm-name').value!==(options.businessName||'Business');}
    function resultStates(){if(!model)return;order.forEach(function(k){var cell=host.querySelector('[data-admin-result="'+k+'"]');if(!cell)return;var f=model.features[k],allowed=n('enabled').checked&&n(k).checked,selected=!!model.state.owner_features[k],text,tone='';if(k==='calendar_integrations')text="Can't be allowed yet";else if(!allowed)text='Not in your Marketplace access';else if(!selected)text='Not offered by your business';else if(!f.ready)text='Not available yet';else{text=['reader_accounts','reader_rates','reader_availability','reader_earnings','commission_policies','manual_payouts','automatic_payouts','financial_exports'].includes(k)?'Available to your business':'Available to clients';tone='success';}var count=preview&&previewKey===key(command())&&preview.affected_readers&&preview.affected_readers[k];if(f.effective&&!allowed&&Number.isSafeInteger(count)&&count>0){text='Will stop for '+count+' reader'+(count===1?'':'s');tone='';}cell.innerHTML=chip(text,tone);});}
    function changed(){if(!m.current()||!model)return;var c=command();m.dirty=key(c)!==base;operation=null;preview=null;previewKey='';previewSeq++;clearTimeout(timer);host.querySelector('[data-admin-impact]').textContent=m.dirty?'Checking the impact of these changes…':'No unsaved access changes.';resultStates();lock();if(m.dirty)timer=setTimeout(loadImpact,250);}
    function stayText(code){return {active_session_delivery:'Sessions already in progress can continue.',persisted_funded_commitments_with_original_checks:'Confirmed, funded commitments keep their original terms and existing payment and account checks.',read_only_history_and_earnings:'History and earnings remain available to read.',my_practice:'The owner keeps My Practice.',saved_publication_choice:'The owner’s saved website choice is not changed.',records_retained:'Readers and account records stay saved.',history_retained:'History and statements remain available.',earnings_retained:'Existing earnings remain recorded.',publication_unchanged:'The saved website choice is not changed.',my_practice_retained:'The owner keeps My Practice.',funded_commitments_retained:'Existing funded commitments keep their original terms and funding checks.',active_sessions_retained:'Sessions already in progress can continue.'}[code]||String(code).replace(/_/g,' ');}
    function impactHtml(data){function affected(c){var k=String(c.key).replace(/^admin_features\./,'');var value=data.affected_readers&&data.affected_readers[k];return Number.isSafeInteger(value)?value+' active readers have this service selected; availability checks still apply.':k==='enabled'?'New requests and invitations follow this access change.':k.startsWith('admin_limits.')?'Existing readers and commitments remain saved.':'Reader selection count is not available for this feature.';}return '<section class="mp-admin-impact-changes"><h3>What stops or changes</h3><ul class="mp-admin-change-list">'+data.changes.map(function(c){return '<li><strong>'+esc(changeText(c))+'</strong><small>'+esc(c.key==='enabled'&&!c.after?'New Marketplace work and invitations stop.':c.after===false?'New use of this service stops.':c.after===true?'The owner can offer this service when it is available.':'The selected ceiling changes; existing records are kept.')+'</small><small>'+esc(affected(c))+'</small></li>';}).join('')+'</ul></section><p class="mp-admin-muted">'+esc(data.counts.readers)+' active readers · '+esc(data.counts.reader_places_in_use??'Not available')+' reader places in use · '+esc(data.counts.active_sessions)+' active sessions · '+esc(data.counts.scheduled_bookings)+' scheduled bookings</p><section class="mp-admin-impact-stays"><h3>What stays</h3><ul class="mp-admin-stays">'+data.stays.map(function(k){return '<li>'+esc(stayText(k))+'</li>';}).join('')+'</ul></section>';
    }
    async function loadImpact(){if(!m.current()||busy||!m.dirty)return;var ticket=++previewSeq,c=command(),wanted=key(c);try{var data=await options.request(endpoint+'/impact',{method:'POST',body:Object.assign({},c,{operation_id:c.operation_id||root.crypto.randomUUID(),reason:c.reason||'Preview unsaved access changes'})});if(!m.current()||ticket!==previewSeq||wanted!==key(command()))return;if(!data||data.revision!==model.revision||!Array.isArray(data.changes)||!Array.isArray(data.stays)||!data.counts||data.publication_unchanged!==true)throw Error('shape');preview=data;previewKey=wanted;host.querySelector('[data-admin-impact]').innerHTML=impactHtml(data);var dialog=host.querySelector('[data-admin-dialog-impact]');if(dialog)dialog.innerHTML=impactHtml(data);resultStates();lock();}catch(_){if(m.current()&&ticket===previewSeq){preview=null;m.status('The impact could not be checked. Reload saved access before trying again.',true);lock();}}}
    function render(){
      var state=model.state;host.querySelector('[data-admin-editor]').innerHTML='<div class="mp-admin-access-layout"><div class="mp-admin-access-main"><section class="mp-card mp-admin-enabled"><div><h2>Marketplace access</h2><p>These permissions apply to Marketplace readers. The expert’s own services stay controlled by Plan &amp; feature access.</p></div><label><input type="checkbox" role="switch" data-admin-field="enabled"'+(state.enabled?' checked':'')+'><span>Enable Marketplace</span></label></section><section class="mp-card"><h2>What this business may offer</h2><div class="mp-admin-table-wrap"><table><thead><tr><th>Feature</th><th>Allowed</th><th>Platform</th><th>Owner</th><th>Result</th></tr></thead><tbody>'+order.map(function(k){var f=model.features[k],unavailable=k==='calendar_integrations';return '<tr><th scope="row">'+esc(model.catalog[k].label)+'</th><td><input type="checkbox" data-admin-field="'+k+'" aria-label="Allow '+esc(model.catalog[k].label)+'"'+(state.admin_features[k]?' checked':'')+(unavailable?' data-unavailable="true" disabled':'')+'></td><td>'+esc(unavailable?'Not built yet':f.ready?'Ready':'Off on staging')+'</td><td>'+esc(state.owner_features[k]?'Selected':'Not selected')+'</td><td data-admin-result="'+k+'">'+'</td></tr>';}).join('')+'</tbody></table></div></section><section class="mp-card"><h2>Team limits</h2><p>Selected ceilings do not guarantee verified media capacity.</p><div class="mp-admin-limits">'+Object.keys(limits).map(function(k){return '<label>'+esc(limits[k])+'<input type="number" min="1" max="20" step="1" data-admin-field="'+k+'" value="'+state.admin_limits[k]+'"><small>Owner selected '+esc(state.owner_limits[k])+' · Current '+esc(model.effective_limits[k])+'</small></label>';}).join('')+'</div></section></div><aside class="mp-admin-review"><section class="mp-card"><h2>Review before saving</h2><div data-admin-impact>No unsaved access changes.</div><label>Reason for this change<textarea data-admin-field="reason" rows="3" maxlength="500" placeholder="Explain why this access should change"></textarea><small>Saved in the change history.</small></label><div class="mp-admin-actions">'+button('Save changes','save',true)+button('Discard','discard')+button('Reload saved access','reload')+'</div><p>Saving never publishes or unpublishes the owner’s website.</p></section><section class="mp-card"><h2>Change history</h2><ol class="mp-admin-history" data-admin-history></ol>'+button('More changes','history-more')+'</section><section class="mp-card"><h2>Turn Marketplace off</h2><p>Review what stops and what stays before confirming.</p>'+button('Review turning off…','turnoff')+'</section></aside></div>';
      base=key(command());m.dirty=false;preview=null;previewKey='';resultStates();host.querySelectorAll('[data-admin-field]').forEach(function(el){el.addEventListener('input',el.dataset.adminField==='reason'?function(){operation=null;lock();}:changed);el.addEventListener('change',el.dataset.adminField==='reason'?function(){operation=null;lock();}:changed);});
      host.querySelector('[data-admin-action=reload]').addEventListener('click',function(){if(!m.dirty||root.confirm('Discard unsaved changes and reload saved access?'))reload();});host.querySelector('[data-admin-action=save]').addEventListener('click',function(){if(!command().enabled&&model.state.enabled)openTurnOff();else save();});host.querySelector('[data-admin-action=discard]').addEventListener('click',function(){if(!m.dirty||root.confirm('Discard unsaved access changes?')){turningOff=false;render();loadHistory(false);}});host.querySelector('[data-admin-action=turnoff]').addEventListener('click',openTurnOff);host.querySelector('[data-admin-action=history-more]').addEventListener('click',function(){loadHistory(true);});lock();
    }
    async function loadHistory(more){if(!m.current())return;var revision=model.revision;try{var data=await options.request(endpoint+'/history?limit=10'+(more&&historyCursor?'&cursor='+encodeURIComponent(historyCursor):''));if(!m.current()||model.revision!==revision)return;if(!data||!Array.isArray(data.items)||data.items.length>100)throw Error('shape');historyCursor=data.next_cursor||null;var html=data.items.map(function(row){return '<li><small>'+esc(date(row.at))+' · '+esc(row.actor_name||'Platform admin')+'</small><strong>'+esc(row.changes.map(changeText).join('; ')||'Access reviewed')+'</strong><p>'+esc(row.reason)+'</p></li>';}).join('');var node=host.querySelector('[data-admin-history]');if(more)node.insertAdjacentHTML('beforeend',html);else node.innerHTML=html||'<li>No changes recorded yet.</li>';host.querySelector('[data-admin-action=history-more]').hidden=!historyCursor;}catch(_){if(m.current())host.querySelector('[data-admin-history]').textContent='Change history is temporarily unavailable.';}}
    function closeDialog(){var dialog=host.querySelector('dialog');if(dialog){dialog.close();dialog.remove();}turningOff=false;if(model.state.enabled)n('enabled').checked=true;changed();host.querySelector('[data-admin-action=turnoff]').focus();}
    function openTurnOff(){if(!m.current()||busy||!model.state.enabled)return;turningOff=true;var dialog=document.createElement('dialog');dialog.className='mp-admin-dialog';dialog.setAttribute('aria-labelledby','mp-admin-off-title');dialog.innerHTML='<h2 id="mp-admin-off-title">Turn Marketplace off for '+esc(options.businessName||'Business')+'?</h2><p>Review this business’s current work and the changes below.</p><div data-admin-dialog-impact>Checking the impact…</div><label>Reason<textarea data-admin-off-reason rows="2" maxlength="500"></textarea></label><label>Type '+esc(options.businessName||'Business')+' to confirm<input data-admin-field="confirm-name" autocomplete="off"></label><p class="mp-admin-muted">Owner email is not available from this action. No email will be sent.</p><div class="mp-admin-actions">'+button('Keep Marketplace on','cancel-off')+button('Turn Marketplace off','confirm-off',true)+'</div>';host.appendChild(dialog);dialog.querySelector('[data-admin-off-reason]').value=n('reason').value;dialog.querySelector('[data-admin-off-reason]').addEventListener('input',function(e){n('reason').value=e.target.value;operation=null;lock();});n('confirm-name').addEventListener('input',lock);dialog.querySelector('[data-admin-action=cancel-off]').addEventListener('click',closeDialog);dialog.querySelector('[data-admin-action=confirm-off]').addEventListener('click',save);dialog.addEventListener('cancel',function(e){e.preventDefault();closeDialog();});dialog.showModal();changed();lock();}
    async function save(){if(!m.current()||busy||!preview||previewKey!==key(command())||!n('reason').value.trim())return;if(turningOff&&n('confirm-name').value!==(options.businessName||'Business'))return;var c=command();if(c.enabled===false&&model.state.enabled&&!turningOff){openTurnOff();return;}operation=operation||root.crypto.randomUUID();c.operation_id=operation;busy=true;lock();m.status('Saving Marketplace access…');try{var data=await options.request(endpoint,{method:'PUT',body:c});if(!m.current())return;if(!root.OB_MARKETPLACE_PREPARATION.valid(data,id))throw Error('shape');var dialog=host.querySelector('dialog');if(dialog){dialog.close();dialog.remove();}model=data;turningOff=false;operation=null;previewSeq++;render();loadHistory(false);m.status('Marketplace access saved. The owner’s saved website choice is unchanged.');}catch(_){m.status('Access was not confirmed saved. Reload saved access before retrying.',true);preview=null;}finally{if(m.current()){busy=false;lock();}}}
    async function reload(){if(!m.current())return;var ticket=++seq;busy=true;lock();try{var data=await options.request(endpoint);if(!m.current()||ticket!==seq)return;if(!root.OB_MARKETPLACE_PREPARATION.valid(data,id))throw Error('shape');model=data;turningOff=false;operation=null;render();loadHistory(false);m.status('Saved Marketplace access loaded.');}catch(_){m.status('Marketplace access could not be loaded. Return to the business list and try again.',true);}finally{if(m.current()&&ticket===seq){busy=false;lock();}}}
    var dispose=m.dispose;m.dispose=function(){clearTimeout(timer);previewSeq++;seq++;var view=host.closest('#view-6');if(view)delete view.dataset.obMarketplaceAdmin;dispose();};tab('overview');reload();return m;
  }
  function disposeAll(){mounts.forEach(function(m){m.dispose();});document.querySelectorAll('[data-ob-marketplace-admin]').forEach(function(n){delete n.dataset.obMarketplaceAdmin;});}
  root.OB_MARKETPLACE_ADMIN={mountList:mountList,mountDetail:mountDetail,confirmNavigation:confirmNavigation,dispose:disposeAll};
  root.addEventListener('beforeunload',function(e){if([...mounts].some(function(m){return m.current()&&m.dirty;})){e.preventDefault();e.returnValue='';}});
  if(root.OB_CLIENT_CONTEXT&&root.OB_CLIENT_CONTEXT.register)root.OB_CLIENT_CONTEXT.register('marketplace-admin',{teardown:disposeAll,changed:disposeAll,credentialRotated:disposeAll});
})(window);
