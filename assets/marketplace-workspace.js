(function(root){
  'use strict';
  var model=null,options=null,owner='',workspace='practice',view='today',epoch=0,changing=false,preparation=null,pendingWorkspace=null,lastAcceptedUrl=location.pathname+location.search+location.hash;
  var surfaces=new Map(),tickets=new WeakMap(),generation=0,saveSequence=0,resetPublication=null;
  var views={today:'Today',readers:'Readers',work:'Work',clients:'Clients',money:'Money',website:'Website',settings:'Settings'},ownerApp=null;
  function viewKey(key){return {overview:'today',services:'settings',finances:'money'}[key]||key;}
  function node(tag,text,cls){var n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;}
  function current(){return !!(model&&options&&options.isCurrent()&&model.settings.enabled);}
  function signal(){epoch++;root.dispatchEvent(new CustomEvent('ownlybiz:workspace-changed',{detail:{workspace:workspace,view:view,epoch:epoch}}));}
  function controls(element){return Array.from(element.querySelectorAll('input,textarea,select')).filter(function(control){return !control.readOnly;});}
  function controlKey(control,index){return control.getAttribute('data-k')||control.getAttribute('data-day')&&'day:'+control.getAttribute('data-day')||control.id||control.name&&control.name+':'+control.value||'field:'+index;}
  function values(element){var result=new Map();controls(element).forEach(function(control,index){result.set(controlKey(control,index),{value:control.value,checked:control.checked});});return result;}
  function equal(a,b){return !!a&&!!b&&a.value===b.value&&a.checked===b.checked;}
  function assignValues(element,snapshot){controls(element).forEach(function(control,index){var saved=snapshot.get(controlKey(control,index));if(saved){control.value=saved.value;control.checked=saved.checked;}});}
  function bindSurface(element,id,baseline){element.setAttribute('data-mpw-surface',id);var entry={id:id,element:element,baseline:baseline||values(element),revision:0,pending:0,deferred:null};surfaces.set(id,entry);return entry;}
  function bindParent(host){host.querySelectorAll('[data-mpw-surface]').forEach(function(element){var id=element.getAttribute('data-mpw-surface'),entry=surfaces.get(id);if(!entry||entry.element!==element)bindSurface(element,id);});}
  function changed(entry){if(!entry.element.isConnected)return false;var live=values(entry.element);return entry.pending!==0||live.size!==entry.baseline.size||Array.from(live).some(function(pair){return !equal(pair[1],entry.baseline.get(pair[0]));});}
  function hasUnsavedEdits(){return Array.from(surfaces.values()).some(changed)||!!(preparation&&preparation.isDirty())||!!(ownerApp&&ownerApp.isDirty());}
  function consent(){return !hasUnsavedEdits()||root.confirm('Leave without saving your marketplace changes?');}
  function frozen(value){if(value&&typeof value==='object'){Object.keys(value).forEach(function(key){frozen(value[key]);});Object.freeze(value);}return value;}
  function capture(kind,id,body){
    if(!current())return null;var entry=id&&surfaces.get(id);if(id&&(!entry||!entry.element.isConnected||entry.pending!==0))return null;
    var sequence=++saveSequence,ticket=Object.freeze({kind:kind,surfaceId:id||null,mountGeneration:generation,editRevision:entry?entry.revision:null,submitted:frozen(JSON.parse(JSON.stringify(body||{})))});
    tickets.set(ticket,{owner:owner,generation:generation,epoch:epoch,isCurrent:options.isCurrent,entry:entry,sequence:sequence,values:entry?values(entry.element):null});if(entry)entry.pending=sequence;return ticket;
  }
  function operationCurrent(ticket){var held=ticket&&tickets.get(ticket);return !!(held&&current()&&held.owner===owner&&held.generation===generation&&held.epoch===epoch&&held.isCurrent()&&(!held.entry||surfaces.get(held.entry.id)===held.entry&&(held.completed||held.entry.pending===held.sequence)));}
  function beginSave(id,body){return capture('surface-save',id,body);}
  function beginAction(body){return capture('mutation-refresh',body&&body.readerId?'reader:'+String(body.readerId):null,body||{});}
  function finishAction(ticket){if(!operationCurrent(ticket)||ticket.kind!=='mutation-refresh'||tickets.get(ticket).completed)return false;var held=tickets.get(ticket);if(held.entry)held.entry.pending=0;held.completed=true;return true;}
  function failSave(ticket){if(!operationCurrent(ticket))return false;var held=tickets.get(ticket);if(held.entry)held.entry.pending=0;tickets.delete(ticket);return true;}
  function install(entry,element,id,baseline,place){surfaces.delete(entry.id);if(place)place(element);else entry.element.replaceWith(element);return bindSurface(element,id,baseline);}
  function completeSave(ticket,completion){
    if(!operationCurrent(ticket)||ticket.kind!=='surface-save'||tickets.get(ticket).completed)return false;
    var held=tickets.get(ticket),entry=held.entry,live=values(entry.element),canonical=completion.values||values(completion.element),newer=new Map();
    live.forEach(function(value,key){if(!equal(value,held.values.get(key)))newer.set(key,value);});
    entry.pending=0;entry.deferred=null;held.completed=true;
    // A saved transition may remove editable fields (an invitation becomes a
    // private link). Keep any newer draft until an explicit discard accepts it.
    if(Array.from(newer.keys()).some(function(key){return !canonical.has(key);})){entry.baseline=held.values;entry.deferred=completion;return true;}
    if(completion.element)entry=install(entry,completion.element,completion.surfaceId||entry.id,canonical,completion.place);
    else entry.baseline=canonical;
    held.entry=entry;var display=new Map(canonical);newer.forEach(function(value,key){display.set(key,value);});assignValues(entry.element,display);entry.revision++;
    if(completion.afterCommit)completion.afterCommit(entry.element);return true;
  }
  function discard(){Array.from(surfaces.values()).forEach(function(entry){entry.pending=0;if(entry.deferred){var next=entry.deferred;install(entry,next.element,next.surfaceId||entry.id,values(next.element),next.place);if(next.afterCommit)next.afterCommit(next.element);}else assignValues(entry.element,entry.baseline);});if(resetPublication)resetPublication();if(preparation){preparation.dispose();preparation=null;}ownerApp?.discard();}
  function reconcileSurface(id,element,host){var entry=surfaces.get(id);if(entry&&entry.element.isConnected&&changed(entry)){entry.deferred={element:element,surfaceId:id};return entry.element;}if(entry&&entry.element.isConnected){entry.element.replaceWith(element);surfaces.delete(id);}else host.append(element);bindSurface(element,id);return element;}
  function decision(nextView,nextWorkspace){
    if(nextView===view&&nextWorkspace===workspace)return true;
    return typeof root.obDashboardNavigationDecision==='function'&&root.obDashboardNavigationDecision({from:'marketplace',to:'marketplace',requestedTo:'marketplace',workspaceView:nextView,workspaceTarget:nextWorkspace});
  }
  function button(label,fn,secondary){var b=node('button',label,secondary?'mpw-button secondary':'mpw-button');b.type='button';b.onclick=function(){if(current())fn();};return b;}
  function status(text){var n=document.getElementById('mpw-status');if(n)n.textContent=text;}
  function preference(){try{return localStorage.getItem('ob_workspace:'+owner)||'';}catch(_){return '';}}
  function savePreference(){try{localStorage.setItem('ob_workspace:'+owner,workspace);}catch(_){}}
  function routeChoice(){
    var query=new URLSearchParams(location.search),requested=query.get('workspace');
    // Dashboard paths are /dash/<business slug>/<panel>.
    if(/^\/dash\/[^/]+\/marketplace(?:\/|$)/.test(location.pathname))requested='marketplace';
    return {workspace:['marketplace','practice'].includes(requested)?requested:null,view:query.get('marketplace_view')};
  }
  function saveRoute(push){
    if(!/^\/dash\//.test(location.pathname))return;
    var url=new URL(location.href);url.searchParams.set('workspace',workspace);
    if(workspace==='marketplace')url.searchParams.set('marketplace_view',view);else url.searchParams.delete('marketplace_view');
    if(url.href!==location.href)history[push?'pushState':'replaceState'](history.state,'',url.pathname+url.search+url.hash);
    lastAcceptedUrl=location.pathname+location.search+location.hash;
  }
  function drawNativeLabels(){}
  function refreshHeader(){
    var name=document.querySelector('#ob-main-workspace-switch .mpw-business-name');
    if(name)name.textContent=ownerApp?.businessName()||'Your business';
    var chips=document.getElementById('mpw-context-chips');
    if(chips?.children.length===2){
      var mode=ownerApp?.paymentMode();
      chips.children[0].textContent='Live website: '+(ownerApp?.liveWebsite()||'Publication being checked');
      chips.children[1].textContent='Payments: '+(mode==='test'?'test mode':mode==='live'?'live mode':'being checked');
    }
  }
  function drawBar(){
    var dashboard=document.getElementById('view-3'),sidebar=dashboard&&dashboard.querySelector('.db-nav');if(!dashboard||!sidebar)return;
    dashboard.dataset.obWorkspace=workspace;
    var bar=document.getElementById('ob-main-workspace-switch');
    if(!bar){bar=node('section',null,'mpw-switch');bar.id='ob-main-workspace-switch';bar.setAttribute('aria-label','Dashboard workspace');sidebar.prepend(bar);}
    bar.replaceChildren();var choices=node('div',null,'mpw-segments');choices.setAttribute('role','group');choices.setAttribute('aria-label','Choose dashboard workspace');
    [['marketplace','Marketplace'],['practice','My Practice']].forEach(function(pair){var b=button(pair[1],function(){select(pair[0],true);});b.setAttribute('aria-pressed',String(workspace===pair[0]));choices.append(b);});bar.append(node('strong',ownerApp?.businessName()||'Your business','mpw-business-name'),choices);
    var menu=document.getElementById('mpw-mode-nav');if(!menu){menu=node('nav',null,'mpw-mode-nav');menu.id='mpw-mode-nav';menu.setAttribute('aria-label','Marketplace');bar.after(menu);}
    menu.hidden=workspace!=='marketplace';menu.replaceChildren(node('small','OWNER · MARKETPLACE'));
    Object.keys(views).forEach(function(key){var b=button(views[key],function(){if(select('marketplace',true))show(key);},true);b.dataset.mpwTab=key;b.setAttribute('aria-current',view===key?'page':'false');menu.append(b);});
    Array.from(sidebar.children).forEach(function(n){if(n!==bar&&n!==menu)n.toggleAttribute('data-mpw-hidden',workspace==='marketplace');});
    var chips=document.getElementById('mpw-context-chips');if(!chips){chips=node('div',null,'mpw-context-chips');chips.id='mpw-context-chips';dashboard.querySelector('.db-topbar-actions')?.prepend(chips);}chips.hidden=workspace!=='marketplace';if(!chips.children.length)chips.append(node('span','','mp-chip mp-chip--success'),node('span','','mp-chip'));refreshHeader();
    if(workspace==='marketplace'){var title=document.getElementById('db-page-title');if(title)title.textContent=views[view];}
  }
  function select(next,explicit){
    if(!current()||!['marketplace','practice'].includes(next))return false;
    if(next!==workspace&&hasUnsavedEdits()&&ownerApp){ownerApp.confirmDiscard(function(){discard();select(next,explicit);});return false;}
    var panel=next==='marketplace'?'marketplace':'overview',active=document.querySelector('.db-tab-panel.active');
    if(next===workspace&&active&&active.id==='db-panel-'+panel)return true;
    changing=true;pendingWorkspace=next;
    var previousWorkspace=workspace;
    var ok;try{ok=root.dbNav(document.querySelector('#view-3 .db-nav-item[data-ob-panel="'+panel+'"],#view-3 .db-nav-item[onclick*="'+panel+'"]'),panel);}finally{changing=false;pendingWorkspace=null;}
    if(ok===false)return false;
    workspace=next;if(previousWorkspace!==next){ownerApp?.setActive(next==='marketplace');signal();}
    if(explicit)savePreference();saveRoute(false);drawBar();if(previousWorkspace!==next){if(typeof root.loadExpertBookings==='function')root.loadExpertBookings({background:true});if(next==='practice'&&root.OwnlyAPI&&root.OwnlyAPI.loadExpertDashboard)root.OwnlyAPI.loadExpertDashboard();}return true;
  }
  function show(next,routeRestore){
    next=viewKey(next);
    if(current()&&views[next]&&view!==next&&hasUnsavedEdits()&&ownerApp){ownerApp.confirmDiscard(function(){discard();show(next,routeRestore);});return false;}
    if(!current()||!views[next]||view!==next&&!decision(next,workspace))return false;
    return commitView(next,routeRestore);
  }
  function commitView(next,routeRestore){
    next=viewKey(next);var changed=view!==next;view=next;
    if(changed&&workspace==='marketplace'){signal();if(!routeRestore){saveRoute(true);var main=document.querySelector('#view-3 .db-main');if(main)main.scrollTo({top:0,behavior:'auto'});}}
    ownerApp?.activate(view);drawBar();return true;
  }
  function request(path,body,method){
    var captured=epoch,principal=owner,mount=generation;
    if(!current())return Promise.reject(Error('Your marketplace access changed.'));
    return options.api(path,body?{method:method||'POST',body:body}:{}).then(function(data){if(!current()||owner!==principal||captured!==epoch||mount!==generation)throw Error('Your workspace changed. Reload its saved state.');return data;});
  }
  function run(action,control,onSettled){if(control)control.disabled=true;return Promise.resolve().then(action).catch(function(e){if(current())status(e.message||'Please reload and review the saved state.');}).finally(function(){if(control&&control.isConnected){control.disabled=false;if(onSettled)onSettled();}});}
  function retainEdits(data){
    if(!current()||!hasUnsavedEdits()||String(data.settings?.expert_id||'')!==owner||!data.settings.enabled)return false;
    model=data;root.OB_MARKETPLACE_FINANCE?.closeAll();
    status('Saved Marketplace information changed. Your unsaved edits are kept. Review the latest saved version before continuing.');
    var notice=document.getElementById('mpw-status'),reload=document.getElementById('mpw-reload-saved');
    if(reload)reload.remove();
    if(notice){reload=button('Reload saved information',function(){var reload=function(){discard();options.refresh(data,{kind:'discard',ticket:beginAction()});};if(hasUnsavedEdits()&&ownerApp)ownerApp.confirmDiscard(reload);else reload();},true);reload.id='mpw-reload-saved';notice.append(reload);}
    return true;
  }
  function mount(data,config){
    if(ownerApp)ownerApp.dispose();ownerApp=null;generation++;surfaces.clear();var oldOwner=owner;model=data;options=config;owner=String(data.settings.expert_id||'');
    if(!current())return clear();
    if(owner!==oldOwner){var route=routeChoice();workspace=route.workspace||preference()||'marketplace';view=views[viewKey(route.view)]?viewKey(route.view):'today';signal();}
    var host=document.getElementById('ob-marketplace-dashboard-root');if(!host)return;
    if(preparation){preparation.dispose();preparation=null;}
    ownerApp=root.OB_MARKETPLACE_OWNER.mount(host,{data:data,owner:owner,current:current,api:request,show:show,refreshHeader:refreshHeader,controller:root.OB_MARKETPLACE_WORKSPACE,onModel:function(next){model=next;if(options.cache)options.cache(next);drawBar();},openWebsiteEditor:function(){if(!current()||workspace!=='marketplace')return false;var target=document.querySelector('#view-3 .db-nav-item[data-ob-panel="website-editor"]');return !!target&&root.dbNav(target,'website-editor')!==false;},openPractice:function(panel){if(!select('practice',true))return;var target=document.querySelector('#view-3 .db-nav-item[data-ob-panel="'+panel+'"]');if(target)return root.dbNav(target,panel)!==false;return false;}});
    bindParent(host);var edited=function(event){var element=event.target.closest('[data-mpw-surface]'),entry=element&&surfaces.get(element.getAttribute('data-mpw-surface'));if(entry&&entry.element===element)entry.revision++;};host.oninput=edited;host.onchange=edited;
    drawBar();show(view,true);ownerApp.setActive(workspace==='marketplace');
    if(oldOwner!==owner)select(workspace,false);
  }
  function clear(){if(ownerApp)ownerApp.dispose();ownerApp=null;generation++;surfaces.clear();resetPublication=null;var had=!!owner;model=null;options=null;owner='';workspace='practice';if(preparation)preparation.dispose();preparation=null;document.getElementById('ob-main-workspace-switch')?.remove();document.getElementById('mpw-mode-nav')?.remove();document.getElementById('mpw-context-chips')?.remove();document.querySelectorAll('[data-mpw-hidden]').forEach(function(n){n.removeAttribute('data-mpw-hidden');});document.getElementById('view-3')?.removeAttribute('data-ob-workspace');root.OB_MARKETPLACE_FINANCE?.closeAll();if(had)signal();}
  root.addEventListener('ownlybiz:before-dashboard-panel-change',function(event){
    if(!current()||!event.detail)return;
    var detail=event.detail,nextWorkspace=pendingWorkspace||detail.workspaceTarget||workspace;
    var sameView=detail.workspaceView===undefined?(detail.requestedTo!=='overview'||view==='today'):detail.workspaceView===view;
    if(detail.from===detail.to&&sameView&&nextWorkspace===workspace)return;
    if(hasUnsavedEdits()&&ownerApp){event.preventDefault();var requested=detail.workspaceView,desired=nextWorkspace,panel=detail.requestedTo||detail.to;ownerApp.confirmDiscard(function(){discard();if(desired!==workspace)select(desired,true);else if(requested)show(requested);else root.dbNav(document.querySelector('#view-3 .db-nav-item[data-ob-panel="'+panel+'"]'),panel);});return;}
    if(hasUnsavedEdits()||preparation){
      if(typeof detail.onCommit!=='function'){event.preventDefault();return;}
      var capturedOwner=owner,capturedEpoch=epoch,child=preparation;
      detail.onCommit(function(){if(current()&&owner===capturedOwner&&epoch===capturedEpoch&&preparation===child)discard();});
    }
  });
  root.addEventListener('ownlybiz:dashboard-panel-changed',function(event){if(!current()||changing)return;var panel=event.detail.to;if(panel==='marketplace'&&event.detail.requestedTo==='overview')commitView('today',true);if(panel==='live-session'&&workspace!=='practice'){workspace='practice';savePreference();root.OB_MARKETPLACE_FINANCE?.closeAll();signal();}if(panel==='marketplace'&&workspace!=='marketplace'){workspace='marketplace';savePreference();signal();}if(workspace==='marketplace'&&panel!=='marketplace'){var nextView={payments:'money',clients:'clients',sessions:'work',analytics:'today',bookings:'work','website-editor':'website'}[panel]||'settings';if(view!==nextView){view=nextView;signal();}var title=document.getElementById('db-page-title');if(title)title.textContent='Marketplace · '+(title.textContent||'Business tools');}ownerApp?.setActive(workspace==='marketplace'&&panel==='marketplace');saveRoute(false);drawBar();});
  root.addEventListener('popstate',function(event){if(!current())return;var route=routeChoice(),next=route.workspace||'practice';if(!decision(views[viewKey(route.view)]?viewKey(route.view):view,next)){event.stopImmediatePropagation();history.replaceState(history.state,'',lastAcceptedUrl);return;}if(workspace!==next){workspace=next;root.OB_MARKETPLACE_FINANCE?.closeAll();signal();}if(views[viewKey(route.view)])commitView(viewKey(route.view),true);lastAcceptedUrl=location.pathname+location.search+location.hash;drawBar();},{capture:true});
  root.addEventListener('beforeunload',function(event){if(hasUnsavedEdits()){event.preventDefault();event.returnValue='';}});
  root.OB_MARKETPLACE_WORKSPACE={registerSurfaces:function(host){var dashboard=document.getElementById('ob-marketplace-dashboard-root');if(current()&&dashboard&&dashboard.contains(host))bindParent(host);},beginSave:beginSave,beginAction:beginAction,finishAction:finishAction,operationCurrent:operationCurrent,completeSave:completeSave,failSave:failSave,committedCurrent:function(ticket){return operationCurrent(ticket)&&tickets.get(ticket).completed===true;},resolvePanel:function(panel){return current()&&(pendingWorkspace||workspace)==='marketplace'&&panel==='overview'?'marketplace':panel;},retainEdits:retainEdits,mount:mount,clear:clear,show:show,select:select,isDirty:hasUnsavedEdits,context:function(){return {workspace:current()?workspace:'practice',view:view,epoch:epoch,owner:current()?owner:''};}};
})(window);
