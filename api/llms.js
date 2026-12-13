const fs = require('fs');
const path = require('path');
const { createExpertResolver, hostFromReq, isPlatformHost, publicOrigin, publishedPublicPages, allowIndexing } = require('../lib/expert-public');
const resolver = createExpertResolver();
const {readPublicSubscriptionOffer} = require('../lib/public-subscription-offer');
const presentation = require('../assets/subscription-offer');
const commercialContent = require('../assets/commercial-content');

const BLOG_POSTS_PATH = path.join(process.cwd(), 'data', 'ownlybiz-blog-posts.json');
function readBlogPosts() {
  try {
    // Keep literal filesystem dependencies visible to the function packager.
    const contents = fs.readFileSync(BLOG_POSTS_PATH, 'utf8');
    const parsed = JSON.parse(contents);
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

function planSummary(plan, offer) {
  const features = presentation.planFeatures(plan, offer);
  const priceFor = interval => presentation.money(presentation.amount(plan, interval));
  const price = presentation.noSubscription(plan)
    ? 'No monthly subscription. ' + presentation.launchFeeText(plan) + ' ' + presentation.launchLimitsText(plan)
    : priceFor('monthly') + '/month or ' + priceFor('annual') + '/year.';
  return '- ' + plan.name + ': ' + price + (features.length ? ' ' + features.join('; ') + '.' : '');
}

function commercialDetails(offer) {
  if (presentation.unavailable(offer)) {
    return ['Signup is currently unavailable. Check the pricing page for updates or contact Ownlybiz.'];
  }
  const plans = presentation.valid(offer) ? presentation.publicPlans(offer) : [];
  // A catalog may be structurally valid while display labels are missing or malformed.
  const publicLabel = value => typeof value === 'string' && value.trim() && !/[<>@\r\n]|https?:\/\//i.test(value);
  const labelsReady = plans.every(plan => publicLabel(plan.name) && Array.isArray(plan.features) && plan.features.every(publicLabel));
  if (!plans.length || !labelsReady) {
    return ['Current plans could not be confirmed. Check the pricing page before quoting prices, trial terms, payment fees or eligible business locations.'];
  }

  const lines = ['Prices are in USD. Each provider sets the rates clients pay for their services.'];
  for (const plan of plans) lines.push(planSummary(plan, offer));
  if (plans.some(plan => !presentation.noSubscription(plan))) {
    lines.push(
      '', 'Subscription plans',
      presentation.trialDescription(offer),
      'Annual billing covers twelve paid months. Checkout shows the first charge date and recurring amount. Existing agreements can have different terms.',
      presentation.paymentNote(offer),
      presentation.internationalPaymentNote(offer),
    );
  }
  lines.push(presentation.businessCountryScope(offer));
  if (offer.signup_requires_approval === true) lines.push('Account approval is required before offering services.');
  return lines;
}

module.exports = async function handler(req, res) {
  const host = hostFromReq(req);
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=3600');
  if (!isPlatformHost(host)) {
    const result = await resolver.resolve({ ...req, url: '/llms.txt', method: 'GET' }, host);
    if (result.state !== 'found') {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      if (result.state === 'unavailable') res.setHeader('Retry-After', '60');
      return res.status(result.state === 'unavailable' ? 503 : 404).send(result.state === 'unavailable' ? 'Website information is temporarily unavailable.\n' : 'Website not found.\n');
    }
    if (!allowIndexing(result.expert, host)) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      return res.status(200).send('This website does not permit indexing.\n');
    }
    const line = value => String(value || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
    const expert = result.expert;
    const origin = publicOrigin(expert, host);
    const lines = [`# ${line(expert.name || expert.display_name || 'Independent expert')}`, '', line(expert.title), '', line(expert.meta_description || expert.hero_tagline || expert.bio || expert.about_text), '', '## Published website pages', ...publishedPublicPages(expert).map(page => `- ${line(page.label)}: ${origin}${page.canonicalPath}`), ''];
    return res.status(200).send(lines.join('\n'));
  }
  res.setHeader('Cache-Control', 'no-store');
  const offer = await readPublicSubscriptionOffer();
  const posts = commercialContent.resolvePosts(readBlogPosts(), offer);
  const teamDirectory = posts.some(post => post.slug === 'expert-marketplace-private-beta');
  const platformLines = [
    '# Ownlybiz', '',
    'Ownlybiz is software for people and businesses that offer services online under their own brand. Independent professionals can build a website, share a booking link and offer paid chat, voice or video sessions. Clients can check a provider’s rates and availability, request a time or join a live session when available. Options depend on the plan, account eligibility and provider settings.', '',
    '## Common questions',
    '- How do I get started? Compare plans on the pricing page, create an account, verify your email and accept the provider terms. Set up your site, services, rates and hours. Complete account checks and Stripe Connect verification for paid services, then publish and share your link.',
    '- Can I use my own domain? An Ownlybiz site address is included. Eligible plans can connect an existing domain after DNS and SSL verification. Registration and renewal cost extra.',
    '- What can I sell? Options include booked appointments, live per-minute consultations, fixed-session packages, prepaid credit and written answers. Compare the plans on the pricing page for feature availability. Clients spend prepaid credit with the provider they bought it from.',
    '- Can I run workshops? Plans with group sessions support workshops. Each connected person, including the host, uses one group credit per minute. Free and discounted groups use credits too. Room capacity and available credits are separate limits.',
    ...(teamDirectory ? ['- Can clients choose someone on my team? Ownlybiz Marketplace is a private beta for approved businesses. It gives a team its own directory of invited providers. Contact Ownlybiz to request access.'] : []),
    '- How do clients book? Open the provider’s page, review the service, rate and time zone, then follow the booking and payment steps. When a request needs approval, wait for confirmation. Clients can track bookings in their account.',
    '- Who handles payments? Providers connect Stripe for client payments. Stripe manages their connected balance and bank payouts. Software subscription charges are separate from client payments.',
    '- Where can I get help? Ask the provider about their service, appointment changes or a refund request. For account, billing or platform issues, use the Ownlybiz contact page. Support replies by email and you can request a person.', '',
    '## Explore Ownlybiz',
    '- [Ownlybiz homepage](https://ownlybiz.com/)',
    '- [How it works](https://ownlybiz.com/how) explains how to set up a website and start offering sessions.',
    '- [Features](https://ownlybiz.com/features) covers websites, bookings, Stripe Connect, live sessions, reviews and the business dashboard.',
    '- [Pricing and plan comparison](https://ownlybiz.com/pricing) lists current prices, fees and eligibility.',
    '- [Examples of services](https://ownlybiz.com/experts) shows how different providers use Ownlybiz.',
    '- [Consultation pricing calculator](https://ownlybiz.com/tools/consultation-pricing-calculator) estimates a client charge using your own rate and session length.',
    '- [Pay-per-minute consulting](https://ownlybiz.com/solutions/pay-per-minute-consulting) explains how providers can offer short paid consultations.',
    '- [Guides](https://ownlybiz.com/blog) and the [guide JSON index](https://ownlybiz.com/blog/index.json) collect published articles.', '',
    '## Demos and walkthroughs',
    'Each video has a readable English transcript. Rates, promotions, charges and credit costs in the examples illustrate a fictional practice. Check current pricing and the provider’s checkout for actual amounts.',
    '- [Demo library](https://ownlybiz.com/demos) brings together the product films and walkthroughs.',
    '- [Send one link](https://ownlybiz.com/demos/meet-ownlybiz) shows a client choosing a live chat or a seat in a group workshop.',
    '- [Booking page setup](https://ownlybiz.com/how/booking-page-demo) follows a provider setting hours and a client requesting a time.',
    '- [Live sessions and payments](https://ownlybiz.com/how/live-session-demo) follows both sides of a paid session through the final receipt.',
    '- [From a booking link to a receipt](https://ownlybiz.com/demos/overview) gives a short overview of the client experience.',
    '- [Personal Assistant](https://ownlybiz.com/demos/personal-assistant) shows how to check a booking and create a promotion.',
    '- [Email Center](https://ownlybiz.com/demos/email-center) shows how to draft, preview and send a campaign.',
    '- [Custom domain setup](https://ownlybiz.com/demos/custom-domain) shows how to connect a domain to a booking site.',
    '- [Website Editor](https://ownlybiz.com/demos/website-editor) shows how to edit a homepage and publish an additional page.', '',
    '## Support and policies',
    '- [Contact Ownlybiz](https://ownlybiz.com/contact) for platform support and account questions.',
    '- [Terms of service](https://ownlybiz.com/legal/terms)',
    '- [Privacy policy](https://ownlybiz.com/legal/privacy)',
    '- [Independent Professional Terms](https://ownlybiz.com/legal/independent-professional-terms) cover provider responsibilities, subscriptions and payment terms.',
    '- [Platform Policy](https://ownlybiz.com/legal/platform-policy) covers prohibited services, restrictions on regulated work, and marketing consent.', '',
    '## Identity and service boundaries',
    'Ownlybiz provides the platform. Independent experts provide their own services and remain separate businesses. An expert listing or hosted website does not make that expert the Ownlybiz organization.',
    'Ownlybiz does not guarantee clients, expert earnings, professional outcomes, search rankings or AI citations.', '',
    '## Plan and AI feature boundaries',
    ...commercialDetails(offer), '',
    '## Using the tools',
    'Individual calls have duration and access rules even on plans without a monthly minute limit. Additional website pages, uploads, group credits and AI usage have separate allowances.',
    'On eligible plans, website and email AI tools prepare drafts for review. Email campaigns use the provider’s connected email service, its limits and fees, and require recipient consent.',
    'Human Reply Assistant is optional on eligible accounts. It uses AI credits to suggest replies in active text chats. The provider decides whether to use a suggestion and sends the reply. AI Settings shows the credit cost.',
    'Use the pricing page to compare plans, checkout to confirm the offer and charge date, and the provider’s own page for service terms. For a specific account, booking or balance, use the signed-in account or contact support. Keep passwords, verification codes and card details out of chat.', '',
    '## Guides',
    ...posts.map((post) => `- ${post.title}: https://ownlybiz.com/blog/${encodeURIComponent(post.slug)}`), '',
    'Guides are educational product and operational information, not regulated professional advice. Consult the current pricing, eligibility and policy pages for the applicable terms.', '',
  ];
  res.status(200).send(platformLines.join('\n'));
};
