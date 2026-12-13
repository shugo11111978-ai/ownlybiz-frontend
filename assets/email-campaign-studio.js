/* Shared, account-local campaign UI. All persistence, AI billing and delivery stay in native adapters. */
(function (global) {
  'use strict';
  var looks = [
    {key:'studio_letter', name:'Personal letter', detail:'A warm, readable note'},
    {key:'studio_invitation', name:'Invitation', detail:'One clear invitation'},
    {key:'studio_digest', name:'Digest', detail:'Updates in short sections'},
    {key:'studio_spotlight', name:'Spotlight', detail:'A bold headline for one feature'},
    {key:'studio_field_guide', name:'Field guide', detail:'Practical steps with clear headings'},
    {key:'studio_postcard', name:'Postcard', detail:'A photo and a short dispatch'}
  ];
  var serial = 0;
  function escape(value) { return String(value == null ? '' : value).replace(/[&<>"']/g, function(c) { return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function explicitChoices(prompt) {
    // Match keyboard and typographic apostrophes without altering the author's brief.
    var choices = {}, text = String(prompt || '').toLowerCase().replace(/[\u2018\u2019\u02bc\uff07]/g, "'")
      .replace(/\b(do not|don't|never)\s+want\s+(?:you\s+)?to\s+/g, '$1 ');
    var terms = {useBookingLink:/\b(?:booking|appointment|session)\s+link\b/g,useWalkthroughLink:/\b(?:(?:public|live session)\s+)?(?:walkthrough|demo)(?:\s+link)?\b/g,useSavedImage:/\b(?:(?:saved|existing|campaign)\s+)?(?:image|photo|picture|artwork)\b/g};
    Object.keys(terms).forEach(function(key) {
      var match;
      while ((match = terms[key].exec(text))) {
        var prefix = text.slice(Math.max(0,match.index-85),match.index).split(/[.!?;\n]|\bbut\b/).pop();
        var actions = prefix.match(/\b(?:do not|don't|never)\s+(?:include|use|add|reuse|show|want)\b|\b(?:without|no|omit|exclude)\b|\b(?:(?:or|nor)\s+)?(?:include|use|add|reuse|show)\b/g) || [];
        if (!actions.length) continue;
        var include = true;
        actions.forEach(function(action) {
          // “Don't include X or use Y” applies the same refusal to both items.
          if (include === false && /^(?:or|nor)\s/.test(action)) return;
          include = !/^(?:do not|don't|never|without|no|omit|exclude)/.test(action);
        });
        choices[key] = include;
      }
    });
    if (/\btext[ -]only\b/.test(text)) choices.useSavedImage = false;
    if (/\b(?:without|no|omit|exclude|(?:do not|don't|never)\s+(?:include|use|add|reuse|show|want))\s+(?:(?:any|all|a)\s+)?(?:links?|buttons?|ctas?|calls? to action)\b/.test(text)) { choices.omitLinks = true; choices.useBookingLink = false; choices.useWalkthroughLink = false; }
    return choices;
  }
  function questions(prompt, role, context) {
    var result = [], p = String(prompt || '').toLowerCase(), explicit = explicitChoices(p);
    var hasDestination = /https?:\/\/|www\./.test(p);
    if (!hasDestination && !Object.prototype.hasOwnProperty.call(explicit,'useBookingLink') && role === 'expert' && context.bookingUrl && /\b(session|book|appointment|invite|invitation)\b/.test(p)) result.push({key:'useBookingLink', label:'Use your existing booking link?'});
    if (!hasDestination && !Object.prototype.hasOwnProperty.call(explicit,'useWalkthroughLink') && role === 'admin' && context.walkthroughUrl && /\b(client sessions?|live sessions?|walkthrough|demo)\b/.test(p)) result.push({key:'useWalkthroughLink', label:'Include the public walkthrough?'});
    if (context.imageUrl && /\b(invite|invitation|event|launch)\b/.test(p) && !Object.prototype.hasOwnProperty.call(explicit,'useSavedImage') && !/\b(image|photo|picture|artwork|text.only)\b/.test(p)) result.push({key:'useSavedImage',label:'Include your saved campaign image?'});
    return result.slice(0,2);
  }
  function mount(options) {
    if (!options || !options.host) throw new Error('Campaign studio needs a host.');
    var host = options.host, adapter = options.adapter || {}, prefix = 'campaign-studio-' + (++serial);
    var previewRequests = new Map();
    var editor, editorPanel, editorFrame, editorMessage, editorRetry;
    var draft = {}, renderedSubject = null, renderedPreheader = null, hasDraft = false, legacyLook = false, index = 0, device = 'desktop', answers = {}, queue = [], step = -1, busy = false, dead = false, revision = 0, previewTimer;
    var root = document.createElement('section'); root.className = 'ow-campaign-studio'; root.setAttribute('aria-label','Campaign builder');
    root.innerHTML = '<div class="ocs-compose"><h2>Create a campaign</h2><label for="'+prefix+'-prompt">What do you want to tell people?</label><textarea id="'+prefix+'-prompt" class="ocs-prompt" rows="4" maxlength="8000" placeholder="Describe your message, who it is for, and any details to include."></textarea><p class="ocs-hint">Use your own offer details, dates and links. You can edit everything before sending.</p><label class="ocs-image-choice"><input type="checkbox" class="ocs-include-image"> Generate an image with this draft</label><div class="ocs-question" hidden><p class="ocs-question-count"></p><h3 tabindex="-1"></h3><div class="ocs-answers"><button type="button" data-answer="yes">Yes</button><button type="button" data-answer="no">No</button></div><div class="ocs-question-nav"><button type="button" data-action="back">Back</button><button type="button" data-action="skip">Skip</button></div></div><p class="ocs-cost"></p><button type="button" class="ocs-primary ocs-create" data-action="create">Create draft</button><button type="button" class="ocs-manual" data-action="edit">Write manually</button><p class="ocs-status" role="status" aria-live="polite"></p><div class="ocs-looks"><h3>Choose a look</h3><p class="ocs-hint">Your copy stays the same. Changing looks or previews uses no AI credits.</p><div class="ocs-choices" role="group" aria-label="Email look"></div></div><div class="ocs-draft-actions"><button type="button" data-action="edit">Edit draft</button><button type="button" class="ocs-primary" data-action="audience">Review audience</button></div></div><div class="ocs-preview"><div class="ocs-preview-top"><strong>Draft preview</strong><div class="ocs-devices" role="group" aria-label="Preview view"><button type="button" data-device="inbox">Inbox</button><button type="button" data-device="desktop">Desktop</button><button type="button" data-device="mobile">Mobile</button></div></div><div class="ocs-carousel" role="group" aria-label="Choose email look"><button type="button" data-action="previous" aria-label="Previous look">←</button><strong class="ocs-look-label" aria-live="polite"></strong><button type="button" data-action="next" aria-label="Next look">→</button></div><div class="ocs-inbox" hidden><p class="ocs-sender"></p><h3 class="ocs-subject"></h3><p class="ocs-preheader"></p></div><div class="ocs-frame-wrap"><p class="ocs-preview-message" role="status" hidden></p><button type="button" data-action="refresh" hidden>Retry preview</button><iframe class="ocs-frame" title="Campaign email preview" sandbox="" referrerpolicy="no-referrer"></iframe></div><p class="ocs-preview-note">Preview only. Review your sender, recipients and delivery in the next step.</p></div>';
    host.appendChild(root);
    function find(s) { return root.querySelector(s); }
    var imageChoice = find('.ocs-include-image');
    var prompt = find('.ocs-prompt'), status = find('.ocs-status'), question = find('.ocs-question'), frame = find('.ocs-frame');
    prompt.value = String(options.prompt || '');
    find('.ocs-cost').textContent = options.costLabel || (options.role === 'expert' ? 'AI credit pricing is shown in the native generation review. No credits are used until you confirm.' : 'Create a draft, then review and edit before delivery.');
    find('.ocs-choices').innerHTML = looks.map(function(look, i) { return '<button type="button" class="ocs-choice" data-look="'+i+'"><span class="ocs-mini ocs-mini-'+i+'" aria-hidden="true"><i></i><i></i><i></i></span><span><strong>'+look.name+'</strong><small>'+look.detail+'</small></span></button>'; }).join('');
    function context() { return typeof options.getContext === 'function' ? (options.getContext() || {}) : (options.context || {}); }
    function notice(message) { status.textContent = message || ''; }
    function controls() {
      root.setAttribute('aria-busy',String(busy));
      prompt.readOnly = busy || !question.hidden;
      imageChoice.disabled = busy || !question.hidden;
      root.querySelectorAll('button').forEach(function(button) { button.disabled = busy; });
      find('.ocs-create').textContent = busy ? 'Preparing draft…' : (step >= 0 && step < queue.length ? 'Continue' : 'Create draft');
      root.querySelectorAll('[data-device]').forEach(function(button) { button.setAttribute('aria-pressed',String(button.dataset.device === device)); });
      root.querySelectorAll('[data-look]').forEach(function(button) { button.setAttribute('aria-pressed',String(!legacyLook && Number(button.dataset.look) === index)); });
      find('.ocs-look-label').textContent = legacyLook ? 'Saved campaign look' : looks[index].name + ' · ' + (index + 1) + ' of ' + looks.length;
      find('.ocs-draft-actions').hidden = !hasDraft;
      find('.ocs-inbox').hidden = device !== 'inbox'; find('.ocs-frame-wrap').hidden = device === 'inbox';
      find('.ocs-frame-wrap').classList.toggle('ocs-mobile',device === 'mobile');
      var display = hasDraft ? draft : sampleDraft();
      find('.ocs-preview-top>strong').textContent = hasDraft ? 'Draft preview' : 'Sample preview';
      find('.ocs-preview-note').textContent = hasDraft ? 'Preview only. Review your sender, recipients and delivery in the next step.' : 'Sample copy only. Your own message replaces this after you create or write a draft.';
      find('.ocs-sender').textContent = display.sender_name || context().senderName || (options.role === 'admin' ? 'Ownlybiz' : 'Your studio');
      find('.ocs-subject').textContent = renderedSubject != null ? renderedSubject : (display.subject || 'Your subject appears here');
      find('.ocs-preheader').textContent = renderedPreheader != null ? renderedPreheader : (display.preview_text || display.preheader || 'Your inbox preview text appears here.');
    }
    function showQuestion(focus) {
      var q = queue[step]; question.hidden = !q;
      prompt.readOnly = !!q;
      if (q) {
        find('.ocs-question-count').textContent = 'One quick detail · ' + (step + 1) + ' of ' + queue.length;
        find('.ocs-question h3').textContent = q.label;
        root.querySelectorAll('[data-answer]').forEach(function(button) { button.setAttribute('aria-pressed',String(answers[q.key] === (button.dataset.answer === 'yes'))); });
        if (focus) find('.ocs-question h3').focus();
      }
      controls();
    }
    function sampleDraft() {
      var admin = options.role === 'admin', ctx = context();
      var samples = admin ? [
        {subject:'A note from Ownlybiz',preheader:'A clear update, with room for the details that matter.',title:'A little clarity for your day',body_text:'Hello,\n\nThank you for being part of Ownlybiz. This is a place for one useful update: what is changing, why it matters, and what to do next.\n\nKeep the message personal and leave your readers with one clear next step.\n\nThe Ownlybiz team'},
        {subject:'Take a closer look',preheader:'An invitation to explore, at your own pace.',title:'See what is possible',body_text:'A good invitation starts with a reason to care. Introduce your update here, explain who it helps, and invite readers to explore the details.\n\nAdd verified dates or offer details when you write your campaign.'},
        {subject:'Your Ownlybiz roundup',preheader:'Two useful updates, in one easy read.',title:'Worth a moment of your time',body_text:'A clearer way to begin\nLead with the change your readers need most. A short summary helps them understand the benefit.\n\nOne thing to explore\nUse a second section for another verified update. Keep it focused, practical and easy to scan.'},
        {subject:'Inside the booking page',preheader:'Walk through a booking from the client’s side.',title:'A closer look at booking',body_text:'See what your client sees when they open a booking page. The walkthrough follows a request from the first visit through the expert’s review.'},
        {subject:'Before your next campaign',preheader:'Two checks for a clearer email.',title:'Your campaign field guide',body_text:'Read it aloud\nCheck that your subject and first line tell the same story.\n\nTry the link\nOpen your intended destination and confirm that the label describes it.'},
        {subject:'A note from the team',preheader:'One idea from our desk to yours.',title:'From the Ownlybiz desk',body_text:'This week, look at your booking page as a first-time visitor. What is the one thing you want them to know before they book?'}
      ] : [
        {subject:'A little space to reconnect',preheader:'A personal note, and an invitation to take your next step.',title:'Make time for what matters',body_text:'Hello,\n\nSometimes a little space to reflect can make the next step feel clearer. I would love to hear what is on your mind and what you would like to focus on.\n\nWhen you are ready, we can begin with a conversation.\n\nWarmly,\nYour studio'},
        {subject:'An invitation to pause and plan',preheader:'Room for a thoughtful conversation about your next step.',title:'Your next chapter starts here',body_text:'Set aside a moment to think about what matters to you. This invitation is a place to introduce your session and describe what a client can expect.\n\nAdd your own verified session details before sending.'},
        {subject:'A few thoughts for your week',preheader:'A small reflection and a useful next step.',title:'Notes from the studio',body_text:'A moment to reflect\nWhat would you like to make more room for? Start with one idea that feels meaningful to you.\n\nA step to consider\nShare one useful practice or update from your work. Keep it simple enough for readers to take with them.'},
        {subject:'Inside a session',preheader:'A closer look at how we can work together.',title:'Time for one good question',body_text:'Think of a question that has stayed with you this week. Bring it along and we can give it our full attention.'},
        {subject:'A small guide to reflection',preheader:'Two prompts to take into your week.',title:'Make room for reflection',body_text:'Start with a moment\nRemember a moment that stayed with you. Write down what you noticed.\n\nChoose a next step\nWhat would you like to carry into tomorrow? Pick one thing you can try.'},
        {subject:'A postcard from the studio',preheader:'A small observation to carry with you.',title:'From my studio to you',body_text:'My notebook is open beside a cooling cup of tea. Before the day gets busy, I wanted to share the question on the page: what deserves a little more attention today?'}
      ];
      var sample = Object.assign({},samples[index]);
      sample.layout_key = looks[index].key; sample.eyebrow = 'Sample '+looks[index].name.toLowerCase();
      sample.sender_name = ctx.senderName || (admin ? 'Ownlybiz' : 'Your studio');
      sample.body_html = sample.body_text.split(/\n\n/).map(function(p) { if(sample.layout_key==='studio_digest'||sample.layout_key==='studio_field_guide'){var lines=p.split('\n');return '<h2>'+escape(lines.shift())+'</h2><p>'+escape(lines.join(' '))+'</p>';}return '<p>'+escape(p).replace(/\n/g,'<br>')+'</p>'; }).join('');
      var destination = admin ? ctx.walkthroughUrl : ctx.bookingUrl;
      if (destination) { sample.cta_url = destination; sample.cta_label = admin ? 'Explore the walkthrough' : 'View session times'; }
      return sample;
    }
    function replaceFrame(current, html) {
      if (current.getAttribute('srcdoc') === html) return current;
      // A fresh frame displays the latest document in WebKit without adding a history entry.
      var next = current.cloneNode(false);
      next.srcdoc = html;
      current.replaceWith(next);
      return next;
    }
    function syncEditorPreview() {
      if (!editor || !editor.open || !editorPanel) return;
      var message = !hasDraft ? 'Write a draft to see its preview.' : find('.ocs-preview-message').textContent;
      editorMessage.textContent = message;
      editorMessage.hidden = !message;
      editorRetry.hidden = !hasDraft || find('[data-action="refresh"]').hidden;
      editorFrame.hidden = !!message;
      if (!message && frame.hasAttribute('srcdoc')) editorFrame = replaceFrame(editorFrame,frame.srcdoc);
    }
    function mobileJump(form, panel) {
      var jump = document.createElement('button');
      jump.type = 'button';
      jump.className = 'ocs-mobile-jump';
      jump.textContent = 'Preview email';
      form.prepend(jump);
      var back = panel.querySelector('.ocs-mobile-jump');
      if (!back) {
        back = jump.cloneNode(false);
        back.textContent = 'Back to editor';
        panel.prepend(back);
      }
      var scrollRoot = host.closest('.db-main') || document.scrollingElement;
      var returnTo = 0;
      jump.onclick = function() {
        returnTo = scrollRoot.scrollTop;
        back.focus({preventScroll:true});
        panel.scrollIntoView({block:'start',behavior:'instant'});
      };
      back.onclick = function() {
        jump.focus({preventScroll:true});
        scrollRoot.scrollTo({top:returnTo,behavior:'instant'});
      };
    }
    mobileJump(find('.ocs-compose'),find('.ocs-preview'));
    function attachEditor(next) {
      if (editor) editor.removeEventListener('toggle',syncEditorPreview);
      editor = next;
      if (!editor) return;
      var slot = editor.querySelector('[data-campaign-editor-preview]');
      if (!slot) return;
      if (editorPanel) slot.replaceWith(editorPanel);
      else {
        editorPanel = slot;
        editorPanel.innerHTML = '<h3 tabindex="-1">Email preview</h3><p class="ocs-preview-message" role="status" hidden></p><button type="button" class="ocs-editor-retry" hidden>Retry preview</button><iframe class="ocs-frame" title="Campaign editor email preview" sandbox="" referrerpolicy="no-referrer" hidden></iframe>';
        editorFrame = editorPanel.querySelector('iframe');
        editorMessage = editorPanel.querySelector('[role="status"]');
        editorRetry = editorPanel.querySelector('button');
        editorRetry.addEventListener('click',preview);
      }
      mobileJump(editorPanel.parentElement.firstElementChild,editorPanel);
      editor.addEventListener('toggle',syncEditorPreview);
      syncEditorPreview();
    }
    function previewMessage(message, retry) {
      var line = find('.ocs-preview-message');
      line.textContent = message || ''; line.hidden = !message;
      find('[data-action="refresh"]').hidden = !retry;
      frame.hidden = !!message;
      syncEditorPreview();
    }
    function showPreview(html) {
      frame = replaceFrame(frame,html);
      previewMessage('',false);
    }
    function emptyPreview(sample) {
      var color = index === 0 ? '#713344' : index === 1 ? '#173c54' : '#4b516f';
      var look = sample.layout_key;
      var sampleFeature = look === 'studio_spotlight', sampleGuide = look === 'studio_field_guide', samplePostcard = look === 'studio_postcard';
      var body = sample.body_html;
      if (sampleGuide) body = body.replace(/<h2>/g, '<h2 style="border-left:4px solid #324c41;padding-left:12px;font:700 21px/1.3 Arial,sans-serif">');
      if (index === 2) body = sample.body_text.split(/\n\n/).map(function(section) { var rows = section.split('\n');return '<section style="padding:20px 0;border-top:1px solid #ddd"><h2 style="font:600 21px/1.3 Georgia,serif;margin:0 0 8px">'+escape(rows.shift())+'</h2><p>'+escape(rows.join(' '))+'</p></section>'; }).join('');
      var header = index === 0 ? '<div style="border-top:3px solid '+color+';padding-top:22px">'+escape(sample.sender_name)+'</div>' : '<div style="text-align:center;padding:14px;border-bottom:1px solid #ded9d0">'+escape(sample.sender_name)+'</div>';
      if (sampleGuide) header = '<div style="padding:10px 0;border-bottom:3px double #292332;font:bold 14px/1.4 Arial,sans-serif;text-transform:uppercase">'+escape(sample.sender_name)+'</div>';
      var headlineStyle = index===1 ? 'text-align:center;padding:24px 0;' : '';
      if (sampleFeature) headlineStyle = 'background:#263e35;color:white;padding:28px 20px;font:bold 38px/1.1 Arial,sans-serif';
      if (samplePostcard) headlineStyle = 'text-align:center;font:italic 36px/1.15 Georgia,serif';
      showPreview('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;background:'+(samplePostcard?'#fff8e9':index===1?'#fbf5eb':'#fff')+';color:#292332;font:17px/1.65 Georgia,serif}main{padding:28px;max-width:600px;margin:auto}h1{font-size:'+(index===1?'40':'32')+'px;line-height:1.12;font-weight:500}p{margin:0 0 18px}a{color:'+color+'}small{font:11px/1.4 Arial,sans-serif;color:#6f6872}</style></head><body><main>'+header+'<p style="margin:22px 0 8px"><small>'+escape(sample.eyebrow)+'</small></p><h1 style="'+headlineStyle+'">'+escape(sample.title)+'</h1>'+body+(sample.cta_url?'<p><a style="display:inline-block;padding:10px 18px;color:#fff;background:'+color+';text-decoration:none" href="'+escape(sample.cta_url)+'">'+escape(sample.cta_label)+'</a></p>':'')+'<p style="border-top:1px solid #ded9d0;padding-top:18px"><small>Sample copy · Your unsubscribe link appears in the delivered email.</small></p></main></body></html>');
    }
    async function preview(force) {
      var ticket = ++revision, isSample = !hasDraft;
      var payload = isSample ? sampleDraft() : Object.assign({}, draft);
      if (isSample) { renderedSubject = null; renderedPreheader = null; emptyPreview(payload); }
      controls();
      if (typeof adapter.renderPreview !== 'function') return;
      var cacheKey = JSON.stringify(payload);
      if (force === true) previewRequests.delete(cacheKey);
      try {
        if (!previewRequests.has(cacheKey)) {
          if (previewRequests.size >= 12) previewRequests.delete(previewRequests.keys().next().value);
          var pending = Promise.resolve().then(function() { return adapter.renderPreview(payload); });
          previewRequests.set(cacheKey,pending);
        }
        var request = previewRequests.get(cacheKey);
        var result = await request;
        if (dead || ticket !== revision || isSample === hasDraft) return;
        if (result && (result.html || typeof result === 'string')) showPreview(typeof result === 'string' ? result : result.html);
        else if (!isSample) throw new Error('Empty email preview');
        if (result && result.subject != null) renderedSubject = result.subject;
        if (result && result.preheader != null) renderedPreheader = result.preheader;
        controls();
      } catch (error) {
        if (previewRequests.get(cacheKey) === request) previewRequests.delete(cacheKey);
        if (!dead && ticket === revision && !isSample) previewMessage('Your formatted preview could not load.',true);
      }
    }
    function setDraft(value) {
      if (dead || !value) return;
      draft = Object.assign({}, value);
      renderedSubject = null; renderedPreheader = null;
      hasDraft = !!(draft.subject || draft.body_text || draft.body_markdown || draft.body_html || draft.html || draft.body || draft.id || draft.campaign_id);
      var selected = looks.findIndex(function(look) { return look.key === (draft.layout_key || draft.template_key || draft.templateKey); });
      legacyLook = !!(draft.layout_key || draft.template_key || draft.templateKey) && selected < 0;
      if (selected >= 0) index = selected;
      revision++;
      if (hasDraft) previewMessage('Loading formatted preview…',false); else syncEditorPreview();
      controls(); clearTimeout(previewTimer); previewTimer = setTimeout(preview,150);
    }
    async function choose(next) {
      if (busy) return;
      index = (next + looks.length) % looks.length; legacyLook = false;
      draft.layout_key = looks[index].key;
      busy = true; controls();
      try {
        if (adapter.changeTemplate) await adapter.changeTemplate(looks[index].key, Object.assign({},draft));
        if (!dead) preview();
      } catch(error) { notice('This look could not be applied. Please try again.'); }
      finally { busy = false; if (!dead) controls(); }
    }
    function generationFields() {
      var ctx = context(), brief = prompt.value.trim(), fields = {
        prompt:brief, layout_key:looks[index].key, generate_image:imageChoice.checked,
        omit_image:answers.useSavedImage === false && !imageChoice.checked, omit_links:answers.omitLinks === true,
        omit_booking_link:answers.useBookingLink === false, omit_walkthrough_link:answers.useWalkthroughLink === false
      };
      if (answers.useBookingLink === true && ctx.bookingUrl) {
        fields.cta_url = ctx.bookingUrl; fields.prompt += '\nInclude my verified booking link: '+ctx.bookingUrl;
      }
      if (answers.useWalkthroughLink === true && ctx.walkthroughUrl) {
        fields.cta_url = ctx.walkthroughUrl; fields.link_key = 'custom';
        fields.prompt += '\nInclude the public walkthrough: '+ctx.walkthroughUrl;
      }
      var current = ctx.ctaUrl || draft.cta_url || '';
      if (fields.omit_links || fields.omit_booking_link && (current === ctx.bookingUrl || /\/book(?:[/?#]|$)/i.test(current)) ||
          fields.omit_walkthrough_link && current === ctx.walkthroughUrl) {
        fields.cta_url = ''; fields.cta_label = ''; fields.link_key = 'none';
      }
      if (fields.omit_booking_link) fields.prompt += '\nDo not include a booking link.';
      if (fields.omit_walkthrough_link) fields.prompt += '\nDo not include the walkthrough link.';
      if (fields.omit_image) { fields.image_url = ''; fields.image_prompt = ''; fields.image_alt = ''; }
      return fields;
    }
    async function generate() {
      if (busy || !adapter.generate) return;
      busy = true; question.hidden = true; prompt.readOnly = false; controls(); notice('Opening draft generation…');
      try {
        var result = await adapter.generate({prompt:prompt.value.trim(), answers:Object.assign({},answers), fields:generationFields(), templateKey:looks[index].key});
        if (dead) return;
        if (result) setDraft(result);
        if (result && imageChoice.checked && (!result.image_url || /could not|unavailable|failed/i.test(result.image_note || ''))) {
          notice('Your text draft is ready. '+(result.image_note || 'An image was unavailable. Use Regenerate image in the editor to try again.'));
        } else notice(result ? 'Your draft is ready to edit. Review the details and audience before sending.' : 'Generation was not started. Your brief and draft are still here.');
      } catch(error) { if (!dead) notice(error && error.message ? error.message : 'Draft generation could not finish. Your brief is still here.'); }
      finally { busy = false; step = -1; if (!dead) controls(); }
    }
    function start() {
      if (!prompt.value.trim()) { notice('Add a short campaign idea first, or choose Write manually.'); prompt.focus(); return; }
      if (step >= 0 && step < queue.length) { notice('Choose Yes, No or Skip to continue.'); return; }
      answers = explicitChoices(prompt.value); queue = questions(prompt.value,options.role,context()); step = 0; notice('');
      if (imageChoice.checked && answers.useSavedImage === false && !/\b(?:saved|existing|previous)\s+(?:image|photo|picture|artwork)\b/i.test(prompt.value)) {
        step = -1; notice('Your brief asks for no image. Uncheck the image option or update your brief.'); imageChoice.focus(); return;
      }
      if (imageChoice.checked) queue = queue.filter(function(q) { return q.key !== 'useSavedImage'; });
      if (queue.length) showQuestion(true); else generate();
    }
    async function action(name) {
      if (busy) return;
      if (name === 'create') return start();
      if (name === 'refresh') { previewMessage('Loading formatted preview…',false); return preview(); }
      if (name === 'previous') return choose(index-1);
      if (name === 'next') return choose(index+1);
      if (name === 'back') {
        if (step > 0) { step--; showQuestion(true); }
        else { step = -1; showQuestion(false); prompt.focus(); }
        return;
      }
      if (name === 'skip') { delete answers[queue[step].key]; step++; if (step < queue.length) showQuestion(true); else generate(); return; }
      if (typeof adapter[name] === 'function') {
        try { await adapter[name](Object.assign({},draft)); } catch(error) { notice('This action could not finish. Please use the campaign editor below.'); }
      }
    }
    root.addEventListener('click',function(event) {
      var button = event.target.closest('button'); if (!button || !root.contains(button) || busy) return;
      if (button.dataset.action) action(button.dataset.action);
      else if (button.dataset.device) { device = button.dataset.device; controls(); }
      else if (button.dataset.look != null) choose(Number(button.dataset.look));
      else if (button.dataset.answer && queue[step]) { answers[queue[step].key] = button.dataset.answer === 'yes'; step++; if (step < queue.length) showQuestion(true); else generate(); }
    });
    find('.ocs-choices').addEventListener('keydown',function(event) {
      if (event.altKey || event.ctrlKey || event.metaKey || !['ArrowLeft','ArrowRight'].includes(event.key)) return;
      event.preventDefault(); choose(index + (event.key === 'ArrowRight' ? 1 : -1));
      find('[data-look="'+index+'"]').focus();
    });
    controls(); emptyPreview(sampleDraft());
    if (options.draft) setDraft(options.draft); else preview();
    function refresh() {
      clearTimeout(previewTimer);
      if (hasDraft) previewMessage('Loading formatted preview…',false);
      return preview(true);
    }
    return {setDraft:setDraft, refresh:refresh, attachEditor:attachEditor, destroy:function() { attachEditor(null); dead = true; revision++; clearTimeout(previewTimer); previewRequests.clear(); draft = {}; answers = {}; prompt.value = ''; root.remove(); }};
  }
  global.OwnlyEmailCampaignStudio = Object.freeze({mount:mount, questions:questions, explicitChoices:explicitChoices});
})(window);
