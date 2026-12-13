/* Isolated customer-event adapter. This document has an opaque origin and no
 * access to the storefront DOM, cookies, storage, credentials or form fields. */
(function () {
  'use strict';
  // Loading this asset in a regular document must never start a vendor.
  if (window.origin !== 'null' || window.parent === window) return;
  var initialized=false, channel='', connection=null, dispatch=null;
  function tell(status,event){parent.postMessage({type:'ob:pixel',channel:channel,status:status,event:event||''},'*');}
  var scriptReady=null;
  function script(url,onload){scriptReady=new Promise(function(resolve,reject){var s=document.createElement('script');s.async=true;s.src=url;s.referrerPolicy='no-referrer';s.onload=function(){try{if(onload)onload();resolve();}catch(_){reject(new Error('Adapter unavailable'));}};s.onerror=function(){reject(new Error('Adapter unavailable'));};document.head.appendChild(s);});return scriptReady;}
  function google(c,ctx){
    window.dataLayer=[];window.gtag=function(){dataLayer.push(arguments);};
    gtag('consent','default',{analytics_storage:'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
    gtag('consent','update',{analytics_storage:ctx.analytics?'granted':'denied',ad_storage:ctx.marketing?'granted':'denied',ad_user_data:ctx.marketing?'granted':'denied',ad_personalization:ctx.marketing?'granted':'denied'});
    gtag('set','url_passthrough',false);gtag('set','ads_data_redaction',true);
    gtag('js',new Date());
    if(c.provider==='gtm'){
      dataLayer.push({'gtm.start':Date.now(),event:'gtm.js'});
      script('https://www.googletagmanager.com/gtm.js?id='+encodeURIComponent(c.id));
      return function(e){dataLayer.push(Object.assign({event:e.name,ob_event_version:1},e.parameters));};
    }
    gtag('config',c.id,{send_page_view:false,client_id:ctx.client_id,storage:'none',allow_google_signals:false,allow_ad_personalization_signals:false,page_location:ctx.page_location,page_referrer:'',ignore_referrer:true});
    script('https://www.googletagmanager.com/gtag/js?id='+encodeURIComponent(c.id));
    return function(e){
      var p=Object.assign({},e.parameters,{send_to:c.id});
      if(e.name!=='purchase')return false;
      p.send_to=c.id+'/'+c.label;gtag('event','conversion',p);
      return true;
    };
  }
  function meta(c){
    var f=window.fbq=function(){f.callMethod?f.callMethod.apply(f,arguments):f.queue.push(arguments);};
    f.push=f;f.loaded=true;f.version='2.0';f.queue=[];window._fbq=f;
    f('set','autoConfig',false,c.id);f('init',c.id);f('consent','grant');
    script('https://connect.facebook.net/en_US/fbevents.js');
    var names={page_view:'PageView',view_item:'ViewContent',begin_checkout:'InitiateCheckout',generate_lead:'Lead',sign_up:'CompleteRegistration',purchase:'Purchase',booking_confirmed:'Schedule'};
    return function(e){var p=e.parameters;f(names[e.name]?'trackSingle':'trackSingleCustom',c.id,names[e.name]||e.name,p,{eventID:p.event_id});return true;};
  }
  function tiktok(c){
    window.TiktokAnalyticsObject='ttq';var q=window.ttq=[];
    var methods=['page','track','identify','instances','debug','on','off','once','ready','alias','group','enableCookie','disableCookie','holdConsent','revokeConsent','grantConsent'];
    q.setAndDefer=function(t,m){t[m]=function(){t.push([m].concat([].slice.call(arguments)));};};
    methods.forEach(function(m){q.setAndDefer(q,m);});
    q.instance=function(id){var inst=q._i[id]||[];methods.forEach(function(m){q.setAndDefer(inst,m);});return inst;};
    q._i={};q._i[c.id]=[];q._i[c.id]._u='https://analytics.tiktok.com/i18n/pixel/events.js';q._t={};q._t[c.id]=Date.now();q._o={};q._o[c.id]={};
    q.disableCookie();q.grantConsent();script('https://analytics.tiktok.com/i18n/pixel/events.js?sdkid='+encodeURIComponent(c.id)+'&lib=ttq');
    var names={page_view:'PageView',view_item:'ViewContent',begin_checkout:'InitiateCheckout',generate_lead:'SubmitForm',sign_up:'CompleteRegistration',purchase:'Purchase'};
    return function(e){q.track(names[e.name]||e.name,e.parameters,{event_id:e.parameters.event_id});return true;};
  }
  function microsoft(c){
    var pending=[];window.uetq=[];uetq.push('consent','default',{ad_storage:'denied'});uetq.push('consent','update',{ad_storage:'granted'});
    script('https://bat.bing.com/bat.js',function(){var options={ti:c.id,q:window.uetq,disableAutoPageView:true,enableAutoSpaTracking:false};window.uetq=new UET(options);pending.splice(0).forEach(function(e){send(e);});});
    function send(e){if(!window.UET){pending.push(e);return;}var p=e.parameters;uetq.push('event',e.name,{event_category:p.service_type||'website',event_label:p.transaction_id||'',revenue_value:e.name==='purchase'?p.value:undefined,currency:p.currency||'USD',event_id:p.event_id});}
    return function(e){send(e);return true;};
  }
  addEventListener('message',function(event){
    if(event.source!==parent||!event.data||typeof event.data!=='object')return;
    var m=event.data;
    if(m.type==='ob:pixel:init'&&!initialized){
      initialized=true;channel=m.channel;connection=m.connection;
      if(!/^[a-f0-9-]{36}$/.test(channel||'')||!connection)return;
      try{
        dispatch=/^(google_ads|gtm)$/.test(connection.provider)?google(connection,m.context):connection.provider==='meta'?meta(connection):connection.provider==='tiktok'?tiktok(connection):connection.provider==='microsoft_uet'?microsoft(connection):null;
        if(dispatch&&scriptReady){var send=dispatch;dispatch=null;scriptReady.then(function(){dispatch=send;tell('ready');}).catch(function(){tell('error');});}else tell('error');
      }catch(_){tell('error');}
    }else if(m.type==='ob:pixel:event'&&m.channel===channel&&dispatch&&m.event){
      try{if(dispatch(m.event)!==false)tell('dispatched',m.event.parameters.event_id);}catch(_){tell('error');}
    }
  });
  parent.postMessage({type:'ob:pixel:loaded'},'*');
})();
