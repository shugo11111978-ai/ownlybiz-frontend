(function(root){
  'use strict';
  // Independent observations: never touch negotiation, capture, playback or billing.
  function create(options){
    var stopped=false,timer=null,baseline=new Map(),last=null,visibilityEpoch=0;
    function resetObservations(){try{if(options.resetObservations)options.resetObservations();}catch(_){}}
    function visibilityChanged(){visibilityEpoch++;baseline.clear();last=null;resetObservations();}
    if(root.document&&root.document.addEventListener)root.document.addEventListener('visibilitychange',visibilityChanged);
    function current(){return !stopped&&options.current();}
    function empty(){return Object.assign({},options.identity,{supported:false,fresh:false,level:null,sampledAt:0,muted:null,inboundSeen:false,progressing:false});}
    function snapshot(){
      if(!current())return empty();
      var fresh=!!last&&Date.now()-last.sampledAt<=1500&&!(root.document&&root.document.hidden);
      return Object.assign({},options.identity,last||empty(),{fresh:fresh,level:fresh&&last?last.level:null,muted:options.muted?options.muted():null,inboundSeen:!!(fresh&&last&&last.inboundSeen),progressing:!!(fresh&&last&&last.progressing)});
    }
    async function sample(){
      if(!current())return;
      if(root.document&&root.document.hidden){baseline.clear();last=null;resetObservations();schedule();return;}
      try{
        var sampleEpoch=visibilityEpoch,sampleStartedAt=Date.now();
        var reports=await options.read();
        if(!current())return;
        if(sampleEpoch!==visibilityEpoch||(root.document&&root.document.hidden)){baseline.clear();last=null;resetObservations();schedule();return;}
        try{if(options.observeReports)options.observeReports(reports);}catch(_){resetObservations();}
        var next=new Map(),level=null,inboundSeen=false,progressing=false;
        reports.forEach(function(report){
          if(report.type!=='inbound-rtp'||report.isRemote||(report.kind||report.mediaType)!=='audio')return;
          var key=String(report.id||'')+':'+String(report.ssrc||''),prior=baseline.get(key);
          var bytes=Number(report.bytesReceived),packets=Number(report.packetsReceived);
          var energy=Number(report.totalAudioEnergy),duration=Number(report.totalSamplesDuration);
          if(bytes>0||packets>0)inboundSeen=true;
          if(prior&&((Number.isFinite(bytes)&&bytes>prior.bytes)||(Number.isFinite(packets)&&packets>prior.packets)))progressing=true;
          var value=null;
          if(typeof report.audioLevel==='number'&&Number.isFinite(report.audioLevel)&&report.audioLevel>=0&&report.audioLevel<=1)value=report.audioLevel;
          else if(prior&&Number.isFinite(energy)&&Number.isFinite(duration)&&duration>prior.duration&&energy>=prior.energy)value=Math.sqrt(Math.max(0,(energy-prior.energy)/(duration-prior.duration)));
          if(value!==null)level=Math.max(level===null?0:level,Math.min(1,value));
          next.set(key,{bytes:bytes,packets:packets,energy:energy,duration:duration});
        });
        baseline=next;last={supported:level!==null,level:level,progressStartedAt:last?last.sampleStartedAt:0,sampleStartedAt:sampleStartedAt,sampledAt:Date.now(),inboundSeen:inboundSeen,progressing:progressing};
        if(options.updated)options.updated(snapshot());
      }catch(_){if(current()){baseline.clear();last=null;resetObservations();}}
      schedule();
    }
    function schedule(){if(current())timer=root.setTimeout(sample,500);}
    schedule();
    return {snapshot:snapshot,stop:function(){stopped=true;root.clearTimeout(timer);baseline.clear();last=null;resetObservations();if(root.document&&root.document.removeEventListener)root.document.removeEventListener('visibilitychange',visibilityChanged);}};
  }
  root.OB_MEDIA_OBSERVATION={create:create};
})(window);
