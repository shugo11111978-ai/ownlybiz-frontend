import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {htmlTokens} from '../lib/build-expert-shell.mjs';
const require=createRequire(import.meta.url),{chromium}=require(process.env.OWNLYBIZ_PLAYWRIGHT_PATH||'playwright');
const front=new URL('../',import.meta.url),source=fs.readFileSync(new URL('index.html',front),'utf8');
const output=process.env.OWNLYBIZ_SYNTHETIC_RENDER_DIR;
const fontBytes=fs.readFileSync(new URL('assets/fonts/dm-sans-variable.ttf',front));
assert(output&&path.isAbsolute(output)&&fs.readdirSync(output).length===0);
const read=n=>fs.readFileSync(new URL(n,front),'utf8');
function fn(name){const a=source.indexOf('  function '+name+'(');assert(a>=0,name);const b=source.indexOf('\n  function ',a+5);assert(b>a,name);return source.slice(a,b);}
const styleStart=source.lastIndexOf('  function addStyle(){',source.indexOf("'.ob-mp-status-pill"));
const nativeStyle=source.slice(styleStart,source.indexOf('\n  function ',styleStart+5));
const styles=htmlTokens(source).map(t=>{
 if(t.type==='raw'&&/^<style\b/i.test(t.value))return t.value;
 if(t.type==='tag'&&/^<link\b/i.test(t.value)){const m=t.value.match(/href="(\/assets\/[^"?]+\.css)(?:\?[^"]*)?"/);if(m)return '<style>'+read(m[1].slice(1))+'</style>';}
 return '';
}).join('\n');
// Source-only authored harness. Run only through its independently reviewed guard packet.
// Every API response and websocket frame below is synthetic. No real server is contacted.
const start=source.indexOf('  var miniSuiteState = {'),end=source.indexOf('  var adminMarketplaceDetailGeneration=0;',start);
assert(start>0&&end>start,'Exact native mini-suite fragment boundaries');
const native=source.slice(start,end), origin='http://localhost';
const browser=await chromium.launch({headless:true,executablePath:process.env.OWNLYBIZ_CHROME_PATH});
let phase='INIT',captures=0,probed=0;const failures=[],checks=[],contexts=[],unexpected=[],pages=[];
const fixturePng=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j6XkAAAAASUVORK5CYII=','base64');
const clone=v=>JSON.parse(JSON.stringify(v));
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const now=()=>Math.floor(Date.now()/1000);
async function capture(page,name,root){
 phase=name;
 await page.evaluate(async()=>{await document.fonts.load('14px "Ownlybiz DM Sans"');await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
 assert.equal(await page.evaluate(()=>document.fonts.check('14px "Ownlybiz DM Sans"')),true,'Local native DM Sans loaded');
 const result=await page.locator(root).evaluate(root=>{
  const rgba=s=>{const n=s.match(/[\d.]+/g)?.map(Number);return n&&n.length>=3?[n[0],n[1],n[2],n[3]??1]:[0,0,0,0];};
  const mix=(a,b)=>[a[0]*a[3]+b[0]*(1-a[3]),a[1]*a[3]+b[1]*(1-a[3]),a[2]*a[3]+b[2]*(1-a[3]),1];
  const lum=c=>c.slice(0,3).map(x=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;}).reduce((n,x,i)=>n+x*[.2126,.7152,.0722][i],0);
  const ratio=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
  function background(el){const ancestors=[];for(let e=el;e;e=e.parentElement)ancestors.unshift(e);return ancestors.reduce((c,e)=>mix(rgba(getComputedStyle(e).backgroundColor),c),[255,255,255,1]);}
  let count=0;const failures=[];
  for(const el of [root,...root.querySelectorAll('*')]){
   if(['OPTION','SCRIPT','STYLE'].includes(el.tagName))continue;
   const rect=el.getBoundingClientRect(),style=getComputedStyle(el);
   if(!rect.width||!rect.height||style.visibility!=='visible'||el.closest('[hidden]'))continue;
   const text=[...el.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())||(['INPUT','TEXTAREA','SELECT'].includes(el.tagName)&&el.type!=='checkbox'&&el.type!=='radio');
   if(!text)continue;count++;
   if(['INPUT','TEXTAREA','SELECT'].includes(el.tagName)&&el.type!=='checkbox'&&el.type!=='radio'&&!el.disabled){const probe=document.createElement('span');probe.style.backgroundColor='var(--ow-surface)';el.parentElement.append(probe);const expected=getComputedStyle(probe).backgroundColor;probe.remove();if(style.backgroundColor!==expected)failures.push({tag:el.tagName,cls:el.className,surfaceMismatch:true});}
   let bg=background(el),fg=rgba(style.color),opacity=1;for(let e=el;e;e=e.parentElement)opacity*=Number(getComputedStyle(e).opacity);fg[3]*=opacity;
   const contrast=ratio(mix(fg,bg),bg);
   if(contrast<4.5)failures.push({tag:el.tagName,cls:el.className,ratio:Math.round(contrast*100)/100});
   if(el.placeholder){const placeholder=rgba(getComputedStyle(el,'::placeholder').color);const r=ratio(mix(placeholder,bg),bg);if(r<4.5)failures.push({tag:el.tagName,cls:el.className,placeholder:true,ratio:Math.round(r*100)/100});}
  }
  const box=root.getBoundingClientRect();let painted=box.width>0&&box.height>0;for(let e=root;e;e=e.parentElement){const style=getComputedStyle(e);painted=painted&&style.display!=='none'&&style.visibility==='visible'&&Number(style.opacity)===1;}
  return {count,failures,painted,overflow:root.scrollWidth>root.clientWidth+1};
 });
 probed+=result.count;if(result.failures.length||result.overflow||!result.painted)failures.push({name,...result});
 await page.screenshot({path:path.join(output,name+'.png'),fullPage:false});captures++;
}
function fixture(){
 const epoch=now();const f={epoch,settledAt:null,calls:[],sockets:[],polls:0,messages:0,failNextMe:false,unknownShare:false,settled:false};
 f.me={suite:{membership_id:'fixture-member',expires_at:now()+3600},owner:{id:'fixture-owner',name:'Starlight Readings',timezone:'UTC'},expert:{id:'fixture-reader',display_name:'Maya Rose',name:'Maya Rose',title:'Intuitive reader',specialty:'Clarity and relationships',bio:'A thoughtful space to explore your next step.',reader_account_linked:true}};
 f.me.setup={complete:true,total_steps:4,completed_steps:4,live_service_count:3,steps:{},availability:{can_go_available:true,blockers:[]},payment:{mode:'test',ready:true}};
 f.sessions=[{id:'fixture-chat',expert_id:'fixture-reader',client_name:'Alex Morgan',client_email:'never-render-client@example.invalid',channel:'chat',status:'active',stripe_mode:'test',rate_per_min:2,free_minutes:0,created_at:now()-300,started_at:now()-120}];
 f.operations={revision:1,allowed:{chat:true,voice:true,video:true},document:{offered:{chat:true,voice:true,video:true},online:true,rates_cents:{chat:200,voice:250,video:300},schedule:{mode:'independent',timezone:'UTC',weekly:Array.from({length:7},()=>[{start_time:'09:00',end_time:'17:00'}]),exceptions:[],buffer_minutes:10,minimum_notice_minutes:60,booking_horizon_days:30}},policy:{minimum_rate_cents:50,maximum_rate_cents:1000},features:Object.fromEntries(['reader_rates','reader_availability','chat','voice','video'].map(k=>[k,{effective:true}]))};
 f.report=()=>({role:'reader',statements:[{mode:'test',currency:'usd',earnedCents:f.settled?1450:1250,availableCents:900,heldCents:250,reservedCents:100},{mode:'live',currency:'usd',earnedCents:7777,availableCents:null,heldCents:0,reservedCents:0}],sources:[{id:'opaque-test',membershipId:'fixture-member',mode:'test',currency:'usd',earnedAt:epoch-900,readerCents:1500,reversedReaderCents:250,service:'chat',work:{type:'session',id:'fixture-completed'}},{id:'opaque-live',membershipId:'fixture-member',mode:'live',currency:'usd',earnedAt:epoch-1000,readerCents:7777,reversedReaderCents:0,service:'written',work:{type:'written',id:'fixture-written'}}].concat(f.settled?[{id:'opaque-new-settlement',membershipId:'fixture-member',mode:'test',currency:'usd',earnedAt:f.settledAt,readerCents:200,reversedReaderCents:0,service:'chat',work:{type:'session',id:'fixture-incoming'}}]:[]),work:f.unknownShare?[]:f.sessions.map(s=>({type:'session',id:s.id,service:'chat',mode:'test',currency:'usd',compensation:{readerShareBps:5000,ownerReader:false,rateCentsPerMinute:200,policyId:'fixture-policy',acceptedTermsId:'fixture-terms'}})),policies:[{id:'fixture-policy',membershipId:'fixture-member',mode:'test',service:'chat',marketplaceBps:5000,effectiveAt:epoch-86400,revision:1}],acceptances:[{policyId:'fixture-policy',membershipId:'fixture-member'}],payouts:[{mode:'test',currency:'usd',amountCents:400,status:'owner_recorded'}]});
 f.emit=data=>{for(const socket of f.sockets)socket.send(JSON.stringify(data));};
 return f;
}
async function install(context,theme,f){
 await context.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),method=req.method();
  const json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(u.origin!==origin){unexpected.push({kind:'external',method});return route.abort();}
  if(method==='GET'&&req.isNavigationRequest()&&['/mini-suite/synthetic/fixture-reader','/workspaces'].includes(u.pathname))return route.fulfill({contentType:'text/html',body:'<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">'+styles+'</head><body class="ob-ui-'+theme+' ownly-ready"></body></html>'});
  if(method==='GET'&&u.pathname==='/assets/fonts/dm-sans-variable.ttf'&&!u.search)return route.fulfill({contentType:'font/ttf',body:fontBytes});
  if(method==='GET'&&u.pathname==='/fixture-profile.png'&&!u.search)return route.fulfill({contentType:'image/png',body:fixturePng});
  const key=method+' '+u.pathname;let body={};if(req.postData())try{body=req.postDataJSON();}catch(_){}
  f.calls.push({key,body});
  if(key==='GET /api/experts/mini-suite/me'){f.polls++;if(f.failNextMe){f.failNextMe=false;return json({error:'Synthetic temporary interruption'},503);}return json(f.me);}
  if(key==='GET /api/sessions'&&u.search==='?limit=40'){const snapshot=clone(f.sessions);if(f.deferNextSessions){f.deferNextSessions=false;await new Promise(resolve=>{f.releaseSessions=resolve;});}return json({sessions:snapshot});}
  if(key==='GET /api/experts/mini-suite/bookings')return json({bookings:[{id:'fixture-booking',client_name:'Jamie Lane',status:'confirmed',channel:'chat',scheduled_at:now()+7200,duration_min:30}]});
  if(key==='GET /api/experts/mini-suite/clients')return json({clients:[{id:'fixture-client',name:'Alex Morgan',email:'never-render-client@example.invalid',activity_count:3,last_activity_at:now()-300}]});
  if(method==='GET'&&/^\/api\/sessions\/[^/]+\/permissions$/.test(u.pathname))return json({side_chat_enabled:true,files_enabled:false,can_manage:true,revision:0});
  if(key==='GET /api/reader-operations/me')return json(f.operations);
  if(key==='PUT /api/reader-operations/me'){
   if(body.expected_revision!==f.operations.revision)return json({code:'reader_operations_conflict',error:'Synthetic revision conflict'},409);
   for(const k of ['online','offered','rates_cents','schedule'])if(Object.hasOwn(body,k))f.operations.document[k]=clone(body[k]);
   f.operations.revision++;return json(f.operations);
  }
  if(key==='POST /api/reader-operations/presence')return json({presence_expires_at:now()+60,online_preference:f.operations.document.online});
  if(key==='GET /api/marketplace-finance/statement'&&u.search==='?expertId=fixture-owner&membershipId=fixture-member')return json(f.report());
  if(key==='GET /api/on-demand/reader/requests')return json({requests:[{id:'fixture-written',client_name:'Robin Rivers',reader_name:'Maya Rose',service:'written',due_at:now()+86400,question:'What deserves my attention this month?',context:'Synthetic question for layout testing.',payment_status:'paid',status:'accepted',version:1,draft:''}]});
  if(key==='GET /api/group-sessions/reader/rooms')return json({rooms:[]});
  if(key==='POST /api/experts/mini-suite/profile/photo'){assert((req.headers()['content-type']||'').startsWith('multipart/form-data; boundary='));assert((req.postData()||'').includes('name="file"; filename="synthetic.png"'));f.me.expert.avatar_url='/fixture-profile.png';return json({success:true,url:'/fixture-profile.png',full_url:origin+'/fixture-profile.png',expert:f.me.expert});}
  if(key==='PUT /api/experts/mini-suite/profile'){Object.assign(f.me.expert,body);return json({expert:f.me.expert});}
  if(key==='GET /api/auth/me')return json({user:{id:'fixture-personal',name:'Maya Rose',role:'client',email:'never-render-reader@example.invalid'}});
  if(key==='GET /api/reader-memberships/me')return json({memberships:[{id:'fixture-member',expert_id:'fixture-owner',status:'active',business_name:'Starlight Readings',reader_name:'Maya Rose',marketplace_expert_id:'fixture-reader'},{id:'fixture-second',expert_id:'fixture-other-owner',status:'active',business_name:'Moonlit Guidance',reader_name:'Maya Rose',marketplace_expert_id:'fixture-second-reader'}]});
  if(method==='POST'&&/^\/api\/sessions\/fixture-[a-z]+\/messages\/read$/.test(u.pathname))return json({success:true});
  const match=u.pathname.match(/^\/api\/sessions\/(fixture-[a-z]+)(?:\/(accept|end|decline|message))?$/);
  if(match){const id=match[1],verb=match[2];let s=f.sessions.find(x=>x.id===id);if(!s&&id==='fixture-completed')s={...f.sessions[0],id,status:'ended',ended_at:now()-900};
   if(s&&method==='GET'&&!verb)return json({session:s,messages:[{id:'fixture-history',sender_id:'fixture-client',content:'Hello, thank you for being here.'}]});
   if(s&&method==='POST'&&['accept','end','decline'].includes(verb)){s.status=verb==='accept'?'active':verb==='end'?'ended':'declined';if(verb==='accept')s.started_at=now()-65;if(verb==='end'){s.ended_at=now();f.settledAt=s.ended_at;f.settled=true;}return json({session:s});}
  }
  unexpected.push({kind:'unhandled-local',method,path:u.pathname});return route.abort();
 });
 await context.routeWebSocket('**/*',socket=>{
  if(socket.url()!=='ws://localhost/ws'){unexpected.push({kind:'websocket'});socket.close();return;}
  f.sockets.push(socket);socket.onMessage(raw=>{const data=JSON.parse(String(raw));if(data.type==='auth')socket.send(JSON.stringify({type:'authed'}));else if(data.type==='join')socket.send(JSON.stringify({type:'joined',session_id:data.session_id,session:f.sessions.find(row=>row.id===data.session_id),subscribed:true,terminal:false,history:[{id:'fixture-history',sender_id:'fixture-client',content:'Hello, thank you for being here.'}]}));else if(data.type==='message'){f.messages++;socket.send(JSON.stringify({type:'message',id:data.client_message_id,session_id:data.session_id,sender_id:'fixture-reader',content:data.content}));}else unexpected.push({kind:'websocket-message',type:data.type});});
 });
}
async function tab(page,name){
 const back=page.locator('.rws-session-return');
 if(await back.isVisible()){
   if(name==='work')return;
   await back.click();
 }
 const entry=page.locator('[data-rws-tab="'+name+'"]');
 if(name==='calendar' && !await entry.isVisible()){
   await page.locator('[data-rws-tab=work]').click();
   await page.getByRole('button',{name:'Appointments',exact:true}).click();
 }else await entry.click();
}
async function work(page,name){
 if(name==='live' && await page.locator('.rws-session-return').isVisible())return;
 await page.locator('[data-work-tab="'+name+'"]').click();
}
async function boot(page){
 page.setDefaultTimeout(7000);
 await page.goto(origin+'/mini-suite/synthetic/fixture-reader');
 await page.evaluate(()=>{window.__OB_TEST_HOOKS__={};window.API_ROOT='http://localhost/api';window.esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));window.attr=esc;window.money=v=>'$'+Number(v).toFixed(2);window.notify=()=>{};sessionStorage.setItem('ob_mini_suite_token','fixture.'+btoa(JSON.stringify({marketplace_expert_id:'fixture-reader'}))+'.not-a-credential');});
 for (const name of ['call-experience','reader-onboarding','reader-booking-actions','reader-services','reader-workspace']) await page.addScriptTag({content:read('assets/'+name+'.js')});
 const outboxTag='<script id="ownlybiz-chat-outbox-v2">';
 const outboxAt=source.indexOf(outboxTag);assert(outboxAt>=0);
 await page.addScriptTag({content:source.slice(outboxAt+outboxTag.length,source.indexOf('</script>',outboxAt))});
 await page.addScriptTag({content:nativeStyle+'\n'+native});await page.evaluate(()=>__OB_TEST_HOOKS__.miniSuite.boot());
 phase='BOOT_READER_SHELL';await page.waitForSelector('.rws-app');phase='BOOT_PROFILE_INPUT_ATTACHED';await page.waitForSelector('input[name="chat"]',{state:'attached'});phase='BOOT_WRITTEN_INPUT_ATTACHED';await page.waitForSelector('#ob-reader-written-work textarea',{state:'attached'});
 phase='BOOT_SOCKET_AUTHENTICATED';await page.waitForFunction(()=>__OB_TEST_HOOKS__.miniSuite.state.wsAuthenticated);
}
try{
 for(const [size,width,height]of [['desktop',1440,1000],['mobile',390,844]])for(const theme of ['light','dark']){
  phase='BOOT-'+size+'-'+theme;const f=fixture(),context=await browser.newContext({viewport:{width,height},locale:'en-US'});contexts.push(context);await install(context,theme,f);const page=await context.newPage();const pageErrors=[];page.on('pageerror',()=>pageErrors.push('page-error'));await boot(page);
  const name=size+'-'+theme;pages.push({page,f,name,context,pageErrors});
  for(const panel of ['today','work','earnings','profile','calendar','clients']){await tab(page,panel);await capture(page,name+'-'+panel,'#ob-mini-suite-app');}
  assert(!await page.locator('#ob-mini-suite-app').textContent().then(t=>t.includes('@example.invalid')),'No client email rendered');
  await tab(page,'earnings');await page.waitForFunction(()=>document.querySelector('[data-rws-panel="earnings"]').textContent.includes('$12.50'));
  const financial=page.locator('[data-rws-panel="earnings"]');assert(!(await financial.textContent()).includes('$77.77'),'TEST excludes live figures');assert.equal(await financial.locator('.rws-earning-amount').first().textContent(),'$12.50TEST');
  await page.getByLabel('Payments mode',{exact:true}).selectOption('live');assert((await financial.textContent()).includes('$77.77'));assert(!(await financial.textContent()).includes('$12.50'));assert((await financial.textContent()).includes('Being prepared'),'Null available is not zero');
  await page.getByLabel('Payments mode',{exact:true}).selectOption('test');checks.push(name+':money-mode-privacy');
  // Persistent native nodes: fill all three, then retain focus on a different editor in each context.
  await tab(page,'profile');await page.locator('textarea[name="bio"]').fill('Unsaved reader biography');
  await tab(page,'work');await work(page,'written');await page.locator('#ob-reader-written-work textarea').first().fill('Unsent written answer');
  await page.evaluate(()=>obMiniSuiteOpenSession('fixture-chat'));await page.locator('#ob-mini-session-input').fill('Unsent chat draft');
  const focus=pages.length===1?'written':pages.length===2?'bio':'chat';
  if(focus==='bio')await tab(page,'profile');
  if(focus==='written')await work(page,'written');
  const selector=focus==='bio'?'textarea[name="bio"]':focus==='written'?'#ob-reader-written-work textarea':'#ob-mini-session-input';await page.locator(selector).first().focus();
  await page.evaluate(()=>{window.__fixtureDraftNodes=[document.querySelector('#ob-mini-session-input'),document.querySelector('textarea[name="bio"]'),document.querySelector('#ob-reader-written-work textarea')];window.__fixtureFocused=document.activeElement;});
 }
 phase='REAL_40_SECOND_NATIVE_POLL';const began=Date.now(),pollStarts=pages.map(x=>x.f.polls);let ticks=0;
 const messages=setInterval(()=>{ticks++;for(const {f}of pages)f.emit({type:'message',id:'fixture-update-'+ticks,session_id:'fixture-chat',sender_id:'fixture-client',content:'Synthetic update '+ticks});},8000);
 try{await sleep(40100);}finally{clearInterval(messages);}
 assert(Date.now()-began>=40000);assert(ticks>=4);
 for(const [i,{page,f,name}]of pages.entries()){
  phase=name+'-POLL_NODE_FOCUS';const financial=page.locator('[data-rws-panel="earnings"]');
  assert(f.polls-pollStarts[i]>=2,'Two real native 15-second polls');
  assert.deepEqual(await page.evaluate(()=>({nodes:__fixtureDraftNodes.every(n=>n.isConnected),identical:__fixtureDraftNodes[0]===document.querySelector('#ob-mini-session-input')&&__fixtureDraftNodes[1]===document.querySelector('textarea[name="bio"]')&&__fixtureDraftNodes[2]===document.querySelector('#ob-reader-written-work textarea'),values:__fixtureDraftNodes.map(n=>n.value),focus:document.activeElement===__fixtureFocused})),{nodes:true,identical:true,values:['Unsent chat draft','Unsaved reader biography','Unsent written answer'],focus:true});
  assert((await page.locator('#ob-mini-session-messages').textContent()).includes('Synthetic update'),'Real websocket handler updated view');
  // Transient native refresh failure keeps the exact editor nodes and drafts.
  f.failNextMe=true;await page.evaluate(()=>__OB_TEST_HOOKS__.miniSuite.load());assert(await page.evaluate(()=>__fixtureDraftNodes.every(n=>n.isConnected)));
  for(const panel of ['today','profile','work'])await tab(page,panel);
  if(!await page.locator('.rws-session-return').isVisible())await work(page,'written');
  assert.equal(await page.locator('#ob-reader-written-work textarea').first().inputValue(),'Unsent written answer');
  checks.push(name+':real-poll-websocket-draft-node-focus-preservation');
  phase=name+'-PRESENCE_AND_INDEPENDENT_RATES';
  // Availability changes are independent revisioned operations; expiry does not mutate the preference.
  await tab(page,'today');await page.evaluate(()=>dispatchEvent(new CustomEvent('ob-reader-presence',{detail:{expiresAt:Math.floor(Date.now()/1000)+2,onlinePreference:true}})));
  assert.equal(await page.getByRole('switch').getAttribute('aria-checked'),'true');await page.waitForFunction(()=>document.querySelector('[role="switch"]').getAttribute('aria-checked')==='false');assert((await page.locator('.rws-availability').textContent()).includes('expired'));
  const before=f.calls.length;await page.getByRole('switch').click();await page.waitForFunction(()=>document.querySelector('[role="switch"]').getAttribute('aria-checked')==='true');
  const put=f.calls.slice(before).find(x=>x.key==='PUT /api/reader-operations/me');assert.deepEqual(Object.keys(put.body).sort(),['expected_revision','online']);
  await tab(page,'profile');const rates=page.locator('form').filter({has:page.locator('input[name="chat"]')});await rates.locator('[name="chat"]').fill('2.75');await rates.getByRole('button',{name:'Save rates',exact:true}).click();await page.waitForFunction(()=>Array.from(document.querySelectorAll('[role="status"]')).some(n=>n.textContent==='Your rates are saved.'));
  const ratePut=f.calls.filter(x=>x.key==='PUT /api/reader-operations/me').at(-1);assert.deepEqual(Object.keys(ratePut.body).sort(),['expected_revision','offered','rates_cents']);assert.equal(ratePut.body.rates_cents.chat,275);assert.equal(await page.locator('textarea[name="bio"]').inputValue(),'Unsaved reader biography');const hours=page.locator('form').filter({has:page.locator('input[name="buffer_minutes"]')});await hours.locator('[name="buffer_minutes"]').fill('45');await hours.getByRole('button',{name:'Save hours',exact:true}).click();await page.waitForFunction(()=>Array.from(document.querySelectorAll('[role="status"]')).some(n=>n.textContent==='Your hours are saved.'));const hoursPut=f.calls.filter(x=>x.key==='PUT /api/reader-operations/me').at(-1);assert.deepEqual(Object.keys(hoursPut.body).sort(),['expected_revision','schedule']);assert.equal(f.operations.document.rates_cents.chat,275);assert.equal(f.operations.document.schedule.buffer_minutes,45);
  await page.getByRole('button',{name:'Add date exception',exact:true}).click();await page.locator('[name="exception-date-0"]').fill('2027-01-15');await page.getByRole('button',{name:'Save exceptions',exact:true}).click();await page.waitForFunction(()=>Array.from(document.querySelectorAll('[role="status"]')).some(n=>n.textContent==='Your exceptions are saved.'));assert.equal(f.operations.document.schedule.exceptions[0].date,'2027-01-15');assert.equal(f.operations.document.schedule.buffer_minutes,45);assert.equal(f.operations.document.rates_cents.chat,275);
  const photoCalls=f.calls.filter(x=>x.key==='POST /api/experts/mini-suite/profile/photo').length;await page.locator('input[name="photo"]').setInputFiles({name:'synthetic.txt',mimeType:'text/plain',buffer:Buffer.from('synthetic non-image')});assert.equal(f.calls.filter(x=>x.key==='POST /api/experts/mini-suite/profile/photo').length,photoCalls);await page.locator('input[name="photo"]').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:fixturePng});await page.waitForFunction(()=>Array.from(document.querySelectorAll('[role="status"]')).some(n=>n.textContent==='Your reader photo is saved.'));assert.equal(await page.locator('textarea[name="bio"]').inputValue(),'Unsaved reader biography');await page.getByRole('button',{name:'Save profile',exact:true}).click();await page.waitForFunction(()=>Array.from(document.querySelectorAll('[role="status"]')).some(n=>n.textContent==='Your profile is saved.'));const profilePut=f.calls.filter(x=>x.key==='PUT /api/experts/mini-suite/profile').at(-1);assert(!Object.hasOwn(profilePut.body,'avatar_url'),'Text save does not overwrite independently saved photo');assert.equal(f.me.expert.avatar_url,'/fixture-profile.png');
  checks.push(name+':independent-saves-photo-and-presence-expiry');
  phase=name+'-INCOMING_ACCEPT_MESSAGE';
  // An incoming native server event must interrupt whichever non-work tab is active.
  await tab(page,i%2?'earnings':'profile');f.sessions.push({id:'fixture-incoming',expert_id:'fixture-reader',client_name:'Taylor Quinn',client_email:'never-render-incoming@example.invalid',channel:'chat',stripe_mode:'test',rate_per_min:2,status:'pending',created_at:now(),request_expires_at:now()+90});f.emit({type:'session_request',session_id:'fixture-incoming'});
  await page.waitForSelector('.rws-incoming[open]');const countdown=await page.locator('.rws-countdown').textContent();const m=countdown.match(/(\d+):(\d+)$/);assert(m&&Number(m[1])*60+Number(m[2])<=90&&Number(m[1])*60+Number(m[2])>75,'Server deadline, not arbitrary local timer');await capture(page,name+'-incoming','.rws-incoming');
  f.deferNextSessions=true;await page.evaluate(()=>{window.__fixtureDelayedLoad=__OB_TEST_HOOKS__.miniSuite.load();});for(let n=0;n<100&&!f.releaseSessions;n++)await sleep(20);assert.equal(typeof f.releaseSessions,'function','Old GET snapshot is held before Accept');
  await page.locator('.rws-incoming').getByRole('button',{name:'Accept chat',exact:true}).click();await page.waitForFunction(()=>document.querySelector('.rws-session h2')?.textContent.includes('Taylor Q.'));f.releaseSessions();f.releaseSessions=null;await page.evaluate(()=>window.__fixtureDelayedLoad);assert.equal(await page.evaluate(()=>__OB_TEST_HOOKS__.miniSuite.state.sessions.find(s=>s.id==='fixture-incoming').status),'active','Delayed pending GET cannot overwrite accepted row');assert.equal(await page.locator('.rws-incoming[open]').count(),0);checks.push(name+':delayed-native-GET-after-Accept');
  await page.locator('#ob-mini-session-input').fill('Synthetic message after accepting');await page.locator('.rws-compose').getByRole('button',{name:'Send',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#ob-mini-session-messages').textContent.includes('Synthetic message after accepting'));assert.equal(f.messages,1);await page.waitForTimeout(1300);assert.equal(await page.locator('.rws-incoming[open]').count(),0,'Accepted request must stay closed through native joined/message updates');
  await tab(page,'earnings');await page.waitForFunction(()=>!document.querySelector('.rws-session-metrics').textContent.includes('Estimated earnings · Being prepared'));await tab(page,'work');await work(page,'live');assert((await page.locator('.rws-session-metrics').textContent()).includes('Estimated · $1.'));await capture(page,name+'-session','#ob-mini-suite-app');
  phase=name+'-UNKNOWN_SHARE_AND_CONFIRMED_END';
  f.unknownShare=true;await tab(page,'earnings');await page.waitForFunction(()=>document.querySelector('.rws-session-metrics').textContent.includes('Estimated earnings · Being prepared'));await tab(page,'work');assert(!(await page.locator('.rws-session-metrics').textContent()).includes('Estimated · $'));
  const endsBefore=f.calls.filter(x=>x.key==='POST /api/sessions/fixture-incoming/end').length;await page.locator('.rws-session').getByRole('button',{name:'End session',exact:true}).click();assert.equal(f.calls.filter(x=>x.key==='POST /api/sessions/fixture-incoming/end').length,endsBefore,'Confirmation before end mutation');
  await page.locator('dialog[open]').getByRole('button',{name:'End session',exact:true}).click();await page.waitForFunction(()=>!document.querySelector('dialog[open]'));assert.equal(f.calls.filter(x=>x.key==='POST /api/sessions/fixture-incoming/end').length,endsBefore+1);
  await tab(page,'earnings');await page.waitForFunction(()=>document.querySelector('[data-rws-panel="earnings"]').textContent.includes('$14.50'));assert((await financial.textContent()).includes('$2.00'));checks.push(name+':incoming-accept-chat-estimate-confirm-end-settlement');
  phase=name+'-WORKSPACE_CHOOSER';
  // Dispose native polling before showing the actual workspace chooser module.
  await page.evaluate(()=>__OB_TEST_HOOKS__.miniSuite.dispose('Synthetic route exit'));await page.goto(origin+'/workspaces?business=fixture-owner');await page.evaluate(()=>{sessionStorage.setItem('ob_reader_account_token','synthetic-only-not-a-credential');window.OWNLYBIZ_API_URL='http://localhost';});await page.addScriptTag({content:read('assets/reader-workspaces.js')});await page.waitForSelector('.rw-card');assert.equal(await page.locator('.rw-workspace-card[data-selected="true"]').count(),1);assert((await page.locator('.rw-workspace-card').first().textContent()).includes('Starlight Readings'));await capture(page,name+'-workspaces','#ob-reader-workspaces');assert(!(await page.locator('#ob-reader-workspaces').textContent()).includes('@example.invalid'));assert.equal(pages[i].pageErrors.length,0,'No page errors');await page.close();
 }
 // Provided design references use the same viewport and local font, without remote resources.
 for(const [size,width,height]of [['desktop',1440,1000],['mobile',390,844]])for(const label of ['Today','Work','Earnings','Profile','Incoming','Session','Workspaces']){
  phase='REFERENCE-'+size+'-'+label;const mobile=['Today','Incoming','Session'].includes(label)&&size==='mobile';const board=(mobile?'M-':'')+'Reader-'+label;
  const markup=fs.readFileSync(new URL('../../../../docs/marketplace-redesign-pack-20261114/mockups/'+board+'.html',front),'utf8');const context=await browser.newContext({viewport:{width,height}});contexts.push(context);const page=await context.newPage();
  await context.route('**/*',r=>r.request().method()==='GET'&&r.request().isNavigationRequest()&&r.request().url()===origin+'/mockup'?r.fulfill({contentType:'text/html',body:markup}):r.request().method()==='GET'&&r.request().url()===origin+'/assets/fonts/dm-sans-variable.ttf'?r.fulfill({contentType:'font/ttf',body:fontBytes}):r.abort());await context.routeWebSocket('**/*',s=>s.close());await page.goto(origin+'/mockup');await page.addStyleTag({content:'@font-face{font-family:"DM Sans";font-weight:100 1000;src:url("/assets/fonts/dm-sans-variable.ttf")}'});await page.evaluate(async()=>{await document.fonts.load('14px "DM Sans"');await document.fonts.ready;});await page.screenshot({path:path.join(output,'mockup-'+size+'-'+label+'.png'),fullPage:false});captures++;await context.close();
 }
 phase='FINAL_ASSERTIONS';assert.equal(unexpected.length,0,'Unexpected requests were aborted');assert.equal(captures,50);fs.writeFileSync(path.join(output,'contrast.json'),JSON.stringify({probed,failures},null,2)+'\n');assert.equal(failures.length,0,'Rendered contrast/surface/overflow failure');
 fs.writeFileSync(path.join(output,'result.json'),JSON.stringify({status:'PASS',synthetic:true,actualCaptures:36,mockupReferenceCaptures:14,captures,probed,checks,realPollingSeconds:40,externalRequestsAllowed:0,realAccounts:0,mediaAcceptance:false},null,2)+'\n');
 console.log(JSON.stringify({status:'PASS',captures,probed,checks:checks.length,realPollingSeconds:40,externalRequestsAllowed:0}));
}catch(error){fs.writeFileSync(path.join(output,'failure.json'),JSON.stringify({status:'HOLD',phase,errorType:['TimeoutError','AssertionError','ReferenceError','TypeError','SyntaxError'].includes(error.name)?error.name:'OTHER',captures,probed,checks,failures,unexpected},null,2)+'\n');process.exitCode=1;console.log(JSON.stringify({status:'HOLD',phase,captures,probed}));}finally{for(const context of contexts)await context.close().catch(()=>{});await browser.close();}
