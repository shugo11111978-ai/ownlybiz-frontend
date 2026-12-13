import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
export const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
// Deliberately synthetic prices distinguish published-catalog rendering from
// accidentally copied defaults. No production account or credential is used.
export const offer={available:true,signup_available:true,offer_version:'subscription_v2',catalog_revision:7701,currency:'usd',
 software_trial:{calendar_months:2,payment_method_required:true,repeat_trial:false},
 payment_fee_policy:{currency:'usd',processing_included:true,quoted_scope:'standard_us_domestic_card',basis_points:325,fixed_cents:45},
 plans:['starter','pro','scale'].map((id,i)=>({id,name:id[0].toUpperCase()+id.slice(1),currency:'usd',offer_version:'subscription_v2',monthly_price:41+i*60,annual_price:411+i*600,features:['Expert website','Written answers'],quantities:{extra_pages:2,creation_ai_credits:10,chat_concurrency:2,group_capacity:10,free_intro_minutes:3,one_to_one_call_minutes:30,group_participant_minutes:100},trial_quantities:{}})),comparison_rows:[]};
export const publicFixtures=new Map([
 ['/api/billing/public-offer',offer],
 ['/api/config',{analytics:{},seo:{platform_schema_enabled:'1',platform_schema_name:'Ownlybiz',platform_schema_url:'https://ownlybiz.com/',platform_schema_type:'SoftwareApplication'},features:{}}],
 ['/api/tracking/config',{success:true,enabled:false,consent_required:true,settings:{enabled:false},providers:{}}],
 ['/api/security/config',{security:{turnstile_actions:[],turnstile_configured:false,turnstile_site_key:''}}],
]);
export function loadFixtureHandler({origin='http://127.0.0.1:8917',env={}}={}) {
 const calls=[],cache=new Map();
 const context=vm.createContext({URL,URLSearchParams,AbortController,setTimeout,clearTimeout,Buffer,
   process:{cwd:()=>root,env:{NODE_ENV:'test',OWNLYBIZ_API_URL:origin,...env}}});
 const parse=vm.runInContext('JSON.parse',context);
 context.fetch=async(url)=>{
   const target=new URL(url,origin);calls.push(target.pathname);
   if (target.origin!==origin) throw new Error('External network forbidden');
   const payload=publicFixtures.get(target.pathname);
   return {ok:!!payload,status:payload?200:404,json:async()=>parse(JSON.stringify(payload||{error:'No fixture'}))};
 };
 function load(filename) {
   let target=path.resolve(filename);if (!path.extname(target)) target+='.js';
   if (!target.startsWith(root+path.sep)) throw new Error('Unexpected fixture module');
   if (cache.has(target)) return cache.get(target).exports;
   const module={exports:{}};cache.set(target,module);
   const require=name=>name==='fs'?fs:name==='path'?path:name.startsWith('.')?load(path.resolve(path.dirname(target),name)):(()=>{throw new Error('Unsupported fixture dependency');})();
   vm.runInContext('(function(require,module,exports){\n'+fs.readFileSync(target,'utf8')+'\n})',context,{filename:target})(require,module,module.exports);
   return module.exports;
 }
 return {handler:load(path.join(root,'api/seo-shell.js')),calls};
}
export async function requestFixture(handler,url,{host='ownlybiz.com',headers={},method='GET'}={}) {
 const result={status:0,headers:{},body:''};
 const response={setHeader(name,value){result.headers[name.toLowerCase()]=value;},status(code){result.status=code;return response;},send(body){result.body=String(body);},end(){},json(value){result.body=JSON.stringify(value);}};
 await handler({url,headers:{host,...headers},method},response);return result;
}
