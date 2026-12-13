// Use only an unpacked site and synthetic API/provider replies. No live account or charge.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
const {chromium,webkit}=createRequire(import.meta.url)(process.env.OWNLYBIZ_PLAYWRIGHT_PATH||'playwright');
const root=path.resolve(process.env.OWNLYBIZ_FRONTEND_ROOT||fileURLToPath(new URL('../',import.meta.url)));
const source=fs.readFileSync(path.join(root,'index.html'),'utf8');
const user={id:'fixture',role:'client',client_expert_id:'sample',client_expert_slug:'sample',name:'Sample Client',email:'client@example.test'};
const token='fixture.'+Buffer.from(JSON.stringify({...user,exp:4102444800})).toString('base64url')+'.test';
const seller={id:'sample',name:'Sample Expert',slug:'sample'};
const disclosure={token:'fixture',seller_name:seller.name,early_service:true,protected_countries:['GB'],
  acknowledgement_text:'I ask the expert to start the session at the scheduled time, even if it falls within a 14-day cancellation period. If I cancel after it starts, I may need to pay for work already done. Any such right to cancel ends when the session is complete.'};
const payment={checkout_ui:'embedded',checkout_session_id:'cs_test_ticket',client_secret:'fixture',publishable_key:'pk_test_fixture',stripe_mode:'test',
  payment_scope:{version:'ownly-stripe-payment-scope-v1',expert_id:seller.id,connected_account_id:'acct_fixture',mode:'test',charge_type:'destination'}};

async function purchase(engine,width,height) {
  const browser=await engine.launch(engine===chromium&&process.env.OWNLYBIZ_CHROME_PATH?{executablePath:process.env.OWNLYBIZ_CHROME_PATH}:{});
  const context=await browser.newContext({viewport:{width,height},isMobile:width<600,hasTouch:width<600,serviceWorkers:'block'});
  const page=await context.newPage(), errors=[], purchases=[], logins=[];
  page.setDefaultTimeout(6000);
  page.on('pageerror',error=>errors.push(error.message));
  const room={id:'fixture',title:'Sample workshop',status:'scheduled',format:'workshop',expert_id:seller.id,expert:seller,
    ticket_price:5,currency:'usd',registration_mode:'open',scheduled_start_at:Math.floor(Date.now()/1000)+86400,timezone:'UTC',
    duration_minutes:60,capacity_limit:10,available_seats:10};
  const registration={id:'ticket',room_id:room.id,status:'pending_payment',payment_status:'unpaid'};
  await context.route('**/*',async route=>{
    const request=route.request(), pathname=new URL(request.url()).pathname;
    if(pathname.startsWith('/assets/')){
      const file=path.join(root,pathname);
      if(file.startsWith(path.join(root,'assets/'))&&fs.existsSync(file))return route.fulfill({path:file});
    }
    if(request.isNavigationRequest())return route.fulfill({contentType:'text/html',body:source});
    const reply={success:true};
    if(pathname==='/api/security/config')reply.security={turnstile_actions:[]};
    if(pathname==='/api/auth/login'&&request.method()==='POST'){
      logins.push(request.postDataJSON());
      Object.assign(reply,{token,user});
    }
    if(pathname==='/api/auth/me')reply.user=user;
    if(pathname==='/api/group-sessions/public/rooms/fixture')reply.room=room;
    if(pathname==='/api/group-sessions/rooms/fixture/register'&&request.method()==='POST'){
      const order=request.postDataJSON();
      purchases.push(order);
      if(order.checkout_preview)reply.checkout_disclosure=disclosure;
      else Object.assign(reply,payment,{registration});
    }
    if(pathname==='/api/group-sessions/registrations/ticket/confirm-checkout'&&request.method()==='POST'){
      purchases.push(request.postDataJSON());
      reply.registration=room.viewer_registration={...registration,status:'confirmed',payment_status:'paid'};
    }
    return route.fulfill({json:reply,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
  });
  try {
    await page.goto('https://ownlybiz.com/group/fixture');
    await page.evaluate(()=>{
      window.OWNLYBIZ_IS_STAGING=true;
      window.fixtureCharges=0;
      window.Stripe=()=>({initCheckoutElementsSdk:()=>({
        loadActions:async()=>({type:'success',actions:{
          getSession:()=>({id:'cs_test_ticket',livemode:false,total:{total:{amount:'$5.00'}},email:'client@example.test'}),
          confirm:async()=>{window.fixtureCharges++;}
        }}),
        on(){},
        createPaymentElement(){
          const events={};
          return {on(event,cb){events[event]=cb;},mount(el){el.textContent='Synthetic card';events.ready();},destroy(){}};
        }
      })});
    });
    await page.getByRole('button',{name:'Sign In',exact:true}).click();
    await page.locator('#clm-login-email').fill(user.email);
    await page.locator('#clm-login-pass').fill('fixture-only-password');
    await page.locator('#clm-login-fields button').first().click();
    const buy=page.getByRole('button',{name:'Buy Ticket'});
    await buy.waitFor();
    assert.equal(logins.length,1);
    assert.equal(logins[0].expert_id,seller.id);
    assert.equal(logins[0].expert_slug,seller.slug);
    const terms=page.locator('#ob-group-ticket-terms');
    assert.match(await terms.innerText(),/at the scheduled time/);
    await buy.click();
    await terms.getByText('Confirm the checkout terms to continue.').waitFor();
    assert.equal(purchases.length,0);
    await terms.getByRole('checkbox').check();
    await buy.click();
    const pay=page.getByRole('button',{name:'Pay $5.00'});
    await pay.waitFor();
    assert.equal(purchases.length,2);
    assert.equal(purchases[0].checkout_preview,true);
    assert.equal(purchases[1].checkout_acknowledgement.accepted,true);
    assert.equal(purchases[1].checkout_acknowledgement.token,disclosure.token);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await pay.click();
    await page.getByText('Payment confirmed. Your ticket is ready.').waitFor();
    await page.locator('[data-commerce=done]').click();
    await page.getByText(/Your seat is confirmed.*host will open/).waitFor();
    assert.equal(await page.evaluate(()=>window.fixtureCharges),1);
    assert.equal(purchases.length,3);
    assert.equal(purchases[2].checkout_session_id,payment.checkout_session_id);
    assert.equal(await page.locator('#ob-group-join-room-btn').count(),0);
    room.status='live';
    await page.evaluate(()=>obGroupRefreshPublicRoom('fixture'));
    await page.locator('#ob-group-join-room-btn').waitFor();
    assert.deepEqual(errors,[]);
    console.log('PASS',engine.name(),width,'guest sign-in, required consent, embedded test ticket, server confirmation, host opens room');
  } catch(error) {
    console.error('Visible page', (await page.locator('body').innerText()).slice(-580),errors);
    throw error;
  } finally {await browser.close();}
}
await purchase(chromium,1280,850);
await purchase(webkit,390,844);
