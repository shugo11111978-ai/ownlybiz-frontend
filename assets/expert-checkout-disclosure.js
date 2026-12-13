(function (root) {
  'use strict';
  var countries = 'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' ');
  var names = null;
  try { names = new Intl.DisplayNames([document.documentElement.lang || 'en'], {type:'region'}); } catch (_) {}
  var activeReview = null;

  function countryName(code) {
    try { return names && names.of(code) || code; } catch (_) { return code; }
  }
  function element(tag, text) {
    var el = document.createElement(tag);
    if (text) el.textContent = text;
    return el;
  }
  var summaries = new WeakMap();
  var activePolicy = null;
  var lastPolicyVisit = null;
  var visitNumber = 0;
  var policyOptions = [
    ['cancellation_url', 'Refunds and cancellations', '/terms', '#cancellation'],
    ['terms_url', 'Terms', '/terms', ''],
    ['privacy_url', 'Privacy', '/privacy', ''],
    ['contact_url', 'Contact', '/terms', '#contact']
  ];

  // Limit the reader to the public expert-policy routes already used by checkout.
  function policyLink(value, spec) {
    if (typeof value !== 'string' || value[0] !== '/') return null;
    try {
      var url = new URL(value, root.location.href);
      var slug = url.searchParams.get('expert') || '';
      if (url.origin !== root.location.origin || url.pathname !== spec[2] || url.hash !== spec[3] ||
          Array.from(url.searchParams.keys()).join() !== 'expert' || !/^[a-z0-9][a-z0-9-]{1,62}$/.test(slug)) return null;
      return {url:url.href, slug:slug, label:spec[1], section:spec[3], kind:spec[2].slice(1)};
    } catch (_) { return null; }
  }

  function finishPolicy(restoreFocus) {
    var reader = activePolicy;
    if (!reader) return;
    activePolicy = null;
    reader.observer.disconnect();
    if (reader.request) reader.request.abort();
    if (reader.dialog.open) reader.dialog.close();
    reader.dialog.remove();
    if (restoreFocus && reader.visit.trigger.isConnected) reader.visit.trigger.focus({preventScroll:true});
  }

  function backToCheckout() {
    var reader = activePolicy;
    if (!reader || reader.closing) return;
    if (reader.visit.recorded && history.state && history.state.obCheckoutPolicy === reader.visit.id &&
        location.href === reader.visit.href) {
      reader.closing = true;
      try { history.back(); return; } catch (_) { /* The payment sheet is still mounted. */ }
    }
    finishPolicy(true);
  }

  function policyMenu(reader) {
    if (reader.request) reader.request.abort();
    reader.request = null;
    reader.heading.textContent = 'Terms and policies';
    reader.menuButton.hidden = true;
    reader.body.removeAttribute('aria-busy');
    reader.body.replaceChildren();
    var nav = element('nav');
    nav.className = 'ob-policy-menu';
    nav.setAttribute('aria-label', 'Checkout policies');
    reader.visit.links.forEach(function (item) {
      var link = element('a', item.label);
      link.href = item.url;
      link.onclick = function (event) {
        if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        readPolicy(reader, item);
      };
      nav.appendChild(link);
    });
    reader.body.appendChild(nav);
  }

  // Reuse the seller's published document, projecting only its text and contact links.
  function articleContent(reader, source, item) {
    var result = document.createDocumentFragment();
    function append(parent, node) {
      if (node.nodeType === 3) { parent.appendChild(document.createTextNode(node.textContent)); return; }
      if (node.nodeType !== 1) return;
      var tag = node.localName;
      if (['p','h2','section','a'].indexOf(tag) === -1) return;
      if (item.section && node.parentElement === source && tag === 'h2') return;
      var el = element(tag === 'h2' ? 'h3' : tag);
      if (tag === 'a') {
        var href = node.getAttribute('href') || '';
        if (/^mailto:[^\s&?<>#%"']+@[^\s&?<>#%"']+$/i.test(href)) el.href = href;
        else if (href === '#contact') {
          var contact = reader.visit.links.find(function (link) { return link.section === '#contact'; });
          if (contact) {
            el.href = contact.url;
            el.onclick = function (event) {
              if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              event.preventDefault(); readPolicy(reader, contact);
            };
          }
        }
        if (!el.hasAttribute('href')) el = element('span');
      }
      Array.from(node.childNodes).forEach(function (child) { append(el, child); });
      parent.appendChild(el);
    }
    Array.from(source.childNodes).forEach(function (node) { append(result, node); });
    return result;
  }

  async function readPolicy(reader, item) {
    if (reader.request) reader.request.abort();
    var controller = new AbortController();
    reader.request = controller;
    reader.heading.textContent = item.label;
    reader.menuButton.hidden = false;
    reader.body.setAttribute('aria-busy','true');
    reader.body.replaceChildren(element('p','Loading…'));
    reader.body.scrollTop = 0;
    reader.heading.focus({preventScroll:true});
    var timeout = setTimeout(function () { controller.abort(); }, 12000);
    try {
      var response = await fetch(item.url, {credentials:'omit', redirect:'error', referrerPolicy:'no-referrer', signal:controller.signal});
      if (!response.ok) throw Error('policy unavailable');
      var parsed = new DOMParser().parseFromString(await response.text(), 'text/html');
      var main = parsed.querySelector('main[data-expert-policy="' + item.kind + '"]');
      var section = main && (item.section ? main.querySelector(item.section) : main);
      if (!section || !section.querySelector('p')) throw Error('policy unavailable');
      if (activePolicy === reader && reader.request === controller) reader.body.replaceChildren(articleContent(reader,section,item));
    } catch (_) {
      if (activePolicy !== reader || reader.request !== controller) return;
      var retry = element('button', 'Try again');
      retry.type = 'button';
      retry.className = 'ob-policy-retry';
      retry.onclick = function () { readPolicy(reader, item); };
      var error = element('p','This policy could not be loaded.');
      error.setAttribute('role','status');
      reader.body.replaceChildren(error,retry);
    } finally {
      clearTimeout(timeout);
      if (activePolicy === reader && reader.request === controller) reader.body.removeAttribute('aria-busy');
    }
  }

  function showPolicy(visit) {
    var dialog = element('dialog');
    dialog.className = 'ob-checkout-policies';
    dialog.setAttribute('aria-labelledby','ob-checkout-policy-title');
    var header = element('header');
    var back = element('button','Back to checkout');
    back.className = 'ob-policy-back'; back.type = 'button'; back.onclick = backToCheckout;
    var heading = element('h2');
    heading.id = 'ob-checkout-policy-title'; heading.tabIndex = -1;
    var menuButton = element('button','All policies');
    menuButton.className = 'ob-policy-list-button'; menuButton.type = 'button';
    var body = element('div');
    body.className = 'ob-policy-body';
    header.append(back,menuButton,heading); dialog.append(header,body);
    document.body.appendChild(dialog);
    var reader = {visit:visit, dialog:dialog, heading:heading, menuButton:menuButton, body:body, request:null, closing:false};
    activePolicy = reader;
    menuButton.onclick = function () { policyMenu(reader); heading.focus({preventScroll:true}); };
    reader.observer = new MutationObserver(function () {
      if (!visit.trigger.isConnected && activePolicy === reader) backToCheckout();
    });
    reader.observer.observe(document.body, {childList:true,subtree:true});
    dialog.addEventListener('cancel',function (e) { e.preventDefault(); backToCheckout(); });
    dialog.addEventListener('keydown',function (e) {
      if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); backToCheckout(); }
    });
    policyMenu(reader);
    dialog.showModal();
    back.focus({preventScroll:true});
  }

  function openPolicy(event, trigger, links) {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey ||
        typeof HTMLDialogElement === 'undefined' || !HTMLDialogElement.prototype.showModal) return;
    event.preventDefault();
    if (activePolicy) return;
    var visit = {id:++visitNumber+'-'+Date.now(), href:location.href, trigger:trigger, links:links, recorded:false};
    // Store only a UI marker. The URL and Stripe Elements stay with the original page.
    try { history.pushState({obCheckoutPolicy:visit.id},''); visit.recorded = true; } catch (_) {}
    lastPolicyVisit = visit;
    showPolicy(visit);
  }

  root.addEventListener('popstate',function (e) {
    var visit = lastPolicyVisit;
    if (!visit || location.href !== visit.href) {
      if (activePolicy) finishPolicy(false);
      lastPolicyVisit = null;
      return;
    }
    if (activePolicy) {
      // A policy-only Back must not reach the application's checkout teardown or router.
      e.stopImmediatePropagation();
      finishPolicy(true);
    } else if (e.state && e.state.obCheckoutPolicy === visit.id) {
      e.stopImmediatePropagation();
      if (visit.trigger.isConnected && visit.trigger.getClientRects().length) showPolicy(visit);
    }
  },true);
  root.addEventListener('pagehide',function () { finishPolicy(false); lastPolicyVisit = null; });

  function showSummary(container, disclosure, options) {
    if (!disclosure) {
      container.hidden = true; container.replaceChildren(); summaries.delete(container); return;
    }
    var terms = policyLink(disclosure.terms_url, policyOptions[1]);
    var slug = terms && terms.slug;
    var current = summaries.get(container);
    var basic = !!(options && options.storefront);
    if (current && basic && slug && current.slug === slug && !current.basic) return;
    var links = policyOptions.map(function (spec) { return policyLink(disclosure[spec[0]],spec); })
      .filter(function (link) { return link && link.slug === slug; });
    var seller = 'Sold by ' + disclosure.seller_name;
    if (disclosure.seller_country) seller += ' · ' + countryName(disclosure.seller_country);
    var provider = disclosure.service_provider_name !== disclosure.seller_name && disclosure.service_provider_name;
    var merchant = disclosure.payment_merchant_name !== disclosure.seller_name && disclosure.payment_merchant_name;
    var restriction = !(options && options.review) && disclosure.restriction_required && disclosure.restriction_text;
    var signature = JSON.stringify([basic,seller,provider,merchant,restriction,links]);
    if (current && current.signature === signature && container.firstChild) return;
    var row = element('div'); row.className = 'ob-purchase-footer-line';
    row.appendChild(element('span',seller));
    if (links.length) {
      var trigger = current && current.slug === slug && current.trigger || element('a','Terms and policies');
      trigger.href = terms.url; trigger.target = '_blank'; trigger.rel = 'noopener noreferrer';
      trigger.setAttribute('aria-haspopup','dialog');
      trigger.onclick = function (e) { openPolicy(e,trigger,links); };
      row.appendChild(trigger);
    }
    container.replaceChildren(row);
    if (provider) container.appendChild(element('p','Service provided by '+provider));
    if (merchant) container.appendChild(element('p','Payment collected by '+merchant));
    if (restriction) container.appendChild(element('p',restriction));
    container.classList.add('ob-purchase-summary'); container.hidden = false;
    summaries.set(container,{slug:slug,basic:basic,signature:signature,trigger:trigger});
  }

  function showSellerFooter(container, expert) {
    var slug = String(expert && expert.slug || '').toLowerCase();
    var name = expert && (expert.name || expert.display_name || expert.business_name);
    if (!name || !/^[a-z0-9][a-z0-9-]{1,62}$/.test(slug)) return showSummary(container,null);
    var query = '?expert=' + encodeURIComponent(slug);
    showSummary(container,{
      seller_name:name, terms_url:'/terms'+query, privacy_url:'/privacy'+query,
      cancellation_url:'/terms'+query+'#cancellation', contact_url:'/terms'+query+'#contact'
    },{storefront:true});
  }

  // Initial fields let a buyer complete the form in one step. Only the authenticated
  // order preview supplies the policy used to build the signed acknowledgement.
  var inlineControllers = new WeakMap();
  var actionDescriptionNumber = 0;
  var initialProtected = 'AT AX BE BG CY CZ DE DK EE ES FI FR GF GP GR HR HU IE IS IT LI LT LU LV MF MQ MT NL NO PL PT RE RO SE SI SK YT GB'.split(' ');
  var initialEarlyText = 'I ask the expert to start during my 14-day cancellation period. If I cancel after work starts, I may need to pay for the work already done. My right to cancel ends when the service is fully performed.';

  var scheduledEarlyText = 'I ask the expert to start the session at the scheduled time, even if it falls within a 14-day cancellation period. If I cancel after it starts, I may need to pay for work already done. Any such right to cancel ends when the session is complete.';
  var unknownEarlyText = 'I ask the expert to start now. If I have a 14-day right to cancel, I may need to pay for work already done if I cancel. That right ends when the service is fully performed.';

  function buyerCountry(disclosure) {
    var code = disclosure.buyer_country;
    return countries.includes(code) ? code : '';
  }

  function earlyConsent(disclosure) {
    var country = buyerCountry(disclosure);
    return !!disclosure.early_service && (!country || disclosure.protected_countries.includes(country));
  }

  function acknowledgementCopy(policy) {
    return [policy.restriction_required && policy.restriction_text,earlyConsent(policy) && policy.acknowledgement_text].filter(Boolean).join(' ');
  }

  function inlineError(code, message) {
    var error = new Error(message);
    error.code = code;
    return error;
  }

  function inlineTerms(container, options) {
    var prior = inlineControllers.get(container);
    if (!options) {
      if (prior) prior.release();
      inlineControllers.delete(container);
      container.replaceChildren(); container.hidden = true;
      return null;
    }
    // A signed preview or an existing buyer declaration can supply the country. The
    // storefront, IP geolocation and browser settings cannot establish buyer residence.
    var known = countries.includes(options.buyerCountry) ? options.buyerCountry : '';
    var earlyText = options.acknowledgementText || (options.scheduled ? scheduledEarlyText : known ? initialEarlyText : unknownEarlyText);
    var inputKey = JSON.stringify([!!options.earlyService,known,earlyText,options.restrictionText || '',options.contextKey || '']);
    var action = options.confirmButton || null;
    if (prior && prior.key === inputKey && prior.action === action) return prior.api;
    if (prior) prior.release();
    var policy = {early_service:!!options.earlyService,buyer_country:known,acknowledgement_text:earlyText,
      protected_countries:initialProtected,restriction_required:!!options.restrictionText,restriction_text:options.restrictionText || ''};
    var row = element(action ? 'p' : 'label');
    row.className = action ? 'ob-inline-action-text' : 'ob-inline-ack';
    var check = null;
    if (!action) {
      check = element('input'); check.type = 'checkbox';
      row.appendChild(check);
    }
    var label = element('span'); row.appendChild(label);
    var notice = element('p'); notice.className = 'ob-inline-feedback'; notice.setAttribute('role','alert');
    container.replaceChildren(row,notice);
    container.classList.add('ob-inline-terms');
    if (action) {
      row.id = 'ob-checkout-action-terms-' + (++actionDescriptionNumber);
      var describedBy = action.getAttribute('aria-describedby') || '';
      action.setAttribute('aria-describedby',(describedBy + ' ' + row.id).trim());
    }
    var clickPending = false;
    var clickVersion = 0;
    var lastEvent = null;
    function resetAction() {
      clickPending = false;
      clickVersion++;
    }
    function release() {
      resetAction();
      if (!action) return;
      var ids = (action.getAttribute('aria-describedby') || '').split(/\s+/).filter(function (id) { return id && id !== row.id; });
      if (ids.length) action.setAttribute('aria-describedby',ids.join(' '));
      else action.removeAttribute('aria-describedby');
    }
    function sync() {
      var copy = acknowledgementCopy(policy);
      if (copy !== label.textContent) {
        resetAction();
        if (check) check.checked = false;
      }
      label.textContent = copy; row.hidden = !copy;
      if (check) { check.disabled = !copy; check.required = !!copy; }
      notice.textContent = '';
      container.hidden = !copy;
    }
    if (check) check.onchange = function () { notice.textContent = ''; };
    function active() { return container.isConnected && (!action || action.isConnected) && inlineControllers.get(container) === record; }
    function issue(message, target) {
      container.hidden = false;
      notice.textContent = message;
      if (target) target.focus();
      return false;
    }
    function visible(node) {
      return node.getClientRects().length > 0 && !node.closest('[hidden],[inert]') && root.getComputedStyle(node).visibility === 'visible';
    }
    function confirmAction(event) {
      if (!action || !active() || !(event instanceof root.Event) || event.type !== 'click' || !event.isTrusted ||
          event.currentTarget !== action || lastEvent === event || action.matches(':disabled,[aria-disabled="true"]') ||
          !visible(action) || (!row.hidden && !visible(row))) return false;
      clickVersion++; clickPending = true; lastEvent = event;
      notice.textContent = '';
      return true;
    }
    function validate() {
      if (!active()) return false;
      if (action && !clickPending) return issue('Use the session button to continue.',action);
      if (check && !row.hidden && !check.checked) return issue('Confirm the checkout terms to continue.',check);
      return true;
    }
    function snapshot() {
      if (!active()) throw inlineError('checkout_inline_closed','Checkout changed. Please reopen it.');
      return {country:buyerCountry(policy),copy:label.textContent,accepted:action ? clickPending : !row.hidden && check.checked,version:clickVersion};
    }
    function beginSubmission() {
      var choice = snapshot();
      if (action) {
        if (!clickPending) {
          validate();
          throw inlineError('checkout_inline_review',notice.textContent);
        }
        clickPending = false;
      }
      return choice;
    }
    function acknowledge(disclosure, before) {
      var now = snapshot();
      policy = disclosure;
      sync();
      var needed = !row.hidden;
      if (action) {
        if (!before.accepted || before.version !== clickVersion || before.copy !== label.textContent) {
          issue('Review the updated terms and use the session button to continue.',action);
          throw inlineError('checkout_inline_review',notice.textContent);
        }
      } else {
        if (!validate()) throw inlineError('checkout_inline_review',notice.textContent);
        if (needed && (!before.accepted || !now.accepted || before.copy !== label.textContent)) {
          check.checked = false;
          issue('Review the updated checkout terms to continue.',check);
          throw inlineError('checkout_inline_review',notice.textContent);
        }
      }
      return {token:disclosure.token,country:buyerCountry(disclosure),accepted:needed && (action ? before.accepted : check.checked)};
    }
    var api = {validate:validate,snapshot:snapshot,beginSubmission:beginSubmission,acknowledge:acknowledge,confirmAction:confirmAction,resetAction:resetAction};
    var record = {key:inputKey,api:api,action:action,release:release};
    inlineControllers.set(container,record);
    sync();
    return api;
  }

  function review(disclosure, options) {
    return new Promise(function (resolve, reject) {
      if (activeReview) activeReview();
      var previousFocus = document.activeElement;
      var dialog = element('dialog');
      dialog.className = 'ob-purchase-review';
      var heading = element('h2', options.title || 'Review your purchase');
      heading.id = 'ob-purchase-review-title';
      dialog.setAttribute('aria-labelledby', heading.id);
      dialog.appendChild(heading);
      var summary = element('div');
      showSummary(summary, disclosure, {review:true});
      dialog.appendChild(summary);

      var row = element('label');
      row.className = 'ob-purchase-ack';
      var check = element('input'); check.type = 'checkbox';
      var text = element('span');
      row.append(check, text); dialog.appendChild(row);
      var buttons = element('div'); buttons.className = 'ob-purchase-actions';
      var back = element('button', 'Back'); back.type = 'button';
      var next = element('button', options.action || 'Continue to payment'); next.type = 'button';
      buttons.append(back, next); dialog.appendChild(buttons);
      var stopped = false;
      var watch;
      function stillCurrent() { return !(options.signal && options.signal.aborted) && (!options.current || options.current()); }
      function finish(accepted) {
        if (stopped) return;
        stopped = true;
        clearInterval(watch);
        if (options.signal) options.signal.removeEventListener('abort', cancel);
        root.removeEventListener('pagehide', cancel);
        root.removeEventListener('popstate', cancel);
        if (activeReview === cancel) activeReview = null;
        if (dialog.open) dialog.close();
        dialog.remove();
        if (previousFocus && previousFocus.isConnected) previousFocus.focus({preventScroll:true});
        if (accepted && stillCurrent()) resolve({token:disclosure.token, country:buyerCountry(disclosure), accepted:!row.hidden && check.checked});
        else reject(new Error('Checkout closed. You can continue when you’re ready.'));
      }
      function cancel() { finish(false); }
      function update() {
        text.textContent = acknowledgementCopy(disclosure);
        row.hidden = !text.textContent;
        next.disabled = !row.hidden && !check.checked;
      }
      check.onchange = update;
      next.onclick = function () { if (!next.disabled) finish(true); };
      back.onclick = cancel;
      dialog.addEventListener('cancel', function (e) { e.preventDefault(); cancel(); });
      if (!stillCurrent()) return cancel();
      activeReview = cancel;
      root.addEventListener('pagehide', cancel);
      root.addEventListener('popstate', cancel);
      if (options.signal) options.signal.addEventListener('abort', cancel, {once:true});
      watch = setInterval(function () { if (!stillCurrent()) cancel(); }, 300);
      update();
      document.body.appendChild(dialog);
      dialog.showModal();
    });
  }

  // Run the same authenticated order route for the preview and commit. Payment
  // controls only receive Stripe credentials after the server accepts this order.
  async function post(send, body, options) {
    options = options || {};
    function assertCurrent() {
      if ((options.signal && options.signal.aborted) || (options.current && !options.current())) throw new Error('Checkout changed. Please reopen it.');
    }
    assertCurrent();
    var inlineChoice = options.inline ? options.inline.beginSubmission() : null;
    var order = Object.assign({},body,{checkout_terms_mode:'inline_v2'});
    var response = await send(Object.assign({},order,{checkout_preview:true}));
    assertCurrent();
    if (options.raw && !response.ok) return response;
    var preview = options.raw ? await response.json() : response;
    if (!preview || !Object.prototype.hasOwnProperty.call(preview, 'checkout_disclosure')) throw new Error('Checkout details could not be verified. Please reopen checkout.');
    var disclosure = preview.checkout_disclosure;
    if (disclosure) {
      if (!disclosure.token || !disclosure.seller_name || (disclosure.early_service && (!Array.isArray(disclosure.protected_countries) || !disclosure.acknowledgement_text)) || (disclosure.restriction_required && !disclosure.restriction_text)) throw new Error('Checkout details could not be verified. Please reopen checkout.');
      if (options.display) options.display(disclosure);
      var acknowledgement = {token:disclosure.token};
      if (options.inline) acknowledgement = options.inline.acknowledge(disclosure,inlineChoice);
      else if (options.reviewOrder || earlyConsent(disclosure) || disclosure.restriction_required) acknowledgement = await review(disclosure, options);
      order.checkout_acknowledgement = acknowledgement;
    } else if (options.display) options.display(null);
    assertCurrent();
    var result = await send(order);
    if (!options.raw && result && disclosure) result.checkout_disclosure = result.checkout_disclosure || disclosure;
    return result;
  }
  root.OB_EXPERT_CHECKOUT = Object.freeze({post:post, inlineTerms:inlineTerms, showSummary:showSummary, showSellerFooter:showSellerFooter});
})(window);
