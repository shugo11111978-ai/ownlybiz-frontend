import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {htmlTokens} from '../lib/build-expert-shell.mjs';

const read = name => fs.readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const html = read('index.html');
function section(start, end) {
  const from = html.indexOf(start), to = html.indexOf(end, from + start.length);
  assert(from >= 0 && to > from);
  return html.slice(from, to);
}
const styles = htmlTokens(html).map(token => {
  if (token.type === 'raw' && /^<style\b/i.test(token.value)) return token.value;
  const sheet = token.type === 'tag' && /^<link\b/i.test(token.value) && token.value.match(/href="\/(assets\/[^"?]+\.css)/);
  return sheet ? '<style>' + read(sheet[1]) + '</style>' : '';
}).join('\n');
const shell = section('<div class="view-panel" id="view-6"', '<div class="view-panel" id="view-7"')
  .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/\s(?:src|srcset)="[^"]*"/g, '');
const nav = section('// ===== ADMIN NAV =====', '// ===== ADMIN REVENUE CHART =====');
const action = section('function adminRoleLabel(', '// ===== ADMIN NAV =====');
const mobile = section('<script id="ownlybiz-admin-mobile-responsive-20260812-js">', '</script>').split('>').slice(1).join('>');
const font = fs.readFileSync(new URL('../assets/fonts/dm-sans-variable.ttf', import.meta.url));
const {chromium} = createRequire(import.meta.url)(process.env.OWNLYBIZ_PLAYWRIGHT_PATH || 'playwright');
const output = process.env.OWNLYBIZ_SYNTHETIC_RENDER_DIR, origin = 'https://marketplace.synthetic.invalid';
assert(output && path.isAbsolute(output) && !fs.readdirSync(output).length);
let browser, phase = 'launch', mobileProbe = null, probed = 0, completed = 0, captures = 0, errors = 0;
function check(ok) { assert(ok); probed++; }
try {
  browser = await chromium.launch({headless:true, executablePath:process.env.OWNLYBIZ_CHROME_PATH});
  for (const [size,width,height] of [['desktop',1440,1000], ['mobile',390,844]]) for (const theme of ['light','dark']) {
    phase = 'context';
    const context = await browser.newContext({viewport:{width,height}, colorScheme:theme});
    try {
      await context.routeWebSocket('**/*', socket=>socket.close());
      await context.route('**/*', route => {
        const request = route.request();
        if (request.method() === 'GET' && request.isNavigationRequest() && request.url() === origin + '/admin') {
          return route.fulfill({contentType:'text/html',body:'<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'+styles+'</head><body class="ownly-ready ob-ui-'+theme+'">'+shell+'</body></html>'});
        }
        if (request.url() === origin+'/assets/fonts/dm-sans-variable.ttf') return route.fulfill({contentType:'font/ttf',body:font});
        return route.abort();
      });
      const page = await context.newPage();
      page.setDefaultTimeout(5500);
      page.on('pageerror', ()=>errors++);
      phase = 'fixture';
      await page.goto(origin+'/admin');
      await page.evaluate(()=>document.querySelector('#view-6').classList.add('active'));
      await page.addScriptTag({content:nav + '\n' + action});
      await page.addScriptTag({content:mobile});
      await page.addScriptTag({content:read('assets/marketplace-admin.js')});
      await page.evaluate(()=>{
        const view = document.querySelector('#view-6');
        const strip = document.createElement('div');
        strip.hidden = true;
        strip.innerHTML='<button class="admin-tab" data-panel="support"></button><button class="admin-tab" data-panel="revenue"></button>';
        view.append(strip);
        window.counts = {commit:0, dispose:0, after:0};
        const native = window.OB_MARKETPLACE_ADMIN;
        window.OB_MARKETPLACE_ADMIN = {
          ...native,
          confirmNavigation(onCommit) {onCommit(()=>counts.commit++);return native.confirmNavigation(onCommit);},
          dispose(){counts.dispose++; native.dispose();}
        };
        window.allowSecond=true;
        window.OB_MARKETPLACE_PREPARATION={confirmNavigation(onCommit){if(!allowSecond)return false;onCommit(()=>counts.commit++);return true;}};
        adminNavigation.changeUrl = panel => history.replaceState({},'', '/admin/'+panel);
        adminNavigation.after = () => counts.after++;
        window.forward = panel => adminTabSwitch(strip.querySelector('[data-panel="'+panel+'"]'),panel);
        window.state = ()=>({
          sidebar:view.querySelector('.admin-nav-item[aria-current=page]')?.dataset.adminPanel,
          tab:strip.querySelector('.admin-tab[aria-current=page]')?.dataset.panel,
          active:view.querySelector('.admin-tab-panel.active')?.id,
          path:location.pathname,counts:{...counts}
        });
        window.forward('support');
      });
      phase='interaction';
      const before=await page.evaluate(()=>state());
      check(before.sidebar==='support' && before.tab==='support' && before.active==='admin-panel-support' && before.path==='/admin/support');
      const menu=page.getByRole('button',{name:'Open Admin navigation',exact:true});
      const revenue=page.locator('#view-6 .admin-nav-item[data-admin-panel=revenue]');
      if(size==='mobile') {
        phase='mobile-menu';
        mobileProbe=await page.evaluate(()=>{
          const el=document.getElementById('ob-admin-mobile-menu');
          if(!el)return 'MISSING';
          if(!el.getClientRects().length||getComputedStyle(el).visibility==='hidden')return 'HIDDEN';
          const rect=el.getBoundingClientRect(), hit=document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2);
          if(!hit)return 'OUTSIDE_VIEWPORT';
          if(el.contains(hit))return 'HIT_MENU';
          if(hit.closest('dialog,.modal-overlay,[role=dialog]'))return 'HIT_DIALOG';
          if(hit.closest('#view-6 .admin-sidebar'))return 'HIT_SIDEBAR';
          if(hit.closest('#view-6 .admin-topbar'))return 'HIT_TOPBAR';
          return 'HIT_OTHER';
        });
        await menu.click();
        phase='mobile-drawer';
        await page.waitForFunction(()=>document.querySelector('#ob-admin-mobile-menu')?.getAttribute('aria-expanded')==='true');
        await revenue.waitFor({state:'visible'});
      }
      phase='interaction';
      check(await revenue.isVisible() && (await revenue.evaluate(el=>el.tagName))==='BUTTON');
      await page.evaluate(()=>{window.allowSecond=false;});
      await revenue.focus();
      await revenue.press('Enter');
      check(JSON.stringify(await page.evaluate(()=>state()))===JSON.stringify(before) && (size!=='mobile'||await menu.getAttribute('aria-expanded')==='true'));
      await page.evaluate(()=>{window.allowSecond=true;});
      await revenue.press('Enter');
      const after=await page.evaluate(()=>state());
      check(after.path==='/admin/revenue' && after.active==='admin-panel-revenue' && after.sidebar==='revenue' && after.tab==='revenue' && after.counts.commit===before.counts.commit+2 && after.counts.dispose===before.counts.dispose+1 && after.counts.after===before.counts.after+1 && (size!=='mobile'||await menu.getAttribute('aria-expanded')==='false'));
      const names=await page.evaluate(()=>{
        const host=document.getElementById('admin-experts-content'),label='Moon & River "Studio"';
        const el=document.createElement('button');
        host.append(el);
        el.outerHTML='<button type="button" '+obAdminActionData('view','fixture','studio',label)+'>View</button>';
        let result;
        window.adminViewExpertDashboard=(id,slug,name)=>{result=[id,slug,name];};
        host.querySelector('[data-admin-person-action="view"][data-id="fixture"]').click();
        return {result,role:adminRoleLabel({role:'client',active_reader_memberships:2})};
      });
      check(names.result?.join('|')==='fixture|studio|Moon & River "Studio"' && names.role==='client · Reader workspaces (2)');
      await page.evaluate(async()=>{
        const view=document.getElementById('view-6'),item=view.querySelector('.admin-nav-item[data-admin-panel=experts]');
        adminNav(item,'experts');
        const business={expert_id:'studio',name:'Moonlight Studio',slug:'moonlight-studio',marketplace_enabled:true,website_published:true,website_live:false,readers:{active:2,invited:1},payment_mode:'test',effective_features:{chat:true},open_financial_holds:{available:true,count:0}};
        await OB_MARKETPLACE_ADMIN.mountList({container:document.getElementById('admin-experts-content'),isCurrent:()=>true,openBusiness(){},request:async()=>({businesses:[business],next_cursor:null})});
        await document.fonts.ready;
      });
      const listing=page.locator('#admin-experts-content .mp-admin');
      check(await listing.isVisible() && (await listing.innerText()).includes('Marketplace · not live') && await listing.locator('[data-business=studio]').count()===1);
      check(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1 && document.querySelectorAll('#view-6 .admin-nav-item.active').length===1) && errors===0);
      if(size==='desktop') await page.locator('#view-6 .admin-nav-item.active').focus();
      await page.screenshot({path:path.join(output,size+'-'+theme+'-admin.png'),animations:'disabled'});
      captures++;completed++;
    } finally {await context.close();}
  }
  assert.equal(probed,28);
  console.log(JSON.stringify({status:'PASS',captures,probed,completed,externalRequestsAllowed:0}));
} catch {
  console.log(JSON.stringify({status:'STOP',phase,probed,completed,mobileProbe}));
  process.exitCode=1;
} finally {if(browser)await browser.close();}
