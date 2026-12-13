import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// Expert-controlled text (names, email footers) must not leave the HTML attribute
// or preview document it is placed in. Each check runs the shipped source.
const html = fs.readFileSync(process.env.OWNLYBIZ_TEST_HTML || new URL('../index.html', import.meta.url), 'utf8');

function between(source, start, end) {
  const left = source.indexOf(start);
  assert(left >= 0, `section starts at ${start}`);
  const right = source.indexOf(end, left + start.length);
  assert(right > left, `section ends at ${end}`);
  return source.slice(left, right);
}
function scriptById(id) {
  const open = html.indexOf(`<script id="${id}">`);
  assert(open >= 0, `${id} is installed`);
  const start = open + `<script id="${id}">`.length;
  return html.slice(start, html.indexOf('</script>', start));
}
function scriptWithGuard(guard) {
  const at = html.indexOf(`if(window.${guard}) return;`);
  assert(at >= 0, `${guard} block is installed`);
  const start = html.indexOf('>', html.lastIndexOf('<script', at)) + 1;
  return html.slice(start, html.indexOf('</script>', at));
}
// A detached element whose innerHTML follows the HTML serialization of a text
// node (& U+00A0 < > only), so DOM-based helpers behave as they do in browsers.
const textSerializingDocument = {
  createElement() {
    let text = '';
    return {
      set textContent(value) { text = String(value); },
      get innerHTML() { return text.replace(/&/g, '&amp;').replace(/ /g, '&nbsp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); },
    };
  },
};
function localEsc(source, start, end, label) {
  const definition = between(source, start, end);
  const esc = vm.runInNewContext(`(function(){ ${definition}\n return esc; })()`, { String, document: textSerializingDocument }, { filename: label });
  assert.equal(typeof esc, 'function', `${label} defines esc`);
  return esc;
}
const decode = (value) => String(value).replace(/&(amp|lt|gt|quot|#39);/g, (all, name) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[name]);
function startTags(markup, name) {
  return [...markup.matchAll(new RegExp(`<${name}\\b[^>]*>`, 'g'))].map((match) => match[0]);
}
// Splits one generated start tag into attributes. Anything that is not a bare
// attribute or a double-quoted value (for example a stray quote) fails the check.
function attributes(tag) {
  const found = [];
  const rest = tag.replace(/^<[a-z]+/i, '').replace(/>$/, '').replace(/\s+([a-z][a-z0-9-]*)(?:="([^"]*)")?/gi, (all, name, value) => {
    found.push([name.toLowerCase(), value === undefined ? '' : decode(value)]);
    return '';
  });
  assert.equal(rest.trim(), '', `no stray attribute tokens in ${tag}`);
  return found;
}

const hostile = `Ann" data-note="quoted' x='<b>&`;
const hostileEscaped = 'Ann&quot; data-note=&quot;quoted&#39; x=&#39;&lt;b&gt;&amp;';
const experts = [
  { id: '7f1c2a90-0000-4000-8000-000000000001', slug: 'jane-doe', name: 'Jane Doe', email: 'jane@example.test', is_active: 1, session_count: 3, total_revenue: 40 },
  { id: '7f1c2a90-0000-4000-8000-000000000002', slug: 'sean-obrien', name: "Sean O'Brien", email: 'sean@example.test', is_active: 1 },
  { id: '7f1c2a90-0000-4000-8000-000000000003', slug: 'ann-quote', name: 'Ann "The Coach" Lee', email: 'ann@example.test', is_active: 0 },
  { id: '7f1c2a90-0000-4000-8000-000000000004', slug: 'ann-x', name: 'Ann" data-note="quoted', email: 'x@example.test', is_active: 0 },
  { id: '7f1c2a90-0000-4000-8000-000000000005', slug: 'ann-y', name: 'Ann note=plain x', email: 'y@example.test', is_active: 0 },
];
const flush = () => new Promise((resolve) => setImmediate(resolve));

// 1. Every block whose esc() feeds expert names or ids into quoted attributes uses a quote-safe escape.
const critical = scriptWithGuard('_obStagingCriticalFlowPatch20260422');
const stabilizer = scriptWithGuard('_obStagingFlowStabilizerV2');
const expertList = scriptWithGuard('_obClientWalletGoogleApprovalInstalled');
const escapes = {
  critical: localEsc(critical, '  function esc(s){', '\n', 'critical-flow-esc.js'),
  stabilizer: localEsc(stabilizer, '  function esc(s){', '\n', 'flow-stabilizer-esc.js'),
  expertList: localEsc(expertList, '  function esc(value){', '  function saveClientAuth(d,attempt){', 'admin-expert-list-esc.js'),
};
for (const [label, esc] of Object.entries(escapes)) {
  assert.equal(esc(hostile), hostileEscaped, `${label} esc encodes quotes, apostrophes and markup`);
  assert.equal(esc(null), '', `${label} esc renders null as empty`);
  assert.equal(esc(undefined), '', `${label} esc renders undefined as empty`);
  assert.equal(esc(0), '0', `${label} esc keeps falsy numbers`);
  assert.equal(esc('Jane Doe'), 'Jane Doe', `${label} esc leaves ordinary names unchanged`);
}

// 2. Legacy fallback Experts table (critical-flow block): the View handler keeps its exact call.
{
  const panels = {};
  const viewed = [];
  const context = {
    String, JSON, Number, parseInt, parseFloat, isFinite,
    esc: escapes.critical,
    int(value, fallback) { const n = parseInt(value, 10); return isFinite(n) ? n : (fallback || 0); },
    money(value) { return '$' + Number(value || 0).toFixed(2); },
    api() { return Promise.resolve({ experts }); },
    setAdminPanelContent(panel, markup) { panels[panel] = markup; },
  };
  vm.runInNewContext(between(critical, '  function renderAdminExpertsFallback(){', '\n  var _origAdminNavCritical') + '\nrenderAdminExpertsFallback();', context, { filename: 'admin-experts-fallback.js' });
  await flush();
  const buttons = startTags(panels.experts || '', 'button');
  assert.equal(buttons.length, experts.length, 'the fallback renders one View button per expert');
  buttons.forEach((tag, index) => {
    const expert = experts[index];
    const attrs = attributes(tag);
    assert.deepEqual(attrs.map(([name]) => name), ['class', 'onclick'], `fallback View button for ${expert.slug} has only its own attributes`);
    const handler = attrs[1][1];
    assert.equal(handler, `adminViewExpertDashboard(${JSON.stringify(expert.id)},${JSON.stringify(expert.slug)},${JSON.stringify(expert.name)})`, `fallback View handler for ${expert.slug} is intact`);
    vm.runInNewContext(handler, { adminViewExpertDashboard: (...args) => viewed.push(args) }, { filename: `fallback-view-${index}.js` });
  });
  assert.deepEqual(viewed, experts.map((expert) => [expert.id, expert.slug, expert.name]), 'fallback View buttons open the exact expert, including quoted names');
}

// 3. Flow-stabilizer Experts table: data attributes round-trip and no extra attributes appear.
{
  const panels = {};
  const context = {
    String, JSON, Number, parseInt, parseFloat, isFinite,
    esc: escapes.stabilizer,
    int(value, fallback) { const n = parseInt(value, 10); return isFinite(n) ? n : (fallback || 0); },
    money(value) { return '$' + Number(value || 0).toFixed(2); },
    api() { return Promise.resolve({ experts }); },
    setAdminPanelContent(panel, markup) { panels[panel] = markup; },
  };
  context.window = context;
  context.adminApproveExpert = () => {};
  context.OwnlyAPI = { adminToggleExpert() {} };
  vm.runInNewContext(between(stabilizer, '  function renderAdminExperts(){', '\n  window.adminNav = function(el, panel){') + '\nrenderAdminExperts();', context, { filename: 'admin-experts-stabilizer.js' });
  await flush();
  const markup = panels.experts || '';
  const views = startTags(markup, 'button').filter((tag) => tag.includes('ob-admin-view-expert'));
  assert.equal(views.length, experts.length, 'the stabilizer renders one View button per expert');
  views.forEach((tag, index) => {
    const expert = experts[index];
    assert.deepEqual(attributes(tag), [['class', 'admin-action-btn ob-admin-view-expert'], ['data-id', expert.id], ['data-slug', expert.slug], ['data-name', expert.name]], `stabilizer View button for ${expert.slug} round-trips`);
  });
  startTags(markup, 'button').forEach((tag) => {
    assert.deepEqual(attributes(tag).map(([name]) => name).filter((name) => /^on/.test(name) && name !== 'onclick'), [], `no injected handler on ${tag}`);
  });
}

// 4. Expert Email Center preview: the srcdoc document is sandboxed like the Admin preview.
{
  const emailCenter = scriptById('ownlybiz-expert-email-center-parity-js');
  const footer = '<p>Body</p><div>You opted in. <b title="Example">Plain preview</b></div>';
  const context = { String, state: { preview: { html: footer } } };
  vm.runInNewContext([
    between(emailCenter, '  function esc(v){', '\n'),
    between(emailCenter, '  function htmlAttr(v){', '\n'),
    between(emailCenter, 'function previewBox(){', 'function sendReviewHtml(){'),
    'this.rendered = previewBox();',
  ].join('\n'), context, { filename: 'expert-email-preview.js' });
  const frames = startTags(context.rendered, 'iframe');
  assert.equal(frames.length, 1, 'the expert preview renders one frame');
  assert.deepEqual(attributes(frames[0]), [['title', 'Expert email preview'], ['sandbox', ''], ['srcdoc', footer]], 'the expert preview frame is fully sandboxed and keeps the exact preview document');

  const adminEmailCenter = scriptById('ownlybiz-admin-email-center-js');
  assert.match(adminEmailCenter, /<iframe title="Admin email preview" sandbox srcdoc="'\+htmlAttr\(html\)\+'">/, 'the Admin preview frame stays sandboxed');
  const srcdocBuilders = [...html.matchAll(/<iframe\b[^>]*\ssrcdoc="'\s*\+/g)].map((match) => match[0]);
  assert.equal(srcdocBuilders.length, 2, 'the two email preview frames are the only string-built srcdoc frames');
  srcdocBuilders.forEach((tag) => assert.match(tag, /\ssandbox\s+srcdoc=/, `string-built srcdoc frame is sandboxed: ${tag}`));
}

console.log('Frontend attribute escaping and preview sandbox regression: ok');
