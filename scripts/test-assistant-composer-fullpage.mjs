// Entire candidate page and assets; every request is fulfilled locally or blocked.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{chromium}=require(process.env.OWNLYBIZ_PLAYWRIGHT_PATH);
const base=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),output=process.env.OWNLYBIZ_TEST_ARTIFACT_DIR;
assert(output,'OWNLYBIZ_TEST_ARTIFACT_DIR must identify a new evidence directory');
const user={id:'live-fixture-expert',slug:'live-fixture',role:'expert',name:'Live Fixture',email:'live-fixture@example.invalid',is_verified:1};
const token='eyJhbGciOiJub25lIn0.'+Buffer.from(JSON.stringify({id:user.id,role:'expert',exp:4102444800})).toString('base64url')+'.synthetic';
const profile={...user,title:'Fixture professional',timezone:'UTC',approval_status:'approved',website_published:0,is_online:1,payments_enabled:false,plan:'scale',subscription_plan:'scale',rate_chat:1,rate_voice:2,rate_video:3};
const now=Math.floor(Date.now()/1000);
const session=(id,status='active',extra={})=>({id,expert_id:user.id,client_id:'client-'+id,client_name:'Client '+id,channel:'chat',type:'permin',status,started_at:status==='active'?now:null,created_at:now,request_expires_at:now+300,rate_per_min:1,free_minutes:0,capacity_pool:'human',capacity_service_actor:'human',...extra});
const sessions={A:session('A'),B:session('B'),P1:session('P1','pending',{session_promo_code:'WELCOME100',session_promo_percent_off:90}),P2:session('P2','pending',{session_promo_code:'SECOND',session_promo_percent_off:25})};
let suggestions=0,heldDetail=[],holdP1=false,replyEnabled=true,replyRevision=1,filesEnabled=true,filesRevision=1;const controlWrites=[];
const detailOverrides={};
const sends=[],blockedWrites=[],errors=[],requests=[];
const pricing={revision:7,credits_per_bundle:1,suggestions_per_bundle:20};
const suggestion='What I’m picking up is a sharp, protective anger sitting on top of hurt—like something didn’t go how you hoped, and your body went into defense. To work with it now: make two quick columns—What I know for sure and What I am afraid of—then circle one thing you can influence in the next 24 hours and do just that. '.repeat(5).trim();
function response(p){
 if(p==='/api/auth/me')return {user,profile,availability:[]};
 if(p==='/api/experts/me/dashboard')return {profile,stats:{total_sessions:0,total_earnings:0,avg_rating:0,review_count:0},recent_sessions:[],monthly_revenue:[]};
 if(p==='/api/experts/rates')return {rates:{chat_pm:1,voice_pm:2,video_pm:3,chat_enabled:true,voice_enabled:true,video_enabled:true}};
 if(p==='/api/domains/me')return {slug:user.slug};
 if(p==='/api/experts/me/clients')return {clients:[]};
 if(p==='/api/bookings/me')return {bookings:[]};
 if(p==='/api/sessions')return {sessions:[sessions.A,sessions.B],total:2};
 if(p==='/api/ai/features')return {success:true,features:{automatic_ai_chat:{visible:true},human_reply_assistant:{visible:true}}};
 if(p==='/api/ai/reply-assistant/suggestions/settings')return {success:true,eligible:true,effective:replyEnabled,credit_enabled:true,draft_ready:true,pricing,pricing_confirmation_required:false,bundle_balance:{available_suggestions:19},settings:{enabled:replyEnabled,revision:replyRevision,learn_from_history:false,reply_length:'balanced',tone:'warm'}};
 if(p==='/api/ai/reply-assistant/controls')return {success:true,controls:{reply_assistant_enabled:true,revision:1},effective:{draft_available:true}};
 if(p==='/api/ai/expert-chat/status')return {enabled:false,mode:'draft',reply_assistant_draft_available:true,auto_accept_chat_requests:false,auto_accept_chat_available:false,auto_accept_chat_effective:false};
 if(p==='/api/experts/me/session-attachments/settings')return {enabled:filesEnabled,revision:filesRevision};
 if(/^\/api\/sessions\/[^/]+\/attachments$/.test(p))return {enabled:filesEnabled,can_upload:filesEnabled,attachments:[],usage:{bytes:0,files:0},limits:{}};
 const match=p.match(/^\/api\/sessions\/([^/]+)$/);if(match&&sessions[match[1]])return {session:detailOverrides[match[1]]||sessions[match[1]],messages:[]};
 if(/^\/api\/sessions\/[^/]+\/(messages|history)$/.test(p))return {messages:[]};
 return null;
}
const browser=await chromium.launch({headless:true,executablePath:process.env.OWNLYBIZ_CHROME_PATH,args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost']});
const result={status:'RUNNING',syntheticOnly:true,candidate:base,cases:[],screenshots:[]};
try{
 const context=await browser.newContext({viewport:{width:1440,height:1000},serviceWorkers:'block'});
 try{
  await context.routeWebSocket('**/*',socket=>socket.close());
  await context.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url()),p=url.pathname,method=req.method();
   const fulfill=(value,status=200)=>route.fulfill({status,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(value)}).catch(()=>{});
   if(method==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET, POST, OPTIONS'}});
   requests.push({p,method});
   if(method==='POST'&&p==='/api/ai/expert-chat/suggest'){suggestions++;const body=req.postDataJSON();return fulfill({success:true,mode:'human_draft',human_review_required:true,trigger_message_id:body.trigger_message_id,suggestion,credits:{charged:0,pricing}});}
   if(method==='POST'&&/^\/api\/sessions\/(A|B)\/message$/.test(p)){const body=req.postDataJSON(),sid=p.split('/')[3];sends.push({sid,...body});return fulfill({message:{id:'sent-'+sends.length,session_id:sid,sender_id:user.id,content:body.content,client_message_id:body.client_message_id,created_at:Date.now(),room_sequence:100+sends.length}});}
   if(method==='PUT'&&p==='/api/ai/reply-assistant/suggestions/settings'){const body=req.postDataJSON();assert.equal(body.expected_revision,replyRevision);assert.equal(body.learn_from_history,false);assert.equal(body.tone,'warm');assert.equal(body.reply_length,'balanced');replyEnabled=body.enabled;replyRevision++;controlWrites.push({p,body});return fulfill(response(p));}
   if(method==='PUT'&&p==='/api/experts/me/session-attachments/settings'){const body=req.postDataJSON();assert.equal(body.expected_revision,filesRevision);filesEnabled=body.enabled;filesRevision++;controlWrites.push({p,body});return fulfill(response(p));}
   if(method!=='GET'){blockedWrites.push({p,method});return fulfill({error:'Blocked synthetic write'},405);}
   if(p.startsWith('/api/')){const value=response(p);if(p==='/api/sessions/P1'&&holdP1){heldDetail.push(()=>fulfill({session:{...sessions.P1,session_promo_code:'LATE_FIRST',session_promo_percent_off:99},messages:[]}));return;}return fulfill(value===null?{error:'Unknown synthetic endpoint'}:value,value===null?404:200);}
   if(url.hostname==='ownlybiz.com'){
    if(req.isNavigationRequest())return route.fulfill({contentType:'text/html',body:fs.readFileSync(path.join(base,'index.html'))});
    const filename=path.resolve(base,'.'+decodeURIComponent(p));assert(filename.startsWith(base+path.sep));
    if(fs.existsSync(filename)&&fs.statSync(filename).isFile())return route.fulfill({path:filename});
    return route.fulfill({status:404,body:''});
   }
   return route.abort();
  });
  const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push({message:e.message,stack:e.stack}));
  await page.addInitScript(({user,token})=>{window.__OB_TEST_HOOKS__={};sessionStorage.setItem('ob_t',token);sessionStorage.setItem('ob_u',JSON.stringify(user));},{user,token});
  await page.goto('https://ownlybiz.com/dash/live-fixture',{waitUntil:'load',timeout:30000});
  await page.waitForFunction(()=>window._obExpertRealtime&&window.OB_REPLY_ASSISTANT&&window.openExpertLivePanel);
  await page.evaluate(async()=>{await window.openExpertLivePanel('A');await window.OB_REPLY_ASSISTANT.loadAuthority(true);});
  const input=page.locator('#expert-chat-input');await input.waitFor({state:'visible'});
  await page.waitForFunction(()=>document.getElementById('expert-chat-input').dataset.obComposerSessionId==='A');
  const incoming=async(id)=>page.evaluate((id)=>window._obRouteWsMessage({type:'message',id,session_id:'A',sender_id:'client-A',content:'Please help me think this through.',created_at:Date.now(),room_sequence:Number(id.slice(1))},'expert'),id);
  await page.evaluate(()=>{document.body.classList.add('ob-ui-light');document.body.classList.remove('ob-ui-dark');});
  await page.locator('#ob-expert-ai-chat-panel[data-ob-ai-toolbar=automatic]').waitFor({state:'visible'});
  await page.locator('#ob-expert-chat-composer>.ob-file-pick').waitFor({state:'visible'});
  await incoming('m1');await page.waitForFunction(()=>!document.getElementById('ob-reply-ghost').hidden);
  assert.equal(await input.inputValue(),'');assert.equal(sends.length,0);assert.equal(suggestions,1);assert.match(await page.locator('#ob-session-reply-cost').textContent(),/1 AI credit for 20 suggestions/);
  // Exact shipped DOM, both toolbars, native attachments and all real theme styles.
  for(const [theme,width] of [['light',1440],['dark',1440],['light',375],['dark',375]]){
   await page.setViewportSize({width,height:1000});await page.evaluate(theme=>{document.body.classList.toggle('ob-ui-light',theme==='light');document.body.classList.toggle('ob-ui-dark',theme==='dark');},theme);
   const bounds=await page.evaluate(()=>{const input=document.getElementById('expert-chat-input'),ghost=document.getElementById('ob-reply-ghost'),bar=document.getElementById('ob-expert-chat-composer'),pick=bar.querySelector('.ob-file-pick'),send=document.getElementById('expert-chat-send');const rect=n=>{const r=n.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,height:r.height};};return {input:rect(input),ghost:rect(ghost),pick:rect(pick),send:rect(send),bar:rect(bar),scrollHeight:ghost.scrollHeight,clientHeight:ghost.clientHeight,placeholder:getComputedStyle(input,'::placeholder').color,composerClass:input.parentNode.className,filesHost:document.getElementById('ob-session-files-settings').parentNode.id,width:innerWidth,scrollWidth:document.documentElement.scrollWidth};});
   assert(Math.abs(bounds.ghost.top-bounds.input.top)<=1&&Math.abs(bounds.ghost.bottom-bounds.input.bottom)<=1,JSON.stringify(bounds));
   assert(bounds.ghost.height<=133&&bounds.ghost.height>=124);assert(bounds.scrollHeight>bounds.clientHeight,'Full suggestion must scroll');
   assert(bounds.pick.right<=bounds.input.left&&bounds.input.right<=bounds.send.left,'Attach, draft and Send remain on one row');
   assert(bounds.pick.bottom<=bounds.bar.bottom&&bounds.pick.top>=bounds.bar.top);assert(bounds.send.bottom<=bounds.bar.bottom);
   assert.equal(bounds.placeholder,'rgba(0, 0, 0, 0)');assert(!bounds.composerClass.includes('ob-conversation-composer'));assert.equal(bounds.filesHost,'ob-session-files-control-slot');assert(bounds.scrollWidth<=width);
   const toolbar=await page.locator('#ob-human-reply-toolbar').boundingBox();assert(toolbar.x>=0&&toolbar.x+toolbar.width<=width+1);
   await page.locator('#ob-reply-ghost').evaluate(ghost=>ghost.scrollTop=ghost.scrollHeight);assert((await page.locator('#ob-reply-ghost').evaluate(ghost=>ghost.scrollTop))>0);assert.equal(await input.inputValue(),'');assert.equal(sends.length,0);
   await page.locator('#ob-reply-ghost').evaluate(ghost=>ghost.scrollTop=0);
   await page.locator('#ob-expert-chat-composer').scrollIntoViewIfNeeded();const filename='assistant-composer-'+theme+'-'+width+'.png';await page.screenshot({path:path.join(output,filename),fullPage:true});result.screenshots.push(filename);result.cases.push(theme+' '+width+': bounded matching preview, full scroll, native attachment/send row, toolbar');
  }
  await page.setViewportSize({width:1440,height:1000});
  await input.focus();await page.keyboard.press('Tab');assert.equal(await input.inputValue(),suggestion);assert.equal(sends.length,0);assert.equal(suggestions,1);
  await page.keyboard.press('Enter');await page.waitForFunction(()=>document.getElementById('expert-chat-input').value==='');await page.waitForTimeout(200);assert.equal(sends.length,1);assert.equal(sends[0].content,suggestion);result.cases.push('Actual native Tab accepts into draft; actual Enter sends once');
  // A new sequence beyond the server acknowledgement permits another incoming trigger.
  await incoming('m201');await page.waitForFunction(()=>!document.getElementById('ob-reply-ghost').hidden);
  await input.fill('My existing draft');assert.equal(await page.locator('#ob-reply-ghost').isVisible(),false);const count=suggestions;
  await input.focus();await page.keyboard.press('Tab');assert.equal(await input.inputValue(),'My existing draft');assert.equal(sends.length,1);assert.equal(suggestions,count);
  await input.focus();await page.evaluate(()=>{const input=document.getElementById('expert-chat-input');input.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',keyCode:229,isComposing:true,bubbles:true,cancelable:true}));});
  assert.equal(await input.inputValue(),'My existing draft');assert.equal(sends.length,1);
  await page.evaluate(()=>document.getElementById('expert-chat-input').dispatchEvent(new CompositionEvent('compositionend',{bubbles:true})));
  await page.keyboard.press('Shift+Enter');assert.match(await input.inputValue(),/\n/);assert.equal(sends.length,1);result.cases.push('Typed drafts, Tab navigation, IME Enter and Shift+Enter preserved');
  await input.fill('');await page.waitForFunction(()=>!document.getElementById('ob-reply-ghost').hidden);await input.press('Escape');assert.equal(await input.inputValue(),'');assert.equal(await page.locator('#ob-reply-ghost').isVisible(),false);result.cases.push('Escape dismisses without sending');
  const automatic=await page.locator('#ob-expert-ai-chat-panel').innerHTML();
  // Controlled switches show confirmed state during save; native clicks wait for canonical readback.
  assert.equal(await page.locator('#ob-session-reply-enabled').isChecked(),true);
  await page.locator('#ob-session-reply-enabled').click();await page.waitForFunction(()=>document.getElementById('ob-session-reply-toggle-label').textContent==='Suggestions off'&&!document.getElementById('ob-session-reply-enabled').disabled);
  assert.equal(await page.locator('#ob-session-reply-enabled').isChecked(),false);assert.equal(filesEnabled,true);assert.equal(replyEnabled,false);assert.equal(await page.locator('#ob-expert-ai-chat-panel').innerHTML(),automatic);
  assert.equal(await page.locator('#ob-session-files-enabled').isChecked(),true);
  await page.locator('#ob-session-files-enabled').click();await page.waitForFunction(()=>!document.getElementById('ob-session-files-enabled').disabled&&!document.getElementById('ob-session-files-enabled').checked);assert.equal(replyEnabled,false);assert.equal(filesEnabled,false);
  assert.equal(await page.locator('#ob-session-reply-enabled').isChecked(),false);
  await page.locator('#ob-session-reply-enabled').click();await page.waitForFunction(()=>document.getElementById('ob-session-reply-toggle-label').textContent==='Suggestions on'&&!document.getElementById('ob-session-reply-enabled').disabled);assert.equal(await page.locator('#ob-session-reply-enabled').isChecked(),true);assert.equal(filesEnabled,false);assert.equal(replyEnabled,true);
  assert.equal(await page.locator('#ob-expert-ai-chat-panel').innerHTML(),automatic);assert.equal(controlWrites.length,3);assert(controlWrites.every(w=>!w.p.includes('/expert-chat/')));result.cases.push('Human Suggestions and Photos/files toggle independently; automatic preferences and panel unchanged');
  await page.locator('#ob-human-reply-controls summary').click();assert.match(await page.locator('#ob-session-reply-help').textContent(),/Never sends automatically/);assert.equal(await page.locator('#ob-session-reply-help').isVisible(),true);
  assert.equal(sends.length,1,'Acceptance and dismissal never add a send');assert.deepEqual(blockedWrites,[],'No unrelated native API mutation attempted');
  assert(errors.every(e=>e.message==="Cannot read properties of null (reading 'append')"&&e.stack.includes('media-fleet-admin.js')),'No new page runtime error');result.status='PASS';
 }finally{await context.close();}
}finally{await browser.close();Object.assign(result,{suggestions,sends,blockedWrites,errors,requests});fs.writeFileSync(path.join(output,'assistant-composer-fullpage.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});}
console.log('ASSISTANT_COMPOSER_FULLPAGE_PASS');
