import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// The approved editorial pass must not change account, payment, session,
// expert-tenant, legal or deferred-claim behavior in the shared application.
const root = fileURLToPath(new URL('..', import.meta.url));
const baseline = '4bad506ecb537e1f1e1d16ad660ff49a8fd46bdf';
const old = file => execFileSync('git', ['show', `${baseline}:${file}`], { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
const current = file => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
let expected = old('index.html');
const replaceOnce = (before, after) => {
  assert.equal(expected.split(before).length, 2, `Unique approved source: ${before.slice(0, 65)}`);
  expected = expected.replace(before, after);
};
const changes = [
  ['.pages-grid{display:grid;grid-template-columns:repeat(5,1fr)', '.pages-grid{display:grid;grid-template-columns:repeat(3,1fr)'],
  ['Five complete pages.<br>Your brand. Your domain.', 'Your expert website.<br>Your brand. Room to grow.'],
  ['Every expert gets a professional, client-facing website with five full pages — no developer needed. Share your link and start earning.', 'Every plan includes Home, About, Services, Reviews, Book a Session and Contact — no developer needed. Pro supports up to 8 additional content pages and Scale up to 20.'],
  ['        <div class="page-card"><div class="page-card-icon">📅</div>', '        <div class="page-card"><div class="page-card-icon">⭐</div><div class="page-card-name">Reviews</div><div class="page-card-desc">Client feedback about your practice</div></div>\n        <div class="page-card"><div class="page-card-icon">📅</div>'],
  ['          <div class="billing-icon">✍️</div>\n          <h3>Written / Async</h3>\n          <p>Client submits a question, you write a detailed response. Flat fee, no scheduling required. Perfect for research and analysis.</p>', '          <div class="billing-icon">👥</div>\n          <h3>Group Sessions on Scale</h3>\n          <p>Host workshops and Interactive sessions with controlled attendee participation. Group capacity and credit allowances apply.</p>'],
  ['Create your account, complete approval and payment setup, then publish when you’re ready.', 'Create your account, complete the required account and website checks, then publish when you’re ready. Connect payments before going online or accepting paid sessions.'],
  ['✓ No credit card needed', '✓ Card required to start your trial'],
  ['Offer per-minute chat, voice and video, eligible prepaid credit, and configured written answers. Availability follows your plan and account setup.', 'Offer per-minute chat, voice and video, with eligible prepaid credit for clients. Written answers and client-facing AI are not included in current public plans.'],
  ['>Integrations Hub</h3>', '>Add to Calendar</h3>'],
  ['Sync Google Calendar and manage the core session workflow from Ownlybiz. Additional automation channels remain gated until they are fully wired.', 'Use booking links to add an event to Google Calendar. These links do not automatically synchronize changes between calendars.'],
  ['Explore Ownlybiz features for expert websites, Stripe-powered payments, live sessions, written services, bookings, analytics, and Email Center workflows.', 'Explore Ownlybiz features for expert websites, Stripe-powered payments, live sessions, bookings, prepaid client credit, and eligible email and website creation tools.'],
  ['Practical Ownlybiz guides for independent experts on paid sessions, client trust, custom domains, and Email Center workflows.', 'Useful Ownlybiz guides for independent experts building branded websites, paid chat, voice and video sessions, bookings, prepaid client credit, and eligible email workflows.'],
];
for (const [before, after] of changes) replaceOnce(before, after);
for (const id of ['ob-legacy-home-offer', 'ob-legacy-pricing-offer']) {
  const pattern = new RegExp(`  <template id="${id}">[\\s\\S]*?<\\/template>`);
  assert.equal([...expected.matchAll(new RegExp(pattern.source, 'g'))].length, 1);
  expected = expected.replace(pattern, `  <template id="${id}">\n    <div class="ob-offer-unavailable" role="status"><h2>Current plans are unavailable</h2><p>Confirm current subscription prices and payment fees before signing up. Existing accounts retain their agreed terms.</p></div>\n  </template>`);
}
assert.ok(current('index.html') === expected, 'Every other shared HTML, style and script byte is preserved');
const stripPresentation = source => {
  for (const [start, end] of [['  function planFeatures(', '\n  function '], ['  function comparison(', '\n  function ']]) {
    const at = source.indexOf(start); assert(at >= 0);
    const until = source.indexOf(end, at + start.length); assert(until > at);
    source = source.slice(0, at) + `/* approved ${start.trim()} */\n` + source.slice(until);
  }
  return source;
};
assert.ok(stripPresentation(current('assets/subscription-offer.js')) === stripPresentation(old('assets/subscription-offer.js')),
  'Offer changes are limited to feature-list and comparison presentation');
console.log('PASS: exact approved HTML edits only; all other scripts, legal copy, deferred claims, payment/session/account behavior preserved. Offer presentation is isolated.');
