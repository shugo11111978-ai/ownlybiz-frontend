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
let suggestions=0,heldDetail=[],holdP1=false;
const detailOverrides={};
const sends=[],blockedWrites=[],errors=[],requests=[];
const pricing={revision:7,credits_per_bundle:1,suggestions_per_bundle:20};
const suggestion='Thank you for sharing this.\nWe can take this one step at a time. '.repeat(8).trim();
function response(p){
 if(p==='/api/auth/me')return {user,profile,availability:[]};
 if(p==='/api/experts/me/dashboard')return {profile,stats:{total_sessions:0,total_earnings:0,avg_rating:0,review_count:0},recent_sessions:[],monthly_revenue:[]};
 if(p==='/api/experts/rates')return {rates:{chat_pm:1,voice_pm:2,video_pm:3,chat_enabled:true,voice_enabled:true,video_enabled:true}};
 if(p==='/api/domains/me')return {slug:user.slug};
 if(p==='/api/experts/me/clients')return {clients:[]};
 if(p==='/api/bookings/me')return {bookings:[]};
 if(p==='/api/sessions')return {sessions:[sessions.A,sessions.B],total:2};
 if(p==='/api/ai/features')return {success:true,features:{automatic_ai_chat:{visible:false},human_reply_assistant:{visible:true}}};
 if(p==='/api/ai/reply-assistant/suggestions/settings')return {success:true,eligible:true,effective:true,credit_enabled:true,draft_ready:true,pricing,pricing_confirmation_required:false,bundle_balance:{available_suggestions:19},settings:{enabled:true,revision:1,learn_from_history:false,reply_length:'balanced',tone:'warm'}};
 if(p==='/api/ai/reply-assistant/controls')return {success:true,controls:{reply_assistant_enabled:true,revision:1},effective:{draft_available:true}};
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
  await incoming('m1');await page.waitForFunction(()=>!document.getElementById('ob-reply-ghost').hidden);
  assert.equal(await input.inputValue(),'');assert.equal(sends.length,0);assert.equal(suggestions,1);assert.match(await page.locator('#ob-session-reply-cost').textContent(),/1 AI credit for 20 suggestions/);
  const ghostBounds=await page.evaluate(()=>{const ghost=document.getElementById('ob-reply-ghost'),input=document.getElementById('expert-chat-input'),field=input.parentNode,g=ghost.getBoundingClientRect(),i=input.getBoundingClientRect(),f=field.getBoundingClientRect();return {ghost:{left:g.left,right:g.right,top:g.top,bottom:g.bottom,height:g.height},input:{left:i.left,right:i.right,top:i.top,bottom:i.bottom},field:{left:f.left,right:f.right},scrollWidth:document.documentElement.scrollWidth,width:innerWidth};});
  assert(ghostBounds.ghost.height<=133&&ghostBounds.ghost.height>42);assert(ghostBounds.ghost.left>=ghostBounds.input.left-1&&ghostBounds.ghost.right<=ghostBounds.input.right+1);assert(ghostBounds.scrollWidth<=ghostBounds.width);result.ghostBounds=ghostBounds;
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
  holdP1=true;
  await page.evaluate((pending)=>{const rt=window._obExpertRealtime;for(const s of pending)rt.rememberPendingRequest({type:'session_request',session:s,client:{name:s.client_name}});window.obRenderExpertLiveWorkspace('pending_updated');},[sessions.P1,sessions.P2]);
  // Click actual Review controls selected by their owning session, not a replacement renderer.
  await page.locator('[data-ob-pending-session="P1"][data-ob-pending-action="review"]').click();
  await page.waitForFunction(()=>document.getElementById('req-promo').textContent.includes('WELCOME100'));
  for(let n=0;n<60&&!heldDetail.length;n++)await page.waitForTimeout(50);assert(heldDetail.length,'P1 canonical detail must be held');
  await page.locator('[data-ob-pending-session="P2"][data-ob-pending-action="review"]').click();
  await page.waitForFunction(()=>document.getElementById('req-promo').textContent.includes('SECOND'));
  holdP1=false;await Promise.all(heldDetail.map(reply=>reply()));heldDetail=[];await page.waitForTimeout(850);
  assert.match(await page.locator('#req-promo').textContent(),/SECOND.*25%/);assert.equal(await page.locator('#session-request-sheet').getAttribute('data-session-id'),'P2');result.cases.push('Explicit Review preserves promotion; late P1 detail cannot repaint P2');
  for(const [sid,clear] of [['P3',false],['P4',true]]){
   sessions[sid]=session(sid,'pending',{session_promo_code:'PRESERVED',session_promo_percent_off:40});
   const detail={...sessions[sid]};if(clear){detail.session_promo_code=null;detail.session_promo_percent_off=0;}else{delete detail.session_promo_code;delete detail.session_promo_percent_off;}detailOverrides[sid]=detail;
   await page.evaluate(s=>{window._obSessionPromoCode='FOREIGN_GLOBAL';window._obExpertRealtime.rememberPendingRequest({type:'session_request',session:s,client:{name:s.client_name}});window.obRenderExpertLiveWorkspace('pending_updated');},sessions[sid]);
   const beforeDetail=requests.filter(r=>r.method==='GET'&&r.p==='/api/sessions/'+sid).length;
   await page.locator('[data-ob-pending-session="'+sid+'"][data-ob-pending-action="review"]').click();
   for(let n=0;n<60&&requests.filter(r=>r.method==='GET'&&r.p==='/api/sessions/'+sid).length===beforeDetail;n++)await page.waitForTimeout(50);
   assert(requests.filter(r=>r.method==='GET'&&r.p==='/api/sessions/'+sid).length>beforeDetail,sid+' must fetch its own canonical detail');
   await page.waitForFunction(({sid,clear})=>document.getElementById('session-request-sheet').dataset.sessionId===sid&&(clear?document.getElementById('req-promo').textContent==='None':document.getElementById('req-promo').textContent.includes('PRESERVED')),{sid,clear});
   await page.waitForTimeout(850);
   assert.deepEqual(await page.evaluate(()=>[document.getElementById('session-request-sheet').dataset.sessionId,document.getElementById('session-request-overlay').dataset.sessionId,window._pendingSid]),[sid,sid,sid],sid+' remains selected beyond prior delayed popup repaint window');
   assert.equal(await page.locator('#req-promo').textContent(),clear?'None':'PRESERVED · 40% off',sid+' canonical promotion');
   result.cases.push(sid+': selected canonical detail '+(clear?'explicitly clears':'preserves missing')+' promotion');
  }
  result.cases.push('Same-session partial detail preserves incoming promotion; explicit canonical null/0 clears it without global fallback');
  for(const [theme,width] of [['dark',1440],['light',375]]){
   await page.setViewportSize({width,height:1000});await page.evaluate(theme=>{document.body.classList.toggle('ob-ui-light',theme==='light');document.body.classList.toggle('ob-ui-dark',theme==='dark');if(document.body.classList.contains('ob-ui-light')!==(theme==='light')||document.body.classList.contains('ob-ui-dark')!==(theme==='dark'))throw Error('Fixture theme mismatch');},theme);
   const bounds=await page.evaluate(()=>{const sheet=document.getElementById('session-request-sheet'),promo=document.getElementById('req-promo'),timer=document.getElementById('req-countdown'),s=sheet.getBoundingClientRect(),p=promo.getBoundingClientRect(),t=timer.getBoundingClientRect();return {width:innerWidth,s:{left:s.left,right:s.right,bottom:s.bottom},p:{left:p.left,right:p.right},t:{left:t.left,right:t.right},scrollWidth:document.documentElement.scrollWidth};});
   assert(bounds.s.left>=0&&bounds.s.right<=width+1);assert(bounds.p.right<bounds.s.right-8);assert(bounds.t.left>=bounds.s.left&&bounds.t.right<bounds.s.right-8);assert(bounds.scrollWidth<=width);
   const filename='live-followup-'+theme+'-'+width+'.png';await page.screenshot({path:path.join(output,filename),fullPage:true});result.screenshots.push(filename);
  }
  assert.equal(sends.length,1,'Acceptance and dismissal never add a send');assert.deepEqual(blockedWrites,[],'No unrelated native API mutation attempted');
  assert(errors.every(e=>e.message==="Cannot read properties of null (reading 'append')"&&e.stack.includes('media-fleet-admin.js')),'No new page runtime error');result.status='PASS';
 }finally{await context.close();}
}finally{await browser.close();Object.assign(result,{suggestions,sends,blockedWrites,errors,requests});fs.writeFileSync(path.join(output,'live-followup-fullpage.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});}
console.log('DASHBOARD_FOLLOWUP_LIVE_FULLPAGE_PASS');
