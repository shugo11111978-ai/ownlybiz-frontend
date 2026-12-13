(function () {
  'use strict';
  const token=()=>sessionStorage.getItem('ob_t')||localStorage.getItem('ob_t')||'';
  const esc=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money=v=>'$'+(Number(v||0)/100).toFixed(2);
  const number=v=>Number.isFinite(v)?v:'—';
  const calls=v=>Number.isFinite(v)?Math.floor(v/2):'—';
  const perServerLimit=data=>Number(data?.capacity?.per_node_participant_limit??data?.policy?.per_node_participant_limit??data?.template?.capacity_units);
  let state=null,section=null,pending=false,entryToken='',timer=null,entryId=0,mountId=0,seen=new Set(),checking=false,capacityDraft=null;
  async function request(path='',method='GET',body,credential=token()){
    if(credential!==token())throw new Error('Your account changed. Reopen admin.');
    const base=String(window.BASE||(typeof BASE!=='undefined'?BASE:'')||window.OWNLYBIZ_API_URL||'https://ownlybiz-backend-production.up.railway.app').replace(/\/+$/,'');
    const response=await fetch(base+'/api/admin/media-fleet'+path,{method,headers:{'Content-Type':'application/json',Authorization:'Bearer '+credential},body:body?JSON.stringify(body):undefined,cache:'no-store',signal:AbortSignal.timeout((/\/(reconcile|cancel)$/.test(path))?85000:15000)});
    const data=await response.json();
    if(credential!==token())throw new Error('Your account changed. Reopen admin.');
    if(!response.ok||data.success===false)throw Object.assign(new Error(data.error||'Could not check video capacity.'),{status:response.status,code:data.code});
    return data;
  }
  function styles(){
    if(document.getElementById('ob-capacity-styles'))return;
    const s=document.createElement('style');s.id='ob-capacity-styles';s.textContent=`
      #view-6 .ob-cap{color:var(--admin-text,#241a15);font-size:14px;line-height:1.55}
      #view-6 .ob-cap *{box-sizing:border-box}#view-6 .ob-cap h2{font-size:23px;letter-spacing:-.4px;margin:0 0 4px}#view-6 .ob-cap h3{font-size:16px;margin:0 0 10px}#view-6 .ob-cap p{margin:6px 0 12px}
      #view-6 .ob-cap .cap-muted{color:var(--admin-muted,#6f6259);font-size:13px}
      #view-6 .cap-heading,#view-6 .cap-row{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}
      #view-6 .cap-metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;margin:22px 0}
      #view-6 .cap-metric,#view-6 .cap-box{border:1px solid var(--admin-line,#e7d7c7);border-radius:14px;padding:18px;background:var(--admin-bg,#fff7ec)}
      #view-6 .cap-metric strong{display:block;font-size:29px;line-height:1.35;font-weight:750;margin:4px 0}#view-6 .cap-metric span{font-size:13px;color:var(--admin-muted,#6f6259)}
      #view-6 .cap-columns{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:16px;margin:18px 0}
      #view-6 .ob-cap button,#view-6 .ob-cap .cap-link{appearance:none;display:inline-flex;align-items:center;justify-content:center;min-height:42px;border:1px solid var(--admin-line,#e7d7c7);border-radius:9px;padding:9px 15px;font:inherit;font-weight:650;background:var(--admin-card,#fff);color:var(--admin-text,#241a15);cursor:pointer;text-decoration:none;gap:7px}
      #view-6 .ob-cap button.cap-primary{background:#a64723!important;border-color:#a64723!important;color:#fff!important}#view-6 .ob-cap button:disabled{opacity:.5;cursor:wait}#view-6 .ob-cap button:focus-visible,#view-6 .ob-cap a:focus-visible,#view-6 .ob-cap summary:focus-visible{outline:3px solid #b86237;outline-offset:3px}
      #view-6 .ob-cap .cap-danger{color:#ad3535}#view-6 .ob-cap .cap-buttons{display:flex;gap:10px;flex-wrap:wrap;margin-top:16px}
      #view-6 .cap-badge{font-size:12px;font-weight:700;border:1px solid var(--admin-line,#e7d7c7);border-radius:999px;padding:5px 10px;white-space:nowrap}#view-6 .cap-good{color:#276543;background:#e8f4ec;border-color:#b7d9c4}
      #view-6 .cap-alert{border:1px solid #d9aa5c;border-left:4px solid #b77919;background:var(--admin-bg,#fff7ec);border-radius:10px;padding:14px 16px;margin:12px 0}#view-6 .cap-alert.critical{border-color:#c96f68;border-left-color:#b6372d}
      #view-6 .cap-alert p{margin:5px 0 0}#view-6 .cap-server{padding:15px 0;border-bottom:1px solid var(--admin-line,#e7d7c7)}#view-6 .cap-server:last-child{border:0}
      #view-6 .ob-cap progress{display:block;width:100%;height:8px;accent-color:#a64723;margin:12px 0}#view-6 .ob-cap label{display:block;font-weight:650;margin:12px 0 6px}
      #view-6 #ob-media-fleet input.cap-input,#view-6 #ob-media-fleet select.cap-input{display:block;width:100%;max-width:320px;min-height:44px;border:1px solid var(--admin-line,#e7d7c7)!important;border-radius:8px;padding:10px 12px!important;background:var(--admin-card,#fff)!important;color:var(--admin-text,#241a15)!important;font:inherit!important}
      #view-6 .ob-cap details{border-top:1px solid var(--admin-line,#e7d7c7);margin-top:20px;padding-top:16px}#view-6 .ob-cap summary{cursor:pointer;font-weight:650;padding:5px 0}#view-6 .ob-cap ul{padding-left:20px}#view-6 .ob-cap code{font-size:11px;overflow-wrap:anywhere}
      #view-6 .cap-dialog{color:var(--admin-text,#241a15);background:var(--admin-card,#fff);border:1px solid var(--admin-line,#e7d7c7);border-radius:18px;padding:26px;max-width:560px;width:calc(100% - 32px);max-height:85vh;overflow:auto;box-shadow:0 24px 80px #0005}#view-6 .cap-dialog::backdrop{background:#100b08a8}#view-6 .cap-dialog h2{font-size:22px}#view-6 .cap-dialog dl{display:grid;grid-template-columns:1fr auto;gap:12px;margin:20px 0}#view-6 .cap-dialog dd{font-weight:700;margin:0;text-align:right}
      #ob-media-capacity-banner{margin:18px 32px}#view-6 .cap-status{min-height:24px;margin-top:12px}
      @media(min-width:701px) and (max-width:1000px){#view-6 .cap-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}}
      @media(max-width:700px){#view-6 .cap-metrics,#view-6 .cap-columns{grid-template-columns:1fr}#view-6 .cap-metrics{gap:10px}#view-6 .cap-metric{padding:14px}#view-6 .cap-metric strong{font-size:25px}#view-6 #ob-media-fleet{padding:18px}#ob-media-capacity-banner{margin:12px 16px}#view-6 .cap-dialog{padding:20px}}
    `;document.head.append(s);
  }
  function alertHtml(alert){return '<div class="cap-alert '+(alert.severity==='critical'?'critical':'')+'"><strong>'+esc(alert.title)+'</strong><p>'+esc(alert.message)+'</p></div>';}
  function openCapacity(){
    const nav=document.querySelector('#view-6 .admin-nav-item[onclick*="platform-settings"]');
    if(typeof window.adminNav==='function')Promise.resolve(window.adminNav(nav,'platform-settings')).then(()=>document.getElementById('ob-media-fleet')?.scrollIntoView({block:'start',behavior:'smooth'}));
    else window.location.assign('/admin/platform-settings');
  }
  function dialog(title,content,buttons,kind='action'){
    document.querySelector('#view-6 dialog[data-cap-kind="'+kind+'"]')?.remove();
    const host=document.getElementById('view-6');if(!host)return;
    const d=document.createElement('dialog');d.className='ob-cap cap-dialog';d.dataset.capKind=kind;d.setAttribute('aria-labelledby','cap-dialog-'+kind);d.innerHTML='<h2 id="cap-dialog-'+kind+'">'+esc(title)+'</h2>'+content+'<div class="cap-buttons"></div><p class="cap-status" role="status"></p>';
    buttons.forEach(b=>{const el=document.createElement('button');el.type='button';el.textContent=b.label;el.className=b.primary?'cap-primary':'';el.onclick=()=>b.run(d,el);d.querySelector('.cap-buttons').append(el);});
    d.addEventListener('close',()=>d.remove());host.append(d);d.showModal();return d;
  }
  function renderAlerts(data,popup){
    const host=document.querySelector('#view-6 .admin-main');if(!host)return;
    const alerts=data.capacity_alerts||[];let banner=document.getElementById('ob-media-capacity-banner');
    if(!alerts.length){banner?.remove();return;}
    if(!banner){banner=document.createElement('section');banner.id='ob-media-capacity-banner';banner.className='ob-cap';banner.setAttribute('aria-label','Video capacity alerts');host.querySelector('.admin-topbar')?.after(banner);}
    banner.innerHTML=alerts.map(alertHtml).join('')+'<button type="button">Review video capacity</button>';banner.querySelector('button').onclick=openCapacity;
    const unseen=alerts.filter(a=>!seen.has(a.id));
    if(popup&&unseen.length&&!document.querySelector('#view-6 dialog[data-cap-kind="action"]')){
      unseen.forEach(a=>seen.add(a.id));
      dialog('Video capacity needs your attention',unseen.map(alertHtml).join(''),[{label:'Review capacity',primary:true,run:d=>{d.close();openCapacity();}},{label:'Dismiss for now',run:d=>d.close()}],'alert');
    }
  }
  async function checkAlerts(){
    if(checking||!entryToken||!document.getElementById('view-6')?.classList.contains('active')||document.hidden)return;
    if(token()!==entryToken){leave();return;}
    const generation=entryId;checking=true;
    try{const data=await request();if(generation===entryId&&entryToken===token()){state=data;if(section?.isConnected&&!pending&&capacityDraft===null&&!(section.contains(document.activeElement)&&document.activeElement?.closest('form'))&&!document.querySelector('#view-6 dialog[data-cap-kind="action"]'))render();renderAlerts(data,true);}}
    catch(error){if(generation===entryId){let banner=document.getElementById('ob-media-capacity-banner');if(!banner){banner=document.createElement('section');banner.id='ob-media-capacity-banner';banner.className='ob-cap';document.querySelector('#view-6 .admin-topbar')?.after(banner);}banner.innerHTML='<div class="cap-alert"><strong>Capacity status could not be refreshed</strong><p>Open Video & voice capacity to retry. Existing alerts may be outdated.</p></div><button type="button">Review capacity</button>';banner.querySelector('button').onclick=openCapacity;}}
    finally{checking=false;}
  }
  function enter(){styles();const credential=token();if(!credential)return;if(entryToken===credential&&timer)return;if(entryToken)leave();entryToken=credential;checkAlerts();timer=setInterval(checkAlerts,30000);}
  function leave(){entryId++;entryToken='';seen=new Set();clearInterval(timer);timer=null;state=null;capacityDraft=null;section?.remove();section=null;document.getElementById('ob-media-capacity-banner')?.remove();document.querySelectorAll('#view-6 dialog.cap-dialog').forEach(d=>d.remove());}
  function status(message,error=false,selector='[data-cap-status]'){const el=section?.querySelector(selector);if(el){el.textContent=message;el.setAttribute('role',error?'alert':'status');}}
  function activeAdminTarget(target){const view=document.getElementById('view-6');return !!(target?.isConnected&&view?.classList.contains('active')&&view.contains(target));}
  function currentMount(target,generation,attempt,credential){return activeAdminTarget(target)&&section===target&&entryId===generation&&mountId===attempt&&token()===credential;}
  async function refresh(){const target=section,generation=entryId,attempt=mountId,credential=token();const data=await request('','GET',undefined,credential);if(!currentMount(target,generation,attempt,credential))return;state=data;render();if(entryToken)renderAlerts(data,false);}
  async function act(fn,message,selector='[data-cap-status]'){
    if(pending)return;pending=true;const buttons=[...(section?.querySelectorAll('button')||[])].map(b=>[b,b.disabled]);buttons.forEach(([b])=>b.disabled=true);
    try{await fn();await refresh();status(message||'Capacity refreshed.',false,selector);}
    catch(error){status(error.message+' Refresh before retrying an uncertain change.',true,selector);}
    finally{pending=false;buttons.forEach(([b,disabled])=>{if(b.isConnected)b.disabled=disabled;});}
  }
  function serverJob(node){return (state.jobs||[]).filter(j=>j.node_id===node.id&&j.kind==='create').slice(-1)[0];}
  function unresolvedCreate(){return (state?.jobs||[]).some(j=>j.kind==='create'&&['pending','provisioning','creating','queued','running','uncertain','attention','cancelled_attention'].includes(j.status));}
  function serverState(node){const job=serverJob(node);if(job?.status==='attention'||job?.status==='failed')return 'Needs attention';if(job?.status==='uncertain')return 'Checking provider';if(node.status==='ready'&&(!node.health_at||node.health_at<Date.now()/1000-45))return 'Health check overdue';return({ready:'Ready',provisioning:'Starting',draining:'Finishing active calls',deleting:'Removing',deleted:'Removed',failed:'Needs attention',starting:'Starting'})[node.status]||'Checking';}
  function render(){
    const p=state.policy,t=state.template,c=state.cost,k=state.capacity||{},nodes=(state.nodes||[]).filter(n=>n.status!=='deleted'),alerts=state.capacity_alerts||[],used=k.used_units||0,delivery=state.notification_delivery||{};
    const perServer=perServerLimit(state),capacityVersion=state.capacity_revision?{capacity_revision:state.capacity_revision}:{revision:state.revision},capacityCredential=token(),capacityActor=state.actor_id;
    const readyUnits=Math.min(Number(k.configured_units||0),Number(k.healthy_units||0)),readyCount=Number(k.healthy_nodes||0),blockedCreate=unresolvedCreate(),percent=readyUnits?Math.min(100,Math.round(100*used/readyUnits)):(used?100:0);
    const healthy=k.healthy_nodes>0,warning=p.traffic_admission_mode==='warn',usage=state.capacity_usage||{},recommendation=state.recommendation||{action:'collecting',title:'Collecting usage history',message:'Current capacity is shown below. Usage history will help recommend when another server is useful.'};const average=usage.sample_count>=2&&Number.isFinite(usage.average_utilization_percent)?Math.round(usage.average_utilization_percent)+'%':'—';const windowText=usage.sample_count>=2?usage.sample_count+' samples over '+Math.max(1,Math.round(usage.observed_seconds/60))+' minutes':'Average will appear as usage is recorded';
    section.innerHTML='<header class="cap-heading"><div><h2>Video & voice capacity</h2><p class="cap-muted">See when you need more space for calls, and approve each new server yourself.</p></div><span class="cap-badge '+(healthy?'cap-good':'')+'">'+(healthy?'Media server available':'Check server status')+'</span></header>'+
      alerts.map(alertHtml).join('')+(state.jobs||[]).filter(j=>j.kind==='create'&&j.failure_details&&j.status==='failed').map(j=>'<div class="cap-alert"><strong>Server creation needs attention</strong><p>'+esc(j.last_error||'Review provider access before another approved request.')+'</p><p class="cap-muted">Stage: '+esc(j.failure_details.stage)+' · HTTP: '+esc(j.failure_details.http_status??'not received')+'</p></div>').join('')+
      '<div class="cap-metrics"><div class="cap-metric"><span>Ready participant places</span><strong>'+esc(number(readyUnits))+'</strong><span>'+esc(readyCount)+' ready server'+(readyCount===1?'':'s')+' · '+esc(number(k.configured_units))+' configured places including pending or unavailable servers</span></div><div class="cap-metric"><span>Usage right now</span><strong>'+percent+'%</strong><span>'+esc(number(state.active_rooms))+' active call rooms · share of ready places</span></div><div class="cap-metric"><span>Sampled average · last hour</span><strong>'+esc(average)+'</strong><span>'+esc(windowText)+'</span></div><div class="cap-metric"><span>Confirmed server estimate / month</span><strong>'+esc(Number.isFinite(c.confirmed_monthly_compute_cents)?money(c.confirmed_monthly_compute_cents):'—')+'</strong><span>'+esc(Number.isFinite(c.pending_monthly_compute_cents)?money(c.pending_monthly_compute_cents)+' pending / unconfirmed':'Pending cost not confirmed')+' · provider bill may differ</span></div></div>'+
      '<div class="cap-box cap-row"><div><h3>'+esc(blockedCreate?'Server request needs review':recommendation.title)+'</h3><p class="cap-muted">'+esc(blockedCreate?'An existing server request is unresolved. Review its status below before requesting another server.':recommendation.message)+'</p></div><button type="button" data-add class="'+(recommendation.action==='add_server'?'cap-primary':'')+'">'+(recommendation.action==='add_server'?'Review & approve another server':'Add a server…')+'</button></div>'+
      '<div class="cap-box" style="margin-top:16px"><h3>Set the limit for each server</h3><form data-capacity><label for="cap-participant-limit">Participant places per server</label><input id="cap-participant-limit" class="cap-input" name="per_node_participant_limit" type="number" min="2" step="1" required value="'+esc(capacityDraft??perServer)+'" aria-describedby="cap-limit-help cap-limit-preview"><p id="cap-limit-preview" data-capacity-preview class="cap-muted" aria-live="polite"></p><p id="cap-limit-help" class="cap-muted">Saving applies the same limit to every current server and to servers added later. The platform total updates together. Existing calls and their reconnect reservations are kept when you lower the limit.</p><p class="cap-muted">A private call uses 2 places. A group reserves its attendee limit plus 1 for the expert, and 1 more if recording: a 50-attendee group needs 51 places, or 52 with recording. Each group must fit on one server.</p><p class="cap-muted">This is a limit you choose, not a tested hardware capacity. Increasing it can affect call quality. Saving does not add, resize or restart a server, or change group attendee and speaker rules.</p><div class="cap-buttons"><button type="submit" class="cap-primary">Apply participant limit</button></div><p class="cap-status" data-capacity-status role="status" aria-live="polite"></p></form></div>'+
      '<div class="cap-columns"><div class="cap-box"><h3>Available capacity</h3><p><strong>'+esc(number(k.available_one_to_one_calls))+' more two-person calls</strong> can fit within the current limits.</p><div class="cap-row"><span>'+esc(number(k.used_units))+' participant slots reserved · '+esc(number(readyUnits))+' ready places</span><strong>'+percent+'%</strong></div><progress aria-label="Current capacity use" max="100" value="'+percent+'"></progress><p class="cap-muted">A private call uses two participant slots; group calls use more. Usage includes active calls and reconnect reservations. Actual quality also depends on server load and networks.</p><div class="cap-buttons"><button type="button" data-refresh>Refresh status</button></div><p class="cap-muted">Each additional server costs '+esc(money(t.monthly_cents))+'/month. Review the new total before confirming.</p></div>'+
      '<div class="cap-box"><h3>Bandwidth & alerts</h3><div class="cap-row"><span>Reserved extra bandwidth estimate</span><strong>'+esc(money(c.estimated_transfer_cents))+'</strong></div><p class="cap-muted">This reserves room for calls. It is not measured usage or your provider bill.</p><p><span class="cap-badge">'+(warning?'Warn only · calls continue':'Hard bandwidth limit enabled')+'</span></p><form data-warning><label for="cap-traffic-threshold">Warn me above (USD / month)</label><input id="cap-traffic-threshold" class="cap-input" name="traffic_budget" type="number" min="0" max="1000" step="0.01" required value="'+esc(Number(p.monthly_traffic_budget_cents||0)/100)+'"><div class="cap-buttons"><button type="submit">Save warning threshold</button></div><p class="cap-status" data-warning-status role="status" aria-live="polite"></p></form><p class="cap-muted">'+(delivery.enabled&&delivery.recipient_configured&&delivery.transport_configured?'High-risk alerts will be queued for your configured admin email. Check Email Center for delivery status. Repeats are suppressed while the same issue remains active.':'High-risk email alerts need configuration. Check the platform admin notification email and email delivery settings.')+'</p></div></div>'+
      ((state.jobs||[]).some(j=>j.cancellation)?'<div class="cap-box"><h3>Cancelled requests</h3><div data-cancelled></div><p class="cap-muted">Cancelled requests provide no capacity. Original provider outcomes remain unknown; monitoring continues. '+esc(money(c.possible_cancelled_monthly_compute_cents))+'/month could still be charged if an unconfirmed server exists. Any linked late server is included in the confirmed estimate and quarantined from calls.</p></div>':'')+
      '<h3>Your servers</h3><p class="cap-muted">'+readyCount+' ready · '+(nodes.length-readyCount)+' pending or unavailable. Configured limits and pending estimates do not establish hardware capacity or a provider charge.</p><div data-servers></div><details><summary>Technical details & recent changes</summary><p class="cap-muted">Region '+esc(t.region)+' · Server type '+esc(t.size)+' · Video profile '+esc(t.profile)+'.</p><div data-technical></div><h3>Server requests</h3><ul data-jobs></ul><h3>Recent changes</h3><ul data-audit></ul></details><p class="cap-status" data-cap-status role="status" aria-live="polite"></p>';
    section.querySelector('details p').textContent='Region '+t.region+' · Server type '+t.size+' · Video profile '+t.profile+'. '+((p.pilot_experts||[]).includes('*')?'Available to all experts.':'Limited rollout is enabled.');
    section.querySelector('[data-technical]').innerHTML='<p class="cap-muted">Server limit: '+esc(p.max_nodes)+' · Server budget: '+esc(money(p.monthly_budget_cents))+'/month · Participant limit: '+esc(p.admission_units)+'</p>';
    const cancelled=section.querySelector('[data-cancelled]');if(cancelled)(state.jobs||[]).filter(j=>j.cancellation).forEach(j=>{const row=document.createElement('p');row.textContent=(j.status==='cancelled_attention'?'Cancelled · late resource needs review':'Cancelled · original outcome unknown')+' — '+(j.recovery?.message||'Monitoring continues.');cancelled.append(row);});
    const list=section.querySelector('[data-servers]');
    if(!nodes.length)list.innerHTML='<p>No media servers are active.</p>';
    nodes.forEach((node,i)=>{const job=serverJob(node),attention=job&&['uncertain','attention','failed'].includes(job.status);const row=document.createElement('div');row.className='cap-server';row.innerHTML='<div class="cap-row"><div><strong>Media server '+(i+1)+'</strong><p class="cap-muted">'+esc(node.region)+' · '+esc(serverState(node))+' · Limit: '+esc(Number.isSafeInteger(node.participant_limit)?node.participant_limit:perServer)+' participant places</p></div><span class="cap-badge">'+esc(serverState(node))+'</span></div>'+(attention?'<div class="cap-alert"><strong>'+esc(serverState(node))+'</strong><p>'+esc(job.status==='uncertain'?'The provider has not confirmed whether this server was created. It cannot accept calls yet.':job.status==='attention'?'Server setup did not finish within its deadline. Provider reconciliation is required before another request.':'Server setup failed. Review the request before trying again.')+'</p><p>Refresh status for updates. Do not submit another server request while this one is unresolved.</p></div>':'')+'<details><summary>Server details</summary><p><code>'+esc(node.id)+'</code></p><button type="button" class="cap-danger">Remove server…</button></details>';const button=row.querySelector('button');button.disabled=['draining','deleting','deleted'].includes(node.status)||attention;button.onclick=()=>removeServer(node,nodes.length);if(job?.status==='attention'){const recover=document.createElement('button');recover.type='button';recover.textContent='Reconcile request';recover.dataset.reconcile=job.id;recover.onclick=()=>reconcileRequest(job);row.querySelector('.cap-alert')?.append(recover);if(!node.provider_id){const cancel=document.createElement('button');cancel.type='button';cancel.textContent='Cancel request';cancel.dataset.cancel=job.id;cancel.onclick=()=>reconcileRequest(job,'cancel');row.querySelector('.cap-alert')?.append(cancel);}if(job.recovery?.message){const note=document.createElement('p');note.textContent=job.recovery.message;row.querySelector('.cap-alert')?.append(note);}}list.append(row);});
    const describe={policy:'Capacity settings updated',create:'Server addition requested',delete:'Server removal requested','provider-result':'Server status updated','activate-production-existing-server':'Production calls enabled','accept-production-existing-server':'Media server connected','adopt-existing-server-disabled':'Existing media server registered'};
    function history(selector,rows,describeRow){const target=section.querySelector(selector);if(!rows.length){target.innerHTML='<li>No recent changes.</li>';return;}rows.slice(-5).reverse().forEach(item=>{const row=document.createElement('li');row.textContent=describeRow(item);target.append(row);});}
    history('[data-jobs]',state.jobs||[],j=>(j.kind==='create'?'Add server':'Remove server')+' — '+String(j.status||'pending').replace(/_/g,' '));
    history('[data-audit]',state.audit||[],a=>new Date(a.at*1000).toLocaleString()+' · '+(describe[a.action]||'Server settings updated'));
    section.querySelector('[data-refresh]').onclick=()=>{const draft=capacityDraft;act(async()=>{},draft===null?'Capacity refreshed.':'Capacity refreshed. Your entered participant limit is kept; review before applying.');};
    section.querySelector('[data-add]').onclick=addServer;section.querySelector('[data-add]').disabled=blockedCreate;
    const capacitySection=section,capacityGeneration=entryId,capacityForm=section.querySelector('[data-capacity]'),capacityInput=capacityForm.elements.per_node_participant_limit;
    const capacityValue=()=>/^\d+$/.test(capacityInput.value)?Number(capacityInput.value):NaN;
    function capacityError(value){if(!Number.isSafeInteger(value)||value<2)return 'Enter a whole number of 2 or more that can be stored exactly.';if(!Number.isSafeInteger(Math.max(1,nodes.length)*value))return 'The combined participant total is too large to store exactly.';return '';}
    function previewCapacity(){const value=capacityValue(),preview=section.querySelector('[data-capacity-preview]'),error=capacityError(value);preview.textContent=error||'Configured: '+nodes.length+' server'+(nodes.length===1?'':'s')+' × '+value+' places = '+nodes.length*value+' total places (up to '+nodes.length*Math.floor(value/2)+' two-person calls). Currently ready: '+readyCount+' server'+(readyCount===1?'':'s')+'; pending or unavailable servers cannot accept new calls.';}
    capacityInput.oninput=()=>{capacityDraft=capacityInput.value;previewCapacity();};previewCapacity();
    function capacityStatus(message,error=false){if(section!==capacitySection||entryId!==capacityGeneration)return;const el=section?.querySelector('[data-capacity-status]');if(el){el.textContent=message;el.setAttribute('role',error?'alert':'status');}}
    capacityForm.onsubmit=async event=>{event.preventDefault();if(pending)return;if(token()!==capacityCredential||state?.actor_id!==capacityActor){capacityStatus('Your account changed. Reopen admin before saving.',true);return;}const value=capacityValue(),error=capacityError(value);if(error){capacityStatus(error,true);return;}capacityDraft=capacityInput.value;pending=true;const buttons=[...section.querySelectorAll('button')].map(b=>[b,b.disabled]);buttons.forEach(([b])=>b.disabled=true);capacityStatus('Saving participant limit…');let saved=false;
      try{await request('/capacity','PUT',{...capacityVersion,per_node_participant_limit:value},capacityCredential);saved=true;capacityDraft=null;await refresh();capacityStatus('Participant limit '+value+' applied to the platform and every server.');}
      catch(error){if(error.status===409&&!saved){try{await refresh();capacityStatus('Capacity settings changed. Your entered value '+value+' is kept. Current saved limit: '+perServerLimit(state)+'. Review it, then apply again.',true);}catch{capacityStatus('Capacity settings changed. Your entered value is kept. Refresh status, review the saved limit, then apply again.',true);}}else capacityStatus(saved?'Participant limit saved, but status could not be refreshed. Refresh status to verify.':error.message+' Your entered value is kept. Refresh status before retrying.',true);}
      finally{pending=false;buttons.forEach(([b,disabled])=>{if(b.isConnected)b.disabled=disabled;});}
    };
    section.querySelector('[data-warning]').onsubmit=event=>{event.preventDefault();const amount=Math.round(Number(event.currentTarget.elements.traffic_budget.value)*100);act(()=>request('','PUT',{...capacityVersion,policy:{...p,monthly_traffic_budget_cents:amount}},capacityCredential),'Warning threshold saved.','[data-warning-status]');};
  }
  function intentKey(kind,actor=state?.actor_id){if(!actor)throw new Error('Refresh capacity before changing servers.');return 'ob-capacity-intent:'+String(actor)+':'+kind;}
  function savedIntent(kind,body,actor){const key=intentKey(kind,actor);let saved;try{saved=JSON.parse(sessionStorage.getItem(key)||'null');}catch{}if(saved){if(saved.kind!==kind||!saved.body||!saved.body.idempotency_key)throw new Error('A previous server request needs review.');return saved.body;}body={...body,idempotency_key:crypto.randomUUID()};sessionStorage.setItem(key,JSON.stringify({kind,body}));return body;}
  async function submitDialog(d,kind,path,body,context){
    if(pending)return;if(!context||context.credential!==token()||context.actor!==state?.actor_id){d.querySelector('[role="status"]').textContent='Your account changed. Close this dialog and reopen capacity.';return;}const key=intentKey(kind,context.actor);pending=true;d.querySelectorAll('button').forEach(b=>b.disabled=true);
    try{const input=savedIntent(kind,body,context.actor);await request(path,'POST',input,context.credential);sessionStorage.removeItem(key);d.close();await refresh();status('Server request accepted. You can follow its progress below.');}
    catch(error){const definite=error.status>=400&&error.status<500&&![408,429].includes(error.status);if(definite)sessionStorage.removeItem(key);const msg=d.querySelector('[role="status"]');if(!msg)return;msg.textContent=error.message+(definite?' The request was not accepted. Close this dialog, refresh status, and review the current limits before trying again.':' Your request is saved. Refresh status before retrying; do not create another request.');msg.setAttribute('role','alert');}
    finally{pending=false;d.querySelectorAll('button').forEach(b=>b.disabled=false);}
  }
  function addServer(){
    if(pending||!state)return;if(unresolvedCreate()){status('An existing server request needs review before another server can be requested.',true);return;}const p=state.policy,t=state.template,k=state.capacity||{},nodes=(state.nodes||[]).filter(n=>n.status!=='deleted');
    const limits={max_nodes:nodes.length+1,monthly_budget_cents:Math.max(p.monthly_budget_cents,state.cost.monthly_compute_cents+t.monthly_cents),admission_units:(nodes.length+1)*perServerLimit(state)};
    if(!Number.isSafeInteger(limits.admission_units)){status('The combined participant total is too large. Lower the participant limit before adding another server.',true);return;}
    const context={credential:token(),actor:state.actor_id};const body={...(state.capacity_revision?{capacity_revision:state.capacity_revision}:{revision:state.revision}),confirm:true,template_id:t.id,limits};
    let prior=null;try{prior=JSON.parse(sessionStorage.getItem(intentKey('create'))||'null')?.body;}catch{}
    const shown=prior||body;
    dialog(prior?'Review the pending server request':'Add one media server',
      '<p>One more server will be added after you confirm. Existing calls stay on their current server.</p><dl><dt>Servers</dt><dd>'+nodes.length+' → '+(nodes.length+1)+'</dd><dt>Additional monthly cost</dt><dd>'+esc(money(t.monthly_cents))+'</dd><dt>New monthly server budget</dt><dd>'+esc(money(shown.limits.monthly_budget_cents))+'</dd><dt>Configured two-person call limit</dt><dd>'+esc(number(Math.min(Math.floor(Number(k.configured_units||0)/2),nodes.length*Math.floor(perServerLimit(state)/2))))+' → '+esc(number(shown.limits.max_nodes*Math.floor(shown.limits.admission_units/shown.limits.max_nodes/2)))+'</dd></dl><p class="cap-muted">Bandwidth overages and taxes are separate. The new server takes time to become ready. Actual call quality and capacity still depend on load and network conditions.</p>'+(prior?'<p>A previous request has an uncertain result. This retries the same request ID and does not ask for another server.</p>':''),
      [{label:prior?'Retry same request':'Add server · +'+money(t.monthly_cents)+'/month',primary:true,run:d=>submitDialog(d,'create','/servers',shown,context)},{label:'Cancel',run:d=>d.close()}]);
  }
  function reconcileRequest(job,mode='reconcile'){
    if(pending)return;const context={credential:token(),actor:state.actor_id},generation=entryId;
    dialog(mode==='cancel'?'Cancel this server request?':'Reconcile this server request', mode==='cancel'?'<p>Cancel this unresolved request and release its pending capacity reservation after a fresh provider check. This does not prove the original creation failed, and it does not buy or delete a server.</p><p>Existing calls continue. The original request stays in history, and monitoring continues for late servers. If a server appears later, it will be quarantined for review and may incur provider charges.</p>':'<p>Check the original request against DigitalOcean. If a server is found, its identity will be linked for review. If the provider definitively rejected creation and no matching server exists, this request will close and its pending reservation will be released.</p><p>An empty server list alone cannot confirm failure. An unknown outcome stays held for provider confirmation. Existing calls continue. This check does not buy, restart, or remove a server.</p>',[
      {label:mode==='cancel'?'Cancel request after provider check':'Check provider & close if confirmed unsuccessful',primary:true,run:async d=>{
        if(pending||context.credential!==token()||context.actor!==state?.actor_id)return;
        pending=true;d.querySelectorAll('button').forEach(b=>b.disabled=true);d.querySelector('[role="status"]').textContent='Checking the original provider request…';
        try{const result=await request('/jobs/'+encodeURIComponent(job.id)+'/'+mode,'POST',{confirm:true},context.credential);if(generation!==entryId)return;d.close();await refresh();status(result.recovery?.message||'Reconciliation completed. Review request status.');}
        catch(error){if(generation===entryId){const note=d.querySelector('[role="status"]');note.textContent=error.message+' Refresh status before another check.';note.setAttribute('role','alert');}}
        finally{pending=false;d.querySelectorAll('button').forEach(b=>b.disabled=false);}
      }},{label:'Cancel',run:d=>d.close()}]);
  }
  function removeServer(node,count){
    const context={credential:token(),actor:state.actor_id},body={revision:state.revision,confirm:true,kind:'delete',node_id:node.id};
    dialog('Remove this media server?',
      '<p>This permanently removes the server after its active calls and reconnect reservations finish. No new calls will be assigned to it.</p>'+(count===1?'<div class="cap-alert critical"><strong>This is your only media server.</strong><p>New managed video calls will not have capacity until another server is ready.</p></div>':'')+'<p><code>'+esc(node.id)+'</code></p>',
      [{label:'Keep server',primary:true,run:d=>d.close()},{label:'Remove after calls finish',run:d=>submitDialog(d,'delete:'+node.id,'/jobs',body,context)}]);
  }
  async function mount(parent){
    if(!activeAdminTarget(parent)||!token())return;
    styles();const existing=parent.querySelector('#ob-media-fleet'),target=existing||document.createElement('section'),generation=entryId,attempt=++mountId,credential=token();
    section=target;
    if(!existing){target.id='ob-media-fleet';target.className='admin-card ob-cap';target.innerHTML='<h2>Video & voice capacity</h2><p data-cap-status role="status">Checking your servers…</p>';parent.prepend(target);}
    try{await refresh();}catch(error){
      // Navigation, account changes, or a newer mount own the surface now.
      if(!currentMount(target,generation,attempt,credential))return;
      status(error.message,true);
      // An initial surface can be reused by several mounts before any succeeds.
      // Keep one retry there; a rendered surface already owns Refresh status.
      if(!target.querySelector('[data-refresh]')&&!target.querySelector('[data-cap-retry]')){const retry=document.createElement('button');retry.type='button';retry.setAttribute('data-cap-retry','');retry.textContent='Try again';retry.onclick=()=>act(async()=>{});target.append(retry);}
    }
  }
  window.OwnlyMediaFleetAdmin={mount,enter,leave};
  function boot(){if(document.getElementById('view-6')?.classList.contains('active'))enter();}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
