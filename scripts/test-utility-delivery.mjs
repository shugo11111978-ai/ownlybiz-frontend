import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const baseline = path.resolve(root, '../../../../disabled-plan-visibility-20261211/candidate-r4/production/frontend');
const require = createRequire(import.meta.url);
const source = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const baselineSource = fs.readFileSync(path.join(baseline, 'index.html'), 'utf8');
const gateTag = '<script id="ownlybiz-expert-funnel-high-risk-20260610">';
function gateBlock(document) {
  const start = document.indexOf(gateTag), end = document.indexOf('</script>', start);
  assert(start >= 0 && end > start);
  return document.slice(start, end + '</script>'.length);
}
const originalGate = gateBlock(baselineSource), reviewedGate = gateBlock(source);
function withReviewedStartup(document) {
  assert.equal(document.split(originalGate).length, 2);
  let revised = document.replace(originalGate, reviewedGate);
  for (const name of ['_origLEW18', '_origLEWStaging']) {
    const before = `if(${name}) ${name}.call(this, slug);`;
    assert.equal(revised.split(before).length, 2);
    revised = revised.replace(before, `if(${name}) return ${name}.call(this, slug);`);
  }
  return revised;
}
// The only application deltas are the reviewed startup block and two promise
// forwarding returns. Every generated route must reconstruct this new source.
assert.equal(source, withReviewedStartup(baselineSource));
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'data/ownlybiz-utility-build.json'), 'utf8'));
const digest = value => createHash('sha256').update(value).digest('hex');
const html = fs.readFileSync(path.join(root, 'data/ownlybiz-utility.html'), 'utf8');
assert.equal(digest(source), manifest.sourceSha256);
assert.equal(digest(html), manifest.htmlSha256);
assert(manifest.htmlBytes < manifest.sourceBytes / 3);

function reconstruct(document) {
  return document.replace(/<script\b([^>]*?) src="\/(assets\/ownlybiz-public\/[a-f0-9]{64}\.js)"><\/script>/g,
    (_, attrs, resource) => {
      const code = fs.readFileSync(path.join(root, resource), 'utf8');
      assert.equal(resource, 'assets/ownlybiz-public/' + digest(code) + '.js');
      assert.equal(code, fs.readFileSync(path.join(root, 'public', resource), 'utf8'));
      return `<script${attrs}>${code}</script>`;
    });
}
assert.equal(reconstruct(html), source);

const oldCwd = process.cwd();
const oldFetch = globalThis.fetch;
let externalCalls = 0;
globalThis.fetch = async () => { externalCalls++; throw Error('External request blocked by utility fixture'); };
async function response(directory, url) {
  process.chdir(directory);
  const handler = require(path.join(directory, 'api/seo-shell.js'));
  const result = { headers: {}, status: 0, body: '' };
  const res = {
    setHeader(key, value) { result.headers[key.toLowerCase()] = value; return this; },
    status(value) { result.status = value; return this; },
    send(value) { result.body = value; return this; },
    end(value = '') { result.body = value; return this; },
  };
  await handler({ method: 'GET', url, headers: { host: 'ownlybiz.com' } }, res);
  return result;
}
const routes = [
  '/workspaces', '/admin', '/admin/email-center', '/dash/marketplace',
  '/dash/marketplace/billing', '/session/fixture', '/group/fixture',
  '/checkout?session_id=fixture', '/stripe/return?state=fixture',
];
try {
  for (const route of routes) {
    const before = await response(baseline, route);
    const after = await response(root, route);
    assert.equal(before.status, 200, route);
    assert.equal(after.status, before.status, route);
    assert.deepEqual(after.headers, before.headers, route);
    assert.equal(after.headers['cache-control'], 'no-store', route);
    assert.equal(reconstruct(after.body), withReviewedStartup(before.body), route);
  }
  assert.equal(externalCalls, 0);
} finally {
  process.chdir(oldCwd);
  globalThis.fetch = oldFetch;
}
console.log(JSON.stringify({ status: 'PASS', routes: routes.length, sourceBytes: manifest.sourceBytes,
  htmlBytes: manifest.htmlBytes, scripts: manifest.scripts.length, externalCalls }));
