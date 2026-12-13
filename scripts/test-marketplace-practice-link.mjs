import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const {chromium} = require(process.env.OWNLYBIZ_PLAYWRIGHT_PATH || 'playwright');
const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const index = read('index.html');
function section(start, end) {
  const first = index.indexOf(start);
  const last = index.indexOf(end, first);
  assert(first >= 0 && last > first);
  return index.slice(first, last);
}
const scripts = {
  nav: section('window.obDashboardWorkspaceQuery=function(){', '// ===== EXPERT LIVE SESSION ====='),
  router: section('/* URL routing infrastructure 2026-04-26 */', '</script>'),
  owner: read('assets/marketplace-owner.js'),
  workspace: read('assets/marketplace-workspace.js')
};
const documentHtml = `<!doctype html><style>
  .db-tab-panel {display:none} .db-tab-panel.active {display:block}
</style><div id="view-3" class="active"><nav class="db-nav">
  <button class="db-nav-item" data-ob-panel="overview">Overview</button>
  <button class="db-nav-item" data-ob-panel="marketplace">Marketplace panel</button>
</nav><main class="db-main"><div class="db-topbar-actions"></div><h2 id="db-page-title"></h2>
  <section class="db-tab-panel active" id="db-panel-overview"><h1>Dashboard</h1></section>
  <section class="db-tab-panel" id="db-panel-marketplace"><div id="ob-marketplace-dashboard-root"></div></section>
</main></div>` + Object.keys(scripts).map(key => '<script src="/' + key + '.js"></script>').join('');
const browser = await chromium.launch({
  headless: true,
  ...(process.env.OWNLYBIZ_CHROME_PATH ? {executablePath: process.env.OWNLYBIZ_CHROME_PATH} : {})
});
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const {origin, pathname} = new URL(route.request().url());
    if (origin !== 'http://localhost') return route.abort();
    if (pathname.startsWith('/dash/')) return route.fulfill({contentType:'text/html', body:documentHtml});
    const script = scripts[pathname.slice(1, -3)];
    return script ? route.fulfill({contentType:'text/javascript', body:script}) : route.abort();
  });
  await page.addInitScript(() => {
    const slug = location.pathname.split('/')[2];
    sessionStorage.setItem('ob_u', JSON.stringify({id:'owner', role:'expert', slug}));
    window.adminNavigation = {};
    window.closeDbSidebar = window.syncBottomTabs = () => {};
    window.obResolveExpertEntry = async () => ({state:'dashboard', slug});
    window.routeApplications = 0;
    function mountOwner() {
      if (OB_MARKETPLACE_WORKSPACE.context().owner) return;
      OB_MARKETPLACE_WORKSPACE.mount({settings:{enabled:true, expert_id:'owner'}, experts:[]}, {
        isCurrent:() => true, api:async () => ({scope:'marketplace', memberships:[]})
      });
    }
    if (sessionStorage.getItem('mountBeforeRoute') === '1') {
      document.addEventListener('DOMContentLoaded', mountOwner);
    }
    window._markRouteReady = () => { window.routeApplications++; mountOwner(); };
  });
  const base = 'http://localhost/dash/marketplace/';
  const practice = base + 'overview?workspace=practice';
  async function settled(workspace, panel) {
    await page.waitForFunction(() => window.routeApplications > 0);
    const snapshot = await page.evaluate(() => ({
      workspace: OB_MARKETPLACE_WORKSPACE.context().workspace,
      selected: document.querySelector('#ob-main-workspace-switch [aria-pressed="true"]').textContent,
      active: document.querySelector('.db-tab-panel.active').id,
      heading: document.querySelector('.db-tab-panel.active h1').textContent,
      query: obDashboardWorkspaceQuery()
    }));
    assert.deepEqual(snapshot, {
      workspace, selected:workspace === 'practice' ? 'My Practice' : 'Marketplace',
      active:'db-panel-' + panel, heading:workspace === 'practice' ? 'Dashboard' : 'Today',
      query:'workspace=' + (workspace === 'practice' ? 'practice' : 'business')
    });
  }
  async function traverse(direction) {
    const previous = await page.evaluate(() => routeApplications);
    await page[direction]();
    await page.waitForFunction(count => window.routeApplications > count, previous);
  }
  await page.goto(practice);
  await settled('practice', 'overview');
  assert.equal(page.url(), practice);
  await page.getByRole('button', {name:'Marketplace', exact:true}).click();
  await settled('marketplace', 'marketplace');
  const marketplace = page.url();
  assert.equal(new URL(marketplace).pathname, '/dash/marketplace/marketplace');
  assert.equal(new URL(marketplace).searchParams.get('workspace'), 'marketplace');

  await traverse('goBack');
  await settled('practice', 'overview');
  assert.equal(page.url(), practice);
  await page.reload(); // The saved user preference still says Marketplace.
  await settled('practice', 'overview');
  assert.equal(page.url(), practice);
  await traverse('goForward');
  await settled('marketplace', 'marketplace');
  await page.getByRole('button', {name:'My Practice', exact:true}).click();
  await settled('practice', 'overview');
  assert.equal(page.url(), practice);

  await page.goto(base + 'overview');
  await settled('practice', 'overview');
  await page.getByRole('button', {name:'Marketplace', exact:true}).click();
  await traverse('goBack'); // History entry without an explicit workspace.
  await settled('practice', 'overview');

  await page.getByRole('button', {name:'Marketplace', exact:true}).click();
  await page.getByRole('button', {name:'My Practice', exact:true}).click();
  await page.goto('http://localhost/dash/other-business/marketplace');
  await settled('marketplace', 'marketplace'); // Real panel takes precedence over saved Practice.
  await page.evaluate(() => sessionStorage.setItem('mountBeforeRoute', '1'));
  await page.goto(practice);
  await settled('practice', 'overview');
  assert.equal(page.url(), practice);
  assert.deepEqual(errors, []);
  console.log('PASS direct practice entry, workspace scope, switch both ways, back/forward, reload, slug and panel routing');
} finally {
  await browser.close();
}
