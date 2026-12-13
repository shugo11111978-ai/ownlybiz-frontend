import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

// Only extracted source and isolated documents; every browser request is fulfilled locally.
const root=process.env.OWNLYBIZ_TEST_SOURCE||fileURLToPath(new URL('..',import.meta.url));
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const read=name=>fs.existsSync(path.join(root,name))?fs.readFileSync(path.join(root,name),'utf8'):'';
const secure=read('assets/secure-tab-handoff.js'),verification=read('assets/email-verification.js');
function cut(from,to,source=html){const a=source.indexOf(from),b=source.indexOf(to,a+from.length);assert(a>=0&&b>a,from);return source.slice(a,b);}
function execute(source,env){env.window=env;vm.runInNewContext(source,env,{timeout:1000});return env;}
class Storage{constructor(values={}){this.data=new Map(Object.entries(values));}getItem(k){return this.data.get(k)??null;}setItem(k,v){this.data.set(k,String(v));}removeItem(k){this.data.delete(k);}clear(){this.data.clear();}}
const data={token:'ordinary-support-fixture',user:{id:'expert-1',name:'Ann "The Coach" Lee',role:'expert',slug:'dr-lee',support_view:true},support_session:{subject_expert_id:'expert-1',subject_expert_slug:'dr-lee',read_only:true,impersonation:true},redirect_path:'/dash/dr-lee'};
data.user.support_session=data.support_session;
function fixture(){
  let principal='admin-fixture',child;
  const parent=new Storage({ob_t:principal,ob_u:'parent-user',unrelated:'parent-only'}),local=new Storage({ob_t:principal});
  const env={URL,URLSearchParams,Error,Object,String,JSON,decodeURIComponent,setTimeout:()=>1,clearTimeout(){},crypto:{randomUUID:()=> 'owned-fixture'},sessionStorage:parent,localStorage:local,history:{state:null,replaceState(){}},location:{href:'https://fixture.invalid/admin/experts',origin:'https://fixture.invalid'},obResolveAuthToken:()=>principal,open(){child={closed:false,opener:env,sessionStorage:new Storage(Object.fromEntries(parent.data)),location:{href:'about:blank',replace(url){this.href=url;}},document:{title:'',body:{textContent:''}},close(){this.closed=true;}};return child;}};
  execute(secure,env);return {env,parent,local,get child(){return child;},change(){principal='another-admin';}};
}
const policy=read('assets/ops-target-policy.js'),policyEnv=execute(policy,{});
const apiOrigin=policyEnv.OB_OPS_TARGET_POLICY.target.api_base;
const cors={'Access-Control-Allow-Origin':'https://fixture.invalid','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type, Authorization'};
const failures=[];
async function check(name,fn){try{await fn();console.log('PASS '+name);}catch(error){failures.push(name+': '+error.message);console.log('FAIL '+name+': '+error.message);}}

