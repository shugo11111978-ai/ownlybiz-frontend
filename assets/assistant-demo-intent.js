/* Match questions about the experiences shown in the published demo library. */
(function (root) {
  'use strict';

  const normalize = value => String(value || '').toLowerCase().replace(/[’‘]/g, "'").replace(/[-–—]/g, ' ').replace(/\s+/g, ' ').trim();
  const booking = /\b(?:book(?:ing)?s?|appointments?|scheduling|schedule a time|weekly hours|availability|public (?:page|link)|booking calendar)\b/;
  const session = /\b(?:sessions?|chat(?:s|ting)?|calls?|checkout|receipts?|payments?|paid|pay(?:s|ing)?|prepaid|go live|going live)\b/;
  const outsideLibrary = /\b(?:recordings?|session replays?|call replays?|replay settings|marketplace|refunds?|payouts?|logo|theme|background|colors?|colours?|font|profile photo|image|banner|invoices?|subscriptions?|refund policy|chargebacks?|email templates?|billing settings|support ticket|password|security|two factor|2fa|authentication|domain (?:registration|transfer|renewal|purchase)|(?:buy(?:ing)?|purchas(?:e|ing)|register(?:ing)?|transfer(?:ring)?|renew(?:ing)?) (?:a |an |my |the |new |custom )*domain|mailboxes|mx records?|spf records?|dkim|dmarc)\b/;
  const media = /\b(?:demos?|demonstrations?|walk\s?throughs?|films?|tutorials?|clips?|videos?(?!\s+(?:calls?|rooms?|sessions?|rates?|settings?|meetings?|chats?|quality|camera|frames?)\b))\b/;
  const viewRequest = /\b(?:watch|play|replay|view|see|show|open|pull up|bring up|find|give me|send me|looking for|is there|are there|how about|what about|do (?:you|we) have|have you got|available|where|which|want|need)\b/;
  const visualQuestion = /\b(?:how|what|can|could|show|see|wonder|curious|want)\b.*\b(?:looks?|feels?|in action|in practice|experience is like|experience (?:for|as)|from (?:the |a )?(?:client|customer|expert)(?:'s)? (?:side|perspective))\b|\bwhat (?:(?:do|does|will|would|can) )?(?:a |an |my |our |the )?(?:clients?|customers?|experts?) (?:will |would |can )?see\b|\bwhat(?:'s| is| are| would) .+\blike\b/;
  const genericReference = /\b(?:it|this|that|ownlybiz|the platform|the product|the app|client experience|customer experience|what (?:do |does |will |would )?(?:a |the |my |our )?(?:clients?|customers?|experts?) see)\b/;

  const howTos = Object.freeze({
    domain: /\b(?:custom domains?|own domains?|domain (?:setup|configuration|verification|names?|settings?)|domains?|dns|cname|ssl activation)\b/,
    email: /\b(?:email cent(?:er|re)|newsletters?|e?mail marketing|email campaigns?|campaigns?|mailing lists?|email(?:ing)? (?:my |the |your |her )?(?:clients?|contacts?|audience)|(?:write|draft|compose|send)(?:s|ing)? (?:an? |the )?(?:email|client email))\b/,
    editor: /\b(?:website edit(?:or|ing)|site editor|content pages?|custom pages?|home\s?pages?|page sections?|navigation label|website nav(?:igation)?|(?:edit(?:ing)?|updat(?:e|ing)|customi[sz](?:e|ing)|publish(?:ing)?) (?:my |the |your |a |her )?(?:website|site)|(?:add(?:ing)?|creat(?:e|ing)|build(?:ing)?|edit(?:ing)?) (?:a |an |my |the |new |content )*(?:guides?|pages?)\b(?! (?:to|for) (?:book|appointments)))\b/,
    assistant: /\b(?:personal assistant|expert assistant|assistant (?:tour|demo|tutorial|walkthrough|video)|(?:creat(?:e|ing)|set(?:ting)? up|mak(?:e|ing)) (?:a |my |the |new )*(?:promo(?:tional)?|discount) code)\b/
  });

  function lessonTopic(text) {
    if (outsideLibrary.test(text)) return '';
    for (const [id, pattern] of Object.entries(howTos)) {
      if (pattern.test(text)) return id;
    }
    return '';
  }

  function namedChoice(text) {
    if (/^(?:(?:the|a) )?(?:personal assistant|assistant|email cent(?:er|re)|email|custom domains?|domains?|website editor|website editing|content pages?|website|editor|booking(?: page)?|appointments?|live sessions?|sessions?|payments?|overview|intro|short|workshops?|newsletters?)(?: one| demo| video| film)?$/.test(text)) {
      if (/\bassistant\b/.test(text)) return 'assistant';
      if (/\bemail\b/.test(text)) return 'email';
      if (/\b(?:website|editor)\b/.test(text)) return 'editor';
      return topic(text) || 'intro';
    }
    return '';
  }

  function topic(text) {
    const lesson = lessonTopic(text);
    if (lesson) return lesson;
    if (/\bsend one link\b/.test(text)) return 'intro';
    if (/\b(?:overview|75 seconds?|75s|1:15|booking link to (?:a |the )?receipt|end to end|start to finish)\b/.test(text)) return 'overview';
    if (outsideLibrary.test(text)) return '';
    if (/\b(?:workshops?|group (?:sessions?|calls?)|newsletters?|private chat|sharing (?:one|a) link)\b/.test(text)) return 'intro';
    if (booking.test(text) && /\b(?:checkout|receipt|payment|pay|paid chat)\b/.test(text)) return 'overview';
    if (booking.test(text)) return 'booking';
    if (session.test(text) || /\b(?:appl(?:y|ies|ying)|redeem(?:s|ing)?|us(?:e|es|ing)) (?:an? |the |my )?(?:promo|discount) code\b/.test(text)) return 'session';
    if (/\b(?:ownlybiz|send one link|intro(?:duction)?|brand film|short film|platform|the app)\b/.test(text)) return 'intro';
    return '';
  }

  // Only the preceding exchange can resolve an unspecified subject. A new
  // conversation supplies an empty message list, even on the same dashboard.
  function previousTopic(messages, surface) {
    const reply = messages[messages.length - 1];
    const user = messages[messages.length - 2];
    if (reply?.role === 'assistant' && reply.demoIds?.length === 1) return reply.demoIds[0];
    if (user?.role === 'user') {
      const prior = normalize(user.content);
      if (outsideLibrary.test(prior)) return null;
      const priorTopic = topic(prior);
      if (priorTopic) return priorTopic;
      if (reply?.role === 'assistant') {
        const answer = normalize(reply.content);
        if (outsideLibrary.test(answer)) return null;
        return topic(answer) || null;
      }
      return null;
    }
    return ({'practice.bookings':'booking', 'practice.availability':'booking', 'practice.live':'session', 'sales.payments':'session', 'website.sessions':'session', 'website.domains':'domain', 'website.overview':'editor', 'website.pages':'editor', 'marketing.email_center':'email', 'marketing.email.campaigns':'email', 'marketing.email.builder':'email', 'marketing.email.reports':'email'})[surface] || (surface === 'dashboard.overview' ? 'intro' : null);
  }

  function match(question, messages, surface) {
    const text = normalize(question);
    if (!text || text.length > 500) return '';
    const last = messages[messages.length - 1];
    if (last?.role === 'assistant' && last.demoIds?.length) {
      if (last.demoIds.length === 1 && /^(?:replay|play again|again please|watch again|watch it again)[?!. ]*$/.test(text)) return last.demoIds[0];
      const choice = text.replace(/[?!.]+$/, '').replace(/^(?:what about|how about|i'll take|i'd like|i want|play|watch|show me|the)\s+/, '').replace(/,?\s+please$/, '');
      if (last.demoIds.length === 1 && /^(?:play|watch|replay|show)(?: (?:me|it|that|that one|again))+$/.test(text.replace(/[?!.]+$/, ''))) return last.demoIds[0];
      const named = namedChoice(choice);
      if (named && (last.demoIds.includes(named) || /^(?:what about|how about) /.test(text))) return named;
      const ordinal = ['first','second','third','fourth','fifth','sixth','seventh','eighth'].findIndex(value => choice === value || choice === value+' one');
      if (last.demoIds[ordinal]) return last.demoIds[ordinal];
    }
    const hasMedia = media.test(text);
    const shortLabel = text.split(/\s+/).length <= 6 && !/^(?:what|how|why|who|when|does|is|are|can|do|help)\b/.test(text);
    const explicit = hasMedia && (viewRequest.test(text) || shortLabel && /\b(?:demos?|films?|walk\s?throughs?|tutorials?|clips?|videos?)[?.! ]*$/.test(text));

    // A request to create or upload a video, change settings, or look up
    // personal records belongs to the existing assistant workflows.
    const editing = /\b(?:upload|record|create|generate|embed|publish|attach|delete|remove|replace|edit|design|change|customi[sz]e|download|cancel|issue|refund|reschedule|modify|update|set|configure|enable|disable)\b/;
    const filmedAction = lessonTopic(text) && /\b(?:show (?:me|us)|watch|see) how (?:to|i can|you can|an? expert)\b/.test(text);
    const howToFilm = /\b(?:demos?|tutorials?|walkthroughs?|videos?) (?:on |showing |of |about )?(?:how|setting up)\b/.test(text);
    const mediaOperation = /\b(?:upload(?:ing)?|record(?:ing)?|generat(?:e|ing)|embed(?:ding)?|attach(?:ing)?|delet(?:e|ing)|remov(?:e|ing)|replac(?:e|ing)|edit(?:ing)?|download(?:ing)?) (?:an? |the |my |our |this |that |new )*(?:videos?|films?|demos?|tutorials?|walkthroughs?)\b/;
    if (mediaOperation.test(text.replace(/\b(?:website|site) editing\b/g, 'website editor'))) return '';
    const requestedFilm = /\b(?:show|watch|play|find|view|see|open|is there|do you have)\b.*\b(?:demo(?:nstration)?s?|tutorials?|walk\s?throughs?|films?|videos?)\b/.test(text);
    const namedTitle = /\b(?:watch|play|replay|view)\s+(?:the\s+)?(?:check bookings and create a promo code|send a campaign from email cent(?:er|re)|connect your own domain|edit your website and add a content page)[?!. ]*$/.test(text);
    if (editing.test(text) && !(howToFilm || filmedAction || requestedFilm || namedTitle)) return '';
    if (!hasMedia && /\b(?:(?:my|our|this) (?:domain status|dns status|campaign performance|sent count|email campaign|home\s?page|current promo code)|(?:is|has) my (?:domain|dns|campaign|site|website) (?:connected|ready|verified|published|sent|worked))\b/.test(text) && !filmedAction) return '';
    const namedDemo = explicit && /\b(?:personal assistant|email cent(?:er|re)|custom domains?|website editor|content pages?) (?:demo|tutorial|walkthrough|film|video)\b/.test(text);
    if (!namedDemo && /\b(?:my|our|the) (?:last|latest|previous|recent|next|upcoming|current)\b|\b(?:my|our) (?:recordings?|replays?|videos?|receipts?|payments?)\b|\b(?:how many|how much|balance|total)\b/.test(text)) return '';
    if (/\b(?:don't|do not|no need to|instead of|without)\s+(?:(?:show|watch|play|open|pull up|give|want)(?:ing)?\s+)?(?:me\s+)?(?:any |a |the )?(?:demos?|videos?|walkthroughs?|films?)\b/.test(text)) return '';

    const direct = topic(text);
    const visual = visualQuestion.test(text) && !/\b(?:look up|look for|look into|look at|feel free|i feel|feel about)\b/.test(text);
    const tour = /\b(?:show me|see|watch)\b.*\b(?:how (?:it|this|that|ownlybiz) works|client (?:journey|experience)|customer experience|both sides|end to end|start to finish)\b/.test(text);
    const title = /\b(?:send one link|from a booking link to a receipt)\b/.test(text) && (viewRequest.test(text) || hasMedia)
      || viewRequest.test(text) && /\b(?:full |product |ownlybiz |general |longer )?overview(?: (?:film|demo|video))?[?!. ]*$/.test(text);
    const seeFlow = /\b(?:see|show me|watch)\b.*\b(?:booking (?:process|flow|experience)|checkout flow|client flow|payment process|what happens when)\b/.test(text);
    const demonstrate = /\b(?:show me|can i see|watch) how (?:a |an |my |the |our )?(?:clients?|customers?|experts?|appointments?|bookings?|checkout|payments?)\b/.test(text);
    if (!(explicit || filmedAction || namedTitle || visual || tour || title || direct && (seeFlow || demonstrate))) return '';
    if (explicit && /\b(?:all|list(?: of)?|browse) (?:of )?(?:(?:your|the|ownlybiz|our|available|these) )*(?:demos?|tutorials?|videos?|films?|walk\s?throughs?)\b|\b(?:demo|video|tutorial) librar(?:y|ies)\b/.test(text)) return 'all';
    // For an explicit request about an unfilmed feature, offer the available
    // films. An ordinary question about that feature stays with the assistant.
    if (outsideLibrary.test(text)) return explicit ? 'unavailable' : '';
    if (explicit) {
      // Independent named subjects (“Email Center or custom domains”) can be
      // offered together, while “Email Center in Personal Assistant” is one lesson.
      const namedTopics = [...new Set(text.split(/\s+(?:and|or)\s+/).map(lessonTopic).filter(Boolean))];
      if (namedTopics.length > 1) return namedTopics;
    }
    if (direct) return direct;
    if (explicit && /\b(?:promo(?:tional)?|discount) codes?\b/.test(text)) return ['assistant','session'];
    if (/\b(?:from both sides|both sides)\b/.test(text)) return 'session';
    if (/\b(?:client|customer) (?:journey|experience)\b/.test(text)) return 'overview';
    const subject = text.replace(/\b(?:ownlybiz|show|me|can|could|you|i|we|do|does|would|like|the|an?|your|any|some|there|is|are|have|got|please|to|this|that|it|pull|up|play|watch|see|looking|for|want|need|open|where|which|what|find|give|send|available|product|platform|short|quick|demo(?:nstration)?s?|walk\s?throughs?|films?|videos?|tutorials?|clips?)\b/g, '').replace(/[^a-z0-9]/g, '');
    if (explicit && !subject && /\b(?:demos|videos|walkthroughs|films|tutorials)\b/.test(text)) return 'all';
    const reference = genericReference.test(text);
    if (explicit && subject && !reference) return 'unavailable';
    if (explicit || tour || reference) {
      const context = previousTopic(messages, surface);
      return context || (explicit ? 'all' : '');
    }
    return '';
  }

  root.OBAssistantDemoIntent = Object.freeze({match});
})(window);
