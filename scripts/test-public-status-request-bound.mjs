import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// The shared regional endpoint replaces a second copy of public status + profile discovery.
const html = readFileSync(new URL('../index.html',import.meta.url),'utf8');
assert(!html.includes('ownlybiz-expert-consent-disable-guard-20260602'));
const source = html.slice(html.indexOf('  var regionRequest;'),html.indexOf('  window.obIsExpertPrivacyContext ='));
let scope = '', banner = false, privatePage = false;
const pending = [];
const context = vm.createContext({
  AbortController,setTimeout,clearTimeout,Date,
  window:{},document:{getElementById:()=>null},
  expertPrivacyScope:()=>scope,appConsentSuppressedContext:()=>privatePage,liveSessionActive:()=>false,
  getConsent:()=>({}),hasConsentChoice:()=>false,closeConsent:()=>{banner=false;},openConsent:()=>{banner=true;},
  fetch:(url,options)=>new Promise(resolve=>{
    assert.equal(options.credentials,'omit');
    pending.push({slug:new URL(url,'https://example.com').searchParams.get('expert'),respond:mode=>resolve({
      ok:true,json:async()=>({effective_mode:mode,policy_revision:'a'.repeat(64),opt_in_required:mode==='automatic'})
    })});
  })
});
vm.runInContext(source,context);
function refresh(){for(let n=0;n<100;n++) context.requestExpertRegion();}
const settled = ()=>new Promise(resolve=>setImmediate(resolve));
refresh();
scope='@custom.example'; refresh();
privatePage=true; scope='alba'; refresh();
assert.equal(pending.length,0,'platform, unresolved domains, and private routes make no regional requests');
privatePage=false; refresh();
assert.deepEqual(pending.map(p=>p.slug),['alba'],'concurrent view updates share one regional request');
scope='bella'; refresh();
assert.deepEqual(pending.map(p=>p.slug),['alba','bella']);
pending[1].respond('off'); await settled();
pending[0].respond('automatic'); await settled();
assert.equal(context.activeExpertRegion().scope,'bella');
assert.equal(context.expertTrackingEnabled(),false,'late reply for a different expert cannot grant consent');
assert.equal(banner,false);
refresh();
assert.equal(pending.length,2,'cached current decision suppresses repeated requests');
scope='alba'; refresh(); pending[2].respond('automatic'); await settled();
assert(context.expertTrackingEnabled()); assert(banner);
refresh(); assert.equal(pending.length,3);
console.log('Passed regional request bounds, cache ownership and stale-response checks.');
