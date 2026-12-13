/* Dashboard records use native navigation and auth lifecycle events. No live-room or write actions. */
(function (root) {
  'use strict';
  var doc = root.document, operation = 0, controller = null, state = null;
  var PAGE_SIZE = 30;
  function node(tag, cls, value) { var el = doc.createElement(tag); if(cls) el.className = cls; if(value != null) el.textContent = String(value); return el; }
  function button(label, action, cls) { var el=node('button',cls || 'ob-record-button',label); el.type='button';el.addEventListener('click',action);return el; }
  function identity() {
    try { var user=JSON.parse(sessionStorage.getItem('ob_u') || '{}'), token=root.obResolveAuthToken ? root.obResolveAuthToken() : sessionStorage.getItem('ob_t');
      if(!token || !user.id || !/^(expert|admin)$/.test(user.role)) return null;
      var expert=user.role==='admin' ? String(root._adminViewingExpertId || '') : String(user.id);
      if(!expert)return null;
      var workspace=root.OB_MARKETPLACE_WORKSPACE&&root.OB_MARKETPLACE_WORKSPACE.context(),scope=user.role==='expert'&&!user.mini_suite?(workspace&&workspace.workspace==='marketplace'?'business':'practice'):'reader';
      return {token:token,role:user.role,id:String(user.id),expert:expert,scope:scope,key:[token,user.role,user.id,expert,scope,workspace&&workspace.epoch||0].join('|')};
    } catch (_) { return null; }
  }
  function panel() { var view=doc.querySelector('#view-3.active'), active=view && view.querySelector('.db-tab-panel.active');return active && active.id.replace('db-panel-',''); }
  function target(which) { return which==='sessions' ? doc.getElementById('sessions-full-list') : doc.getElementById('db-panel-messages'); }
  function current(s) { var owner=identity();return state===s && s.sequence===operation && owner && owner.key===s.owner.key && panel()===s.panel; }
  function reset() {
    operation++;if(controller)controller.abort();controller=null;state=null;
    ['sessions','messages'].forEach(function(which){var el=target(which);if(el){el.replaceChildren(node('p','ob-record-status','Loading your '+(which==='sessions'?'session history':'conversations')+'…'));}});
  }
  function when(value) { var n=Number(value), d=value ? new Date(Number.isFinite(n)?n*(n<1e12?1000:1):value) : null;return d && !isNaN(d.getTime()) ? d.toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}) : 'Date unavailable'; }
  function time(value) { var n=Number(value);return value ? (Number.isFinite(n)?n*(n<1e12?1000:1):Date.parse(value)) : 0; }
  function status(row) { return String(row.status || '').toLowerCase(); }
  function live(row) { return /^(accepted|active|in_progress)$/.test(status(row)); }
  function started(row) { return live(row) || Number(row.started_at)>0 || Number(row.duration_secs || row.duration_sec)>0; }
  function filtered(row,s) {
    if(s.panel==='messages')return started(row);
    if(s.filter==='active')return live(row);
    if(s.filter==='completed')return /^(ended|completed)$/.test(status(row));
    if(s.filter==='cancelled')return /^(cancelled|canceled|declined|expired|failed)$/.test(status(row));
    if(s.filter==='today'){var date=new Date(time(row.created_at));return date.toDateString()===new Date().toDateString();}
    return true;
  }
  function money(row) { try { return root.obExpertRecordedSessionPayment(row,function(n){return '$'+Number(n||0).toFixed(2);}).amount; } catch(_){return 'Payment details unavailable';} }
  async function request(path,s) {
    var requestSequence=operation,requestController=controller;
    var timeout=setTimeout(function(){if(current(s) && requestSequence===operation)requestController.abort();},12000);
    try { var response=await root.fetch(String(root.OWNLYBIZ_API_URL || root._OB_BACKEND || '').replace(/\/$/,'')+path,{headers:{Authorization:'Bearer '+s.owner.token},cache:'no-store',signal:requestController.signal});
      if(!response.ok)throw new Error('Records could not load');
      var data=await response.json();if(!current(s) || requestSequence!==operation)return null;return data;
    } finally {clearTimeout(timeout);}
  }
  function shell(s,title,copy) {
    var host=target(s.panel);if(!host)return null;
    var box=node('div','ob-records'+(s.panel==='messages'?' db-content':''));
    var heading=node('div','ob-record-heading'),text=node('div');text.append(node('h2','',title),node('p','ob-record-copy',copy));heading.append(text,button('Refresh',function(){navigate(s.panel,true);}));box.append(heading);host.replaceChildren(box);return box;
  }
  function render(s) {
    if(!current(s))return;
    var messages=s.panel==='messages',box=shell(s,messages?'Session conversations':'Session History',messages?'Read messages from sessions that started. New messages are sent in the live room.':'Your real sessions and recorded payments. Scheduled appointments are in Bookings.');if(!box)return;
    if(messages){var inquiry=button('Website inquiries',function(){var nav=doc.querySelector('[data-ob-panel="contact-inbox"]');root.dbNav(nav,'contact-inbox');});box.append(inquiry);}
    else {var filters=node('div','ob-record-filters');[['all','All'],['active','Active'],['today','Today'],['completed','Completed'],['cancelled','Cancelled']].forEach(function(pair){var el=button(pair[1],function(){s.filter=pair[0];render(s);});el.setAttribute('aria-pressed',s.filter===pair[0]?'true':'false');filters.append(el);});box.append(filters);}
    if(s.loading && !s.rows.length){var loading=node('p','ob-record-status','Loading '+(messages?'conversations':'session history')+'…');loading.setAttribute('role','status');box.append(loading);return;}
    if(s.error){var error=node('div','ob-record-error');error.setAttribute('role','alert');error.append(node('p','',s.error),button('Try again',function(){load(s,false);}));box.append(error);}
    var rows=s.rows.filter(function(row){return filtered(row,s);});
    if(!s.error && !rows.length)box.append(node('p','ob-record-status',messages?'No started sessions in this page of history. Cancelled or unanswered requests remain in Session History.':s.rows.length?'No sessions match this filter.':'No sessions yet. Your sessions will appear here.'));
    var list=node('div','ob-record-list');rows.forEach(function(row){
      var card=node('article','ob-record-row'),info=node('div','ob-record-info');info.append(node('h3','',row.client_name || row.client_email || 'Client'),node('p','ob-record-copy',(row.channel || 'Session')+' · '+when(row.started_at || row.created_at)),node('span','ob-record-badge',status(row).replace(/_/g,' ') || 'Unknown status'));
      if(!messages)info.append(node('p','ob-record-payment',money(row)));
      var actions=node('div','ob-record-actions');
      if(s.owner.role==='expert')actions.append(button(messages?'View conversation':'View messages',function(){openConversation(s,row);}));
      card.append(info,actions);list.append(card);
    });box.append(list);
    var footer=node('div','ob-record-footer');footer.append(node('span','ob-record-copy',s.owner.role==='admin'?'Recent sessions for this expert.':s.rows.length+' sessions loaded · filters apply to loaded history'));
    if(s.more){var more=button(s.loading?'Loading…':'Load more sessions',function(){load(s,true);});more.disabled=s.loading;footer.append(more);}box.append(footer);
  }
  async function load(s,more) {
    if(!current(s)||s.loading)return;
    if(!controller || controller.signal.aborted)controller=new AbortController();
    var loadSequence=operation;
    s.loading=true;s.error='';render(s);
    try {
      var path=s.owner.role==='admin'?'/api/admin/experts/'+encodeURIComponent(s.owner.expert)+'/dashboard':'/api/sessions?limit='+PAGE_SIZE+'&offset='+(more?s.offset:0)+'&workspace='+s.owner.scope;
      var data=await request(path,s);if(!data)return;
      if(s.owner.role==='expert'&&data.workspace_scope&&data.workspace_scope!==s.owner.scope)throw new Error('Workspace scope changed');
      var rows=s.owner.role==='admin' ? (data.dashboard || data).recent_sessions : data.sessions;
      if(!Array.isArray(rows))throw new Error('Invalid records response');
      s.rows=more?s.rows.concat(rows.filter(function(row){return !s.rows.some(function(old){return old.id===row.id;});})):rows;
      s.offset=(more?s.offset:0)+rows.length;s.more=s.owner.role==='expert'&&rows.length===PAGE_SIZE;
    } catch(error) {if(current(s) && loadSequence===operation)s.error='Could not load '+(s.panel==='messages'?'conversations':'session history')+'. Please try again.';}
    finally {if(current(s) && loadSequence===operation){s.loading=false;render(s);}}
  }
  function navigate(which,force) {
    if(which!=='sessions'&&which!=='messages'){operation++;if(controller)controller.abort();controller=null;state=null;return;}
    var owner=identity();if(!owner){reset();return;}
    if(!force && state && current(state) && state.panel===which)return;
    operation++;if(controller)controller.abort();controller=new AbortController();
    state={sequence:operation,owner:owner,panel:which,rows:[],filter:'all',offset:0,more:false,loading:false,error:''};
    if(which==='messages' && owner.role==='admin'){var host=target(which);if(host)host.replaceChildren(node('p','ob-record-status','Session conversations are private to the expert and client. Use Session History for this expert’s records.'));return;}
    load(state,false);
  }
  async function openConversation(s,row) {
    if(!current(s))return;
    // A new selection invalidates and aborts earlier list/detail responses.
    operation++;if(controller)controller.abort();controller=new AbortController();s.sequence=operation;s.loading=false;s.selected=row.id;var detailSequence=operation;
    var box=shell(s,'Conversation with '+(row.client_name || 'Client'),(row.channel || 'Session')+' · '+when(row.started_at || row.created_at)+' · Read only');if(!box)return;
    var back=button('Back to '+(s.panel==='messages'?'conversations':'history'),function(){operation++;if(controller)controller.abort();controller=new AbortController();s.sequence=operation;s.selected=null;render(s);});box.append(back);back.focus();
    var log=node('div','ob-record-transcript');log.setAttribute('role','log');log.setAttribute('aria-label','Session messages');log.append(node('p','ob-record-status','Loading messages…'));box.append(log);
    try {var data=await request('/api/sessions/'+encodeURIComponent(row.id),s);if(!data || s.selected!==row.id)return;
      if(!data.session || String(data.session.id)!==String(row.id) || !Array.isArray(data.messages))throw new Error('Invalid conversation response');
      log.replaceChildren();if(!data.messages.length)log.append(node('p','ob-record-status','No text messages were sent in this session.'));
      data.messages.forEach(function(message){var entry=node('article','ob-record-message');entry.append(node('strong','',message.sender_name || (String(message.sender_id)===s.owner.id?'You':'Participant')),node('time','ob-record-copy',when(message.sent_at)),node('p','',message.content || 'Attachment'));log.append(entry);});
      if(root.OBSessionConversation)box.append(button('View session photos and files',function(){root.OBSessionConversation.openHistory(row.id);}));
    } catch(error) {if(current(s) && detailSequence===operation && s.selected===row.id){log.replaceChildren(node('p','ob-record-error','Could not load this conversation. Please try again.'),button('Try again',function(){openConversation(s,row);}));}}
  }
  function start() {
    if(root.OB_CLIENT_CONTEXT && root.OB_CLIENT_CONTEXT.register)root.OB_CLIENT_CONTEXT.register('expert-records',{teardown:reset,changed:function(){navigate(panel(),true);},credentialRotated:function(){reset();navigate(panel(),true);}});
    navigate(panel());
  }
  root.addEventListener('ownlybiz:dashboard-panel-changed',function(event){navigate(event.detail.to);});
  root.addEventListener('ownlybiz:workspace-changed',function(){reset();navigate(panel(),true);});
  root.addEventListener('ownlybiz:dashboard-ready',function(){navigate(panel());});
  root.addEventListener('popstate',function(){if(state && panel()!==state.panel)navigate(panel());});
  root.OBExpertRecords={navigate:navigate};
  if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',start,{once:true});else start();
})(window);
