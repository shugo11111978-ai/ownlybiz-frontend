import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Read-only editorial checks against the production source audited on Sep 29.
// No generator, application, network request or provider operation is executed.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataPath = 'data/ownlybiz-blog-posts.json';
const baseline = JSON.parse(execFileSync('git', [
  'show', `4bad506ecb537e1f1e1d16ad660ff49a8fd46bdf:${dataPath}`,
], { cwd: root, encoding: 'utf8' }));
const current = JSON.parse(fs.readFileSync(path.join(root, dataPath), 'utf8'));
const changedSlugs = [
  'expert-business-tool-stack-vs-ownlybiz',
  'pay-by-minute-sessions-guide',
  'packages-fixed-sessions-per-minute-pricing',
  'stripe-apple-pay-google-pay-expert-checkout',
  'turn-social-followers-into-paid-sessions',
  'chat-voice-video-written-session-formats',
  'expert-service-pages-that-convert',
  'repeat-client-system-packages-credit-email',
  'ownlybiz-feature-map-for-experts',
];
const changed = new Set(changedSlugs);
const post = slug => current.find(item => item.slug === slug);
const original = slug => baseline.find(item => item.slug === slug);
const section = (item, heading) => item.sections.find(value => value.heading === heading);
const strings = value => typeof value === 'string' ? [value]
  : value && typeof value === 'object' ? Object.values(value).flatMap(strings) : [];
const articleWords = item => [
  item.title, item.summary, ...(item.takeaways || []),
  ...item.sections.flatMap(value => [
    value.heading, ...(value.body || []), ...(value.bullets || []),
    ...(value.productFigures || []).flatMap(figure => [figure.title, figure.caption]),
    ...(value.visualSummary ? [value.visualSummary.title, ...value.visualSummary.columns,
      ...value.visualSummary.rows.flat(), value.visualSummary.note] : []),
  ]),
  ...(item.faqs || []).flatMap(value => [value.question, value.answer]),
].join(' ').trim().split(/\s+/u).filter(Boolean).length;

assert.equal(current.length, 18);
assert.equal(new Set(current.map(item => item.slug)).size, 18);
assert.deepEqual(current.map(item => item.slug), baseline.map(item => item.slug), 'Preserve every route and its order');
assert.deepEqual(current.filter((item, index) => JSON.stringify(item) !== JSON.stringify(baseline[index]))
  .map(item => item.slug), changedSlugs, 'Only the nine approved article records change');
for (const [index, item] of current.entries()) {
  const before = baseline[index];
  if (!changed.has(item.slug)) {
    assert.deepEqual(item, before, `${item.slug}: preserve excluded and unrelated articles`);
    continue;
  }
  for (const field of ['slug', 'date', 'category', 'tags', 'image', 'imageAlt', 'media', 'references']) {
    assert.deepEqual(item[field], before[field], `${item.slug}: preserve ${field}`);
  }
  assert.deepEqual(item.sections.map(value => value.heading), before.sections.map(value => value.heading));
  assert.deepEqual(item.sections.map(value => value.productFigures), before.sections.map(value => value.productFigures));
  assert.equal(item.dateModified, '2026-09-29');
  assert.equal(item.wordCount, articleWords(item), `${item.slug}: derive current reading metadata`);
  assert.equal(item.readTime, `${Math.max(1, Math.ceil(item.wordCount / 220))} min read`);
}

const feature = post('ownlybiz-feature-map-for-experts');
const pages = section(feature, 'Publish your website and explain your services').body;
assert.match(pages[0], /Home, About, Services, Reviews, Book a Session and Contact/);
assert.equal(pages[1], section(original(feature.slug), 'Publish your website and explain your services').body[1], 'Keep current 8/20 additional-page allowances');
const groups = section(feature, 'Host groups on Scale').body.join(' ');
assert.match(groups, /Workshop and Interactive/);
assert.match(groups, /host controls attendee participation/i);
assert.match(groups, /Paid Scale includes 20,000 group credits per month/);
assert.match(groups, /trial includes 6,000 per month/);
assert.match(groups, /including the host/);
assert.match(groups, /no automatic overage billing/i);
assert.doesNotMatch(JSON.stringify(current), /host-led broadcasts|broadcasts led by the expert|6,000 group participant-minutes per month/);

const retirement = [
  'pay-by-minute-sessions-guide', 'packages-fixed-sessions-per-minute-pricing',
  'stripe-apple-pay-google-pay-expert-checkout', 'chat-voice-video-written-session-formats',
  'expert-service-pages-that-convert', 'repeat-client-system-packages-credit-email',
];
for (const slug of retirement) assert.match(strings(post(slug)).join(' '), /Fixed-price packages are retired/i, `${slug}: state actual package retirement`);
assert.doesNotMatch(JSON.stringify(current), /advertise a package only if|Where a package option is available|confirm that your expert site has the required purchase and redemption options enabled/);
for (const slug of ['packages-fixed-sessions-per-minute-pricing', 'stripe-apple-pay-google-pay-expert-checkout', 'chat-voice-video-written-session-formats']) {
  assert.match(strings(post(slug)).join(' '), /written answers are not included in the ordinary Starter, Pro or Scale plans/i);
}
assert.match(strings(feature).join(' '), /Written answers, Reply Assistant and Automatic AI chat are not included in the ordinary Starter, Pro or Scale plans/);

// Preserve the approved boundary: this change does not revisit fee ambiguity,
// intro-minute guidance, evidence claims or the general service-design lesson.
for (const heading of ['When fixed sessions work', 'When packages work']) {
  const slug = 'packages-fixed-sessions-per-minute-pricing';
  assert.deepEqual(section(post(slug), heading), section(original(slug), heading));
}
for (const slug of ['pay-by-minute-sessions-guide', 'turn-social-followers-into-paid-sessions', 'ownlybiz-feature-map-for-experts']) {
  const introCopy = item => strings(item).filter(value => /free (?:intro|introductory|minutes)|free-minute/i.test(value));
  assert.deepEqual(introCopy(post(slug)), introCopy(original(slug)), `${slug}: intro guidance is outside this change`);
}
const worksheet = post('expert-business-tool-stack-vs-ownlybiz');
for (const value of worksheet.sections.filter(value => value.heading !== 'Record the current Ownlybiz inputs')) {
  assert.deepEqual(value, section(original(worksheet.slug), value.heading), 'Preserve all cost examples and assumptions');
}
console.log('PASS: 18 routes, nine scoped article updates, preserved dates/media/excluded copy, current page/group/package/written-service facts and reading metadata. No writes or network.');
