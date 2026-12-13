import assert from 'node:assert/strict';
import {mountPublicSignup} from '../assets/public-signup.mjs';

const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const drain=()=>new Promise(setImmediate);
const priorLocation=globalThis.location,priorDocument=globalThis.document;
const redirects=[];
globalThis.location={pathname:'/signup',href:'https://ownlybiz.com/signup',replace:url=>redirects.push(url)};
globalThis.document={getElementById:()=>null};
try {
  const scope={querySelector(){assert.fail('success/retired path must not replace form DOM');}};
  const url=new URL('https://ownlybiz.com/signup?plan=scale&interval=annual&entry=pricing&utm_source=guide#details');
  globalThis.location.href=url.href;
  let starts=0,leaves=0,creates=0,applied=[];
  const controller={start(){starts++;return true;},leave(){leaves++;}};
  const dependencies={runtime:{nativeRequired:()=>false,applyRoute:value=>applied.push(value.href)},experience:{create:options=>{creates++;assert.equal(options.scope,scope);assert.equal(options.public,true);return controller;}}};

  const pending=deferred();
  const retireImport=mountPublicSignup(scope,{url,load:()=>pending.promise});retireImport();
  pending.resolve(dependencies);await drain();
  assert.equal(starts,0,'Exit before imports resolve never initializes signup');assert.equal(creates,0);assert.deepEqual(redirects,[]);

  const retire=mountPublicSignup(scope,{url,load:async()=>dependencies});await drain();
  assert.equal(starts,1);assert.deepEqual(applied,[url.href]);retire();retire();assert.equal(leaves,1,'one instance, one disposal');

  const authDependencies={...dependencies,runtime:{nativeRequired:()=>true,applyRoute(){assert.fail('native state must not initialize a new signup');}}};
  const releaseNative=mountPublicSignup(scope,{url,load:async()=>authDependencies});await drain();releaseNative();
  const target=new URL(redirects.pop());assert.equal(target.searchParams.get('native_signup'),'1');
  target.searchParams.delete('native_signup');assert.equal(target.href,url.href,'native handoff preserves all original controls, attribution and hash');
  assert.equal(creates,1);

  const late=deferred();
  const duringStart={...dependencies,experience:{create:()=>({start:()=>late.promise,leave(){leaves++;}})}};
  const releaseLate=mountPublicSignup(scope,{url,load:async()=>duringStart});await drain();releaseLate();
  late.resolve(false);await drain();assert.deepEqual(redirects,[],'retired startup cannot redirect a newer route');

  const rejected=deferred();
  const releaseRejected=mountPublicSignup(scope,{url,load:()=>rejected.promise});releaseRejected();
  rejected.reject(new Error('synthetic import failure'));await drain();assert.deepEqual(redirects,[]);

  const lateAuth={...dependencies,experience:{create:()=>({start:()=>false,leave(){}})}};
  const releaseLateAuth=mountPublicSignup(scope,{url,load:async()=>lateAuth});await drain();releaseLateAuth();
  assert.equal(new URL(redirects.pop()).searchParams.get('native_signup'),'1','auth change before activation returns to native owner');

  let handoff;
  const switched={...dependencies,experience:{create:options=>{handoff=options.onNative;return controller;}}};
  const releaseSwitched=mountPublicSignup(scope,{url,load:async()=>switched});await drain();
  globalThis.location.href='https://ownlybiz.com/signup?plan=pro&interval=monthly#updated';
  handoff();handoff();assert.equal(redirects.length,1,'mid-mount auth hands off once');
  assert.equal(new URL(redirects[0]).searchParams.get('plan'),'pro','handoff preserves current user selection');
  assert.equal(new URL(redirects[0]).hash,'#updated');releaseSwitched();redirects.length=0;handoff();assert.deepEqual(redirects,[]);
  console.log(JSON.stringify({status:'PASS',contracts:'lazy import retirement, instance disposal, preserved native handoff, stale startup, auth recheck',externalRequests:0}));
} finally {
  if(priorDocument===undefined)delete globalThis.document;else globalThis.document=priorDocument;
  if(priorLocation===undefined)delete globalThis.location;else globalThis.location=priorLocation;
}
