// Run node build-public-shell.mjs first or set OWNLYBIZ_FRONTEND_ROOT to a local build.
// Every request is intercepted. No real accounts, providers or networks are used.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
const {chromium,webkit}=createRequire(import.meta.url)(process.env.OWNLYBIZ_PLAYWRIGHT_PATH||'playwright');
const root=path.resolve(process.env.OWNLYBIZ_FRONTEND_ROOT||fileURLToPath(new URL('../',import.meta.url)));
// Exercise the parser and navigation path served by api/seo-shell.js. Serving
// all scripts inline in index.html stalls document handoff in mobile WebKit.
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const digest=value=>createHash('sha256').update(value).digest('hex');
const expertBuild=JSON.parse(read('data/ownlybiz-expert-build.json'));
const source=read('data/ownlybiz-expert.html');
assert.equal(digest(read('index.html')),expertBuild.sourceSha256,'rebuild the expert shell after editing index.html');
assert.equal(digest(source),expertBuild.htmlSha256);
for(const {resource,sha256} of expertBuild.scripts)assert.equal(digest(read(resource)),sha256,resource);
const email='returning@example.test';
const profiles=['alpha','bravo'].map(slug=>({id:'expert-'+slug,user_id:'expert-'+slug,name:'Practice '+slug,slug,role:'expert',
  is_active:true,is_published:true,timezone:'UTC',plan:'pro',subscription_status:'active',approval_status:'approved'}));
