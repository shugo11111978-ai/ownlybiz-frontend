import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.OWNLYBIZ_PLAYWRIGHT_PATH||'playwright');
const root=path.resolve(path.dirname(new URL(import.meta.url).pathname),'..');
const source=fs.readFileSync(path.join(root,'index.html'),'utf8');
const artifacts=process.env.GROUP_SHELL_ARTIFACTS||path.join(root,'qa-artifacts/group-public-shell');
fs.mkdirSync(artifacts,{recursive:true});
const browser=await chromium.launch({headless:true,...(process.env.OWNLYBIZ_CHROME_PATH?{executablePath:process.env.OWNLYBIZ_CHROME_PATH}:{})});
const context=await browser.newContext({viewport:{width:1365,height:1000}});
const errors=[],checks=[];
await context.route('**/*',async route=>{
  const url=new URL(route.request().url()),pathname=url.pathname;
  if(pathname.startsWith('/api/')){
    let body={success:true},status=200;
    if(pathname==='/api/security/config')body={success:true,security:{turnstile_actions:[]}};
    else if(['/api/group-sessions/public/rooms/valid','/api/group-sessions/public/rooms/live'].includes(pathname))body={success:true,room:{id:'valid',title:'A real full-app group shell',description:'Public group page fixture served inside the complete application.',format:'interactive',status:pathname.endsWith('/live')?'live':'scheduled',viewer_registration:pathname.endsWith('/live')?{id:'fixture-reg',status:'confirmed'}:null,visibility:'site',timezone:'UTC',duration_minutes:60,capacity_limit:20,confirmed_count:0,available_seats:20,ticket_price:0,registration_mode:'open',scheduled_start_at:1900000000,expert:{name:'QA Expert'}}};
    else if(pathname.startsWith('/api/group-sessions/public/rooms/')){status=404;body={success:false,error:'This group session could not be found.'};}
    else if(pathname.includes('/experts/')){status=404;body={success:false,error:'Expert not found'};}
    return route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  }
  if(url.origin==='https://ownlybiz.com'){
    if(pathname.startsWith('/assets/')){
      const file=path.resolve(root,'.'+pathname);
      if(file.startsWith(root+'/assets/')&&fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file});
      return route.fulfill({status:404,body:''});
    }
    return route.fulfill({contentType:'text/html',body:source});
  }
  return route.fulfill({status:200,body:''});
});
const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
async function assertShell(label){
  const dimensions=await page.evaluate(()=>({html:[document.documentElement.scrollWidth,document.documentElement.scrollHeight],body:[document.body.scrollWidth,document.body.scrollHeight],viewport:[innerWidth,innerHeight],visiblePanels:[...document.querySelectorAll('body > .view-panel')].filter(x=>getComputedStyle(x).display!=='none').map(x=>x.id)}));
  assert.deepEqual(dimensions.visiblePanels,[],label+': unrelated application panels must be hidden');
  assert(dimensions.html[0]<=dimensions.viewport[0]&&dimensions.body[0]<=dimensions.viewport[0],label+': document/body horizontal overflow');
  assert(dimensions.html[1]<=dimensions.viewport[1]&&dimensions.body[1]<=dimensions.viewport[1],label+': background shell must not enlarge the document');
  await page.screenshot({path:path.join(artifacts,label+'.png'),fullPage:true});
}
try{
  for(const mode of ['invalid','valid']){
    for(const [name,width,height] of [['desktop',1365,1000],['mobile',390,844]]){
      await page.setViewportSize({width,height});
      await page.goto('https://ownlybiz.com/group/'+mode,{waitUntil:'domcontentloaded'});
      await page.getByRole('heading',{name:mode==='valid'?'A real full-app group shell':'Group session unavailable',exact:true}).waitFor();
      if(mode==='valid'){
        assert.equal(await page.locator('#ob-group-public-remote').count(),0);
        const cta=await page.getByRole('button',{name:'Sign In',exact:true}).boundingBox();
        assert(cta&&cta.y>=0&&cta.y+cta.height<=height,'Scheduled guest registration CTA must be visible without scrolling');
      }
      await assertShell(mode+'-'+name);
    }
    checks.push('Complete application '+mode+' group route hides inactive view panels and fits desktop/mobile document and body dimensions.');
  }
  for(const [name,width,height] of [['desktop',1365,1000],['mobile',390,844]]){
    await page.setViewportSize({width,height});
    await page.goto('https://ownlybiz.com/group/live',{waitUntil:'domcontentloaded'});
    await page.locator('.ob-group-interactive-gallery').waitFor();
    await page.evaluate(()=>{
      document.getElementById('ob-group-public-video-empty').style.display='none';
      const grid=document.getElementById('ob-group-public-remote');
      for(let index=0;index<8;index++){
        const tile=document.createElement('div');tile.className='ob-group-remote-tile';tile.dataset.peerId='fixture-'+index;
        const video=document.createElement('video');video.style.background=['#314e64','#644731','#316450','#563164'][index%4];tile.appendChild(video);
        const label=document.createElement('div');label.className='ob-group-remote-label';label.textContent=index===0?'Host':'Participant '+index;tile.appendChild(label);grid.appendChild(tile);
      }
    });
    await page.locator('.ob-group-interactive-gallery').scrollIntoViewIfNeeded();
    const geometry=await page.locator('.ob-group-interactive-gallery').evaluate(gallery=>{
      const outer=gallery.getBoundingClientRect();
      return {outer:{x:outer.x,y:outer.y,right:outer.right,bottom:outer.bottom},tiles:[...gallery.querySelectorAll('.ob-group-remote-tile')].map(tile=>{const r=tile.getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height};})};
    });
    assert.equal(geometry.tiles.length,8);
    for(const tile of geometry.tiles){assert(tile.width>100&&tile.height>50,'Every interactive speaker must have visible dimensions');assert(tile.x>=geometry.outer.x&&tile.right<=geometry.outer.right+1&&tile.y>=geometry.outer.y&&tile.bottom<=geometry.outer.bottom+1,'Every interactive tile must fit its non-clipping gallery');}
    assert.equal(new Set(geometry.tiles.map(tile=>tile.x+':'+tile.y)).size,8,'Speaker tiles must have distinct visible positions');
    await assertShell('interactive-eight-'+name);
  }
  checks.push('Complete native public Interactive gallery places all eight real-shaped media tiles inside the visible gallery without clipping or overlap on desktop and mobile.');
  await page.evaluate(()=>{history.pushState({},'', '/');dispatchEvent(new PopStateEvent('popstate'));});
  await page.waitForFunction(()=>!document.documentElement.classList.contains('ob-group-route'));
  assert.equal(await page.locator('#ob-group-public-page').count(),0);
  assert.equal(await page.locator('#view-1').isVisible(),true);
  assert(await page.evaluate(()=>document.body.scrollHeight>innerHeight));
  checks.push('Native navigation out of a group removes the group shell and restores normal marketing page visibility and scrolling.');
  await page.evaluate(()=>{history.pushState({},'', '/group/valid');dispatchEvent(new PopStateEvent('popstate'));});
  await page.getByRole('heading',{name:'A real full-app group shell',exact:true}).waitFor();
  await page.evaluate(()=>{history.pushState({},'', '/qa-expert');dispatchEvent(new PopStateEvent('popstate'));});
  await page.waitForFunction(()=>!document.documentElement.classList.contains('ob-group-route'));
  assert.equal(await page.locator('#ob-group-public-page').count(),0);
  assert.equal(await page.locator('#view-4').evaluate(el=>getComputedStyle(el).display!=='none'),true);
  checks.push('Native expert-site navigation removes the group-only visibility rule.');
  assert.deepEqual(errors,[]);
  const result={status:'PASS',checks,pageErrors:errors,externalRequests:0,fixtureScope:'Complete index.html and all local assets; only API/provider replies are intercepted.',artifacts};
  fs.writeFileSync(path.join(artifacts,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
}finally{await browser.close();}
