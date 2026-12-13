(function(root,factory){
  var api=factory(typeof module==='object'&&module.exports?require('./payment-country-policy.js'):root.OB_PAYMENT_COUNTRY_POLICY,root);if(typeof module==='object'&&module.exports)module.exports=api;else root.OB_ADMIN_COUNTRY_POLICY=api;
})(typeof window!=='undefined'?window:globalThis,function(countryPolicy,runtime){
  'use strict';
  function esc(value){return String(value==null?'':value).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  var DEPLOYMENT_MODE = 'test';
  var DEPLOYMENT_API = 'https://ownlybiz-backend-production.up.railway.app';
  function runtimeMode(root){return root&&root.OWNLYBIZ_IS_STAGING===true?'test':root&&root.OWNLYBIZ_IS_STAGING===false?'live':null;}
  function valid(data){
    return !!(data&&['test','live'].includes(data.mode)&&data.features&&data.features.country_controls===true
      &&data.environment===(data.mode==='test'?'staging':'production')&&Number.isSafeInteger(data.revision)&&data.revision>=0
      &&typeof data.international_charging_enabled==='boolean'&&data.existing_accounts==='unchanged'
      &&Array.isArray(data.countries)&&data.countries.length&&data.countries.length<=300
      &&data.countries.every(function(row,index,rows){return row&&/^[A-Z]{2}$/.test(row.code)&&typeof row.label==='string'
        &&['requested_enabled','stripe_confirmed','effective_enabled','runtime_ready'].every(function(key){return typeof row[key]==='boolean';})
        &&Array.isArray(row.blockers)&&row.blockers.every(function(item){return item&&typeof item.code==='string'&&typeof item.message==='string';})
        &&(!row.effective_enabled||(row.requested_enabled&&row.stripe_confirmed&&row.runtime_ready&&row.blockers.length===0))
        &&(!row.effective_enabled||countryPolicy&&countryPolicy.valid(row.fee_disclosure,row.code)&&row.fee_disclosure.charging_enabled===true
          &&(row.fee_disclosure.international_direct_disclosure?data.international_charging_enabled===true:row.code==='US'))
        &&rows.findIndex(function(item){return item.code===row.code;})===index;}));
  }
  function label(row){return row.effective_enabled?'Available for new experts':row.requested_enabled?'Requested · not available yet':'Closed for new experts';}
  function apiBase(root){
    if(runtimeMode(root)!==DEPLOYMENT_MODE)return '';
    try{var url=new URL(root.OWNLYBIZ_API_URL||root._OB_BACKEND||'');var local=DEPLOYMENT_MODE==='test'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname);if(url.username||url.password||url.search||url.hash||url.pathname!=='/'||(local?!['http:','https:'].includes(url.protocol):url.protocol!=='https:'||url.port||url.origin!==DEPLOYMENT_API))return '';return url.origin;}catch(_){return '';}
  }
  function mount(options){
    var host=options.container,model=null,reviewed=null,operation=null,busy=false,uncertain=false,query='',onlySelected=true;
    var expectedMode=runtimeMode(runtime);
    function accepts(data){return expectedMode===DEPLOYMENT_MODE&&runtimeMode(runtime)===expectedMode&&valid(data)&&data.mode===expectedMode;}
    function current(){return host.isConnected&&runtimeMode(runtime)===expectedMode&&expectedMode===DEPLOYMENT_MODE&&options.isCurrent();}
    // Navigation does not end an authenticated operation. Settle its result for
    // the same owner even while this panel is hidden, but never after a change
    // of administrator or mount. In particular, retain an uncertain publish's
    // operation ID so returning to this screen cannot issue a new mutation.
    function owned(){return host.isConnected&&runtimeMode(runtime)===expectedMode&&expectedMode===DEPLOYMENT_MODE&&(options.isOwnerCurrent?options.isOwnerCurrent():options.isCurrent());}
    function node(key){return host.querySelector('[data-country-admin="'+key+'"]');}
    function status(text,error){if(!owned()||!node('status'))return;node('status').textContent=text;node('status').setAttribute('role',error?'alert':'status');}
    function lock(value){busy=value;host.querySelectorAll('input,button,textarea').forEach(function(el){el.disabled=value||uncertain;});if(node('publish'))node('publish').disabled=value||!reviewed;}
    function clearReview(){if(busy||uncertain)return;reviewed=null;operation=null;node('publish').disabled=true;node('review').replaceChildren();status('Unsaved choices. Preview before publishing.');}
    function rows(){return model.countries.map(function(row){
      return '<section class="ob-country-row" data-country-code="'+row.code+'"><div class="ob-country-row-head"><h4>'+esc(row.label)+' <small>('+row.code+')</small></h4><span class="ob-country-state">'+label(row)+'</span></div>'
        +'<div class="ob-country-checks"><label><input type="checkbox" data-country-field="requested_enabled"'+(row.requested_enabled?' checked':'')+'>Allow new experts from '+esc(row.label)+'</label>'
        +'<label><input type="checkbox" data-country-field="stripe_confirmed"'+(row.stripe_confirmed?' checked':'')+'>Stripe '+(model.mode==='test'?'sandbox':'live-mode')+' onboarding enabled for '+esc(row.label)+'</label></div>'
        +'<p>'+ (row.runtime_ready?'Payment integration readiness checks passed.':'Payment integration is not ready for this country. A saved request cannot override this safeguard.')+'</p>'
        +(row.blockers.length?'<ul class="ob-country-blockers">'+row.blockers.map(function(item){return '<li>'+esc(item.message)+'</li>';}).join('')+'</ul>':'')+'</section>';
    }).join('');}
    function filter(){query=node('search').value.trim().toLowerCase();onlySelected=node('selected').checked;var count=0;host.querySelectorAll('[data-country-code]').forEach(function(el){var row=model.countries.find(function(item){return item.code===el.dataset.countryCode;}),selected=el.querySelector('[data-country-field="requested_enabled"]').checked||el.querySelector('[data-country-field="stripe_confirmed"]').checked;el.hidden=!(row.label.toLowerCase().includes(query)||row.code.toLowerCase().includes(query))||(onlySelected&&!selected);if(!el.hidden)count++;});node('count').textContent=count+' countries shown';}
    function render(){
      host.innerHTML='<div class="admin-card ob-country-admin"><h3>Supported business countries</h3><p>'+(model.mode==='test'?'Staging · Stripe test mode':'Production · Stripe live mode')+' · saved revision '+model.revision+'. This environment has its own policy; the other environment is not changed here.</p>'
        +'<p class="ob-country-warning">Stripe settings do not sync automatically. Confirm only countries you enabled in this Stripe '+(model.mode==='test'?'sandbox':'live account')+'. Requested access becomes available only when country, published payment-fee and integration checks all pass. These choices do not complete an individual expert’s Stripe verification.</p>'
        +'<p>Disabling a country stops new expert admission and new Stripe account creation. It does not disconnect existing experts, change their agreed fees or interrupt existing obligations.</p>'
        +'<div class="ob-country-controls"><label class="ob-country-search">Find a country<input data-country-admin="search" type="search" autocomplete="off" placeholder="Country name or code" value="'+esc(query)+'"></label><label><input data-country-admin="selected" type="checkbox"'+(onlySelected?' checked':'')+'>Show requested or Stripe-confirmed countries only</label></div><p data-country-admin="count" role="status"></p>'
        +'<div data-country-admin="rows">'+rows()+'</div><label>Reason for change<textarea data-country-admin="reason" rows="2" minlength="3" maxlength="500" placeholder="Why are these country choices changing?"></textarea></label>'
        +'<div class="ob-country-actions"><button type="button" class="admin-action-btn" data-country-admin="preview">Preview country changes</button><button type="button" class="admin-action-btn" data-country-admin="publish" disabled>Publish reviewed countries</button><button type="button" class="admin-action-btn" data-country-admin="reload">Reload saved countries</button></div>'
        +'<p data-country-admin="status" role="status" aria-live="polite"></p><div data-country-admin="review"></div><details><summary>Country-policy history</summary><button type="button" class="admin-action-btn" data-country-admin="history">Load country history</button><div data-country-admin="history-list"></div></details></div>';
      node('search').oninput=filter;node('selected').onchange=filter;node('reason').oninput=clearReview;
      host.querySelectorAll('[data-country-field]').forEach(function(el){el.onchange=clearReview;});
      node('preview').onclick=preview;node('publish').onclick=publish;node('reload').onclick=load;node('history').onclick=history;filter();
    }
    function draft(){var changes=[];host.querySelectorAll('[data-country-code]').forEach(function(el){var row=model.countries.find(function(item){return item.code===el.dataset.countryCode;}),requested=el.querySelector('[data-country-field="requested_enabled"]').checked,confirmed=el.querySelector('[data-country-field="stripe_confirmed"]').checked;if(requested!==row.requested_enabled||confirmed!==row.stripe_confirmed)changes.push({code:row.code,requested_enabled:requested,stripe_confirmed:confirmed});});return {expected_revision:model.revision,changes:changes};}
    async function preview(){
      if(!current()||busy||uncertain)return;
      try{
        reviewed=null;operation=null;
        var body=draft(),reason=node('reason').value.trim();
        if(reason.length<3)throw Error('Add a reason before previewing.');
        if(!body.changes.length)throw Error('Choose at least one country change.');
        lock(true);status('Checking the exact country changes…');
        var result=await options.request('/api/country-policy/admin/preview',{method:'POST',body:body});
        if(!owned())return;
        if(!accepts(result.proposed)||!result.preview_hash||result.proposed.revision!==model.revision+1||result.proposed.environment!==model.environment)throw Error('Country preview could not be verified. Reload saved countries.');
        reviewed={body:body,reason:reason,hash:result.preview_hash};
        node('review').innerHTML='<h4>Review revision '+result.proposed.revision+'</h4>'+body.changes.map(function(change){
          var row=result.proposed.countries.find(function(item){return item.code===change.code;});
          if(!row)throw Error('The preview is missing a changed country.');
          return '<div class="ob-country-row"><strong>'+esc(row.label)+': '+label(row)+'</strong><p>Requested: '+(row.requested_enabled?'On':'Off')+' · Stripe '+(model.mode==='test'?'sandbox':'live-mode')+' confirmed: '+(row.stripe_confirmed?'Yes':'No')+'</p>'+row.blockers.map(function(item){return '<p>'+esc(item.message)+'</p>';}).join('')+'</div>';
        }).join('')+'<p>Only this '+(model.mode==='test'?'staging':'production')+' country policy changes. Existing expert accounts, payment commitments and the other environment remain unchanged.</p>';
        status('Preview ready. Review availability and blockers before publishing.');
      }catch(error){if(owned()){reviewed=null;operation=null;status(error.message,true);}}
      finally{if(owned())lock(false);}
    }
    async function publish(){
      if(!current()||busy||!reviewed)return;
      if(!operation)operation=Object.assign({},reviewed.body,{reason:reviewed.reason,preview_hash:reviewed.hash,operation_id:'country_'+crypto.randomUUID()});
      lock(true);status('Publishing the reviewed country policy…');
      try{
        var result=await options.request('/api/country-policy/admin/publish',{method:'PUT',body:operation});
        if(!owned())return;
        if(!accepts(result))throw Error('Saved country policy could not be confirmed.');
        model=result;reviewed=null;operation=null;uncertain=false;render();
        status('Country policy saved at revision '+model.revision+'. Requested countries with blockers remain unavailable.');
      }catch(error){
        if(!owned())return;
        if(!error.status||error.status>=500){
          uncertain=true;node('publish').textContent='Retry same country publication';
          status('Publication outcome is uncertain. Retry the same publication to reconcile it; do not create another change. '+error.message,true);
        }else{reviewed=null;operation=null;uncertain=false;status(error.message+' Reload saved countries and review again.',true);}
      }finally{if(owned())lock(false);}
    }
    async function load(){
      if(!current()||busy||uncertain)return;
      busy=true;
      host.innerHTML='<div class="admin-card ob-country-admin"><h3>Supported business countries</h3><p data-country-admin="status" role="status">Loading this environment’s country policy…</p></div>';
      try{
        var result=await options.request('/api/country-policy/admin',{method:'GET'});
        if(!owned())return;
        if(!accepts(result))throw Error('Country controls are unavailable in this environment.');
        model=result;reviewed=null;operation=null;render();status('Saved country policy loaded.');
        if(options.onLoaded)options.onLoaded();
      }catch(error){
        if(owned()){
          status(error.message,true);var retry=host.ownerDocument.createElement('button');
          retry.type='button';retry.className='admin-action-btn';retry.textContent='Retry loading countries';retry.onclick=load;host.firstElementChild.appendChild(retry);
        }
      }finally{busy=false;}
    }
    async function history(){
      if(!current()||busy||uncertain)return;
      try{
        var result=await options.request('/api/country-policy/admin/history',{method:'GET'});
        if(!owned())return;
        if(!result||!Array.isArray(result.history))throw Error('Country history could not be confirmed.');
        node('history-list').innerHTML=result.history.map(function(row){return '<p><strong>Revision '+esc(row.revision)+'</strong> · '+esc(row.actor_id)+' · '+esc(row.created_at)+'<br>'+esc(row.reason)+'</p>';}).join('')||'<p>No changes published yet.</p>';
      }catch(error){status(error.message,true);}
    }
    load();return {reload:load};
  }
  return {valid:valid,mount:mount,apiBase:apiBase};
});
