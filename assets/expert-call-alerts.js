/* Browser-local incoming call preferences for the signed-in Expert dashboard. */
(function (root) {
  'use strict';
  const doc = root.document;
  const notices = new Map();
  let sound, principal = '', store, muted = false, enabled = false, permissionPending = false;
  let notificationError = '', workerRegistration, registeredIdentity = false;
  function identity() {
    const snapshot = root.OB_CLIENT_CONTEXT?.capture('expert-call-alerts');
    return snapshot?.role === 'expert' && snapshot.token && !snapshot.signal?.aborted &&
      /^\/dash(?:\/|$)/.test(root.location.pathname) ? snapshot.principal : '';
  }
  function key(name) { return 'ownlybiz:expert-call-alerts:' + principal + ':' + name; }
  function read(name) { try { return store?.getItem(key(name)); } catch (_) { return null; } }
  function save(name, value) { try { store?.setItem(key(name), value); } catch (_) {} }
  function closeNotice(sid) {
    const item = notices.get(sid);
    if (!item) return;
    notices.delete(sid);
    clearTimeout(item.timer);
    if (item.notice) item.notice.close();
    if (item.worker) item.worker.postMessage({type:'close-call-alert', tag:item.tag});
  }
  function clearNotices() { [...notices.keys()].forEach(closeNotice); }
  function sync() {
    const next = identity();
    if (next === principal) return;
    clearNotices();
    principal = next;
    try { store = root.obAuthStorageIsSessionOnly?.() ? root.sessionStorage : root.localStorage; }
    catch (_) { store = null; }
    muted = !!next && read('sound') === 'off';
    enabled = !!next && read('notifications') === 'on';
    notificationError = '';
    permissionPending = false;
    if (sound) {
      sound.reset();
      sound.setMuted(muted);
    }
    paint();
  }
  function prime(gesture) {
    sync();
    if (!principal || !sound || muted || sound.audioReady()) return;
    const state = sound.state();
    if (state.unsupported || (!gesture && state.attempted)) return;
    sound.armForOnline();
  }
  function toggleSound() {
    sync();
    if (!principal || !sound) return;
    muted = !sound.state().muted;
    save('sound', muted ? 'off' : 'on');
    sound.setMuted(muted);
    if (!muted) sound.enableSound();
  }
  function supported() { return !!root.isSecureContext && typeof root.Notification?.requestPermission === 'function'; }
  function state() {
    const permission = supported() ? root.Notification.permission : '';
    if (!permission) return ['Browser call alerts unavailable', 'This browser does not support call notifications here.', true];
    if (permission === 'denied') return ['Browser call alerts blocked', 'Allow notifications in your browser’s site settings to enable them here.', true];
    if (permissionPending) return ['Waiting for permission…', 'Choose Allow in your browser to turn on call alerts.', true];
    if (enabled && permission === 'granted') return ['Turn off browser call alerts', notificationError || 'On in this browser while your dashboard is open in another tab or window.', false];
    return ['Enable browser call alerts', notificationError || 'Get an alert for incoming sessions while your dashboard is open in another tab or window.', false];
  }
  function paint(container) {
    const [label, detail, disabled] = state();
    const scope = container || doc;
    scope.querySelectorAll('[data-ob-browser-call-alerts]').forEach(button => {
      button.textContent = label;
      button.disabled = disabled || !principal;
      button.setAttribute('aria-pressed', String(enabled && supported() && root.Notification.permission === 'granted'));
      button.title = detail;
    });
    scope.querySelectorAll('[data-ob-browser-call-alert-status]').forEach(node => { node.textContent = detail; });
  }
  function worker() {
    if (!root.navigator.serviceWorker) return Promise.reject(new Error('Service worker unavailable'));
    if (!workerRegistration) {
      workerRegistration = root.navigator.serviceWorker.register('/assets/call-alert-worker.js').then(reg => {
        if (reg.active) return reg.active;
        const installing = reg.installing || reg.waiting;
        if (!installing) throw new Error('Call alert worker unavailable');
        return new Promise((resolve, reject) => {
          function changed() {
            if (installing.state === 'activated' || installing.state === 'redundant') {
              installing.removeEventListener('statechange', changed);
              if (installing.state === 'activated') resolve(installing);
              else reject(new Error('Call alert worker unavailable'));
            }
          }
          installing.addEventListener('statechange', changed);
          changed();
        });
      }).catch(error => { workerRegistration = null; throw error; });
    }
    return workerRegistration;
  }
  async function toggleBrowserAlerts() {
    sync();
    const owner = principal;
    if (!owner || !supported() || permissionPending || root.Notification.permission === 'denied') return;
    notificationError = '';
    if (enabled && root.Notification.permission === 'granted') {
      enabled = false; save('notifications','off'); clearNotices(); paint(); return;
    }
    permissionPending = true;
    paint();
    try {
      const result = root.Notification.permission === 'granted' ? 'granted' : await root.Notification.requestPermission();
      if (identity() !== owner) return;
      enabled = result === 'granted';
      save('notifications',enabled ? 'on' : 'off');
      if (!enabled && result === 'default') notificationError = 'Permission was dismissed. Choose Enable to try again.';
    } catch (_) {
      if (identity() === owner) notificationError = 'Your browser could not enable notifications. Check its site settings.';
    } finally {
      if (principal === owner) { permissionPending = false; paint(); }
    }
  }
  function pending(sid) {
    return root._obExpertRealtime?.pendingRequestsById?.[sid];
  }
  function canReview(sid, owner, until) {
    return !!owner && owner === identity() && enabled && root.Notification?.permission === 'granted' &&
      Date.now() < until && !!pending(sid);
  }
  function review(sid, owner, until) {
    if (!canReview(sid,owner,until)) return;
    root.focus();
    root.obExpertWorkspaceReviewPending?.(sid);
  }
  function requestExpiry(session) {
    return Date.now() + Math.min(90, root._requestExpirySeconds({session})) * 1000;
  }
  function alreadyAlerted(sid, until) {
    let seen = [];
    try { seen = JSON.parse(read('recent') || '[]').filter(item => Array.isArray(item) && item[1] > Date.now()); } catch (_) {}
    if (seen.some(item => item[0] === sid)) return true;
    save('recent', JSON.stringify(seen.slice(-31).concat([[sid,until]])));
    return false;
  }
  async function incoming(owner, sid) {
    sync();
    if (!principal || !enabled || !supported() || root.Notification.permission !== 'granted' ||
        (!doc.hidden && doc.hasFocus()) || notices.has(sid) || owner !== root._obExpertRealtime) return;
    const record = owner.pendingRequestsById?.[sid], session = record?.session;
    if (!session || (session.status && session.status !== 'pending') || typeof root._requestExpirySeconds !== 'function') return;
    const account = root.obAuthPrincipalFingerprint?.(root.OB_CLIENT_CONTEXT.token());
    if (session.expert_id && (!account || String(session.expert_id) !== String(JSON.parse(account)[0]))) return;
    const until = requestExpiry(session);
    if (until <= Date.now() || alreadyAlerted(sid,until)) return;
    const current = principal;
    const channel = String(session.channel || record.event?.channel || 'chat');
    const title = channel === 'video' ? 'Incoming video call' : channel === 'voice' ? 'Incoming voice call' : 'Incoming chat request';
    const tag = 'ownlybiz-call-' + sid;
    const item = {tag, timer:setTimeout(() => closeNotice(sid), until-Date.now())};
    notices.set(sid,item);
    try {
      const n = new root.Notification(title,{body:'Open your Ownlybiz dashboard to review the request.',tag,silent:true});
      item.notice = n;
      n.onclick = event => { event?.preventDefault(); review(sid,current,until); closeNotice(sid); };
    } catch (_) {
      // Mobile browsers that reject page notifications use their service-worker API.
      try {
        const active = await worker();
        if (notices.get(sid) !== item || identity() !== current || !enabled || !pending(sid) || Date.now() >= until) return;
        item.worker = active;
        active.postMessage({type:'show-call-alert',title,tag,sid,owner:current,until});
      } catch (_) {
        if (identity() === current) { notificationError = 'This browser could not display call notifications. Check its notification settings.'; paint(); }
      }
    }
  }
  root.navigator.serviceWorker?.addEventListener('message', e => {
    const m=e.data;
    if (!m || notices.get(m.sid)?.worker !== e.source) return;
    if (m.type === 'check-call-alert') e.ports[0]?.postMessage(canReview(m.sid,m.owner,m.until));
    if (m.type === 'review-call-alert') { review(m.sid,m.owner,m.until); closeNotice(m.sid); }
  });
  function attach(requestSound) {
    sound = requestSound;
    if (!registeredIdentity && root.OB_CLIENT_CONTEXT?.register) {
      registeredIdentity = true;
      root.OB_CLIENT_CONTEXT.register('expert-call-alerts',{
        teardown:clearNotices, changed:() => { sync(); prime(false); }
      });
    }
    sync(); prime(false);
  }
  root.addEventListener('storage',e => {
    sync();
    if (!principal || (e.key && e.key !== key('notifications') && e.key !== key('sound'))) return;
    muted = read('sound') === 'off'; enabled = read('notifications') === 'on';
    sound?.setMuted(muted); if (!enabled) clearNotices(); prime(false); paint();
  });
  function onGesture(e) {
    if (e.isTrusted && !e.target?.closest?.('[data-ob-call-sound]')) prime(true);
  }
  doc.addEventListener('pointerup',onGesture,true);
  doc.addEventListener('click',onGesture,true);
  doc.addEventListener('keydown',onGesture,true);
  doc.addEventListener('click',e => {
    if (e.target?.closest?.('[data-ob-browser-call-alerts]')) toggleBrowserAlerts();
  });
  root.addEventListener('ownlybiz:dashboard-ready',() => { prime(false); paint(); });
  root.addEventListener('focus',() => { if (principal) paint(); });
  root.addEventListener('pagehide',clearNotices);
  root.OB_EXPERT_CALL_ALERTS = {attach,toggleSound,prime,paint,incoming,closeNotice,clearNotices,
    resetSoundPreference:() => { clearNotices(); if (principal && sound) sound.setMuted(muted); },
    shouldPollInBackground:() => {
      sync();
      return !!principal && (sound?.audioReady() || (enabled && supported() && root.Notification.permission === 'granted'));
    }};
})(window);
