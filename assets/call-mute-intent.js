/* Explicit microphone intent belongs to one authenticated session, not a device. */
(function(root){
  'use strict';
  var prefix='ob_call_mute_v1:', memory={}, readerOwners=new WeakMap();
  function roleKey(role){return ['client','expert','admin','support'].indexOf(role)>=0?role:'';}
  function owner(sid,role,identity){
    if(role==='expert' && root.obIsMiniSuiteRoute?.()){
      if(!identity?.readerSuiteCurrent?.())return null;
      var principal=root.OB_MINI_CALL?.principal(sid);
      if(!principal)return null;
      var bound=readerOwners.get(identity);
      if(!bound){
        bound={sid:String(sid),principal:principal,scope:root.OB_MINI_CALL.capture(sid)};
        readerOwners.set(identity,bound);
      }
      return bound.sid===String(sid)&&bound.principal===principal&&bound.scope.readerSuiteCurrent()?{key:'reader',principal}:null;
    }
    if(identity?.readerSuiteCurrent || !roleKey(role) || !identity?.principal || !root.OB_CLIENT_CONTEXT?.isCurrent(identity))return null;
    return {key:role,principal:identity.principal};
  }
  function valid(value){return value&&value.version===1&&typeof value.sid==='string'&&typeof value.principal==='string'&&typeof value.muted==='boolean';}
  function load(role){
    try{
      var raw=root.sessionStorage.getItem(prefix+role);
      if(raw===null)return valid(memory[role])?memory[role]:null;
      var value=JSON.parse(raw);
      if(!valid(value))throw new Error('Unreadable microphone intent');
      memory[role]=value;return value;
    }catch(_){return valid(memory[role])?memory[role]:{unreadable:true};}
  }
  function save(role,value){memory[role]=value;try{if(value)root.sessionStorage.setItem(prefix+role,JSON.stringify(value));else root.sessionStorage.removeItem(prefix+role);}catch(_){} }
  function read(sid,role,identity){
    var account=sid&&owner(sid,role,identity);
    if(!account)return true;
    var value=load(account.key);
    if(value&&value.unreadable)return true;
    return !!(value&&value.sid===String(sid)&&value.principal===account.principal&&value.muted);
  }
  function begin(sid,role,identity){
    var muted=read(sid,role,identity);
    write(sid,role,identity,muted);
    return muted;
  }
  function write(sid,role,identity,muted){
    var account=sid&&owner(sid,role,identity);
    if(!account||typeof muted!=='boolean')return false;
    save(account.key,{version:1,sid:String(sid),principal:account.principal,muted});return true;
  }
  function terminal(sid){
    if(!sid)return;
    ['client','expert','admin','support','reader'].forEach(function(role){var value=load(role);if(value&&value.sid===String(sid))save(role,null);});
  }
  root.OB_CALL_MUTE_INTENT=Object.freeze({read:read,begin:begin,write:write,terminal:terminal,clearReader:function(){save('reader',null);}});
})(window);
