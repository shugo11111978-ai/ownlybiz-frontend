// Four isolated offline visual cases. No application startup, auth or hosted requests.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{chromium}=require(process.env.OWNLYBIZ_PLAYWRIGHT_PATH||'playwright');
const producer=require('../../backend/lib/mediaNetworkObservations.js');
const base=path.resolve(new URL('..',import.meta.url).pathname),html=fs.readFileSync(path.join(base,'index.html'),'utf8');
const ops=html.match(/<script id="ownlybiz-ops-monitor-trust-20260901">([\s\S]*?)<\/script>/)[1];
function fn(name){const start=ops.indexOf('  function '+name+'(');assert(start>=0,name);const line=ops.indexOf('\n',start);if(ops.slice(start,line).trim().endsWith('}'))return ops.slice(start,line);const end=ops.indexOf('\n  }',line);assert(end>start,name+' end');return ops.slice(start,end+4);}
const helpers=['esc','finite','fmt','text','money','boolText','card','panelIntro','renderMediaSfu','renderMediaStabilityTab','updatePanel'].map(fn).join('\n');
const tabStart=ops.indexOf('  function opsTabButton('),tabEnd=ops.indexOf('  function updateTabCounts(',tabStart);assert(tabStart>=0&&tabEnd>tabStart);
const tabs=ops.slice(tabStart,tabEnd),ids=ops.match(/var OPS_TAB_IDS = ([^;]+);/)[1];
const source='var body=document.getElementById("ob-ops-body"),tablist=document.getElementById("ob-ops-tabs"),OPS_TAB_IDS='+ids+',activeOpsTab="overview",opsTabScroll={};\n'+helpers+'\n'+tabs;
new vm.Script(source);
const asset=fs.readFileSync(path.join(base,'assets/ops-media-stability.js'),'utf8');new vm.Script(asset);
const linked={};for(const m of html.matchAll(/<link\b[^>]*href="(\/assets\/[^"?]+\.css)(?:\?[^\"]*)?"[^>]*>/g)){const p=path.join(base,m[1]);assert(fs.existsSync(p),p);linked[m[1]]=fs.readFileSync(p,'utf8');}
const at=Date.now(),store=producer.create({now:()=>at});
for(const [i,channel,transport,protocol,relay]of [[1,'voice','peer','udp',null],[2,'voice','sfu','udp','tcp'],[3,'video','peer','tcp',null],[4,'video','sfu',null,null]])assert.equal(store.accept({participantId:String(i),sessionId:'synthetic',generation:1,channel,transport,observation:{version:1,leg:transport==='peer'?'peer':'sfu_recv',limited:false,protocol,local_candidate_type:relay?'relay':protocol?'host':null,relay_protocol:relay,rtt_ms:protocol?50:null,jitter_ms:protocol?4:null,loss_pct:protocol?0:null}}),null);
const summary=store.snapshot(),data={generated_at:summary.sampled_at,realtime:{available:true,websocket:{media_stability:summary}},media_sfu:{available:false}};
const evidence=process.env.OWNLYBIZ_OPS_EVIDENCE;assert(evidence&&path.isAbsolute(evidence),'absolute fresh evidence directory required');assert(!fs.existsSync(evidence),'never overwrite evidence');fs.mkdirSync(evidence,{recursive:true});
let browser,timer;const results=[];
async function run(){
 browser=await chromium.launch({headless:true,timeout:10000,executablePath:process.env.OWNLYBIZ_BROWSER_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 for(const width of [390,1280])for(const theme of ['light','dark']){
  const context=await browser.newContext({viewport:{width,height:1000},offline:true,serviceWorkers:'block'});context.setDefaultTimeout(4000);context.setDefaultNavigationTimeout(5000);await context.route('**/*',r=>r.abort());
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.setContent('<!doctype html><html><head><meta charset="UTF-8"></head><body></body></html>');
  await page.evaluate(({html,linked,theme})=>{const parsed=new DOMParser().parseFromString(html,'text/html');for(const entry of parsed.querySelectorAll('style,link[rel="stylesheet"]')){const value=entry.tagName==='STYLE'?entry.textContent:linked[(entry.getAttribute('href')||'').split('?')[0]];if(value){const style=document.createElement('style');style.textContent=value;document.head.appendChild(style);}}document.body.className='ownly-ready ob-ui-'+theme;const panel=parsed.getElementById('ob-ops-panel');panel.classList.add('show');panel.setAttribute('aria-hidden','false');document.body.appendChild(panel);}, {html,linked,theme});
  await page.addScriptTag({content:asset});await page.addScriptTag({content:source});
  await page.evaluate(data=>{window.fixtureData=data;updatePanel('media',renderMediaStabilityTab(data));obSelectOpsTab('media');},data);
  await page.waitForFunction(()=>getComputedStyle(document.body).opacity==='1');
  await page.locator('#ob-ops-tab-media').focus();await page.keyboard.press('ArrowLeft');assert.equal(await page.locator('#ob-ops-tab-sessions').getAttribute('aria-selected'),'true');await page.keyboard.press('ArrowRight');assert.equal(await page.locator('#ob-ops-tab-media').getAttribute('aria-selected'),'true');
  const content=page.locator('#ob-ops-panel-media');assert.match(await content.innerText(),/Fresh participant observations/);assert.match(await content.innerText(),/SFU send leg is not measured/);
  const paint=await page.evaluate(()=>{const el=document.querySelector('#ob-ops-panel-media h2'),rect=el.getBoundingClientRect();let opacity=1,visible=true;for(let n=el;n;n=n.parentElement){const s=getComputedStyle(n);opacity*=Number(s.opacity);visible=visible&&s.display!=='none'&&s.visibility==='visible';}const top=document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2);return {opacity,visible,hit:top===el||el.contains(top),width:document.documentElement.scrollWidth,viewport:innerWidth};});assert(paint.opacity>=.99&&paint.visible&&paint.hit);assert(paint.width<=paint.viewport);
  await page.screenshot({path:path.join(evidence,`media-${width}-${theme}-top.png`)});
  assert.equal(await page.evaluate(async()=>{const panel=document.getElementById('ob-ops-panel-media'),table=panel.querySelector('.ob-ops-table-wrap');table.focus();let mutations=0;const observer=new MutationObserver(rows=>mutations+=rows.length);observer.observe(panel,{subtree:true,attributes:true,childList:true,characterData:true});updatePanel('media',renderMediaStabilityTab(fixtureData));await Promise.resolve();observer.disconnect();return mutations===0&&document.activeElement===table&&panel.querySelector('.ob-ops-table-wrap')===table;}),true,'unchanged snapshot retains DOM/focus');
  await page.evaluate(()=>document.querySelectorAll('#ob-ops-panel-media h4')[2].scrollIntoView({block:'start'}));
  await page.screenshot({path:path.join(evidence,`media-${width}-${theme}-quality.png`)});
  await page.evaluate(()=>{updatePanel('media',OB_OPS_MEDIA.render(null));});assert.match(await content.innerText(),/unavailable/);assert.equal(await content.locator('.ob-pill.ok').count(),0);
  assert.deepEqual(errors,[]);results.push({width,theme,paint,status:'PASS'});await context.close();
 }
 fs.writeFileSync(path.join(evidence,'result.json'),JSON.stringify({status:'PASS',scope:'offline actual Ops shell/styles/render/tab source; synthetic accepted backend observations; human visual review required',cases:results},null,2)+'\n');console.log(JSON.stringify({status:'PASS',cases:results.length}));
}
try{await Promise.race([run(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('60-second Ops visual deadline')),60000);})]);}finally{clearTimeout(timer);if(browser)await browser.close();}
