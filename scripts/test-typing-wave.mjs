// Render the shipping chat indicator and styles locally without an account or a session.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const {chromium,webkit}=createRequire(import.meta.url)(process.env.OWNLYBIZ_PLAYWRIGHT_PATH||'playwright');
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const css=Array.from(html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi),m=>m[1])
  .filter(s=>s.includes('ob-client-typing')||s.includes('ob-typing-dots')).join('\n');
const script=html.slice(html.indexOf('function decorateTyping('),html.indexOf('window.obTapTypingSockets = function'));
for(const engine of [chromium,webkit]){
  const browser=await engine.launch(engine===chromium && process.env.OWNLYBIZ_CHROME_PATH?{executablePath:process.env.OWNLYBIZ_CHROME_PATH}:{});
  try{
    const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,reducedMotion:'no-preference'});
    await page.route('**/*',r=>r.abort());
    await page.setContent('<meta name="viewport" content="width=device-width"><div id="paid-chat-messages"></div>');
    await page.addStyleTag({content:css});
    await page.addScriptTag({content:script});
    await page.evaluate(()=>window.obRenderTypingEvent({ai_typing:true,is_typing:true},'client'));
    const indicator=page.locator('#ob-client-typing');
    const dots=indicator.locator('.ob-typing-dots i');
    assert.equal(await indicator.innerText(),'Expert is typing');
    assert.equal(await dots.count(),3);
    const samples=await dots.evaluateAll(async nodes=>{
      const animations=nodes.map(node=>node.getAnimations()[0]);
      await Promise.all(animations.map(a=>a.ready));
      window.obRenderTypingEvent({is_typing:true,ai_typing:true},'client');
      if(!nodes.every((n,i)=>n.isConnected && n.getAnimations()[0]===animations[i]))throw Error('typing restarted');
      animations.forEach(a=>a.pause());
      return [270,410,550].map(ms=>{
        animations.forEach(a=>a.currentTime=ms);
        const top=nodes.map(n=>n.getBoundingClientRect().top);
        return top.indexOf(Math.min(...top));
      });
    });
    assert.deepEqual(samples,[0,1,2]);
    await page.emulateMedia({reducedMotion:'reduce'});
    assert.ok(await dots.evaluateAll(nodes=>nodes.every(n=>getComputedStyle(n).animationName==='none')));
    assert.equal(await indicator.innerText(),'Expert is typing');
    await page.evaluate(()=>window.obRenderTypingEvent({is_typing:false},'client'));
    assert.equal(await indicator.textContent(),'');
    console.log(engine.name(),'wave position, label, repeat, reduced motion and stop passed');
  }finally{await browser.close();}
}