await check('legacy URL credentials are scrubbed without installing a session',async()=>{
  const session=new Storage({ob_t:'existing-session'}),local=new Storage(),location=new URL('https://fixture.invalid/dash/dr-lee?support=1&support_token=ordinary-fixture&support_user=e30&support_session=e30&keep=yes');
  const env={URL,URLSearchParams,location,sessionStorage:session,localStorage:local,history:{state:null,replaceState(_s,_t,v){const u=new URL(v,location);location.href=u.href;}},atob:s=>Buffer.from(s,'base64').toString(),escape,decodeURIComponent,document:{}};
  if(secure)execute(secure,env);
  else{const at=html.indexOf('  function isSupportActive(){'),start=html.lastIndexOf('<script>',at)+8;execute(html.slice(start,html.indexOf('</script>',at)),env);}
  assert.equal(session.getItem('ob_t'),'existing-session');assert.equal(session.getItem('ob_support_session'),null);assert.equal(location.search,'?keep=yes');
  assert(!html.includes('installSupportSessionFromUrl'));assert(!html.includes("params.set('support_token'"));
});
await check('owned handoff keeps parent identity, exact labels and independent child credentials',async()=>{
  assert(secure,'secure handoff module exists');
  const h=fixture(),flow=h.env.OBSecureTabs.open('support','expert-1');
  assert.equal(h.child.sessionStorage.getItem('ob_t'),null,'cloned admin cleared before issuance');
  assert.equal(h.child.opener,null);flow.deliver(data,data.redirect_path);
  assert.equal(h.child.location.href,'https://fixture.invalid/dash/dr-lee');assert.equal(h.child.sessionStorage.getItem('ob_t'),data.token);
  assert.equal(JSON.parse(h.child.sessionStorage.getItem('ob_u')).name,data.user.name);
  assert.equal(h.parent.getItem('ob_t'),'admin-fixture');assert.equal(h.parent.getItem('unrelated'),'parent-only');assert.equal(h.local.getItem('ob_t'),'admin-fixture');
  for(const slug of ['a','a'.repeat(80)]){const h=fixture(),flow=h.env.OBSecureTabs.open('support','expert-1');flow.deliver({...data,user:{...data.user,slug},support_session:{...data.support_session,subject_expert_slug:slug}},'/dash/'+slug);assert.equal(h.child.location.href,'https://fixture.invalid/dash/'+slug);}
  const mini=fixture(),miniFlow=mini.env.OBSecureTabs.open('suite','mini-1');miniFlow.deliver({token:'suite-fixture',expert:{id:'mini-1'}},'/mini-suite/dr-lee/mini-1');
  assert.equal(mini.child.sessionStorage.getItem('ob_mini_suite_token'),'suite-fixture');assert.equal(mini.child.sessionStorage.getItem('ob_t'),null);assert.equal(mini.parent.getItem('ob_mini_suite_token'),null);
});
await check('stale, changed, malformed and blocked handoffs fail closed',async()=>{
  assert(secure);
  for(const mode of ['closed','navigated','marker','principal','wrong-subject','query','foreign','missing-user','navigation-error']){
    const h=fixture(),flow=h.env.OBSecureTabs.open('support','expert-1');let reply=data,target=data.redirect_path;
    if(mode==='closed')h.child.closed=true;
    if(mode==='navigated')h.child.location.href='https://fixture.invalid/another';
    if(mode==='marker')h.child.sessionStorage.setItem('ob_pending_owned_tab','other');
    if(mode==='principal')h.change();
    if(mode==='wrong-subject')reply={...data,user:{...data.user,id:'other'}};
    if(mode==='missing-user')reply={...data,user:null};
    if(mode==='query')target+='?token=ordinary-fixture';
    if(mode==='foreign')target='https://other.invalid/dash/dr-lee';
    if(mode==='navigation-error')h.child.location.replace=()=>{throw Error('navigation failed');};
    assert.throws(()=>flow.deliver(reply,target),undefined,mode);assert.equal(h.child.sessionStorage.getItem('ob_t'),null,mode+' installs no credential');
    assert.equal(h.parent.getItem('ob_t'),'admin-fixture');
  }
  const h=fixture();h.env.open=()=>null;assert.throws(()=>h.env.OBSecureTabs.open('support','expert-1'),/popups/);
});
await check('actual support and suite callers deliver only through owned tabs',async()=>{
  assert(secure);const h=fixture(),notes=[],requests=[];h.env.toastMsg=(...args)=>notes.push(args);h.env.api=async(url,options)=>{requests.push({url,options});return data;};
  const opener=cut('  window.obAdminStartExpertSupportSession =','  function queryParam(name){');execute(opener,h.env);
  assert.equal(await h.env.obAdminStartExpertSupportSession('expert-1','dr-lee',data.user.name),true);assert.equal(requests.length,1);assert.equal(h.child.location.href,'https://fixture.invalid/dash/dr-lee');
  const blocked=fixture();blocked.env.open=()=>null;blocked.env.toastMsg=()=>{};blocked.env.api=()=>{assert.fail('blocked popup must not mint support');};execute(opener,blocked.env);assert.equal(await blocked.env.obAdminStartExpertSupportSession('expert-1','dr-lee','Name'),false);
  const mini=fixture();mini.env.captureOwnerOperation=()=>({});let current=true;mini.env.ownerOperationCurrent=()=>current;mini.env.notify=()=>{};let resolve;
  mini.env.api=()=>new Promise(r=>{resolve=r;});execute(cut('  window.obMarketplaceOpenMiniSuite =','  window.obMarketplaceSaveOwnerSettings'),mini.env);
  const ordinary=mini.env.obMarketplaceOpenMiniSuite('mini-1');resolve({token:'suite-fixture',expert:{id:'mini-1'},redirect_path:'/mini-suite/dr-lee/mini-1'});await ordinary;assert.equal(mini.child.location.href,'https://fixture.invalid/mini-suite/dr-lee/mini-1');assert.equal(mini.child.sessionStorage.getItem('ob_mini_suite_token'),'suite-fixture');
  const pending=mini.env.obMarketplaceOpenMiniSuite('mini-1');current=false;resolve({token:'suite-fixture',expert:{id:'mini-1'},redirect_path:'/mini-suite/dr-lee/mini-1'});await pending;
  assert.equal(mini.child.closed,true);assert.equal(mini.parent.getItem('ob_mini_suite_token'),null);
});

