/* Fixed, privacy-safe media observation contract and presentation. */
(function(root,factory){var api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.OB_OPS_MEDIA=api;})(typeof window==='object'?window:null,function(){
  'use strict';
  var edges={rtt_ms:[20,50,100,200,500,1000,5000,600000],jitter_ms:[5,10,20,50,100,500,5000,600000],loss_pct:[0,1,2,5,10,20,50,100]};
  var dimensions={protocol:['udp','tcp','unknown'],candidate_type:['host','srflx','prflx','relay','unknown'],relay_protocol:['udp','tcp','tls','unknown']};
  var countKeys=['observations','limited','protocol','candidate_type','relay_protocol','rtt_ms','jitter_ms','loss_pct'];
  var rows=[['voice','peer','peer'],['voice','sfu','sfu_recv'],['video','peer','peer'],['video','sfu','sfu_recv']];
  function record(v){return v!==null&&typeof v==='object'&&!Array.isArray(v);}
  function keys(v,list){return record(v)&&Object.keys(v).length===list.length&&list.every(function(k){return Object.prototype.hasOwnProperty.call(v,k);});}
  function integer(v){return Number.isSafeInteger(v)&&v>=0;}
  function number(v,max){return typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=max;}
  function sum(list){return list.reduce(function(a,b){return a+b;},0);}
  function close(a,b){return Math.abs(a-b)<=1e-6;}
  function metric(m,name,observations){
    var bins=edges[name];
    if(!keys(m,['count','bins','mean','p95_upper'])||!integer(m.count)||m.count>observations||!Array.isArray(m.bins)||m.bins.length!==8||!m.bins.every(integer)||sum(m.bins)!==m.count)return false;
    if(m.count===0)return m.mean===null&&m.p95_upper===null;
    if(!number(m.mean,bins[7]))return false;
    var target=Math.ceil(m.count*.95),acc=0,p95=null,low=0,high=0;
    m.bins.forEach(function(n,i){acc+=n;if(p95===null&&acc>=target)p95=bins[i];low+=n*(i?bins[i-1]:0);high+=n*bins[i];});
    return m.p95_upper===p95&&m.mean>=low/m.count-1e-6&&m.mean<=high/m.count+1e-6;
  }
  function counts(c,cap){
    if(!keys(c,countKeys)||!integer(c.observations)||c.observations>cap||!integer(c.limited)||c.limited>c.observations)return false;
    if(!Object.keys(dimensions).every(function(k){return keys(c[k],dimensions[k])&&dimensions[k].every(function(label){return integer(c[k][label]);});}))return false;
    if(sum(Object.values(c.protocol))!==c.observations||sum(Object.values(c.candidate_type))!==c.observations||sum(Object.values(c.relay_protocol))!==c.candidate_type.relay||c.observations-c.candidate_type.unknown>c.protocol.udp+c.protocol.tcp)return false;
    return Object.keys(edges).every(function(k){return metric(c[k],k,c.observations);});
  }
  function coherent(total,parts){
    if(total.observations!==sum(parts.map(function(p){return p.observations;}))||total.limited!==sum(parts.map(function(p){return p.limited;})))return false;
    if(!Object.keys(dimensions).every(function(k){return dimensions[k].every(function(label){return total[k][label]===sum(parts.map(function(p){return p[k][label];}));});}))return false;
    return Object.keys(edges).every(function(k){var m=total[k];return m.count===sum(parts.map(function(p){return p[k].count;}))&&m.bins.every(function(n,i){return n===sum(parts.map(function(p){return p[k].bins[i];}));})&&(m.count===0||close(m.mean,sum(parts.map(function(p){return (p[k].mean||0)*p[k].count;}))/m.count));});
  }
  function validate(v,generatedAt){
    if(v==null)return true; // additive compatibility: old API is unavailable, not malformed
    if(!keys(v,['version','scope','source','sampled_at','ttl_sec','window_sec','bucket_sec','observed_window_sec','window_coverage_complete','latest','trailing','rows','diagnostics']))return false;
    var at=typeof v.sampled_at==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v.sampled_at)?Date.parse(v.sampled_at):NaN;
    var generated=generatedAt==null?null:Date.parse(generatedAt);
    if(!Number.isFinite(at)||at>Date.now()+10000||(generated!==null&&(!Number.isFinite(generated)||at>generated+10000||at<generated-30000)))return false;
    if(v.version!==1||v.scope!=='current_backend_process'||v.source!=='authenticated_browser_receive_observations'||v.ttl_sec!==45||v.window_sec!==900||v.bucket_sec!==60||!integer(v.observed_window_sec)||v.observed_window_sec>900||v.window_coverage_complete!==(v.observed_window_sec===900))return false;
    if(!counts(v.latest,2000)||!counts(v.trailing,120000)||!Array.isArray(v.rows)||v.rows.length!==4)return false;
    if(!v.rows.every(function(row,i){return keys(row,['channel','route','leg','latest','trailing'])&&row.channel===rows[i][0]&&row.route===rows[i][1]&&row.leg===rows[i][2]&&counts(row.latest,2000)&&counts(row.trailing,120000);}))return false;
    return coherent(v.latest,v.rows.map(function(r){return r.latest;}))&&coherent(v.trailing,v.rows.map(function(r){return r.trailing;}))&&keys(v.diagnostics,['rate_limited_total','capacity_rejected_total'])&&integer(v.diagnostics.rate_limited_total)&&integer(v.diagnostics.capacity_rejected_total);
  }
  var diagnosticCodes=["overview.shape","overview.status_time","alerts.shape","summary.source","runtime_identity.shape","overview.sections","alert_history.coherence","overview.section_status","storage.shape","storage.database_authority","storage.assets_shape","storage.assets_status","business.contract","payment_operations.contract","system.contract","database.contract","http.contract","cache.contract","assets.coverage","media_stability.contract","realtime.authority","realtime.socket_counts","realtime.metrics","realtime.alert_window","realtime.window_time","realtime.runtime","realtime.cluster_shape","realtime.cluster_counts","realtime.cluster_freshness","realtime.cluster_readiness","realtime.local_readiness","background_tasks.shape","background_tasks.counts","background_tasks.driver_counts","background_tasks.dead_metadata","background_tasks.dead_times","background_tasks.nonredis_dead","background_tasks.health","background_tasks.legacy_health","media_sfu.contract","security.contract","reply_assistant.contract","provenance.coherence","thresholds.contract","summary.coherence","live_capacity.contract","live_capacity.mode","live_capacity.epoch","payment_runtime.configuration","payment_runtime.environment","payment_runtime.unavailable","summary.sessions","summary.latency","summary.connected_users","overview.derived_status"];
  function diagnostic(v){return v&&v.valid===false&&diagnosticCodes.indexOf(v.rule)>=0&&v.section===v.rule.split('.')[0]?{valid:false,section:v.section,rule:v.rule}:null;}
  function safe(v){return v!=null&&validate(v)?JSON.parse(JSON.stringify(v)):null;}
  function esc(v){return String(v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function table(label,heads,body){return '<div class="ob-ops-table-wrap" role="region" aria-label="'+esc(label)+'" data-ob-focus-key="table:media-'+esc(label)+'" tabindex="0"><table class="ob-ops-table"><thead><tr>'+heads.map(function(h){return '<th>'+esc(h)+'</th>';}).join('')+'</tr></thead><tbody>'+body+'</tbody></table></div>';}
  function rowLabel(r){return (r.channel==='voice'?'Voice':'Video')+' · '+(r.route==='peer'?'Direct · peer':'SFU · receive');}
  function cells(list){return '<tr>'+list.map(function(v){return '<td>'+esc(v)+'</td>';}).join('')+'</tr>';}
  function value(v){return v===null?'Not measured':Number(v).toFixed(1);}
  function render(v,generatedAt){
    if(v==null||!validate(v,generatedAt))return '<section class="ob-ops-section" data-ob-telemetry-section="media_stability"><h3>Measured media network</h3><div class="ob-ops-empty ob-ops-unavailable">Media observations unavailable. Older clients or APIs may not report these measurements.</div></section>';
    var html='<section class="ob-ops-section" data-ob-telemetry-section="media_stability"><h3>Measured media network</h3><p class="ob-ops-section-lead">This API replica only · sampled '+esc(v.sampled_at)+'. Fresh participant observations expire after 45 seconds. One call can contribute two participants; these are not call counts. Receipt freshness does not prove the instantaneous route. SFU send leg is not measured.</p>';
    html+='<h4>Fresh participant observations</h4>'+table('Selected ICE protocol',['Channel / route / leg','UDP','TCP','Unknown','Known / observations','UDP share of known'],v.rows.map(function(r){var c=r.latest,known=c.protocol.udp+c.protocol.tcp;return cells([rowLabel(r),c.protocol.udp,c.protocol.tcp,c.protocol.unknown,known+' / '+c.observations,known?(100*c.protocol.udp/known).toFixed(1)+'%':'Not measured']);}).join(''));
    html+='<p class="ob-ops-section-lead">Selected ICE candidate protocol and client-to-TURN protocol are separate measurements. A UDP candidate can use a TCP relay connection.</p><h4>Client-to-TURN relay protocol</h4>'+table('Relay protocol',['Channel / route / leg','UDP','TCP','TLS','Unknown','Relay observations'],v.rows.map(function(r){var c=r.latest;return cells([rowLabel(r),c.relay_protocol.udp,c.relay_protocol.tcp,c.relay_protocol.tls,c.relay_protocol.unknown,c.candidate_type.relay]);}).join(''));
    html+='<h4>Quality · last 15 minute buckets</h4><p class="ob-ops-section-lead">Observed '+v.observed_window_sec+' / 900 seconds · '+(v.window_coverage_complete?'window warmed':'window warming')+'. Up to one accepted sample per participant every 15 seconds. Sample fractions are not call success rates. Jitter and loss describe inbound audio, including in video calls. RTT describes the selected ICE pair.</p>';
    html+=table('Quality samples',['Channel / route / leg','Metric','Mean','Approx. p95 upper bound','Measured / accepted samples'],v.rows.map(function(r){return Object.keys(edges).map(function(k){var m=r.trailing[k],unit=k==='loss_pct'?'%':' ms',label=k==='rtt_ms'?'RTT':k==='jitter_ms'?'Audio jitter':'Audio loss';return cells([rowLabel(r),label,value(m.mean)+(m.mean===null?'':unit),value(m.p95_upper)+(m.p95_upper===null?'':unit),m.count+' / '+r.trailing.observations]);}).join('');}).join(''));
    html+='<p class="ob-ops-section-lead">Limited reports: '+v.latest.limited+' / '+v.latest.observations+' fresh, '+v.trailing.limited+' / '+v.trailing.observations+' trailing samples. Process-lifetime rejections: '+v.diagnostics.rate_limited_total+' rate-limited; '+v.diagnostics.capacity_rejected_total+' at capacity. Missing observations and older clients are outside measured coverage, not classified unhealthy. No fleet-wide or validated capacity claim.</p></section>';
    return html;
  }
  return Object.freeze({validate:validate,safe:safe,render:render,diagnostic:diagnostic});
});
