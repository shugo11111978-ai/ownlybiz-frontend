import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';

// Extract only rendering snippets. No application boot, credentials, server,
// remote resources, or executable injection fixtures are used by this test.
const html = fs.readFileSync(process.env.OWNLYBIZ_TEST_HTML || new URL('../index.html', import.meta.url), 'utf8');
const { chromium } = createRequire(import.meta.url)(process.env.OWNLYBIZ_PLAYWRIGHT_PATH || 'playwright');
const fixtures = ['Jane Doe', "Sean O'Brien", 'Ann "The Coach" Lee', 'Ann" data-note="example', 'Ann note=plain text', '<b>Example & text</b>', 'שלום עולם'];
const failures = [];
function section(start, end, source = html) {
  const a = source.indexOf(start), b = source.indexOf(end, a + start.length);
  assert(a >= 0 && b > a, `source section ${start}`);
  return source.slice(a, b);
}
function run(code, context = {}) { vm.runInNewContext(code, context, { timeout: 1000 }); return context; }
const safeSource = section('function _clientSafe(v) {', '\nfunction _clientTitle');
const safe = run(safeSource + '\nthis.safe = _clientSafe;').safe;
const browser = await chromium.launch({ headless: true, ...(process.env.OWNLYBIZ_CHROME_PATH ? { executablePath: process.env.OWNLYBIZ_CHROME_PATH } : {}) });
try {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  await context.route('**/*', route => route.abort());
  const page = await context.newPage();
  async function dom(markup, inspect, args) {
    // DOMParser gives inert parsing: source event handlers never run, on either side.
    return page.evaluate(({ markup, inspect, args }) => {
      const doc = new DOMParser().parseFromString(markup, 'text/html');
      return (0, eval)('(' + inspect + ')')(doc, args);
    }, { markup, inspect: inspect.toString(), args });
  }
  async function check(name, fn) {
    try { await fn(); console.log('PASS ' + name); }
    catch (error) { failures.push(name + ': ' + error.message); console.log('FAIL ' + name + ': ' + error.message); }
  }
  await check('H2 waitlist fields, fixed role CSS, and delete action', async () => {
    const code = section('  window.obWlLoad=function(page){', '  window.obDelEntry=function(id){');
    const helper = html.includes('function waitlistEsc(value)') ? section('  function waitlistEsc(value){', '\n\n') : '';
    for (const value of fixtures) {
      const nodes = { 'ob-wl-content': {}, 'ob-wl-role': { value: '' } };
      const row = { name: value, email: value + '@example.test', role: value, category: value, id: 'row-1' };
      const env = { document: { getElementById: id => nodes[id] }, sessionStorage: { getItem: () => 'fixture' }, _wlPage: 1, fetch: async () => ({ json: async () => ({ entries: [row] }) }) };
      env.window = env;
      run(helper + code + '\nobWlLoad(1);', env);
      await new Promise(resolve => setImmediate(resolve));
      const result = await dom(nodes['ob-wl-content'].innerHTML, doc => {
        const cells = [...doc.querySelectorAll('tbody td')];
        const badge = cells[2].querySelector('span'), button = cells[5].querySelector('button');
        return { text: cells.slice(0, 4).map(n => n.textContent), tags: cells.slice(0, 4).map(n => [...n.querySelectorAll('*')].map(x => x.tagName)), badge: [...badge.attributes].map(a => [a.name, a.value]), handler: button.getAttribute('onclick'), id: button.getAttribute('data-entry-id') };
      });
      assert.deepEqual(result.text, [value, row.email, value, value]);
      assert.deepEqual(result.tags, [[], [], ['SPAN'], []]);
      assert.deepEqual(result.badge, [['class', 'ob-role-badge'], ['data-role', value]]);
      const calls = [];
      run('(function(){' + result.handler + '}).call(button)', { button: { getAttribute: name => name === 'data-entry-id' ? result.id : null }, obDelEntry: id => calls.push(id) });
      assert.deepEqual(calls, ['row-1']);
    }
    assert(html.includes('.ob-role-badge[data-role="expert"]{'));
    assert(html.includes('.ob-role-badge[data-role="visitor"]{'));
  });
  await check('H5 payment row displays literal client and channel text', async () => {
    const code = section('txList.innerHTML=sessions.map(function(s){', "          }).join('');") + "          }).join('');";
    const escCode = html.split('\n').find(line => line.includes('const esc = s'));
    for (const value of fixtures) {
      const env = { sessions: [{ client_name: value, channel: value, duration_secs: 120 }], txList: {}, dtFmt: () => 'Nov 27', _fmtSessionDurationLabel: () => '2 min', obExpertRecordedSessionPayment: () => ({ amount: '$5.00' }) };
      run(escCode + '\n' + code, env);
      const result = await dom(env.txList.innerHTML, doc => ({ text: doc.body.textContent, tags: [...doc.body.querySelectorAll('*')].map(n => n.tagName) }));
      assert(result.text.includes(value)); assert(result.text.includes('Nov 27 · 2 min · ' + value));
      assert(result.tags.every(tag => tag === 'DIV'));
    }
  });
  await check('M3 client sessions preserve literal names and file button id', async () => {
    const owner = section('function loadClientSessions() {', '\nfunction loadClientReadings()');
    const code = section('list.innerHTML = sessions.map(function(s) {', "      }).join('');", owner) + "      }).join('');";
    for (const value of fixtures) {
      const env = { sessions: [{ expert_name: value, channel: value, id: 'session-1', duration_secs: 120, total_charged: 5 }], list: {}, _clientSafe: safe };
      run(code, env);
      const result = await dom(env.list.innerHTML, doc => ({ text: doc.body.textContent, extra: doc.querySelector('b'), id: doc.querySelector('button').getAttribute('data-ob-session-files') }));
      assert(result.text.includes(value)); assert.equal(result.extra, null); assert.equal(result.id, 'session-1');
    }
  });
  await check('H4 all four detail buttons and AI credit button round-trip data', async () => {
    const viewTemplates = [...html.matchAll(/<button class="admin-action-btn" type="button" (?:onclick="obAdminOpenExpertDashboard|data-ob-expert-action="dashboard")[\s\S]*?<\/button>/g)].map(m => m[0]);
    const grantTemplates = [...html.matchAll(/<button class="admin-action-btn" type="button" (?:onclick="obAdminGrantAiCredits|data-ob-expert-action="grant-credits")[\s\S]*?<\/button>/g)].map(m => m[0]);
    assert.equal(viewTemplates.length, 4); assert.equal(grantTemplates.length, 1);
    const start = "  document.addEventListener('click', function(ev){\n    var action =";
    assert(html.includes(start), 'canonical delegated expert action exists');
    const listener = section(start, '  document.addEventListener', html.slice(html.indexOf(start))) ;
    let click;
    const calls = [];
    run(listener, { document: { addEventListener: (_, fn) => { click = fn; } }, window: { obAdminOpenExpertDashboard: (...args) => calls.push(['dashboard', ...args]), obAdminGrantAiCredits: (...args) => calls.push(['grant-credits', ...args]) } });
    for (const value of fixtures) for (const template of [...viewTemplates, ...grantTemplates]) {
      const rendered = run("this.markup = '" + template + "';", { id: 'expert-1', expertId: 'expert-1', slug: 'dr-lee', name: value, email: 'lee@example.test', attr: safe, esc: safe }).markup;
      const attrs = await dom(rendered, doc => Object.fromEntries([...doc.querySelector('button').attributes].map(a => [a.name, a.value])));
      assert.equal(attrs['data-name'], value); assert(!('onclick' in attrs));
      const action = attrs['data-ob-expert-action'];
      assert.deepEqual(Object.keys(attrs), ['class', 'type', 'data-ob-expert-action', 'data-id', ...(action === 'dashboard' ? ['data-slug'] : []), 'data-name']);
      const prior = calls.length;
      click({ target: { closest: () => ({ getAttribute: name => attrs[name] }) }, preventDefault() {}, stopImmediatePropagation() {} });
      assert.equal(calls.length, prior + 1);
      assert.deepEqual(calls.at(-1), [action, 'expert-1', ...(action === 'dashboard' ? ['dr-lee'] : []), value]);
    }
  });
  await check('L7 retained legacy recent sessions and chat text stay literal', async () => {
    const code = section('function _renderRecentSessions(sessions){', '// --- P2-E:');
    for (const value of fixtures) {
      const container = {};
      run(code + '\n_renderRecentSessions(sessions);', { sessions: [{ client_name: value, channel: value }], document: { querySelector: () => container }, _clientSafe: safe, obExpertRecordedSessionPayment: () => ({ amount: '$1.00' }) });
      const result = await dom(container.innerHTML, doc => ({ text: doc.body.textContent, extra: doc.querySelector('b') }));
      assert(result.text.includes(value)); assert.equal(result.extra, null);
      const assignment = html.match(/row.innerHTML='<div class="msg-bubble">'\+[^;]+;/)[0];
      const env = run(assignment, { row: {}, m: { content: value }, esc: safe });
      assert.deepEqual(await dom(env.row.innerHTML, doc => ({ text: doc.body.textContent, children: doc.querySelector('.msg-bubble').childElementCount })), { text: value, children: 0 });
    }
  });
  await check('L12 group links are literal data and HTTPS navigation is preserved', async () => {
    assert(html.includes('function groupNavigationUrl(value, expert)'), 'group URL scheme guard exists');
    const helper = section('  function groupNavigationUrl(value, expert){', '  function maybeRedirectToGroupUrl(room){');
    const location = { href: 'https://ownlybiz.com/coach', origin: 'https://ownlybiz.com', hostname: 'ownlybiz.com', search: '?ticket=ok', replace(href) { this.replaced = href; } };
    const env = run(helper + section('  function maybeRedirectToGroupUrl(room){', '  function copyText('), { URL, location, shouldSkipGroupCanonicalRedirect: () => false });
    const expert = { slug: 'coach', primary_domain: { custom_domain: 'coach.example', custom_domain_verified: true } };
    assert.equal(env.groupNavigationUrl('https://foreign.example/group/a', expert), '');
    assert.equal(env.groupNavigationUrl('https://coach.example/group/a', { primary_domain: { custom_domain: 'coach.example', custom_domain_verified: false } }), '');
    for (const url of ['https://coach.ownlybiz.com/group/a', 'https://ownlybiz.com/group/a', 'https://coach.example/group/a?note=%22quoted%22', '/group/a']) {
      const expected = new URL(url, location.href).href;
      assert.equal(env.groupNavigationUrl(url, expert), expected);
    }
    for (const url of ['', 'http://coach.example/group/a', 'ftp://coach.example/group/a']) assert.equal(env.groupNavigationUrl(url), '');
    assert.equal(env.maybeRedirectToGroupUrl({ expert, group_url: 'https://coach.example/group/a' }), true);
    assert.equal(location.replaced, 'https://coach.example/group/a?ticket=ok');
    const template = html.match(/<button class="ob-group-btn" type="button" data-ob-group-href="[\s\S]*?<\/button>/)[0];
    const href = 'https://coach.example/group/a?label="The Coach"&view=details';
    const rendered = run("this.markup = '" + template + "';", { href, attr: safe }).markup;
    assert.deepEqual(await dom(rendered, doc => [...doc.querySelector('button').attributes].map(a => [a.name, a.value])), [['class', 'ob-group-btn'], ['type', 'button'], ['data-ob-group-href', href]]);
    const host = {};
    run(section('    section.onclick = function(event){', '    var footer = target.querySelector'), {section: host, expert, groupNavigationUrl: env.groupNavigationUrl, location});
    host.onclick({ target: { closest: () => ({ getAttribute: () => href }) }, preventDefault() {} });
    assert.equal(location.href, new URL(href).href);
  });
  await check('all inline scripts parse and no DOM-serialization esc remains', async () => {
    for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
      if (/\bsrc\s*=/.test(match[1]) || /type=["']application\//.test(match[1])) continue;
      new vm.Script(match[2]);
    }
    const definitions = [...html.matchAll(/function esc\([^)]*\)\{[\s\S]*?\n?\s*\}/g)].map(m => m[0]);
    assert(definitions.length > 20);
    assert(!definitions.some(code => code.includes('textContent') && code.includes('innerHTML')));
  });
} finally { await browser.close(); }
assert.deepEqual(failures, [], 'all focused local boundaries pass');
