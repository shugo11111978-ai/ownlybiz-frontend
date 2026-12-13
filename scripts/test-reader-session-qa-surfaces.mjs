import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{chromium}=require(process.env.OWNLYBIZ_PLAYWRIGHT_PATH);
const output=process.env.OWNLYBIZ_SYNTHETIC_RENDER_DIR;
assert(path.isAbsolute(output)&&readdirSync(output).length===0);
const asset=name=>readFileSync(new URL('../assets/'+name,import.meta.url),'utf8');
let browser,phase='launch';
let completed=0,captures=0,probed=0,blocked=0;
try {
browser=await chromium.launch({headless:true,executablePath:process.env.OWNLYBIZ_CHROME_PATH});
const colors={};
  for(const [size,width,height] of [['desktop',1440,1000],['mobile',390,844]])for(const theme of ['light','dark']){
    phase='context';const ctx=await browser.newContext({viewport:{width,height},serviceWorkers:'block',locale:'en-US',timezoneId:'UTC'});
    try{
      const page=await ctx.newPage();page.setDefaultTimeout(5000);
      const errors=[];page.on('pageerror',()=>errors.push(true));
      await ctx.route('**/*',route=>{
        if(route.request().isNavigationRequest()&&route.request().url()==='https://fixture.invalid/mini-suite')return route.fulfill({contentType:'text/html',body:'<!doctype html><html><head><title>Reader workspace</title></head><body class="ob-ui-'+theme+'"><div id="ob-mini-suite-app" class="ob-mini-suite-app"></div></body></html>'});
        blocked++;return route.abort();
      });
      phase='fixture';await page.goto('https://fixture.invalid/mini-suite');
      for(const name of ['marketplace-redesign','reader-workspace','reader-onboarding']){
        await page.addStyleTag({content:asset(name+'.css')});
      }
      for(const name of ['call-experience','reader-onboarding','reader-booking-actions','reader-workspace'])await page.addScriptTag({content:asset(name+'.js')});
      await page.evaluate(()=>{
        const now=Math.floor(Date.now()/1000),host=document.querySelector('#ob-mini-suite-app');
        const session={id:'appointment-live',expert_id:'business',client_name:'Sam',client_id:'client',channel:'chat',started_at:now-90,status:'active',stripe_mode:'test',rate_per_min:1};
        const setup={complete:true,total_steps:4,completed_steps:4,live_service_count:1,steps:{},availability:{can_go_available:true,blockers:[]},payment:{mode:'test',ready:true}};
        const operations={revision:2,allowed:{chat:true,voice:false,video:false},policy:{minimum_rate_cents:50,maximum_rate_cents:2000},features:{chat:{effective:true},voice:{effective:false},video:{effective:false},reader_availability:{effective:true},reader_rates:{effective:true}},document:{online:false,offered:{chat:true,voice:false,video:false},rates_cents:{chat:100},schedule:{mode:'inherited',timezone:'UTC',weekly:Array.from({length:7},()=>[]),exceptions:[]}}};
        const state={data:{owner:{id:'business',name:'Sample business',timezone:'UTC'},expert:{id:'reader',name:'River',display_name:'River'},suite:{},setup},sessions:[session],bookings:[],clients:[],openSession:session,messages:[{id:'m1',sender_id:'client',content:'First message',room_sequence:1,sent_at:now-10}]};
        const events=[];window.fixtureEvents=events;
        const perms={side_chat_enabled:true,files_enabled:false,can_manage:true,revision:0};
        window.fixtureOwnerFiles=value=>{perms.files_enabled=value;window.OB_READER_WORKSPACE.permissionsEvent({type:'session_attachment_settings',session_id:session.id});};
        const bridge={key:'fixture',current:()=>true,connected:()=>true,refresh:()=>render(),openSession:()=>Promise.resolve(),mountMedia(){},api:async (pathname,options={})=>{
          events.push({pathname,method:options.method||'GET',body:options.body||null});
          if(pathname.endsWith('/permissions')){
            if(options.method==='PUT'){
              if(options.body.expected_revision!==perms.revision)throw Error('Settings changed.');
              for(const key of ['files_enabled','side_chat_enabled'])if(key in options.body)perms[key]=options.body[key];
              perms.revision++;
            }
            return {...perms};
          }
          if(pathname==='/reader-operations/me')return operations;
          if(pathname.endsWith('/messages/read'))return {};
          if(pathname.includes('/notes'))return options.method==='POST'?{expert_notes:options.body.notes}:{notes:[]};
          throw new Error('Unrecognized fixture operation.');
        },sendMessage:async ()=>{
          const input=document.querySelector('#ob-mini-session-input');
          state.messages.push({id:'m2',sender_id:'business',content:input.value,room_sequence:2,sent_at:now});input.value='';render();
        },sessionAction:async(id,verb)=>{events.push({verb,id});}};
        function render(){window.OB_READER_WORKSPACE.render(host,state,bridge);}render();window.refreshFixture=render;
        window.setCallFixture=channel=>{session.channel=channel;state.mediaSessionId=channel==='chat'?'':session.id;bridge.mediaStatus=()=>'Call connected';render();};
      });
      phase='interaction';const input=page.locator('#ob-mini-session-input');
      const chatHeading=page.getByRole('heading',{name:'Client chat',exact:true});
      assert(await chatHeading.isVisible());
      const sharing=page.locator('.rws-session-sharing summary');
      const sideChat=page.getByLabel('Text chat during this call');
      const files=page.getByLabel('Share photos and PDFs');
      await sharing.click();assert.equal(await sideChat.isVisible(),false);
      await files.check();
      await page.evaluate(()=>setCallFixture('voice'));
      await input.fill('Saved while chat is off');
      await sideChat.uncheck();await input.waitFor({state:'hidden'});
      assert(await files.isChecked());
      assert.equal(await page.evaluate(()=>OB_READER_WORKSPACE.canSendText('appointment-live')),false);
      assert(await page.getByText('Text chat is off for this call.',{exact:true}).isVisible());
      await sideChat.check();assert.equal(await input.inputValue(),'Saved while chat is off');
      assert.equal(await page.locator('[data-rws-tab=today]').isDisabled(),true);
      assert.equal(await page.getByText('End the current call or leave the group room before switching pages.',{exact:true}).count(),0);
      await files.uncheck();assert(await sideChat.isChecked());
      await page.evaluate(()=>fixtureOwnerFiles(true));assert(await files.isChecked());
      await page.evaluate(()=>{OB_READER_WORKSPACE.permissionsEvent({session_id:'different',side_chat_enabled:false,files_enabled:false,revision:99}); OB_READER_WORKSPACE.permissionsEvent({session_id:'appointment-live',side_chat_enabled:false,files_enabled:false,revision:0});});
      assert(await input.isVisible());await sharing.click();
      await page.evaluate(()=>setCallFixture('chat'));
      if(completed===0){
        await page.evaluate(()=>{
          window.setCallFixture('voice');
          const mount=document.querySelector('#ob-mini-expert-rtc-mount');
          mount.innerHTML='<div id="expert-rtc-area"><div class="ob-call-shell"><div id="expert-rtc-video-box"></div><div class="ob-call-primary"><button id="rtc-mute-btn" data-voice-mute>Mute</button></div></div></div>';
          window.fixtureControls={active:true,sid:'appointment-live',ready:true,role:'expert',channel:'voice',microphoneEnabled:false};
          window.OB_RTC={getCallControlsState:()=>fixtureControls,getRole:()=>'expert',getSid:()=>fixtureControls.sid};
          window.obIsMiniSuiteRoute=()=>true;
          window.OB_MINI_CALL={session:id=>id===fixtureControls.sid?{id}:null};
        });
        await page.addScriptTag({content:asset('voice-session-presentation.js')});
        assert.equal(await page.locator('#rtc-mute-btn').textContent(),'Unmute');
        assert.equal(await page.locator('#rtc-mute-btn').getAttribute('aria-pressed'),'true');
        await page.evaluate(()=>{fixtureControls.microphoneEnabled=true;OB_VOICE_PRESENTATION.render();});
        assert.equal(await page.locator('#rtc-mute-btn').textContent(),'Mute');
        assert.equal(await page.getByRole('button',{name:/Start voice|Retry voice/}).count(),0);
        await page.evaluate(()=>{fixtureControls.channel='video';setCallFixture('video');});
        await page.addScriptTag({content:asset('one-to-one-video.js')});
        const chatTool=page.locator('#expert-rtc-area [data-ob-video-action="chat"]');
        await chatTool.focus();await page.keyboard.press('Enter');
        assert(await input.evaluate(el=>el===document.activeElement));
        await chatTool.click();assert(await input.evaluate(el=>el===document.activeElement));
        await page.addStyleTag({content:asset('one-to-one-video.css')});
        const caption=await page.evaluate(()=>{
          const stage=document.createElement('div'),label=document.createElement('div');
          stage.style.cssText='position:relative;width:350px;font:72px/1 system-ui';
          label.className='ob-call-peer-label';label.textContent='A long reader name '.repeat(8);
          document.body.append(stage);stage.append(label);const style=getComputedStyle(label);
          const result={size:style.fontSize,height:label.offsetHeight,width:label.offsetWidth,overflow:style.textOverflow};
          stage.remove();return result;
        });
        assert.equal(caption.size,'12px');assert(caption.height<32&&caption.width<234);assert.equal(caption.overflow,'ellipsis');
        await page.evaluate(()=>{setCallFixture('chat');fixtureControls.active=false;window.OB_VIDEO_ROOM.sync();document.querySelector('#expert-rtc-area').remove();});
      }

      await input.waitFor({state:'visible'});
      if(size==='mobile'){
        const box=await page.locator('#ob-mini-session-messages').boundingBox();
        assert(box.height>=height*.4, 'Chat transcript occupies at least 40% of the phone with notes closed');
        const composer=await input.boundingBox();assert(composer.y+composer.height<=height);
      }
      await input.fill('Unsent message');await input.focus();await page.evaluate(()=>window.refreshFixture());
      assert(await input.evaluate(el=>el===document.activeElement&&el.value==='Unsent message'));probed++;
      await input.press('Shift+Enter');assert.equal(await input.inputValue(),'Unsent message\n');
      await input.press('Enter');await page.getByText('Unsent message',{exact:true}).waitFor();assert.equal(await page.getByText('Unsent message',{exact:true}).count(),1);probed++;
      await page.locator('summary').filter({hasText:'Client history and private notes'}).click();
      const note=page.getByLabel('Private session notes');await note.fill('Fixture note');await page.getByRole('button',{name:'Save notes'}).click();await page.getByText('Notes saved.',{exact:true}).waitFor();
      assert(await page.evaluate(()=>fixtureEvents.some(e=>e.method==='POST'&&e.body?.notes==='Fixture note'&&e.body?.previous_notes==='')));probed++;
      await page.getByRole('button',{name:'End session',exact:true}).click();
      await page.getByRole('button',{name:'Keep working'}).click();
      assert(await page.evaluate(()=>!fixtureEvents.some(e=>e.verb==='end')));probed++;
      assert(await page.evaluate(()=>fixtureEvents.some(e=>e.pathname?.endsWith('/messages/read')&&e.body?.through_sequence>0)));probed++;
      colors[theme]=await page.locator('#ob-mini-suite-app').evaluate(el=>getComputedStyle(el).backgroundColor);
      assert(await page.locator('main').evaluate(el=>el.scrollWidth<=el.clientWidth+2));probed++;
      await page.screenshot({path:path.join(output,size+'-'+theme+'-session.png')});captures++;
      await page.getByRole('button',{name:'End session',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'End session',exact:true}).click();
      assert(await page.evaluate(()=>fixtureEvents.filter(e=>e.verb==='end').length===1));probed++;
      assert.equal(errors.length,0);completed++;
    }finally{await ctx.close();}
  }
  assert.notEqual(colors.light,colors.dark);assert.equal(completed,4);assert.equal(probed,28);assert.equal(captures,4);
  process.stdout.write(JSON.stringify({status:'PASS',completed,captures,probed,externalRequestsAllowed:0,blocked}));
}catch{process.stdout.write(JSON.stringify({status:'STOP',phase,completed,captures,probed}));process.exitCode=1;}finally{await browser?.close();}
