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
// Focused visual correction harness: inherits accepted r2 40-second polling and backend evidence.
// Source-only authored; execute only through its independently reviewed guard packet.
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
const tab=(page,name)=>page.locator('[data-rws-tab="'+name+'"]').click();
const work=(page,name)=>page.locator('[data-work-tab="'+name+'"]').click();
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
async function visibleTogether(page,selectors,width,height){
 const boxes=[];
 for(const selector of selectors){const item=page.locator(selector);assert.equal(await item.count(),1,'Unique required session control');assert(await item.isVisible(),'Required session control visible');const box=await item.boundingBox();assert(box&&box.width>0&&box.height>0,'Required session control has size');assert(box.x>=-1&&box.y>=-1&&box.x+box.width<=width+1&&box.y+box.height<=height+1,'All session controls fit one viewport');boxes.push(box);}
 return boxes;
}
try{
 for(const [size,width,height]of [['desktop',1440,1000],['mobile',390,844]])for(const theme of ['light','dark']){
  const name=size+'-'+theme;phase=name+'-BOOT';const f=fixture();f.me.owner.slug='synthetic-starlight';const context=await browser.newContext({viewport:{width,height},locale:'en-US'});contexts.push(context);await install(context,theme,f);const page=await context.newPage(),pageErrors=[];page.on('pageerror',()=>pageErrors.push('page-error'));await boot(page);
  phase=name+'-BOTTOM_NAV';
  if(size==='mobile'){const nav=page.locator('.rws-nav [data-rws-tab]:visible');assert.equal(await nav.count(),5);assert.deepEqual(await nav.evaluateAll(nodes=>nodes.map(n=>n.dataset.rwsTab)),['today','work','clients','earnings','profile']);const boxes=await visibleTogether(page,['.rws-nav [data-rws-tab=today]','.rws-nav [data-rws-tab=work]','.rws-nav [data-rws-tab=clients]','.rws-nav [data-rws-tab=earnings]','.rws-nav [data-rws-tab=profile]'],width,height);assert(boxes.every(b=>b.y>=height-100),'Five navigation tabs stay at phone bottom');}else assert.equal(await page.locator('.rws-nav [data-rws-tab]:visible').count(),6);
  await tab(page,'work');await page.getByRole('button',{name:'Appointments',exact:true}).click();assert(await page.locator('[data-rws-panel="calendar"]').isVisible());assert.equal(await page.locator('[data-rws-tab="work"]').getAttribute('data-mobile-current'),'true');await tab(page,'today');checks.push(name+':navigation-and-appointments');
  phase=name+'-TODAY';await page.evaluate(()=>dispatchEvent(new CustomEvent('ob-reader-presence',{detail:{expiresAt:Math.floor(Date.now()/1000)+120,onlinePreference:true}})));await capture(page,name+'-today','#ob-mini-suite-app');
  assert.equal(await page.getByRole('link',{name:'View public profile',exact:true}).getAttribute('href'),'/synthetic-starlight/experts/fixture-reader');
  await page.getByRole('button',{name:'Change rates',exact:true}).click();assert(await page.locator('[data-rws-panel="profile"]').isVisible());assert(await page.locator('input[name="chat"]').isVisible());await tab(page,'today');
  await page.getByRole('button',{name:'Edit profile',exact:true}).click();assert(await page.locator('textarea[name="bio"]').isVisible());await tab(page,'today');
  await page.getByRole('button',{name:'View commission terms',exact:true}).click();assert(await page.locator('[data-rws-panel="earnings"]').isVisible());assert(await page.getByRole('heading',{name:'Commission terms',exact:true}).isVisible());checks.push(name+':today-links');
  // The server fixture gains one new pending request; native websocket dispatch drives the actual dialog.
  f.sessions.push({id:'fixture-incoming',expert_id:'fixture-reader',client_name:'Taylor Quinn',client_email:'never-render-incoming@example.invalid',channel:'chat',stripe_mode:'test',rate_per_min:2,status:'pending',created_at:now(),request_expires_at:now()+90});
  await tab(page,'profile');f.emit({type:'session_request',session_id:'fixture-incoming'});await page.waitForSelector('.rws-incoming[open]');phase=name+'-INCOMING';
  assert.equal(await page.locator('.rws-incoming-facts>div').count(),1);assert((await page.locator('.rws-incoming-facts').textContent()).includes('Client rate'));assert(!(await page.locator('.rws-incoming-facts').textContent()).includes('Your agreed share'));assert((await page.locator('.rws-incoming-facts').textContent()).includes('$2.00/min'));
  if(size==='mobile'){
   await visibleTogether(page,['.rws-incoming h2','.rws-incoming-facts','.rws-countdown','.rws-incoming .mp-btn--accept','.rws-incoming .mp-btn--danger'],width,height);
   const accept=await page.locator('.rws-incoming .mp-btn--accept').boundingBox(),decline=await page.locator('.rws-incoming .mp-btn--danger').boundingBox();assert(Math.abs(accept.y-decline.y)<=1&&decline.x<accept.x,'Decline and Accept share a mobile action row');
  }
  await capture(page,name+'-incoming','.rws-incoming');await page.locator('.rws-incoming').getByRole('button',{name:'Accept chat',exact:true}).click();await page.waitForFunction(()=>document.querySelector('.rws-session h2')?.textContent.includes('Taylor Q.'));
  phase=name+'-FULLHEIGHT_SESSION';const required=['.rws-session h2','.rws-session-metrics>strong','#ob-mini-session-input','.rws-compose button[type="submit"]','.rws-session-footer .mp-btn--danger'];
  if(size==='mobile'){
   await visibleTogether(page,required.concat('.rws-session-return'),width,height);assert.equal(await page.locator('#ob-mini-suite-app').getAttribute('data-session-focus'),'true');assert(!(await page.locator('.rws-header').isVisible()),'Workspace shell hidden during focused mobile session');
   const chat=await page.locator('#ob-mini-session-messages').boundingBox();assert(chat.height>=height*.40,'Conversation uses at least40% of the phone viewport');
  }
  await page.locator('#ob-mini-session-input').fill('Synthetic focused session message');await page.locator('.rws-compose').getByRole('button',{name:'Send',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#ob-mini-session-messages').textContent.includes('Synthetic focused session message'));assert.equal(f.messages,1);
  await page.locator('#ob-mini-session-input').fill('Draft retained while returning to workspace');await page.evaluate(()=>{window.__focusedDraft=document.querySelector('#ob-mini-session-input');});
  if(size==='mobile')await page.locator('.rws-session-return').click();else await tab(page,'today');
  assert(await page.locator('.rws-header').isVisible());assert(await page.locator('[data-rws-panel="today"]').isVisible());assert.equal(await page.locator('#ob-mini-suite-app').getAttribute('data-session-focus'),'false');await tab(page,'work');
  assert.equal(await page.locator('#ob-mini-session-input').inputValue(),'Draft retained while returning to workspace');assert(await page.evaluate(()=>__focusedDraft===document.querySelector('#ob-mini-session-input')));
  if(size==='mobile')await visibleTogether(page,required.concat('.rws-session-return'),width,height);
  await capture(page,name+'-session','#ob-mini-suite-app');checks.push(name+':focused-session-and-workspace-return');
  phase=name+'-END_CONFIRMATION';const before=f.calls.filter(c=>c.key==='POST /api/sessions/fixture-incoming/end').length;await page.locator('.rws-session-footer').getByRole('button',{name:'End session',exact:true}).click();assert.equal(f.calls.filter(c=>c.key==='POST /api/sessions/fixture-incoming/end').length,before);await page.locator('dialog[open]').getByRole('button',{name:'End session',exact:true}).click();await page.waitForFunction(()=>!document.querySelector('dialog[open]'));assert.equal(f.calls.filter(c=>c.key==='POST /api/sessions/fixture-incoming/end').length,before+1);assert(await page.locator('.rws-header').isVisible());assert.equal(await page.locator('#ob-mini-suite-app').getAttribute('data-session-focus'),'false');checks.push(name+':targeted-accept-chat-end');
  phase=name+'-CHOOSER_GAP';await page.evaluate(()=>__OB_TEST_HOOKS__.miniSuite.dispose('Synthetic focused route exit'));await page.goto(origin+'/workspaces?business=fixture-owner');await page.evaluate(()=>{sessionStorage.setItem('ob_reader_account_token','synthetic-only-not-a-credential');window.OWNLYBIZ_API_URL='http://localhost';});await page.addScriptTag({content:read('assets/reader-workspaces.js')});await page.waitForSelector('.rw-card');
  const gap=await page.locator('#ob-reader-workspaces main>.rw-actions+section').evaluate(section=>section.getBoundingClientRect().top-section.previousElementSibling.getBoundingClientRect().bottom);assert(gap>=27,'Account actions and workspace section have28px separation');assert.equal(await page.locator('.rw-workspace-card[data-selected="true"]').count(),1);await capture(page,name+'-workspaces','#ob-reader-workspaces');assert.equal(pageErrors.length,0);checks.push(name+':chooser-spacing');await page.close();await context.close();
 }
 for(const [size,width,height]of [['desktop',1440,1000],['mobile',390,844]])for(const label of ['Today','Incoming','Session','Workspaces']){
  phase='REFERENCE-'+size+'-'+label;const board=(size==='mobile'&&['Today','Incoming','Session'].includes(label)?'M-':'')+'Reader-'+label,markup=fs.readFileSync(new URL('../../../../docs/marketplace-redesign-pack-20261114/mockups/'+board+'.html',front),'utf8');const context=await browser.newContext({viewport:{width,height}});contexts.push(context);const page=await context.newPage();await context.route('**/*',r=>r.request().method()==='GET'&&r.request().isNavigationRequest()&&r.request().url()===origin+'/mockup'?r.fulfill({contentType:'text/html',body:markup}):r.request().method()==='GET'&&r.request().url()===origin+'/assets/fonts/dm-sans-variable.ttf'?r.fulfill({contentType:'font/ttf',body:fontBytes}):r.abort());await context.routeWebSocket('**/*',s=>s.close());await page.goto(origin+'/mockup');await page.addStyleTag({content:'@font-face{font-family:"DM Sans";font-weight:100 1000;src:url("/assets/fonts/dm-sans-variable.ttf")}'});await page.evaluate(async()=>{await document.fonts.load('14px "DM Sans"');await document.fonts.ready;});await page.screenshot({path:path.join(output,'mockup-'+size+'-'+label+'.png'),fullPage:false});captures++;await context.close();
 }
 phase='FINAL_ASSERTIONS';assert.equal(unexpected.length,0);assert.equal(captures,24);assert.equal(checks.length,20);fs.writeFileSync(path.join(output,'contrast.json'),JSON.stringify({probed,failures},null,2)+'\n');assert.equal(failures.length,0,'Focused rendered contrast/surface/overflow failures');
 fs.writeFileSync(path.join(output,'result.json'),JSON.stringify({status:'PASS',synthetic:true,actualCaptures:16,mockupReferenceCaptures:8,captures,probed,checks,mobileViewport:{width:390,height:844},mobileSessionControlsTogether:true,workspaceReturnPreservesDraft:true,externalRequestsAllowed:0,realAccounts:0,realPollingReplayed:false,inheritedRealPollingSeconds:40,scope:'focused Stage2 visual corrections; inherited r2 functional acceptance; no hosted/media acceptance'},null,2)+'\n');console.log(JSON.stringify({status:'PASS',captures,probed,checks:checks.length,mobileSessionControlsTogether:true,realPollingReplayed:false,externalRequestsAllowed:0}));
}catch(error){fs.writeFileSync(path.join(output,'failure.json'),JSON.stringify({status:'HOLD',phase,errorType:['TimeoutError','AssertionError','ReferenceError','TypeError','SyntaxError'].includes(error.name)?error.name:'OTHER',captures,probed,checks,failures,unexpected},null,2)+'\n');process.exitCode=1;console.log(JSON.stringify({status:'HOLD',phase,captures,probed}));}finally{for(const context of contexts)await context.close().catch(()=>{});await browser.close();}