const [first,second]=profiles;
const users=profiles.map(e=>({id:'client-'+e.slug,name:'Client at '+e.slug,email,role:'client',client_expert_id:e.id,client_expert_slug:e.slug}));
function jwt(u){return 'fixture.'+Buffer.from(JSON.stringify({...u,exp:4102444800})).toString('base64url')+'.test';}
async function test(engine){
  const browser=await engine.launch(engine===chromium&&process.env.OWNLYBIZ_CHROME_PATH?{executablePath:process.env.OWNLYBIZ_CHROME_PATH}:{});
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:390,height:840},isMobile:true});
  const errors=[],requests=[],mixups=[];
  await context.routeWebSocket(/.*/,socket=>socket.close());
  await context.route('**/*',async route=>{
    const req=route.request(),p=new URL(req.url()).pathname;
    if(p.startsWith('/assets/')){
      const asset=path.resolve(root,'.'+p);
      if(asset.startsWith(root+'/assets/')&&fs.existsSync(asset)&&fs.statSync(asset).isFile())return route.fulfill({path:asset});
    }
    if(req.resourceType()==='document'){
      // Exercise both initial delivery paths. Alpha has a server-rendered profile,
      // bravo resolves from the public profile API after startup.
      const url=new URL(req.url());
      const preload={version:1,host:url.hostname,routeKind:'platform-path',slug:first.slug,expert:first};
      const script='<script id="ob-public-expert-preload">window.__OB_EXPERT_DELIVERY__=true;window.__OB_PUBLIC_FIRST_PAINT__={"slug":"alpha"};window.__OB_PRELOADED_EXPERT__='+JSON.stringify(preload)+'</script>';
      const body=url.pathname==='/alpha'?source.replace('<head>','<head>'+script):source;
      return route.fulfill({contentType:'text/html',body});
    }
    if(!p.startsWith('/api/'))return route.fulfill({body:''});
    const site=new URL(req.frame().url()),expert=site.pathname.startsWith('/alpha')?first:second;
    const headers={'access-control-allow-origin':site.origin,'access-control-allow-credentials':'true','access-control-expose-headers':'ETag, Retry-After'};
    if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:{...headers,
      'access-control-allow-headers':'Content-Type, Authorization, X-Requested-With, Idempotency-Key, If-Match, Sec-GPC, X-Signup-Token',
      'access-control-allow-methods':'GET, POST, PUT, DELETE, OPTIONS, PATCH'}});
    const user=users.find(u=>u.client_expert_id===expert.id),token=jwt(user);
    if(req.headers().authorization && req.headers().authorization!=='Bearer '+token)mixups.push([site.pathname,p]);
    let data={success:true};
    if(p==='/api/domains/lookup')data.slug=expert.slug;
    if(p.includes('/public-status/'))data.public_available=true;
    if(p==='/api/security/config')data.security={turnstile_actions:[]};
    if(p.startsWith('/api/experts/')&&p.endsWith('/'+expert.slug))Object.assign(data,expert,{expert,profile:expert,user:expert});
    if(p==='/api/auth/me')Object.assign(data,user,{user,token,profile:user});
    if(/^\/api\/auth\/(login|signup|forgot-password)$/.test(p)&&req.method()==='POST'){
      requests.push([p,req.postDataJSON()]);
      if(!p.endsWith('forgot-password'))Object.assign(data,{user,token});
    }
    return route.fulfill({json:data,headers});
  });
  async function open(page,expert,custom=false){
    if(!page.listenerCount('pageerror'))page.on('pageerror',e=>errors.push([page.url(),e.message]));
    page.setDefaultTimeout(10000);
    await page.goto(custom?'https://bravo.example.test/':'https://ownlybiz.com/'+expert.slug,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(id=>window.OB_CLIENT_CONTEXT?.expertContext().expert_id===id,expert.id);
    await page.waitForLoadState('load');
  }
  const identity=page=>page.evaluate(()=>window.OB_CLIENT_CONTEXT.token());
  const accountShown=(page,user)=>page.waitForFunction(name=>document.getElementById('client-nav-name')?.textContent===name,user.name);
  const login=async (page,user,create=false)=>{
    await page.evaluate(create=>{showClientLoginModal();clmSwitchTab(create?'signup':'login');},create);
    const prefix=create?'#clm-signup':'#clm-login';
    if(create)await page.locator(prefix+'-name').fill(user.name);
    await page.locator(prefix+'-email').fill(user.email);
    await page.locator(prefix+'-pass').fill('Synthetic password 1234!');
    await page.evaluate(create=>create?clientSignupFromModal():clientLoginFromModal(),create);
    await page.waitForFunction(id=>JSON.parse(sessionStorage.getItem('ob_u')||'{}').id===id,user.id);
    await accountShown(page,user);
    assert.equal(await identity(page),jwt(user));
    assert.equal(await page.evaluate(()=>localStorage.getItem('ob_t')),null);
  };
  const a=await context.newPage(),b=await context.newPage();
  try{
    await open(a,first);
    await login(a,users[0]);
    await open(b,second);
    assert.equal(await identity(b),'');
    await b.evaluate(()=>{showClientLoginModal();clientForgotPasswordFromModal();});
    await b.locator('#ob-forgot-email').fill(email);
    await b.locator('.ob-recovery-submit').click();
    await b.getByText(/If an account matches/).waitFor();
    await b.locator('.ob-recovery-back').click();
    await login(b,users[1],true);
    assert.equal(await identity(a),jwt(users[0]));
    assert.deepEqual(requests.map(([p,v])=>[p,v.expert_id,v.expert_slug,v.email]),[
      ['/api/auth/login',first.id,first.slug,email],['/api/auth/forgot-password',second.id,second.slug,email],['/api/auth/signup',second.id,second.slug,email]]);
    await open(a,second);
    await accountShown(a,users[1]);
    assert.equal(await identity(a),jwt(users[1]));
    await b.evaluate(()=>clientLogout());
    await Promise.all([a,b].map(page=>page.waitForFunction(()=>!OB_CLIENT_CONTEXT.token()&&
      document.getElementById('client-nav-user').style.display==='none'&&document.getElementById('client-nav-login-btn').style.display==='block')));
    await open(a,first);
    await accountShown(a,users[0]);
    assert.equal(await identity(a),jwt(users[0]));
    await open(b,second,true);
    assert.equal(await identity(b),'');
    await login(b,users[1]);
    assert.equal(requests.at(-1)[1].expert_domain,'bravo.example.test');
    assert.equal(requests.at(-1)[1].expert_id,second.id);
    assert.deepEqual(mixups,[]);
    if(errors.length)console.error(engine.name(),'page errors during account switching',errors);
    assert.deepEqual(errors,[]);
    console.log('PASS',engine.name(),'separate sign-in, recovery, same-email signup, tab switches, logout, and custom domain');
  }finally{await browser.close();}
}
await test(chromium);
await test(webkit);
