(function(root){
  'use strict';
  var fields=['version','leg','limited','protocol','local_candidate_type','relay_protocol','rtt_ms','jitter_ms','loss_pct'];
  function finite(v,max){return typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=max;}
  function valid(o){return !!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).sort().join('|')===fields.slice().sort().join('|')&&o.version===1&&['peer','sfu_recv'].includes(o.leg)&&typeof o.limited==='boolean'
    &&[null,'udp','tcp'].includes(o.protocol)&&[null,'host','srflx','prflx','relay'].includes(o.local_candidate_type)&&[null,'udp','tcp','tls'].includes(o.relay_protocol)
    &&(o.protocol!==null||(o.local_candidate_type===null&&o.relay_protocol===null))&&(o.local_candidate_type==='relay'||o.relay_protocol===null)
    &&['rtt_ms','jitter_ms','loss_pct'].every(function(k){return o[k]===null||finite(o[k],k==='loss_pct'?100:600000);});}
  function message(sid,o,delivery){
    if(typeof sid!=='string'||!sid||!valid(o)||!delivery||!['peer','sfu'].includes(delivery.transport)||!Number.isSafeInteger(delivery.generation)||delivery.generation<1||o.leg!==(delivery.transport==='peer'?'peer':'sfu_recv'))return null;
    var copy={};fields.forEach(function(k){copy[k]=o[k];});
    return {type:'rtc_quality',observation_only:true,session_id:sid,transport:delivery.transport,transport_generation:delivery.generation,network_observation:copy};
  }
  function create(leg){
    var baseline=new Map(),selection=null;
    function reset(){baseline.clear();selection=null;}
    function empty(limited){return {version:1,leg:leg,limited:!!limited,protocol:null,local_candidate_type:null,relay_protocol:null,rtt_ms:null,jitter_ms:null,loss_pct:null};}
    function project(reports){
      var out=empty(false),index=new Map(),audio=[],pairs=[],transportPairs=[],iterator=reports&&typeof reports.values==='function'&&reports.values();
      if(!iterator){reset();return out;}
      for(var n=0;n<=1024;n++){
        var step=iterator.next();if(step.done)break;
        if(n===1024){reset();return empty(true);}
        var r=step.value;if(!r||typeof r!=='object')continue;
        if(typeof r.id==='string')index.set(r.id,r);
        if(r.type==='transport'&&typeof r.selectedCandidatePairId==='string')transportPairs.push(r.selectedCandidatePairId);
        if(r.type==='candidate-pair'&&r.state==='succeeded'&&r.selected===true)pairs.push(r);
        if(r.type==='inbound-rtp'&&!r.isRemote&&(r.kind||r.mediaType)==='audio')audio.push(r);
      }
      var ids=Array.from(new Set(transportPairs)),pair=null;
      if(ids.length===1){var selected=index.get(ids[0]);if(selected&&selected.type==='candidate-pair'&&selected.state==='succeeded')pair=selected;}
      else if(ids.length===0&&pairs.length===1)pair=pairs[0];
      var nextSelection=pair&&String(pair.id||'');
      if(!nextSelection||nextSelection!==selection)baseline.clear();selection=nextSelection||null;
      if(pair){
        var candidate=index.get(pair.localCandidateId);
        if(candidate&&candidate.type==='local-candidate'&&['udp','tcp'].includes(candidate.protocol)){
          out.protocol=candidate.protocol;
          if(['host','srflx','prflx','relay'].includes(candidate.candidateType))out.local_candidate_type=candidate.candidateType;
          if(out.local_candidate_type==='relay'&&['udp','tcp','tls'].includes(candidate.relayProtocol))out.relay_protocol=candidate.relayProtocol;
        }
        if(finite(pair.currentRoundTripTime,600))out.rtt_ms=pair.currentRoundTripTime*1000;
      }
      if(audio.length>16){baseline.clear();out.limited=true;return out;}
      var next=new Map(),lost=0,received=0,invalidLoss=false,hasDelta=false;
      audio.forEach(function(r){
        if(finite(r.jitter,600))out.jitter_ms=Math.max(out.jitter_ms===null?0:out.jitter_ms,r.jitter*1000);
        var key=String(r.id||'')+':'+String(r.ssrc||''),prior=baseline.get(key);
        if(!finite(r.packetsLost,Number.MAX_SAFE_INTEGER)||!finite(r.packetsReceived,Number.MAX_SAFE_INTEGER)){invalidLoss=true;return;}
        next.set(key,{lost:r.packetsLost,received:r.packetsReceived});
        if(!prior||r.packetsLost<prior.lost||r.packetsReceived<prior.received){invalidLoss=true;return;}
        lost+=r.packetsLost-prior.lost;received+=r.packetsReceived-prior.received;hasDelta=true;
      });
      baseline=next;
      if(!invalidLoss&&hasDelta&&lost+received>0)out.loss_pct=100*lost/(lost+received);
      return out;
    }
    return {project:project,reset:reset};
  }
  var api={create:create,validObservation:valid,message:message};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.OB_MEDIA_NETWORK_OBSERVATION=api;
})(typeof window==='undefined'?globalThis:window);
