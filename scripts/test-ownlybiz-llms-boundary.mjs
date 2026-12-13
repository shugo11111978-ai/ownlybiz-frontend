import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

// Platform host parity; expert-host isolation is intentionally corrected
// and covered by test-expert-public-contract.mjs. No real network is permitted.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const shared = require('../lib/expert-public.js');
const candidate = fs.readFileSync(path.join(root, 'api/llms.js'), 'utf8');
const changedPosts = [{ title: 'Changed platform guide title', slug: 'changed-platform-guide' }, { title: 'New platform guide', slug: 'new-platform-guide' }];

async function render(source, headers, blogData) {
  const result = { status: 0, headers: {}, body: '' };
  const reads = [];
  const context = {
    module: { exports: {} },
    require(name) {
      if (name === '../lib/expert-public') return { ...shared, createExpertResolver: () => ({ resolve: () => { throw new Error('Platform llms must not resolve experts'); } }) };
      if (name === 'path') return path;
      assert.equal(name, 'fs');
      return { readFileSync(filename, encoding) { reads.push(path.basename(filename)); if (blogData !== undefined) return blogData; return fs.readFileSync(filename, encoding); } };
    },
    process: { cwd: () => root, env: { NODE_ENV: 'test' } },
  };
  vm.runInNewContext(source, context, { filename: 'api/llms.js' });
  await context.module.exports({ headers, url: '/llms.txt', method: 'GET' }, { setHeader(key, value) { result.headers[key] = value; }, status(code) { result.status = code; return this; }, send(body) { result.body = body; } });
  return { result, reads };
}
for (const host of ['ownlybiz.com', 'www.ownlybiz.com', 'OWNLYBIZ.COM:443', 'preview.vercel.app', 'localhost', '127.0.0.1']) {
  for (const posts of [undefined, JSON.stringify(changedPosts), 'not valid json']) {
    const canonical = await render(candidate, { host: 'ownlybiz.com' }, posts);
    const after = await render(candidate, { host }, posts);
    assert.deepEqual(after, canonical, `Platform llms response consistent for ${host}`);
    assert.equal(after.result.status, 200);
    assert.equal(after.result.headers['Content-Type'], 'text/plain; charset=utf-8');
    assert.equal(after.result.headers['Cache-Control'], 'public, s-maxage=300, stale-while-revalidate=3600');
    assert.deepEqual(after.reads, ['ownlybiz-blog-posts.json']);
    assert.match(after.result.body, /Independent experts provide their own services and remain separate businesses/);
    assert.match(after.result.body, /Automatic AI Chat is a separate, controlled client-facing capability/);
    assert.match(after.result.body, /Current public Starter, Pro and Scale plans do not include written answers, Human Reply Assistant or Automatic AI Chat/);
    assert.match(after.result.body, /separately granted account access/);
    assert.doesNotMatch(after.result.body, /Luna|lunapsychics/);
    for (const post of posts === undefined ? JSON.parse(fs.readFileSync(path.join(root, 'data/ownlybiz-blog-posts.json'), 'utf8')) : posts === 'not valid json' ? [] : changedPosts) {
      assert.ok(after.result.body.includes(`- ${post.title}: https://ownlybiz.com/blog/${encodeURIComponent(post.slug)}`), 'Published guide links remain current');
    }
    if (posts === 'not valid json') assert.doesNotMatch(after.result.body.split('## Guides\n')[1], /https:\/\/ownlybiz\.com\/blog\//, 'Malformed guide data produces no invented article links');
  }
}
console.log('PASS llms boundary: current response parity for 6 platform hosts × 3 content states, ordinary-plan and separate-access boundaries, published guide links; expert isolation covered separately; zero network.');
