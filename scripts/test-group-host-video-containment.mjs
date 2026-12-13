import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.OWNLYBIZ_PLAYWRIGHT_PATH||'playwright');
const root=path.resolve(path.dirname(new URL(import.meta.url).pathname),'..');
const source=fs.readFileSync(process.env.OB_GROUP_LAYOUT_INDEX||path.join(root,'index.html'),'utf8');
const timezones=fs.readFileSync(path.join(root,'assets/group-timezones.js'),'utf8');
const code=timezones+'\n'+source.match(/<script id="ownlybiz-group-session-feature-20260528">([\s\S]*?)<\/script>/)[1];
// Reuse the established all-mocked native group fixture, not a second renderer.
const workspace=fs.readFileSync(path.join(root,'scripts/test-group-workspace-ui.mjs'),'utf8');
const fixtureSource=workspace.slice(workspace.indexOf('async function fixture('),workspace.indexOf('\ntry{'));
assert(fixtureSource.startsWith('async function fixture(')&&fixtureSource.endsWith('\n}'));
const artifacts=process.env.GROUP_HOST_LAYOUT_ARTIFACTS||path.join(root,'qa-artifacts/group-host-containment');
fs.mkdirSync(artifacts,{recursive:true});
const browser=await chromium.launch({headless:true,...(process.env.OWNLYBIZ_CHROME_PATH?{executablePath:process.env.OWNLYBIZ_CHROME_PATH}:{})});
const context=await browser.newContext({viewport:{width:1008,height:900}});
const errors=[],results=[];let checks=0,externalRequests=0;
await context.route('**/*',route=>{
  if(!route.request().url().startsWith('https://fixture.invalid/')){externalRequests++;return route.abort();}
  // Native desktop dashboard dimensions: 260px sidebar, 32px content padding.
  // The group stylesheet and renderer below are taken unchanged from index.
  return route.fulfill({contentType:'text/html',body:`<!doctype html><html><head><style>
  *{box-sizing:border-box}html,body{margin:0;padding:0}body{background:#171310;color:#f6f1e9;font:15px Arial}
  :root{--text:#f6f1e9;--text-mid:#bcb4aa;--line:#494038;--font-head:Arial;--font-body:Arial}
  #view-3{display:flex}.db-sidebar{width:260px;flex-shrink:0;padding:24px;background:#241813}
  .db-main{flex:1;min-width:0}.db-content{padding:32px}.db-nav{display:none}
  button,a,input,select,textarea{font:inherit}button{cursor:pointer}
  @media(max-width:900px){.db-sidebar{display:none}.db-content{padding:16px 14px}}
  </style></head><body><div id="view-3"><aside class="db-sidebar">Expert dashboard<nav class="db-nav"></nav></aside>
  <main class="db-main"><div id="db-panel-overview"></div></main></div></body></html>`});
});
const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
const fixture=Function('page','code','return ('+fixtureSource+');')(page,code);
function ok(value,label){assert(value,label);checks++;}
async function hit(locator,label){
  await locator.scrollIntoViewIfNeeded();
  ok(await locator.evaluate(el=>{const r=el.getBoundingClientRect();const at=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return r.width>0&&r.height>0&&(at===el||el.contains(at));}),label+' remains unobstructed');
}
async function measure(label,width){
  const geometry=await page.evaluate(()=>{
    const rect=el=>{const r=el.getBoundingClientRect();return{x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height};};
    const area=document.getElementById('ob-group-video-area'),main=area.querySelector('.ob-group-video-main'),video=document.getElementById('ob-group-local-video');
    return{area:rect(area),main:rect(main),video:rect(video),side:rect(document.querySelector('#ob-group-host-stage .ob-group-stage>.ob-group-side')),
      documentWidth:document.documentElement.scrollWidth,viewport:innerWidth,intrinsic:[video.videoWidth,video.videoHeight],sameVideo:video===window.__layoutVideo};
  });
  const {area,main,video,side}=geometry;
  ok(geometry.intrinsic[0]===1920&&geometry.intrinsic[1]===1080,label+' uses genuine intrinsic 1920×1080 local video');
  ok(main.width>100&&main.height>50,label+' visible video rectangle');
  ok(main.x>=area.x-1&&main.right<=area.right+1,label+' player inside its grid column');
  ok(video.x>=main.x-1&&video.right<=main.right+1&&video.y>=main.y-1&&video.bottom<=main.bottom+1,label+' media inside player');
  ok(Math.abs(main.width/main.height-16/9)<0.035,label+' preserves normal 16:9 player');
  ok(width>900?main.right<=side.x-15:main.bottom<=side.y,label+' player does not overlap participant/refund panel');
  ok(geometry.documentWidth<=geometry.viewport,label+' no document horizontal overflow');
  ok(geometry.sameVideo,label+' preserves media DOM');
  await hit(page.getByRole('button',{name:'Copy Client Link',exact:true}),label+' participant link');
  await hit(page.getByRole('button',{name:'Refund ticket',exact:true}),label+' refund action');
  results.push({label,width,geometry});
}
try{
  for(const width of [1008,1365,2016,390]){
    await page.setViewportSize({width,height:1000});await fixture();
    await page.evaluate(async()=>{
      __qa.room.status='live';__qa.room.started_at=Math.floor(Date.now()/1000)-30;
      __qa.room.participants=[{id:'layout-client',display_name:'Layout client',role:'client'}];
      __qa.room.registrations=[{id:'layout-paid',client_name:'Layout client',status:'confirmed',payment_status:'paid',amount:2,currency:'usd'}];
      await obGroupOpenHostRoom('room-1');
      const video=window.__layoutVideo=document.getElementById('ob-group-local-video');
      const canvas=document.createElement('canvas');canvas.width=1920;canvas.height=1080;
      const ctx=canvas.getContext('2d');ctx.fillStyle='#263a49';ctx.fillRect(0,0,1920,1080);
      ctx.fillStyle='#fff';ctx.font='60px sans-serif';ctx.fillText('Local 1920 × 1080 fixture',90,140);
      window.__layoutStream=canvas.captureStream(1);video.srcObject=__layoutStream;video.muted=true;await video.play();
      document.getElementById('ob-group-local-empty').hidden=true;
    });
    await page.waitForFunction(()=>document.getElementById('ob-group-local-video').videoWidth===1920);
    await measure('live-'+width,width);
    await page.locator('#ob-group-host-stage .ob-group-stage').screenshot({path:path.join(artifacts,'live-'+width+'.png')});
    await page.getByRole('button',{name:'Expand video',exact:true}).click();
    ok(await page.locator('#ob-group-video-area').evaluate(el=>el.classList.contains('ob-group-theater')),'theater opens '+width);
    ok(await page.evaluate(()=>document.getElementById('ob-group-local-video')===__layoutVideo),'theater keeps same video '+width);
    await hit(page.getByRole('button',{name:'Close expanded video',exact:true}),'theater close '+width);
    await page.keyboard.press('Escape');
    ok(await page.locator('#ob-group-video-area').evaluate(el=>!el.classList.contains('ob-group-theater')),'theater exits '+width);
    await measure('returned-'+width,width);
    await page.getByRole('button',{name:'Fullscreen',exact:true}).click();
    ok(await page.locator('#ob-group-video-area').evaluate(el=>el.classList.contains('ob-group-theater')),'fullscreen or supported theater fallback '+width);
    ok(await page.evaluate(()=>document.getElementById('ob-group-local-video')===__layoutVideo),'fullscreen keeps same video '+width);
    await page.getByRole('button',{name:'Close expanded video',exact:true}).click();
    await page.waitForFunction(()=>!document.fullscreenElement&&!document.getElementById('ob-group-video-area').classList.contains('ob-group-theater'));
    await measure('fullscreen-returned-'+width,width);
    await page.evaluate(()=>{__qa.room.status='ended';__qa.room.ended_at=Math.floor(Date.now()/1000);return obGroupRefreshCurrent();});
    await measure('ended-'+width,width);
    await page.locator('#ob-group-host-stage .ob-group-stage').screenshot({path:path.join(artifacts,'ended-'+width+'.png')});
    await page.evaluate(()=>__layoutStream.getTracks().forEach(track=>track.stop()));
  }
  assert.deepEqual(errors,[]);ok(externalRequests===0,'no external requests');
  const report={status:'PASS',checks,externalRequests,pageErrors:errors,source:process.env.OB_GROUP_LAYOUT_INDEX||path.join(root,'index.html'),
    fixture:'Actual native group renderer/style; mocked API; local canvas video only, no camera/microphone or hosted media.',results};
  fs.writeFileSync(path.join(artifacts,'result.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({status:report.status,checks,externalRequests,artifacts}));
}finally{await browser.close();}
