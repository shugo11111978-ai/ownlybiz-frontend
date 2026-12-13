import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {elementRange} from '../lib/build-expert-shell.mjs';
import {loadFixtureHandler,requestFixture} from './public-application-fixture.mjs';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.OWNLYBIZ_PLAYWRIGHT_PATH || '../../../../../../qa-tools/playwright/node_modules/playwright');
const dir=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=name=>fs.readFileSync(path.join(dir,name),'utf8');
const manifest=JSON.parse(read('data/ownlybiz-expert-build.json'));
const resources=manifest.scripts.map(s=>read(s.resource));
const liveAdmin=resources.find(source=>source.includes('function supportAiWorkspace()'));
const expertSupport=resources.find(source=>source.includes('window.OBExpertInquiries.configure('));
assert(liveAdmin && expertSupport);
const built=read('data/ownlybiz-expert.html');
assert(built.includes('/assets/support-ai-inbox.js'));
const form=elementRange(built,'ew-cf-fields');
const origin='https://support-fixture.invalid';
const {handler}=loadFixtureHandler({origin});
const publicDoc=(await requestFixture(handler,'/contact')).body;
const browser=await chromium.launch({channel:'chrome',headless:true});
let completed=0;

async function fixture(role, options={}) {
  const ctx=await browser.newContext({viewport:{width:options.width||390,height:844},serviceWorkers:'block'});
  const page=await ctx.newPage(); page.setDefaultTimeout(6500);
  const state={enabled:options.enabled!==false,mode:options.mode||'off',item:{state:'idle',revision:'1'},settingsRevision:0,checked:false,writes:[],errors:[],reqs:[]};
  page.on('pageerror', e=>state.errors.push(e.message));
  await ctx.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url()),p=u.pathname,method=req.method();
    if(p.includes('support-ai/public/'))state.reqs.push(u.origin+p);
    if (u.origin!==origin) return route.abort();
    const json=(data,status=200)=>route.fulfill({contentType:'application/json',status,body:JSON.stringify(data)});
    if (req.isNavigationRequest()) {
      const shell=role==='public'? publicDoc : '<!doctype html><html><head><meta name="viewport" content="width=device-width"></head><body><div id="view-4"></div>' +
        (role==='store'? built.slice(form.start,form.end)+'<div id="ew-cf-success" style="display:none">Message sent</div>' :
        role==='admin'? '<div id="admin-panel-support"><div class="admin-content"></div></div>' :
        '<div id="db-panel-contact-inbox" class="active"><div id="contact-inbox-list"></div></div>') + '</body></html>';
      return route.fulfill({contentType:'text/html',body:shell});
    }
    if (p.startsWith('/assets/') || p.startsWith('/data/')) {
      const file=path.resolve(dir,'.'+p);
      if (!file.startsWith(dir+path.sep) || !fs.existsSync(file))return route.abort();
      return route.fulfill({path:file,contentType:/\.(mjs|js)$/.test(p)?'text/javascript':undefined});
    }
    const input=method==='GET'?{}:req.postDataJSON();
    if (method!=='GET') state.writes.push({p,input,key:req.headers()['idempotency-key']});
    if (p.startsWith('/api/support-ai/public/')) return json({enabled:state.enabled,mode:state.mode});
    if (p==='/api/marketing/contact' || p==='/api/experts/synthetic/contact') return json({success:true,ticket_id:'ref-1',message:'Message received.'});
    if (p==='/api/admin/support')return json({tickets:[{subject:'Service question',id:'m1',status:'open',priority:'normal'}]});
    if (p==='/api/admin/support/m1')return json({ticket:{id:'m1',subject:'Service question',message:'How do I book?'},replies:[]});
    if (p==='/api/experts/me/contact-messages')return json({messages:[{id:'m1',sender_email:'qa@example.test',sender_name:'Casey',message:'Can I book?',is_read:1}],unread_count:0});
    if (p.endsWith('/contact-messages/m1/replies'))return json({replies:options.uncertain?[{id:'saved',subject:'Test',body:'Earlier reply',status:'unconfirmed',support_ai:true,delivery_checked:state.checked,created_at:1796130000}]:[],capability:{native_reply_available:true}});
    const prefix='/api/support-ai/'+role;
    if (p===prefix+'/settings'){if(method==='PUT'){assert.equal(input.revision,state.settingsRevision);state.mode=input.mode;state.settingsRevision++;}return json({enabled:state.enabled,mode:state.mode,revision:state.settingsRevision});}
    if (p===prefix+'/cases')return json({cases:{m1:{state:state.item.state}}});
    if (p===prefix+'/cases/m1/generate') state.item={state:'draft',revision:'2',draft:'Private suggested answer',sources:['Booking guide']};
    if (p===prefix+'/cases/m1/approve') {
      if(input.revision!==state.item.revision)return json({error:'Draft changed.'},409);
      state.item={state:'queued',revision:'3'};
    }
    if (p===prefix+'/cases/m1/takeover' && state.item.state==='unconfirmed' && !input.checked_delivery)return json({error:'Check delivery first.'},409);
    if (p===prefix+'/cases/m1/takeover' && input.checked_delivery) state.checked=true;
    if (p===prefix+'/cases/m1/takeover') state.item={state:'human',reason:'human_requested',followups:[{body:'Please call me back.',created_at:1796130000}]};
    if (p.startsWith(prefix+'/cases/m1'))return json(state.item);
    return json({});
  });
  await page.addInitScript(({origin,role})=>{
    sessionStorage.setItem('ob_u',JSON.stringify({id:'owner',role}));sessionStorage.setItem('ob_t','test-credential');
    Object.defineProperty(window,'OWNLYBIZ_API_URL',{get:()=>origin,set:()=>{}});window.OWNLY_API=origin;window.obAuthStorageIsSessionOnly=()=>false;
    window.adminNavigation={panels:{}};window.freeMinutes={};window.sessionStartMode={};window.obExpertRatesPath=()=>'/experts/rates';window.obDashboardWorkspaceMatches=()=>false;window.obIsPlatformRouteRoot=()=>false;window._currentExpertSlug='synthetic';
  },{origin,role});
  await page.goto(origin+(role==='public'?'/contact':'/'),{waitUntil:'domcontentloaded'});
  if(role!=='public') {
    await page.addStyleTag({path:path.join(dir,'assets/expert-inquiries.css')});
    await page.addScriptTag({path:path.join(dir,'assets/support-ai-inbox.js')});
    if(role==='admin') {
      await page.addScriptTag({content:liveAdmin});
      await page.evaluate(()=>window.loadAdminSupport());
    } else {
      await page.addScriptTag({path:path.join(dir,'assets/expert-inquiries.js')});
      await page.addScriptTag({content:expertSupport});
      await page.addScriptTag({path:path.join(dir,'assets/support-submission.js')});
      if(role==='expert')await page.evaluate(()=>window.OBExpertInquiries.load());
    }
  }
  const open=()=>page.getByRole('button',{name:role==='admin'?'Open':/Casey/}).click();
  return {page,state,open,finish:async()=>{try{assert.deepEqual(state.errors,[]);}finally{await ctx.close();}}};
}
try {
  for(const role of ['admin','expert']){
    const {page,state,open,finish}=await fixture(role,{width:role==='admin'?1280:375});
    try {
      const modes=page.getByLabel('AI support mode',{exact:true}); await modes.waitFor();
      assert.equal(await modes.inputValue(),'off');
      await open(); await page.getByRole('button',{name:'Generate with AI'}).click();
      await page.getByText('Private AI draft',{exact:true}).waitFor();
      await page.getByText('Answer sources (1)').click();
      await page.getByText('Booking guide',{exact:true}).waitFor();
      assert(!state.writes.some(w=>w.p.endsWith('approve')));
      await page.getByLabel('Review and edit the reply').fill('Reviewed answer');
      page.once('dialog',dialog=>dialog.dismiss());
      await page.getByRole('button',{name:'Regenerate with AI'}).click();
      assert.equal(await page.getByLabel('Review and edit the reply').inputValue(),'Reviewed answer');
      assert.equal(state.writes.filter(w=>w.p.endsWith('/generate')).length,1);
      await page.getByRole('button',{name:'Approve and send'}).click();
      await page.getByText('Reply queued',{exact:true}).first().waitFor();
      assert.deepEqual(state.writes.find(w=>w.p.endsWith('approve')).input,{revision:'2',body:'Reviewed answer'});
      state.item={state:'unconfirmed',reason:'Email delivery is unconfirmed.'};
      await page.getByRole('button',{name:'Check status',exact:true}).click();
      const checked=page.getByLabel('I checked the email delivery status');
      await checked.waitFor();
      assert(await page.getByRole('button',{name:'Take over'}).isDisabled());
      await checked.check();await page.getByRole('button',{name:'Take over'}).click();
      assert(state.writes.find(w=>w.p.endsWith('takeover')).input.checked_delivery);
      await page.getByText('Please call me back.').waitFor();
      assert.equal(await page.getByRole('button',{name:'Approve and send'}).count(),0);
      if(role==='admin')await page.getByRole('button',{name:'Back to tickets'}).click();
      for(const mode of ['semi','full','off']) {
        await modes.selectOption(mode);await page.getByRole('button',{name:'Save mode'}).click();
        await page.getByText((mode==='off'?'Off':mode==='semi'?'Semi-automated':'Fully automated')+' mode saved.').waitFor();
        assert.equal(state.mode,mode);
      }
      completed++;
    }finally{await finish();}
  }
  {
    const {page,open,finish}=await fixture('expert',{enabled:false});
    try {await open();await page.getByLabel('Your reply').waitFor();assert.equal(await page.getByRole('button',{name:'Generate with AI'}).count(),0);assert.equal(await page.getByRole('combobox',{name:'AI support mode'}).count(),0);completed++;}finally{await finish();}
  }
  {
    const {page,state,open,finish}=await fixture('expert',{enabled:false,uncertain:true});
    try {
      await open();
      page.once('dialog',dialog=>dialog.accept());
      await page.getByRole('button',{name:'I checked the delivery'}).click();
      await page.getByText('Unconfirmed delivery · Status checked',{exact:true}).first().waitFor();
      assert.equal(state.checked,true);assert.equal(await page.getByRole('button',{name:'Generate with AI'}).count(),0);completed++;
    }finally{await finish();}
  }
  for(const role of ['public','store']){
    const {page,state,finish}=await fixture(role,{mode:'full'});
    try{
      const platform=role==='public', prefix=platform?'mkt-contact-':'ew-cf-';
      await page.locator('#'+prefix+'name').fill('Casey');
      await page.locator('#'+prefix+'email').fill('qa@example.test');
      await page.locator('#'+prefix+(platform?'message':'msg')).fill('How do I book?');
      await page.getByText(/An AI support assistant may answer your question/).waitFor().catch(async err=>{throw Error(role+' '+JSON.stringify(state.reqs)+' '+await page.locator('[data-support-ai-notice]').allTextContents()+' '+err.message);});
      await page.getByLabel('Ask a person').check();
      if (platform) {
        const refuse=page.locator('#consent-necessary');
        await refuse.waitFor({state:'visible'}); await refuse.click();
      }
      await page.locator('#'+prefix+'btn').click();
      await page.locator('#'+prefix+(platform?'status':'success')).waitFor();
      const send=state.writes.find(w=>w.p.endsWith('/contact'));assert.equal(send.input.human_requested,true);assert(send.key);
      completed++;
    }finally{await finish();}
  }
  console.log(completed+' local Chromium inbox and public form flows passed.');
}finally{await browser.close();}
