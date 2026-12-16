(function (root) {
  'use strict';
  var doc = root.document;
  var lite = root.__OB_PUBLIC_LITE__;
  var channels = ['chat', 'voice', 'video'];
  var last = null, request = null, attempt = 0;
  function target() {
    var slug = lite?.slug || root._currentExpert?.slug || root.__OB_PRELOADED_EXPERT__?.slug || root._currentExpertSlug || root._browseExpert;
    if (typeof slug !== 'string' || !/^[a-z0-9][a-z0-9-]{0,62}$/i.test(slug)) return '';
    var api = lite?.backend || root.obPublicLoaderApiBase?.() || root.OWNLYBIZ_API_URL || root._OB_BACKEND;
    if (!api) return '';
    var reader = !lite && root.obMarketplaceSelectedId?.();
    return api.replace(/\/$/, '') + '/api/experts/public-status/' + encodeURIComponent(slug) + '?live=1' + (reader ? '&reader=' + encodeURIComponent(reader) : '');
  }
  function visible() {
    return !doc.hidden && (lite || doc.querySelector('#view-4.active,#view-5.active .phone-screen.active#screen-PRESESS'));
  }
  function current() { return last && last.url === target() ? last.value : null; }
  function initialCheckPending() {
    var url = target();
    if (!url || last?.url === url) return false;
    if (visible() && request?.url !== url) refresh();
    return true;
  }
  function validate(value) {
    return value && ['available','busy','offline','unavailable'].includes(value.status) &&
      channels.every(function(ch) { return typeof value.channels?.[ch] === 'boolean'; }) ? value : null;
  }
  function copy(value) {
    if (!value) return 'Checking availability';
    if (value.status === 'busy') return 'Busy now';
    if (value.status === 'offline') return 'Offline';
    if (value.status === 'unavailable') return 'Unavailable now';
    return value.channels.chat && !value.channels.voice && !value.channels.video ? 'Chat available' : 'Available now';
  }
  function setText(node, text) { if (node && node.textContent !== text) node.textContent = text; }
  function render() {
    if (!visible()) return;
    var value = current(), label = copy(value);
    if (lite) {
      var pill = doc.querySelector('.ob-lite-status');
      pill?.classList.toggle('is-offline', value?.status !== 'available');
      setText(pill, label);
      setText(doc.querySelector('.ob-lite-kicker[data-live-status]'), label);
      doc.querySelectorAll('[data-live-channel]').forEach(function(btn) {
        var ch = btn.dataset.liveChannel, enabled = !!(lite.live[ch]?.offered && value?.channels[ch]);
        btn.disabled = !enabled;
        btn.classList.toggle('is-disabled', !enabled);
        btn.setAttribute('aria-disabled', String(!enabled));
        setText(btn.querySelector('.ob-lite-start'), enabled ? 'Start' : label === 'Busy now' ? label : 'Unavailable now');
      });
      return;
    }
    var view = doc.getElementById('view-4');
    if (!view) return;
    var status = value?.status || 'checking';
    if (view.dataset.obLiveCapacity !== status) view.dataset.obLiveCapacity = status;
    ['hero-status-text','nav-status-label','book-permin-status-copy'].forEach(function(id) { setText(doc.getElementById(id), label); });
    var heroLabel = doc.getElementById('ew-hero-cta');
    if (heroLabel) {
      if (value?.status === 'busy') {
        if (heroLabel.textContent !== 'View booking options') heroLabel.dataset.liveOriginal = heroLabel.textContent;
        setText(heroLabel, 'View booking options');
      } else if (heroLabel.dataset.liveOriginal) {
        if (heroLabel.textContent === 'View booking options') setText(heroLabel,heroLabel.dataset.liveOriginal);
        delete heroLabel.dataset.liveOriginal;
      }
    }
    if (doc.querySelector('#view-5.active #screen-PRESESS.active')) setText(doc.getElementById('presess-online-label'),label);
    doc.querySelectorAll('#nav-channel-btns button[onclick]').forEach(function(btn) {
      var ch = channels.find(function(ch) { return btn.getAttribute('onclick').includes(ch); });
      if (ch) {
        btn.toggleAttribute('data-live-blocked', !value?.channels[ch]);
        if (btn.inert !== !value?.channels[ch]) btn.inert = !value?.channels[ch];
      }
    });
  }
  function refresh(freshCheck) {
    var url = target();
    if (!url) return Promise.resolve(null);
    // A background poll may have sampled an open seat before the visitor clicked.
    if (!freshCheck && request && request.url === url) return request.promise;
    var controller = new AbortController();
    var timeout = root.setTimeout(function(){ controller.abort(); }, 6500);
    var pending = {url:url};
    request = pending;
    // Only display polls may join an existing lookup. A click always starts
    // a new check, even if the displayed answer is still being fetched.
    var requestUrl = freshCheck ? url : url + '&poll=1';
    pending.promise = root.fetch(requestUrl, {credentials:'omit',cache:'no-store',signal:controller.signal})
      .then(function(response) { return response.ok ? response.json() : null; })
      .then(function(body) { return validate(body?.live_availability); }, function(){ return null; })
      .then(function(value) {
        if (request !== pending || url !== target()) return null;
        var changed = last?.url !== url || JSON.stringify(last?.value) !== JSON.stringify(value);
        last = {url:url,value:value};
        render();
        if (changed && !lite && visible()) root.obRefreshBookSelectorCards?.();
        return value;
      }).finally(function() {
        root.clearTimeout(timeout);
        if (request === pending) request = null;
      });
    return pending.promise;
  }
  function message(value,ch) {
    if (!value) return 'I couldn’t check availability. Please try again.';
    if (value.status === 'busy') return 'This expert is busy. Check back soon or book a time for later.';
    if (value.status === 'offline') return 'This expert is offline. Check back later.';
    return 'A ' + ch + ' session is unavailable right now. Please choose another option.';
  }
  function inform(text) { if (root.toast) root.toast(text,'err'); else root.alert(text); }
  function guard(ch, proceed, denied) {
    var id = ++attempt;
    var url = target(), path = root.location.href, identity = root.OB_CLIENT_CONTEXT?.identityGeneration?.();
    var pane = doc.querySelector('.view-panel.active'), overlay = doc.getElementById('booking-overlay');
    var overlayState = overlay?.style.display, readerChannel = root.obLiveSessionChannel?.();
    return refresh(true).then(function(value) {
      if (id !== attempt || url !== target() || path !== root.location.href || identity !== root.OB_CLIENT_CONTEXT?.identityGeneration?.() ||
          pane !== doc.querySelector('.view-panel.active') || overlayState !== overlay?.style.display || readerChannel !== root.obLiveSessionChannel?.()) return;
      if (value?.status === 'available' && value.channels[ch]) return proceed();
      (denied || inform)(message(value,ch));
    });
  }
  root.OBLiveAvailability = {current:current,check:guard,render:render,initialCheckPending:initialCheckPending};
  function tick() { if (visible()) refresh(); }
  root.addEventListener('focus',tick);
  root.addEventListener('pageshow',tick);
  root.addEventListener('pagehide',function() { attempt++; request = null; last = null; });
  doc.addEventListener('visibilitychange',tick);
  if (!lite) {
    var view = doc.getElementById('view-4');
    if (view) {
      new MutationObserver(tick).observe(view,{attributes:true,attributeFilter:['class']});
      ['hero-status-text','nav-status-label','book-permin-status-copy','presess-online-label','ew-hero-cta'].forEach(function(id) {
        var node = doc.getElementById(id);
        if (node) new MutationObserver(render).observe(node,{childList:true});
      });
    }
  }
  root.setInterval(tick, 12000);
  tick();
})(window);
