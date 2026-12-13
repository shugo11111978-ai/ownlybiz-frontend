// Full app fixture. Playwright intercepts every URL before the first navigation.
// Only the expert profile, signed-in client and network replies are synthetic.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium, webkit } = require(process.env.OWNLYBIZ_PLAYWRIGHT_PATH || 'playwright');
const root = fileURLToPath(new URL('../', import.meta.url));
const source = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const expert = {id:'expert', user_id:'expert', name:'Sample Expert', slug:'sample', rate_chat:0.5, payments_enabled:true};
const date = new Date(Date.now()+3*86400000).toISOString().slice(0,10);
const slot = {time:'13:30',scheduled_at:Date.parse(date+'T20:30:00Z')/1000};
const captures = process.env.OWNLYBIZ_LAYOUT_EVIDENCE;

async function intercept(route) {
  const {pathname} = new URL(route.request().url());
  if (pathname.startsWith('/api/')) {
    const reply = {success:true};
    if (pathname === '/api/security/config') reply.security = {turnstile_actions:[]};
    if (pathname.startsWith('/api/experts/')) reply.expert = expert;
    if (pathname.startsWith('/api/bookings/slots/')) Object.assign(reply,{timezone:'America/Dawson',slots:[slot.time],slot_details:[slot]});
    if (pathname === '/api/payments/config') Object.assign(reply,{publishable_key:'pk_test_fixture',mode:'test'});
    if (pathname === '/api/payments/methods/status') Object.assign(reply,{has_saved_payment_method:true,mode:'test'});
    return route.fulfill({json:reply,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
  }
  if (pathname.startsWith('/assets/')) {
    const file = path.join(root,pathname);
    if (file.startsWith(path.join(root,'assets/')) && fs.existsSync(file) && fs.statSync(file).isFile()) return route.fulfill({path:file});
  }
  if (route.request().isNavigationRequest()) return route.fulfill({contentType:'text/html',body:source});
  return route.fulfill({body:''});
}

async function run(engine,mobile,width,height) {
  const browser = await engine.launch(engine===chromium && process.env.OWNLYBIZ_CHROME_PATH ? {executablePath:process.env.OWNLYBIZ_CHROME_PATH} : {});
  try {
    const context = await browser.newContext({serviceWorkers:'block',viewport:{width,height},isMobile:mobile,hasTouch:mobile,timezoneId:'Asia/Jerusalem'});
    await context.route('**/*',intercept);
    const page = await context.newPage(), errors=[];
    page.setDefaultTimeout(6000);
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto('https://ownlybiz.com/');
    const capture = async name => {
      if (!captures) return;
      fs.mkdirSync(captures,{recursive:true});
      await page.screenshot({path:path.join(captures,width+'-'+name+'.png'),animations:'disabled'});
    };
    async function fits(...selectors) {
      for (const selector of selectors) {
        const locator=page.locator(selector);
        await locator.waitFor({state:'visible'});
        const box = await locator.evaluate(el => {
          const rect=el.getBoundingClientRect();
          return {left:rect.left,right:rect.right,overflow:el.scrollWidth-el.clientWidth,screen:innerWidth};
        });
        assert(box.left>=-1 && box.right<=width+1 && box.overflow<=1 && box.screen===width, selector+' exceeds '+width+'px '+JSON.stringify(box));
      }
    }
    await page.evaluate(expert=>{
      window._currentExpert=expert;
      const client={role:'client',id:'fixture',name:'Sample Client'};
      window.OB_CLIENT_CONTEXT.install('test.'+btoa(JSON.stringify(client))+'.test',client);
      window.Stripe=()=>({elements:()=>({create:()=>({
        mount(selector){document.querySelector(selector).textContent='Sample card input';},
        on(name,callback){if(name==='ready')callback();}
      })})});
      window.openBookLaterModal();
    },expert);
    const input=page.getByLabel('Select a date',{exact:true});
    const prompt=page.locator('#bfl-date + span');
    await fits('#bfl-date','#bfl-date + span','#bfl-next-1');
    assert.equal(await prompt.textContent(),'Choose a date');
    await capture('calendar');
    await input.fill(date);
    await page.locator('.bfl-slot-btn').click();
    assert.equal(await prompt.isVisible(),false);
    assert.equal(await page.locator('#bfl-next-1').isEnabled(),true);
    await input.fill('');
    await input.blur();
    assert.equal(await prompt.isVisible(),true);
    assert.equal(await page.locator('.bfl-slot-btn').count(),0);
    assert.equal(await page.locator('#bfl-next-1').isEnabled(),false);
    await input.fill(date);
    await page.locator('.bfl-slot-btn').click();
    await page.evaluate(()=>bflGoStep(4));
    await fits('#bfl-step-4','#bfl-pay-sum-time','#bfl-pay-sum-local','#bfl-saved-card-choice','#bfl-saved-card-choice button','#bfl-checkout-terms');
    assert.match(await page.locator('#bfl-pay-sum-time').innerText(),/1:30 PM .*America\/Dawson/);
    assert.match(await page.locator('#bfl-checkout-terms').innerText(),/at the scheduled time/);
    assert.equal(await page.locator('#bfl-card-section').isVisible(),false);
    await capture('summary');
    await page.locator('#bfl-saved-card-choice button').click();
    assert.equal(await page.locator('#bfl-saved-card-choice').isVisible(),false);
    await page.getByText('Sample card input').waitFor();
    assert.equal(await page.locator('#bfl-card-section').isVisible(),true);
    await page.evaluate(()=>{
      window.closeBookLaterModal();
      switchView(5);
      phoneGo('PRESESS');
      window.selectedChannel={id:'video'};
      obSessionCheckoutTerms(false);
    });
    await fits('#screen-PRESESS','#presess-begin-btn');
    assert.match(await page.locator('#presess-start-terms').innerText(),/Start my session now/);
    await capture('before');
    await page.evaluate(()=>{
      window._obClientSessionSnapshot={id:'fixture',channel:'chat'};
      window._obActiveSessId='fixture';
      phoneGo('A4');
    });
    await fits('#screen-A4.ob-conversation-screen','#screen-A4 .session-header','#paid-chat-input','#screen-A4 .chat-send');
    assert(parseFloat(await page.locator('#paid-chat-input').evaluate(el=>getComputedStyle(el).fontSize))>=16);
    await capture('chat');
    for (const screen of ['B3','A4']) {
      await page.evaluate(screen=>{
        window._obClientSessionSnapshot.channel='voice';
        phoneGo(screen);
        const node = document.getElementById('screen-'+screen);
        node.dataset.sessionChannel='voice';
        node.querySelector('[data-voice-control-label]').textContent='Unmute';
        if(screen==='A4'){
          node.classList.add('ob-session-voice-mode');
          document.querySelector('#a4-chat-ui').style.display='none';
          document.querySelector('#a4-voice-ui').style.display='flex';
        }
      },screen);
      const selector = '#screen-'+screen+' .ob-voice-session';
      await fits(selector,selector+' [data-voice-mute]',selector+' .ob-voice-end');
      const voice=await page.locator(selector).boundingBox();
      if(mobile) assert(Math.abs(voice.y+voice.height-height)<=2,'Voice panel should reach the viewport edge '+JSON.stringify({width,height,voice}));
      await capture('voice-'+screen);
    }
    assert.deepEqual(errors,[]);
    console.log('PASS',engine.name(),width,height);
  } finally {await browser.close();}
}
for(const [width,height] of [[430,820],[320,568],[390,844],[844,390]]) await run(webkit,true,width,height);
await run(chromium,false,1280,880);

