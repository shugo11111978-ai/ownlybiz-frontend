(function(root,factory){
  var policy=factory();
  if(typeof module === 'object' && module.exports) module.exports=policy;
  else root.OBSearchIndexing=policy;
})(typeof window !== 'undefined' ? window : globalThis,function(){
  'use strict';
  function enabled(value){ return value === true || value === 1 || value === '1' || value === 'true'; }
  function customDomain(value){
    var host=String(value || '').trim().toLowerCase().replace(/\.$/,'');
    if(!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*$/.test(host)) return '';
    if(/(^|\.)(?:ownlybiz\.com|vercel\.app|localhost)$/.test(host)) return '';
    return host;
  }
  function eligible(capability){ return !!capability && capability.eligible === true && !!customDomain(capability.custom_domain); }
  function publicAllowed(expert,host){
    var primary=expert && expert.primary_domain || {};
    var domain=customDomain(primary.custom_domain || primary.domain);
    var requestHost=String(host || '').toLowerCase().replace(/:\d+$/,'').replace(/\.$/,'');
    return !!domain && enabled(primary.verified) && (primary.active == null || enabled(primary.active)) && enabled(expert && expert.allow_indexing) &&
      !!customDomain(requestHost) && requestHost.replace(/^www\./,'') === domain.replace(/^www\./,'');
  }
  function render(doc,capability,value){
    var input=doc.getElementById('sfield-indexing'),note=doc.getElementById('sfield-indexing-note');
    var allowed=eligible(capability);
    if(input){ input.disabled=!allowed;input.checked=allowed && enabled(value);input.setAttribute('aria-describedby','sfield-indexing-note'); }
    if(note) note.hidden=allowed;
    return allowed;
  }
  function read(doc){ var input=doc.getElementById('sfield-indexing');return !!input && !input.disabled && input.checked; }
  return {eligible:eligible,publicAllowed:publicAllowed,render:render,read:read};
});