const {chromium}=createRequire(import.meta.url)(process.env.OWNLYBIZ_PLAYWRIGHT_PATH);
const browser=await chromium.launch({headless:true,executablePath:process.env.OWNLYBIZ_CHROME_PATH});
const timer=setTimeout(()=>browser.close(),60000);
try{
  await check('ordinary browser popup retains isolated session after opener removal',async()=>{
    assert(secure);const context=await browser.newContext({serviceWorkers:'block'});
    try{
      await context.route('**/*',route=>route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><body>Fixture</body>'}));
      const page=await context.newPage();await page.goto('https://fixture.invalid/admin/experts');await page.evaluate(()=>{sessionStorage.setItem('ob_t','admin-fixture');sessionStorage.setItem('unrelated','parent-only');});await page.addScriptTag({content:secure});
      const popupPromise=page.waitForEvent('popup');await page.evaluate(()=>{window.flow=OBSecureTabs.open('support','expert-1');});const popup=await popupPromise;
      await page.evaluate(data=>flow.deliver(data,data.redirect_path),data);await popup.waitForURL('https://fixture.invalid/dash/dr-lee');
      assert.deepEqual(await popup.evaluate(()=>({opener:opener===null,token:sessionStorage.getItem('ob_t'),copied:sessionStorage.getItem('unrelated')})),{opener:true,token:data.token,copied:null});
      assert.equal(await page.evaluate(()=>sessionStorage.getItem('ob_t')),'admin-fixture');
    }finally{await context.close();}
  });
  await check('isolated verification consumes opaque fragment and old query once, scrubs before requests',async()=>{
    assert(verification,'isolated verification module exists');
    for(const suffix of ['#token=ev1.2000000000.'+'a'.repeat(64),'?token='+'b'.repeat(64)]){
      const context=await browser.newContext({serviceWorkers:'block'}),calls=[];
      try{
        const signedIn=suffix.startsWith('#');
        if(signedIn)await context.addInitScript(()=>sessionStorage.setItem('ob_t','signed-in-fixture'));
        await context.route('**/*',async route=>{
          const request=route.request(),url=new URL(request.url());
          if(url.hostname==='fixture.invalid'&&url.pathname==='/verify-email')return route.fulfill({contentType:'text/html',body:read('verify-email.html')});
          if(url.pathname.startsWith('/dash/')||url.pathname==='/login')return route.fulfill({contentType:'text/html',body:'<!doctype html><body>Returned to sign in or dashboard</body>'});
          if(url.pathname==='/assets/email-verification.js')return route.fulfill({contentType:'text/javascript',body:verification});
          if(url.pathname==='/assets/ops-target-policy.js')return route.fulfill({contentType:'text/javascript',body:policy});
          if(url.origin===apiOrigin&&request.method()==='OPTIONS')return route.fulfill({status:204,headers:cors,body:''});
          if(url.origin===apiOrigin&&url.pathname==='/api/auth/verify-email'){
            calls.push({body:request.postDataJSON(),url:request.frame().url(),headers:await request.allHeaders()});return route.fulfill({contentType:'application/json',headers:cors,body:'{"success":true}'});
          }
          if(url.origin===apiOrigin&&url.pathname==='/api/auth/me'){assert.equal((await request.allHeaders()).authorization,'Bearer signed-in-fixture');return route.fulfill({contentType:'application/json',headers:cors,body:'{"user":{"id":"expert-1"},"profile":{"slug":"dr-lee"}}'});}
          return route.abort();
        });
        const page=await context.newPage();await page.goto('https://fixture.invalid/verify-email'+suffix);
        await page.getByRole('heading',{name:'Email verified',exact:true}).waitFor();assert.equal(calls.length,1);assert.equal(calls[0].url,'https://fixture.invalid/verify-email');assert.equal(calls[0].headers.referer,undefined);assert.equal(calls[0].body.token,new URLSearchParams(suffix.slice(1)).get('token'));assert.equal(page.url(),'https://fixture.invalid/verify-email');
        assert.equal(await page.evaluate(()=>localStorage.getItem('ownlybiz_resume_onboarding_after_verify')),'publish');
        await page.getByRole('button',{name:'Continue to dashboard'}).click();
        await page.waitForURL('https://fixture.invalid'+(signedIn?'/dash/dr-lee/overview?setup=publish&verified=email':'/login?verified=email&setup=publish'));
        assert.equal(calls.length,1,'success navigation never replays verification');
      }finally{await context.close();}
    }
  });
  await check('missing and ambiguous verification credentials make no request',async()=>{
    assert(verification);
    for(const suffix of ['', '?token=one&token=two','?token=query#token=fragment']){
      const context=await browser.newContext({serviceWorkers:'block'});let apiCalls=0;
      try{
        await context.route('**/*',route=>{const url=new URL(route.request().url());if(url.pathname==='/verify-email')return route.fulfill({contentType:'text/html',body:read('verify-email.html')});if(url.pathname==='/assets/email-verification.js')return route.fulfill({contentType:'text/javascript',body:verification});if(url.pathname==='/assets/ops-target-policy.js')return route.fulfill({contentType:'text/javascript',body:policy});apiCalls++;return route.abort();});
        const page=await context.newPage();await page.goto('https://fixture.invalid/verify-email'+suffix);await page.getByRole('heading',{name:'Verification link missing',exact:true}).waitFor();assert.equal(apiCalls,0);assert.equal(page.url(),'https://fixture.invalid/verify-email');
      }finally{await context.close();}
    }
  });
}finally{clearTimeout(timer);await browser.close();}
await check('entry order and sensitive-route headers are installed',async()=>{
  assert.equal(html.match(/<script\b[^>]*src="([^"]+)"/)[1],'/assets/secure-tab-handoff.js');
  const routes=JSON.parse(read('vercel.json')).routes;
  const guard=routes.find(r=>r.src==='/(?:dash|mini-suite)(?:/.*)?');assert.equal(guard.headers['Referrer-Policy'],'no-referrer');
  const verify=routes.find(r=>r.dest==='/verify-email.html');assert.equal(verify.headers['Referrer-Policy'],'no-referrer');assert.equal(verify.headers['Cache-Control'],'no-store');
  assert(read('build-public-shell.mjs').includes("'verify-email.html'"));assert(!html.includes('  function verifyEmailRoute(){'));
  for(const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){if(/\bsrc=/.test(match[1])||/type=["']application\//.test(match[1]))continue;new vm.Script(match[2]);}
});
assert.deepEqual(failures,[]);
