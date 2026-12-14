/* Participant-private attachments and live viewport. No billing, RTC, text outbox or AI calls. */
(function (root) {
  'use strict';
  if (root.OBSessionConversation) return;
  var doc = root.document;
  var stores = new Map(), views = [], sockets = new WeakSet(), downloads = new Map();
  var currentKey = '', settingsOwner = null, settings = null, settingsBusy = false;
  var savedPageY = null, frame = 0, fetchTick = 0, observer, historyView = null, historyReturnFocus = null;
  var photoViewer = null, photoHistory = null, retiredPhotoHistory = new Map();
  var PHOTO_HISTORY_KEY = '__obSessionPhotoViewerV1';
  var SUPPORTED = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
  var ACCEPT = '.jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf';
  function text(value) { return value == null ? '' : String(value); }
  function node(id) { return doc.getElementById(id); }
  function make(tag, name, value) { var el = doc.createElement(tag); if (name) el.className = name; if (value != null) el.textContent = text(value); return el; }
  function setClass(el, name, yes) { if (el.classList.contains(name) !== !!yes) el.classList.toggle(name, !!yes); }
  function button(label, action, name) { var el = make('button', name, label); el.type = 'button'; el.addEventListener('click', action); return el; }
  function visible(el) { return !!(el && !el.hidden && root.getComputedStyle(el).display !== 'none' && el.getClientRects().length); }
  function owner() {
    try {
      if (root.obIsMiniSuiteRoute && root.obIsMiniSuiteRoute()) { var mini = root.OB_MINI_SESSION_FILES, snapshot = mini && mini.capture(); return snapshot && mini.isCurrent(snapshot) ? {role:'mini',principal:snapshot.principalKey,identityGeneration:snapshot.generation,credentialGeneration:snapshot.generation,token:snapshot.token,mini:snapshot} : null; }
      var api = root.OB_CLIENT_CONTEXT, context = api && api.capture('session-attachments');
      return context && context.token && context.principal && /^(client|expert)$/.test(context.role) && api.isCurrent(context, {exactCredential: true}) ? context : null;
    } catch (_) { return null; }
  }
  function ownerCurrent(context) { try { if (context && context.mini) return !!(root.OB_MINI_SESSION_FILES && root.OB_MINI_SESSION_FILES.isCurrent(context.mini)); return !!(context && root.OB_CLIENT_CONTEXT && root.OB_CLIENT_CONTEXT.isCurrent(context, {exactCredential: true})); } catch (_) { return false; } }
  function ownerKey(context) { return context ? [context.principal, context.identityGeneration, context.credentialGeneration].join('|') : ''; }
  function ownId(context) { try { if (context.mini) return text(root.OB_MINI_SESSION_FILES.senderId()); var part = context.token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'); return text(JSON.parse(root.atob(part)).id); } catch (_) { return ''; } }
  function active(context, media) {
    if (!context) return null;
    if (context.role === 'mini') { var miniSession = root.OB_MINI_SESSION_FILES && root.OB_MINI_SESSION_FILES.session(); return miniSession && miniSession.id ? {sid:text(miniSession.id),session:miniSession} : null; }
    if (context.role === 'expert') {
      var runtime = root._obExpertRealtime;
      var sid = text(runtime && (media ? runtime.rtcSessionId : runtime.focusedRoomId)), room = runtime && runtime.roomsById && runtime.roomsById[sid];
      return sid && room && room.session ? {sid: sid, session: room.session} : null;
    }
    var session = root._obClientSessionSnapshot || {}, id = text(session.id || session.session_id);
    var liveId = text(root._obActiveSessId || root._sessId);
    return id && id === liveId ? {sid: id, session: session} : null;
  }
  function base() {
    var url = text(root.OWNLYBIZ_API_URL || root._OB_BACKEND).replace(/\/+$/, '');
    if (!/^https?:\/\//.test(url)) throw new Error('Session service is unavailable. Refresh to try again.');
    return url;
  }
  function getStore(context, sid) {
    var key = ownerKey(context) + '|' + sid;
    if (!stores.has(key)) stores.set(key, {key: key, owner: context, sid: sid, loaded: false, enabled: false, can_upload: false, attachments: [], loading: false, pending: null, retryAt: 0, sequence: 0, lastLoaded: 0, draft: null, error: '', usage: {}, limits: {photo_bytes: 10485760, file_bytes: 20971520, max_files: 20, max_session_bytes: 104857600}});
    return stores.get(key);
  }
  function current(store) { return !!(store && stores.get(store.key) === store && ownerCurrent(store.owner)); }
  function projected(view, store) { return current(store) && view.store === store && view.key === store.key; }
  async function request(path, context, options) {
    options = options || {};
    if (!ownerCurrent(context)) throw new Error('Sign in again to view session files.');
    var controller = new AbortController(), abort = function () { controller.abort(); };
    var timer = setTimeout(abort, 15000);
    if (context.signal) context.signal.addEventListener('abort', abort, {once: true});
    try {
      var response = await root.fetch(base() + path, {method: options.method || 'GET', signal: controller.signal, cache: 'no-store', headers: {'Authorization': 'Bearer ' + context.token, 'Content-Type': 'application/json'}, body: options.body ? JSON.stringify(options.body) : undefined});
      var data = await response.json().catch(function(error){if(response.ok)throw error;return {};});
      if (!ownerCurrent(context)) throw new Error('Your account changed.');
      if (!response.ok) { var error = new Error(data.error || 'Could not load session files. Try again.'); error.status = response.status; if(response.status===429)error.retryAt=root.OB_HTTP_RETRY.retryAt(response.headers && response.headers.get('Retry-After')); throw error; }
      return data;
    } finally { clearTimeout(timer); if (context.signal) context.signal.removeEventListener('abort', abort); }
  }
  function endpoint(store) { return '/api/sessions/' + encodeURIComponent(store.sid) + '/attachments'; }
  function bytes(value) { return value >= 1048576 ? (value / 1048576).toFixed(value % 1048576 ? 1 : 0) + ' MB' : Math.max(1, Math.ceil(value / 1024)) + ' KB'; }
  function time(value) { var n = Number(value); return Number.isFinite(n) ? n * (n < 100000000000 ? 1000 : 1) : Date.parse(value) || 0; }
  function date(value) { var ms = time(value); return ms ? new Date(ms).toLocaleDateString(undefined, {month: 'short', day: 'numeric'}) : ''; }
  function expire(file) { return file.expired === true || (time(file.expires_at) > 0 && time(file.expires_at) <= Date.now()); }
  function fileType(file) { var supplied=text(file&&file.type).toLowerCase(); if(supplied)return supplied; var extension=text(file&&file.name).toLowerCase().split('.').pop();return {jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',pdf:'application/pdf'}[extension]||''; }
  function validate(file, store) {
    if (!file || !file.size) return 'Choose a non-empty photo or PDF.';
    var mime=fileType(file);
    if (SUPPORTED.indexOf(mime) < 0) return /heic|heif/i.test(file.type + ' ' + file.name) ? 'This photo is HEIC. Choose or export a JPEG, PNG or WebP photo, then try again.' : 'Choose a JPEG, PNG or WebP photo, or a PDF document.';
    var limit = mime === 'application/pdf' ? store.limits.file_bytes : store.limits.photo_bytes;
    if (file.size > limit) return (mime === 'application/pdf' ? 'PDFs must be 20 MB or smaller.' : 'Photos must be 10 MB or smaller.');
    if (Number(store.usage.files || 0) >= Number(store.limits.max_files || 20)) return 'This session has reached its 20-file limit.';
    if (Number(store.usage.bytes || 0) + file.size > Number(store.limits.max_session_bytes || 104857600)) return 'This session has reached its 100 MB file allowance.';
    return '';
  }
  function beforeAppend(box) { return box ? {top: box.scrollTop, follow: box.scrollHeight - box.clientHeight - box.scrollTop < 72} : null; }
  function afterAppend(box, state, mine) {
    if (!box) return;
    if (!state || state.follow || mine) { box.scrollTop = box.scrollHeight; if (box._obNewButton) box._obNewButton.hidden = true; }
    else { box.scrollTop = state.top; if (box._obNewButton) box._obNewButton.hidden = false; }
  }
  function manageLog(box) {
    if (!box || box._obScrollManaged) return;
    box._obScrollManaged = true; box.classList.add('ob-conversation-log');
    var jump = button('New messages ↓', function () { box.scrollTop = box.scrollHeight; jump.hidden = true; }, 'ob-new-messages'); jump.hidden = true; box.parentNode.appendChild(jump); box._obNewButton = jump;
    ['wheel','touchmove','pointerdown'].forEach(function(type){box.addEventListener(type,function(){box._obUserScrollRevision=Number(box._obUserScrollRevision||0)+1;},{passive:true});});
    box.addEventListener('scroll', function () { if (box.scrollHeight - box.clientHeight - box.scrollTop < 72) jump.hidden = true; }, {passive: true});
  }
  function autoSize(input) {
    if (!input || input.tagName !== 'TEXTAREA') return;
    var box = input.closest('#a4-chat-ui,#a3-chat-ui,#expert-chat-area'), log = box && box.querySelector('.ob-conversation-log'), state = beforeAppend(log);
    input.style.height = '44px'; input.style.height = Math.min(124, Math.max(44, input.scrollHeight)) + 'px';
    if (state && state.follow) log.scrollTop = log.scrollHeight;
  }
  function composerBar(input) { return input && (input.closest('#ob-expert-chat-composer') || input.parentNode); }
  function bindComposer(input) {
    if (!input || input._obConversationBound) return;
    input._obConversationBound = true; var bar = composerBar(input); bar.classList.add('ob-conversation-composer');
    input.addEventListener('input', function () { autoSize(input); });
    input.addEventListener('focus', scheduleViewport);
    input.addEventListener('blur', scheduleViewport);
    // Existing text handlers remain authoritative. Stop IME/Shift+Enter before their legacy document listeners.
    input.addEventListener('keydown', function (event) { if (event.key === 'Enter' && (event.isComposing || event.keyCode === 229 || event.shiftKey)) event.stopImmediatePropagation(); }, true);
    var send = bar.querySelector('.chat-send,#expert-chat-send');
    if (send) {
      send.addEventListener('pointerdown', function (event) { if (doc.activeElement === input && event.button === 0) event.preventDefault(); });
      send.addEventListener('click', function () { root.requestAnimationFrame(function () { autoSize(input); }); });
    }
    autoSize(input);
  }
  function captureFile(view, file) {
    var store = view.store;
    if (!projected(view, store) || !store.can_upload) return;
    var problem = validate(file, store);
    if (problem) { store.selectionError = problem; renderStore(store); return; }
    store.selectionError = '';
    discard(store);
    store.draft = {file: file, uploadId: root.crypto && root.crypto.randomUUID ? root.crypto.randomUUID() : 'upload-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2), preview: fileType(file).indexOf('image/') === 0 ? root.URL.createObjectURL(file) : '', state: 'ready', progress: 0, error: '', xhr: null};
    renderStore(store);
  }
  function discard(store) {
    if (!store || !store.draft) return;
    var draft = store.draft; store.draft = null;
    if (draft.xhr) draft.xhr.abort();
    if (draft.preview) root.URL.revokeObjectURL(draft.preview);
    store.draft = null;
  }
  function discardUnprojectedDrafts() {
    stores.forEach(function (store) {
      if (store.draft && !views.some(function (view) { return !view.readonly && view.store === store; })) discard(store);
    });
  }
  function reset() {
    closePhoto(false);
    closeHistory(false);
    stores.forEach(function (store) { discard(store); store.sequence++; }); stores.clear();
    downloads.forEach(function (entry) { if (entry.url) root.URL.revokeObjectURL(entry.url); if (entry.controller) entry.controller.abort(); }); downloads.clear();
    views.forEach(function (view) { view.key = ''; view.store = null; view.pick.hidden = true; view.draft.hidden = true; view.tiles.forEach(function (tile) { tile.remove(); }); view.tiles.clear(); if (view.drawer) view.drawer.hidden = true; });
    currentKey = ''; settingsOwner = null; settings = null; settingsBusy = false;
    if (node('ob-session-files-enabled')) { node('ob-session-files-enabled').checked = false; node('ob-session-files-enabled').disabled = true; }
  }
  function load(store, force) {
    if (!current(store)) return Promise.resolve();
    if (store.pending) return store.pending;
    if (Date.now() < (store.retryAt || 0) || (!force && Date.now() - store.lastLoaded < 5000)) return Promise.resolve();
    store.loading = true; var sequence = ++store.sequence;
    store.pending = (async function(){
      try {
        var data = await request(endpoint(store), store.owner);
        if (!current(store) || sequence !== store.sequence) return;
        store.retryAt = 0;
        store.loaded = true; store.enabled = data.enabled === true; store.can_upload = data.can_upload === true; store.ai_interpretation = data.ai_interpretation === true; store.automated_replies = data.automated_replies === true;
        store.attachments = Array.isArray(data.attachments) ? data.attachments : []; store.usage = data.usage || {}; store.limits = Object.assign({}, store.limits, data.limits || {}); store.error = '';
        var draft = store.draft, found = draft && store.attachments.some(function (file) { return file.client_upload_id === draft.uploadId; });
        if (found) discard(store);
        else if (draft && draft.state === 'checking') { draft.state = 'error'; draft.error = 'Upload was not confirmed. Retry safely, or remove this file.'; }
      } catch (error) { if (current(store) && sequence === store.sequence) { if(error.status===429)store.retryAt=error.retryAt; store.error = error.message || 'Could not load files. Try again.'; } }
      finally { if (current(store) && sequence === store.sequence) { store.loading = false; store.pending = null; store.lastLoaded = Date.now(); renderStore(store); } }
    })();
    return store.pending;
  }
  function upload(view) {
    var store = view.store, draft = store && store.draft;
    if (!projected(view, store) || !draft || !store.can_upload || draft.state === 'uploading' || draft.state === 'checking') return;
    var problem = validate(draft.file, store);
    if (problem) { draft.state = 'error'; draft.error = problem; renderStore(store); return; }
    draft.state = 'uploading'; draft.error = ''; draft.progress = 0;
    var xhr = new XMLHttpRequest(); draft.xhr = xhr; xhr.open('POST', base() + endpoint(store)); xhr.setRequestHeader('Authorization', 'Bearer ' + store.owner.token); xhr.timeout = 120000;
    var abortedByIdentity = function () { xhr.abort(); };
    if (store.owner.signal) store.owner.signal.addEventListener('abort', abortedByIdentity, {once: true});
    xhr.upload.onprogress = function (event) { if (current(store) && store.draft === draft && event.lengthComputable) { draft.progress = Math.min(99, Math.round(event.loaded / event.total * 100)); renderStore(store); } };
    xhr.onload = function () {
      if (!current(store) || store.draft !== draft) return;
      var data = {}; try { data = JSON.parse(xhr.responseText); } catch (_) {}
      if (xhr.status >= 200 && xhr.status < 300 && data.attachment) { store.attachments = store.attachments.filter(function (file) { return file.id !== data.attachment.id; }).concat([data.attachment]); draft.xhr = null; discard(store); renderStore(store, true); load(store, true); }
      else { draft.xhr = null; draft.state = 'error'; draft.error = data.error || 'File was not sent. Try again.'; if (xhr.status === 403 || xhr.status === 409) load(store, true); renderStore(store); }
    };
    function uncertain() { if (!current(store) || store.draft !== draft) return; draft.xhr = null; draft.state = 'checking'; draft.error = 'Checking whether the file arrived…'; renderStore(store); load(store, true); }
    xhr.onerror = uncertain; xhr.ontimeout = uncertain; xhr.onabort = uncertain;
    xhr.onloadend = function () { if (store.owner.signal) store.owner.signal.removeEventListener('abort', abortedByIdentity); };
    var form = new FormData(); form.append('file', draft.file, draft.file.name); form.append('client_upload_id', draft.uploadId); xhr.send(form); renderStore(store);
  }
  function cancel(view) {
    var store = view.store, draft = store && store.draft;
    if (!projected(view, store) || !draft) return;
    if (draft.state === 'uploading' && draft.xhr) { draft.xhr.abort(); return; }
    discard(store); renderStore(store);
  }
  async function download(store, file, imageNode, status) {
    if (!current(store) || expire(file)) return;
    var expected = endpoint(store) + '/' + encodeURIComponent(text(file.id)) + '/content';
    if (text(file.content_path) !== expected) { if (status) status.textContent = 'This file link is unavailable.'; return; }
    var key = store.key + '|' + file.id, cached = downloads.get(key);
    if (cached && cached.url) { if (imageNode && imageNode.isConnected) imageNode.src = cached.url; else if (!imageNode) saveBlob(cached.url, file.name); return; }
    if (cached && cached.promise) { var result = await cached.promise; if (current(store) && !expire(file) && cached.url) { if (imageNode && imageNode.isConnected) imageNode.src = cached.url; else if (!imageNode) saveBlob(cached.url, file.name); } return result; }
    var controller = new AbortController(), entry = {controller: controller}; downloads.set(key, entry);
    var abort = function () { controller.abort(); }; if (store.owner.signal) store.owner.signal.addEventListener('abort', abort, {once: true});
    var timer = setTimeout(abort, 30000);
    entry.promise = (async function () {
      try {
        var response = await root.fetch(base() + expected, {headers: {'Authorization': 'Bearer ' + store.owner.token}, signal: controller.signal, cache: 'no-store'});
        if (!response.ok) { var failure = new Error(response.status === 410 ? 'This file has expired.' : 'Could not download. Try again.'); failure.status = response.status; throw failure; }
        var blob = await response.blob(); if (!current(store)) return;
        if (expire(file)) throw new Error('This file has expired.');
        if (blob.size > 20971520 || blob.size === 0) throw new Error('This file is unavailable.');
        entry.url = root.URL.createObjectURL(blob);
        if (imageNode && imageNode.isConnected) imageNode.src = entry.url; else if (!imageNode) saveBlob(entry.url, file.name);
        if (status) status.textContent = '';
      } catch (error) { downloads.delete(key); var problem = {error: error.message || 'Could not download. Try again.', expired: error.status === 410 || expire(file)}; if (current(store) && status) status.textContent = problem.error; return problem; }
      finally { clearTimeout(timer); if (store.owner.signal) store.owner.signal.removeEventListener('abort', abort); entry.promise = null; }
    })();
    return await entry.promise;
  }
  function saveBlob(url, name) { var link = make('a'); link.href = url; link.download = text(name || 'session-file'); link.rel = 'noopener'; doc.body.appendChild(link); link.click(); link.remove(); }
  function photoStateId(state) { return state && typeof state === 'object' ? text(state[PHOTO_HISTORY_KEY]) : ''; }
  function samePhotoState(left, right) { try { return JSON.stringify(left) === JSON.stringify(right); } catch (_) { return false; } }
  function retirePhotoHistory(entry) {
    if (!entry) return;
    retiredPhotoHistory.set(entry.id, entry);
    if (retiredPhotoHistory.size > 20) retiredPhotoHistory.delete(retiredPhotoHistory.keys().next().value);
  }
  function restorePhotoBackground(viewer) {
    viewer.background.forEach(function (item) { if (item.el.isConnected) item.el.inert = item.inert; });
    viewer.background = [];
  }
  function mountPhoto(viewer) {
    var target = doc.fullscreenElement || doc.body;
    if (viewer.overlay.parentNode === target) return;
    restorePhotoBackground(viewer);
    target.appendChild(viewer.overlay);
    // A body overlay cannot appear above native fullscreen. Keep the modal in
    // that root and inert its sibling branches, never its own ancestor.
    Array.from(target.children).forEach(function (el) {
      if (el !== viewer.overlay && !/^(SCRIPT|STYLE|LINK)$/.test(el.tagName)) { viewer.background.push({el: el, inert: el.inert}); el.inert = true; }
    });
  }
  function destroyPhoto(restoreFocus) {
    var viewer = photoViewer; if (!viewer) return;
    photoViewer = null; clearTimeout(viewer.expiryTimer); viewer.image.removeAttribute('src'); viewer.overlay.remove();
    restorePhotoBackground(viewer);
    if (restoreFocus !== false && projected(viewer.view, viewer.store) && viewer.returnFocus && viewer.returnFocus.isConnected) viewer.returnFocus.focus({preventScroll: true});
  }
  function closePhoto(restoreFocus) {
    destroyPhoto(restoreFocus);
    var entry = photoHistory; if (!entry || entry.closing) return;
    if (root.location.href !== entry.url || photoStateId(root.history.state) !== entry.id) { retirePhotoHistory(entry); photoHistory = null; return; }
    entry.closing = true;
    try { root.history.back(); }
    catch (_) { root.history.replaceState(entry.baseState, '', entry.url); retirePhotoHistory(entry); photoHistory = null; }
  }
  function photoPopState(event) {
    var entry = photoHistory, arrived = photoStateId(event.state);
    if (entry && root.location.href === entry.url && !arrived && samePhotoState(event.state, entry.baseState)) {
      // Only consume our own same-document viewer entry, before the legacy route handlers.
      event.stopImmediatePropagation(); photoHistory = null; retirePhotoHistory(entry); destroyPhoto(true); return;
    }
    if (entry) { photoHistory = null; retirePhotoHistory(entry); destroyPhoto(false); }
    var retired = retiredPhotoHistory.get(arrived);
    if (retired && root.location.href === retired.url) {
      // Forward never reopens a private image or reroutes the live conversation.
      if (ownerKey(owner()) === retired.ownerKey) event.stopImmediatePropagation();
      root.history.replaceState(retired.baseState, '', retired.url);
    }
  }
  function photoCurrent(viewer) {
    return photoViewer === viewer && projected(viewer.view, viewer.store) && visible(viewer.view.host) && !expire(viewer.file) && viewer.store.attachments.some(function (file) { return text(file.id) === text(viewer.file.id) && !expire(file); });
  }
  function fitPhoto() {
    if (!photoViewer) return;
    mountPhoto(photoViewer);
    var vv = root.visualViewport, style = photoViewer.overlay.style;
    style.top = (vv ? vv.offsetTop : 0) + 'px'; style.left = (vv ? vv.offsetLeft || 0 : 0) + 'px';
    style.width = (vv ? vv.width || root.innerWidth : root.innerWidth) + 'px'; style.height = (vv ? vv.height : root.innerHeight) + 'px';
  }
  function photoFullscreenChanged() {
    var viewer = photoViewer;
    if (!viewer) return;
    if (!photoCurrent(viewer)) { closePhoto(false); return; }
    fitPhoto();
    if (!doc.activeElement || !viewer.overlay.contains(doc.activeElement)) viewer.close.focus({preventScroll: true});
  }
  async function loadPhoto(viewer, retry) {
    if (!photoCurrent(viewer)) return;
    viewer.status.textContent = 'Loading photo…'; viewer.retry.hidden = true; viewer.image.hidden = true;
    if (retry) {
      var key = viewer.store.key + '|' + viewer.file.id, cached = downloads.get(key);
      if (cached && !cached.promise) { if (cached.url) root.URL.revokeObjectURL(cached.url); downloads.delete(key); }
      viewer.image.removeAttribute('src');
    }
    var result = await download(viewer.store, viewer.file, viewer.image, viewer.status);
    if (!photoCurrent(viewer)) return;
    if (!viewer.image.getAttribute('src')) { viewer.status.textContent = result && result.error || 'Could not load this photo. Try again.'; viewer.retry.hidden = !!(result && result.expired); }
  }
  function openPhoto(view, store, file, returnFocus) {
    if (!projected(view, store) || expire(file) || text(file.mime).indexOf('image/') !== 0 || (photoHistory && photoHistory.closing)) return;
    if (photoViewer) destroyPhoto(false);
    if (!photoHistory) {
      var entry = {id: 'photo-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2), url: root.location.href, baseState: root.history.state, ownerKey: ownerKey(store.owner), closing: false};
      var state = Object.assign({}, entry.baseState && typeof entry.baseState === 'object' ? entry.baseState : {}); state[PHOTO_HISTORY_KEY] = entry.id;
      // Keep this synchronous in the photo click gesture, including while its private fetch is pending.
      try { root.history.pushState(state, '', entry.url); photoHistory = entry; } catch (_) { /* The visible close control still works if history is unavailable. */ }
    }
    var overlay = make('div', 'ob-photo-viewer ob-files-ui'), dialog = make('section', 'ob-photo-viewer-dialog');
    dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true'); dialog.setAttribute('aria-labelledby', 'ob-photo-viewer-title');
    var header = make('header', 'ob-photo-viewer-header');
    var close = button(view.readonly ? '← Close photo' : view.media ? '← Back to session' : '← Back to chat', function () { closePhoto(true); }, 'ob-photo-viewer-close');
    header.appendChild(close); var title = make('div', 'ob-photo-viewer-title', file.name); title.id = 'ob-photo-viewer-title'; header.appendChild(title); dialog.appendChild(header);
    var body = make('div', 'ob-photo-viewer-body'), image = make('img', 'ob-photo-viewer-image'); image.alt = text(file.name); image.hidden = true; body.appendChild(image);
    var feedback = make('div', 'ob-photo-viewer-feedback'), status = make('p', 'ob-photo-viewer-status', 'Loading photo…'); status.setAttribute('role', 'status'); feedback.appendChild(status);
    var retry = button('Try again', function () { loadPhoto(viewer, true); }, 'ob-photo-viewer-retry'); retry.hidden = true; feedback.appendChild(retry); body.appendChild(feedback); dialog.appendChild(body); overlay.appendChild(dialog);
    var viewer = {overlay: overlay, image: image, status: status, retry: retry, close: close, view: view, store: store, file: file, returnFocus: returnFocus || doc.activeElement, background: []}; photoViewer = viewer;
    fitPhoto();
    image.addEventListener('load', function () { if (photoCurrent(viewer)) { image.hidden = false; status.textContent = ''; retry.hidden = true; } });
    image.addEventListener('error', function () { if (photoCurrent(viewer)) { image.hidden = true; status.textContent = 'Could not display this photo. Try again.'; retry.hidden = false; } });
    overlay.addEventListener('click', function (event) { if (event.target === body || event.target === overlay) closePhoto(true); });
    overlay.addEventListener('wheel', function (event) { if (!event.ctrlKey) event.preventDefault(); }, {passive: false});
    overlay.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closePhoto(true); }
      if (event.key === 'Tab') { event.stopPropagation(); var controls = retry.hidden ? [close] : [close, retry], index = controls.indexOf(doc.activeElement); if ((event.shiftKey && index <= 0) || (!event.shiftKey && (index < 0 || index === controls.length - 1))) { event.preventDefault(); controls[event.shiftKey ? controls.length - 1 : 0].focus({preventScroll: true}); } }
    });
    var remaining = time(file.expires_at) - Date.now(); if (remaining > 0 && remaining < 2147483647) viewer.expiryTimer = setTimeout(function () { if (photoViewer === viewer) closePhoto(false); }, remaining);
    close.focus({preventScroll: true}); loadPhoto(viewer, false);
  }
  function tile(view, store, file) {
    var row = make('div', 'ob-file-tile ob-msg-row'); row._obFileExpired = expire(file); row.dataset.obAttachmentId = text(file.id); row.dataset.obSentAt = text(time(file.created_at)); row.dataset.mine = String(text(file.sender_id) === ownId(store.owner));
    row.classList.add(row.dataset.mine === 'true' ? 'ob-msg-mine' : 'ob-msg-theirs');
    var isPhoto = text(file.mime).indexOf('image/') === 0;
    var bubble = make('div', 'ob-msg-bubble'), control = button('', function () { if (isPhoto) openPhoto(view, store, file, control); else download(store, file, null, status); });
    control.setAttribute('aria-label', (isPhoto ? 'View photo ' : 'Download ') + text(file.name)); control.disabled = expire(file);
    var image;
    if (text(file.mime).indexOf('image/') === 0 && !expire(file)) { image = make('img', 'ob-file-image'); image.alt = text(file.name); image.loading = 'lazy'; control.appendChild(image); }
    else control.appendChild(make('span', 'ob-file-icon', text(file.mime) === 'application/pdf' ? 'PDF' : 'PHOTO'));
    control.appendChild(make('div', 'ob-file-name', file.name)); control.appendChild(make('div', 'ob-file-meta', bytes(Number(file.size) || 0) + ' · ' + date(file.created_at)));
    bubble.appendChild(control); bubble.appendChild(make('div', 'ob-file-expiry', expire(file) ? 'File expired' : 'Available until ' + date(file.expires_at)));
    var status = make('div', 'ob-file-download-status'); status.setAttribute('role', 'status'); bubble.appendChild(status); row.appendChild(bubble);
    if (image) {
      var scrollRevision=Number(view.log._obUserScrollRevision||0);
      // Load previews only when near the visible transcript; private downloads never become public URLs.
      if (root.IntersectionObserver) { var io = new IntersectionObserver(function (entries) { if (entries.some(function (item) { return item.isIntersecting; })) { io.disconnect(); if (projected(view, store)) download(store, file, image, status); } }, {root: view.log, rootMargin: '200px'}); io.observe(row); row._obFileObserver = io; }
      else download(store, file, image, status);
      image.addEventListener('load', function () { if (Number(view.log._obUserScrollRevision||0)===scrollRevision && view.followImages && view.log.scrollHeight - view.log.clientHeight - view.log.scrollTop < 340) view.log.scrollTop = view.log.scrollHeight; });
    }
    return row;
  }
  function paintFiles(view, store, mine) {
    if (!projected(view, store)) return;
    var scroll = beforeAppend(view.log); view.followImages = !!(scroll && scroll.follow);
    var ids = new Set(store.attachments.map(function (file) { return text(file.id); }));
    view.tiles.forEach(function (el, id) { if (!ids.has(id)) { if (el._obFileObserver) el._obFileObserver.disconnect(); el.remove(); view.tiles.delete(id); } });
    var added = false;
    store.attachments.slice().sort(function (a, b) { return time(a.created_at) - time(b.created_at); }).forEach(function (file) {
      var id = text(file.id), row = view.tiles.get(id);
      if (row && row._obFileExpired !== expire(file)) { if (row._obFileObserver) row._obFileObserver.disconnect(); row.remove(); view.tiles.delete(id); row = null; var cacheKey = store.key + '|' + id, cached = downloads.get(cacheKey); if (cached) { if (cached.controller) cached.controller.abort(); if (cached.url) root.URL.revokeObjectURL(cached.url); downloads.delete(cacheKey); } }
      if (!row || !row.isConnected) { if(row&&row._obFileObserver)row._obFileObserver.disconnect(); row = tile(view, store, file); view.tiles.set(id, row); added = true; }
      if (row.parentNode !== view.log) {
        var later = Array.prototype.find.call(view.log.children, function (item) { return Number(item.dataset && item.dataset.obSentAt || 0) > time(file.created_at); });
        view.log.insertBefore(row, later || null);
      }
    });
    if (view.empty) { view.empty.hidden = store.attachments.length > 0; view.empty.textContent = store.error || (store.loaded ? 'Photos and files shared in this session appear here.' : 'Loading files…'); }
    if (added) afterAppend(view.log, scroll, mine);
  }
  function renderDraft(view, store) {
    var draft = store.draft;
    view.draft.hidden = !draft && !store.selectionError;
    view.previewRow.hidden = !draft; view.actions.hidden = !draft; view.note.hidden = !draft;
    if (!draft) { view.fileName.textContent = ''; view.preview.hidden = true; view.preview.removeAttribute('src'); view.progress.hidden = true; view.status.textContent = store.selectionError || ''; view.status.dataset.error = String(!!store.selectionError); return; }
    view.fileName.textContent = draft.file.name; view.fileMeta.textContent = bytes(draft.file.size);
    view.preview.hidden = !draft.preview; if (draft.preview && view.preview.src !== draft.preview) view.preview.src = draft.preview;
    view.progress.hidden = draft.state !== 'uploading'; view.progress.value = draft.progress;
    view.send.textContent = draft.state === 'error' ? 'Retry upload' : 'Send file'; view.send.disabled = !store.can_upload || draft.state === 'uploading' || draft.state === 'checking';
    view.remove.textContent = draft.state === 'uploading' ? 'Cancel upload' : 'Remove'; view.remove.disabled = draft.state === 'checking';
    view.status.dataset.error = String(draft.state === 'error');
    view.status.textContent = draft.state === 'uploading' ? 'Uploading ' + draft.progress + '%…' : draft.error || (!store.can_upload ? 'New uploads are unavailable for this session.' : 'Ready to send.');
  }
  function renderStore(store, mine) {
    views.forEach(function (view) {
      if (!projected(view, store)) return;
      view.pick.hidden = !!view.readonly || !store.loaded || !store.enabled; view.pick.disabled = !store.can_upload || !!(store.draft && /^(uploading|checking)$/.test(store.draft.state));
      view.pick.title = store.can_upload ? 'Add a photo or PDF' : 'New uploads are unavailable for this session';
      if (view.launch) { view.launch.hidden = !store.loaded || (!store.enabled && !store.attachments.length); view.launchButton.textContent = 'Photos & files' + (store.attachments.length ? ' (' + store.attachments.length + ')' : ''); }
      if (view.note) view.note.textContent = 'Private to this session. Files expire after 30 days. Photos: 10 MB; PDFs: 20 MB.' + (store.automated_replies ? ' Files are shared for expert viewing and are not read by automated replies. Describe relevant details in your message.' : '');
      paintFiles(view, store, mine); renderDraft(view, store); if (view.log._obNewButton) view.log._obNewButton.style.bottom = (view.composer.offsetHeight + (view.draft.hidden ? 0 : view.draft.offsetHeight) + 10) + 'px';
    });
  }
  function createView(log, composer, host, media) {
    if (!log || !composer || log._obFilesView) return log && log._obFilesView;
    manageLog(log);
    var view = {log: log, composer: composer, host: host, store: null, key: '', tiles: new Map(), media: !!media};
    var picker = make('input'); picker.type = 'file'; picker.accept = ACCEPT; picker.hidden = true; picker.tabIndex = -1;
    view.pick = button('+', function () { if (view.store && view.store.can_upload) picker.click(); }, 'ob-file-pick'); view.pick.setAttribute('aria-label', 'Add photo or PDF'); view.pick.hidden = true;
    composer.insertBefore(view.pick, composer.firstChild); composer.appendChild(picker);
    picker.addEventListener('change', function () { var file = picker.files && picker.files[0]; if (file) captureFile(view, file); picker.value = ''; });
    var draft = make('div', 'ob-file-draft ob-files-ui'); draft.hidden = true; view.draft = draft;
    var previewRow = make('div', 'ob-file-preview'); view.previewRow = previewRow; view.preview = make('img'); view.preview.alt = 'Selected photo preview'; previewRow.appendChild(view.preview);
    var copy = make('div', 'ob-file-copy'); view.fileName = make('div', 'ob-file-name'); view.fileMeta = make('div', 'ob-file-meta'); copy.appendChild(view.fileName); copy.appendChild(view.fileMeta); previewRow.appendChild(copy); draft.appendChild(previewRow);
    view.progress = make('progress', 'ob-file-progress'); view.progress.max = 100; view.progress.setAttribute('aria-label', 'File upload'); draft.appendChild(view.progress);
    var actions = make('div', 'ob-files-actions'); view.actions = actions; view.send = button('Send file', function () { upload(view); }, 'ob-file-primary'); view.remove = button('Remove', function () { cancel(view); }); actions.appendChild(view.send); actions.appendChild(view.remove); draft.appendChild(actions);
    view.status = make('div', 'ob-file-status'); view.status.setAttribute('role', 'status'); draft.appendChild(view.status);
    view.note = make('p', 'ob-file-note'); draft.appendChild(view.note); composer.parentNode.insertBefore(draft, composer);
    log._obFilesView = view; views.push(view); return view;
  }
  function mediaView(screen, expert) {
    if (!screen || screen._obMediaFilesView) return;
    var launch = make('div', 'ob-files-media-launch ob-files-ui'), drawer = make('section', 'ob-files-drawer ob-files-ui'); drawer.hidden = true; drawer.setAttribute('aria-label', 'Session photos and files');
    var launchButton = button('Photos & files', function () { drawer.hidden = !drawer.hidden; launchButton.setAttribute('aria-expanded', String(!drawer.hidden)); if (!drawer.hidden && view.store) load(view.store, true); scheduleViewport(); }); launchButton.setAttribute('aria-expanded', 'false'); launch.appendChild(launchButton); launch.hidden = true;
    var header = make('div', 'ob-files-drawer-head'); header.appendChild(make('h3', '', 'Photos & files')); header.appendChild(button('Close', function () { drawer.hidden = true; launchButton.setAttribute('aria-expanded', 'false'); launchButton.focus({preventScroll: true}); })); drawer.appendChild(header);
    var log = make('div', 'ob-files-drawer-log'); log.setAttribute('role', 'log'); log.setAttribute('aria-live', 'polite'); drawer.appendChild(log);
    var footer = make('div', 'ob-files-drawer-footer ob-files-actions'); footer.appendChild(make('span', '', 'Share a photo or PDF')); drawer.appendChild(footer);
    var target = expert ? make('div', 'ob-files-expert-media') : screen; if (expert) screen.appendChild(target); target.appendChild(launch); target.appendChild(drawer);
    var view = createView(log, footer, screen, true); view.launch = launch; view.launchButton = launchButton; view.drawer = drawer; view.expert = !!expert; view.empty = make('p', 'ob-files-empty', 'Loading files…'); log.appendChild(view.empty); screen._obMediaFilesView = view;
  }
  function project(view, store) {
    if (view.key !== (store && store.key || '')) {
      if (photoViewer && photoViewer.view === view) closePhoto(false);
      if (view.store) view.store.selectionError = '';
      view.tiles.forEach(function (el) { if (el._obFileObserver) el._obFileObserver.disconnect(); el.remove(); }); view.tiles.clear(); view.draft.hidden = true; view.pick.hidden = true;
      if (view.drawer) view.drawer.hidden = true; view.store = store; view.key = store && store.key || '';
    }
    if (store) renderStore(store);
  }
  function settingsCard() {
    var panel = node('db-panel-live-session'), slot = node('ob-session-files-control-slot'), host = slot || panel && panel.querySelector('.db-content');
    if (!host || node('ob-session-files-settings')) return;
    var card = make('section', 'ob-files-settings'); card.id = 'ob-session-files-settings'; card.hidden = true;
    var label = make('label'), input = make('input'); input.type = 'checkbox'; input.id = 'ob-session-files-enabled'; input.disabled = true; input.setAttribute('role', 'switch'); input.setAttribute('aria-describedby', 'ob-session-files-description ob-session-files-settings-status'); label.appendChild(input);
    label.appendChild(make('strong', '', 'Photos & files')); card.appendChild(label);
    var details = make('details', 'ob-live-control-help'), summary = make('summary', '', 'ⓘ'); details.setAttribute('name', 'ob-live-control-help'); summary.setAttribute('aria-label', 'About photos and files'); summary.title = 'Upload limits and privacy'; details.appendChild(summary);
    var help = make('div', 'ob-live-control-help-body'); help.id = 'ob-session-files-description';
    help.appendChild(make('p', '', 'Share photos and PDFs in chat, voice and video. Off stops new uploads; existing files remain available until expiry.'));
    help.appendChild(make('p', '', 'Photos up to 10 MB · PDFs up to 20 MB · 20 files / 100 MB per session · Private access for 30 days.')); details.appendChild(help); card.appendChild(details);
    var status = make('div', 'ob-files-settings-status'); status.id = 'ob-session-files-settings-status'; status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite'); card.appendChild(status);
    input.addEventListener('change', function () { saveSettings(input.checked); }); host.insertBefore(card, slot ? null : node('ob-expert-live-session-switcher') || host.firstChild);
  }
  async function loadSettings(context) {
    if (!ownerCurrent(context) || context.role !== 'expert' || settingsBusy) return;
    settingsBusy = true; settingsOwner = context;
    try { var data = await request('/api/experts/me/session-attachments/settings', context); if (ownerCurrent(context) && settingsOwner === context) { settings = data; node('ob-session-files-enabled').checked = data.enabled === true; node('ob-session-files-settings-status').textContent = ''; node('ob-session-files-settings-status').dataset.error = 'false'; } }
    catch (error) { if (ownerCurrent(context)) { node('ob-session-files-settings-status').textContent = error.message; node('ob-session-files-settings-status').dataset.error = 'true'; } }
    finally { if (settingsOwner === context) { settingsBusy = false; node('ob-session-files-enabled').disabled = !settings; } }
  }
  async function saveSettings(enabled) {
    var context = owner(), input = node('ob-session-files-enabled'), status = node('ob-session-files-settings-status');
    if (!context || context.role !== 'expert' || !settings || settingsBusy) return;
    settingsBusy = true; settingsOwner = context; input.disabled = true; status.textContent = 'Saving…'; status.dataset.error = 'false'; status.dataset.busy = 'true';
    try { var data = await request('/api/experts/me/session-attachments/settings', context, {method: 'PUT', body: {enabled: enabled, expected_revision: settings.revision}}); if (ownerCurrent(context) && settingsOwner === context) { settings = data; input.checked = data.enabled === true; status.textContent = data.enabled ? 'Enabled. Photos and files can now be shared in active sessions.' : 'Disabled. Existing shared files remain available until expiry.'; stores.forEach(function (store) { if (current(store)) load(store, true); }); } }
    catch (error) { if (ownerCurrent(context) && settingsOwner === context) { input.checked = settings.enabled === true; status.textContent = error.status === 409 ? 'This setting changed elsewhere. Refresh and try again.' : error.message; status.dataset.error = 'true'; settings = null; } }
    finally { if (ownerCurrent(context) && settingsOwner === context) { settingsBusy = false; status.dataset.busy = 'false'; input.disabled = !settings; if (!settings) loadSettings(context); } }
  }
  function closeHistory(restoreFocus) {
    if (!historyView) return;
    if (photoViewer && photoViewer.view === historyView) closePhoto(false);
    var view=historyView; historyView=null;
    view.tiles.forEach(function(tile){if(tile._obFileObserver)tile._obFileObserver.disconnect();});
    views=views.filter(function(item){return item!==view;}); view.host.remove();
    if(restoreFocus!==false&&historyReturnFocus&&historyReturnFocus.isConnected)historyReturnFocus.focus({preventScroll:true});
    historyReturnFocus=null;
  }
  function openHistory(sid) {
    var context=owner();sid=text(sid);if(!context||!sid||sid.length>128)return;
    closeHistory(false);historyReturnFocus=doc.activeElement;
    var overlay=make('div','ob-files-history-modal ob-files-ui'),dialog=make('section','ob-files-history-dialog');
    dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-labelledby','ob-files-history-title');
    var header=make('div','ob-files-drawer-head'),title=make('h3','','Session photos and files');title.id='ob-files-history-title';header.appendChild(title);
    var close=button('Close',function(){closeHistory(true);});header.appendChild(close);dialog.appendChild(header);
    var log=make('div','ob-files-drawer-log');log.setAttribute('role','log');log.setAttribute('aria-live','polite');dialog.appendChild(log);
    var footer=make('div','ob-files-drawer-footer');footer.appendChild(make('p','ob-file-note','Files are available privately to session participants for 30 days.'));dialog.appendChild(footer);overlay.appendChild(dialog);doc.body.appendChild(overlay);
    var view=createView(log,footer,overlay,true);view.readonly=true;view.empty=make('p','ob-files-empty','Loading files…');log.appendChild(view.empty);historyView=view;project(view,getStore(context,sid));load(view.store,true);
    overlay.addEventListener('click',function(e){if(e.target===overlay)closeHistory(true);});
    overlay.addEventListener('keydown',function(e){if(e.key==='Escape'){e.preventDefault();closeHistory(true);}if(e.key==='Tab'){var controls=Array.from(dialog.querySelectorAll('button')).filter(function(b){return !b.disabled&&!b.hidden&&visible(b);});if(!controls.length)return;var index=controls.indexOf(doc.activeElement);if(e.shiftKey&&index<=0){e.preventDefault();controls[controls.length-1].focus();}else if(!e.shiftKey&&(index<0||index===controls.length-1)){e.preventDefault();controls[0].focus();}}});
    close.focus({preventScroll:true});
  }
  function applySideChat(store, data) {
    if (typeof data.side_chat_enabled !== 'boolean' || !Number.isSafeInteger(data.revision) || data.revision < (store.chatRevision ?? -1)) return;
    store.chatRevision = data.revision;
    store.sideChat = data.side_chat_enabled;
  }
  function sideChatEnabled(sid) {
    var context = owner(), live = active(context);
    if (context?.role !== 'client' || !live || live.sid !== sid || !(live.session.marketplace_expert_id || live.session.marketplaceExpertId)) return false;
    var store = getStore(context, sid);
    if (!store.chatPending && Date.now() >= (store.chatNext || 0)) {
      // Recover the latest switch state after a reconnect, even if an event was missed.
      store.chatPending = true;
      request('/api/sessions/' + encodeURIComponent(sid) + '/permissions', context).then(function (data) {
        if (!current(store)) return;
        applySideChat(store, data);
        store.chatNext = Date.now() + 30000;
      }).catch(function (error) {
        store.chatNext = error.retryAt || Date.now() + 5000;
        if (error.status === 403 || error.status === 404) store.sideChat = false;
      }).finally(function () {
        store.chatPending = false;
        if (current(store)) root.OB_VIDEO_CHAT?.refresh();
      });
    }
    return store.sideChat === true;
  }
  function event(data) {
    if (!data) return;
    if (data.type === 'session_permissions') {
      var context = owner(), live = active(context);
      if (context?.role === 'client' && live && live.sid === text(data.session_id) && (live.session.marketplace_expert_id || live.session.marketplaceExpertId)) {
        applySideChat(getStore(context, live.sid), data);
        root.OB_VIDEO_CHAT?.refresh();
      }
      return;
    }
    if (!/^(session_attachment|session_attachment_settings)$/.test(text(data.type))) return;
    var sid = text(data.session_id || data.sessionId);
    stores.forEach(function (store) { if (store.sid === sid && current(store)) load(store, true); });
  }
  function watchSockets() {
    [root._obClientWs, root._obWs, root._expertWs].forEach(function (socket) {
      if (!socket || !socket.addEventListener || sockets.has(socket)) return;
      sockets.add(socket); socket.addEventListener('message', function (message) { try { event(JSON.parse(message.data)); } catch (_) {} });
    });
  }
  function viewForRole(view,context) {
    if(!context)return false;
    if(context.role==='mini')return !!(view.mini||(view.expert&&view.media&&view.host&&view.host.closest('#ob-mini-expert-rtc-mount')));
    if(context.role==='expert')return !!(view.expert||view.log.id==='expert-chat-messages');
    return context.role==='client'&&!view.mini&&!view.expert&&view.log.id!=='expert-chat-messages';
  }
  function sync() {
    views = views.filter(function(view){ if (view.log.isConnected) return true; view.tiles.forEach(function(tile){if(tile._obFileObserver)tile._obFileObserver.disconnect();}); return false; });
    var context = owner(), key = ownerKey(context);
    if (currentKey && currentKey !== key) reset(); currentKey = key;
    if (context && context.role === 'mini') { var miniLog = node('ob-mini-session-messages'), miniInput = node('ob-mini-session-input'); if (miniLog && miniInput && !miniLog._obFilesView) { var miniView = createView(miniLog,miniInput.parentNode,miniLog.closest('.rws-session,.ob-mini-suite-card'),false); miniView.mini=true; } }
    settingsCard(); var card = node('ob-session-files-settings');
    if (card) card.hidden = !(context && context.role === 'expert');
    if (card && !card.hidden && visible(node('db-panel-live-session')) && !settings && !settingsBusy) loadSettings(context);
    if (root.OB_REPLY_ASSISTANT && typeof root.OB_REPLY_ASSISTANT.syncLiveControls === 'function') root.OB_REPLY_ASSISTANT.syncLiveControls();
    var focused = active(context);
    views.forEach(function (view) {
      if (view.readonly) return;
      var eligible = viewForRole(view,context);
      var viewSession = eligible && view.expert && view.media ? active(context, true) : focused;
      project(view, eligible && viewSession ? getStore(context, viewSession.sid) : null);
    });
    // Text focus may leave a store still owned by the live media drawer. Retire
    // drafts only after every view has adopted its next session.
    discardUnprojectedDrafts();
    var visibleStores = new Set();
    views.forEach(function (view) { if (!view.readonly && view.store && visible(view.host)) visibleStores.add(view.store); });
    visibleStores.forEach(function (store) { load(store, false); });
    if (photoViewer && !photoCurrent(photoViewer)) closePhoto(false);
    watchSockets(); scheduleViewport();
  }
  function fitMediaDrawer(screen) {
    var view=screen&&screen._obMediaFilesView;if(!view||view.expert)return;
    if(screen.scrollTop)screen.scrollTop=0;
    var bounds=screen.getBoundingClientRect(),top=bounds.top+8,bottom=bounds.bottom;
    var header=screen.querySelector('.video-timer-bar');if(visible(header))top=Math.max(top,header.getBoundingClientRect().bottom+8);
    screen.querySelectorAll('.voice-controls,.video-controls,.voice-timer,.voice-cost,.voice-screen button[onclick*="clientEndSession"]').forEach(function(control){if(visible(control))bottom=Math.min(bottom,control.getBoundingClientRect().top-8);});
    view.drawer.style.bottom=Math.max(0,bounds.bottom-bottom)+'px';
    view.drawer.style.maxHeight=Math.max(0,bottom-top)+'px';
  }
  function viewport() {
    frame = 0; var context = owner(), screen = doc.querySelector('#view-5 .phone-screen.active');
    fitPhoto();
    var focused = context && context.role === 'client' && active(context);
    var enabled = focused && visible(node('view-5')) && screen && /^(screen-A3|screen-A4|screen-B3|screen-VID)$/.test(screen.id);
    if (root.OBSessionAppearance) root.OBSessionAppearance.sync(context, enabled ? focused.session : null);
    var mobile = root.matchMedia('(max-width:768px), (max-height:500px) and (pointer:coarse)').matches;
    doc.querySelectorAll('.ob-conversation-screen,.ob-session-media-screen,.ob-media-compact').forEach(function (el) { if (el !== screen) { setClass(el, 'ob-conversation-screen', false); setClass(el, 'ob-session-media-screen', false); setClass(el, 'ob-media-compact', false); } });
    if (enabled) {
      var log = screen.querySelector('.ob-conversation-log'), logState = beforeAppend(log);
      var vv = root.visualViewport;
      // A full-size viewport has no room for an offset. Safari can report the
      // old page pan for a frame (or longer) after closing a wallet or keyboard.
      var height = vv && vv.height > 0 ? Math.min(vv.height, root.innerHeight) : root.innerHeight;
      var top = vv ? Math.max(0, Math.min(vv.offsetTop, root.innerHeight - height)) : 0;
      var content = node('phone-content');
      if (content && content.scrollTop && /^(screen-B3|screen-VID)$/.test(screen.id)) content.scrollTop = 0;
      doc.documentElement.style.setProperty('--ob-visual-height', Math.round(height) + 'px'); doc.documentElement.style.setProperty('--ob-visual-top', Math.round(top) + 'px');
      if (mobile && savedPageY === null) savedPageY = root.scrollY;
      setClass(doc.documentElement, 'ob-session-viewport', true); setClass(doc.body, 'ob-session-viewport', true);
      setClass(doc.body, 'ob-session-keyboard', !!(doc.activeElement && /^(TEXTAREA|INPUT)$/.test(doc.activeElement.tagName) && root.innerHeight - height > 100));
      setClass(screen, 'ob-conversation-screen', /screen-A[34]/.test(screen.id) && text((active(context) || {}).session && active(context).session.channel || 'chat') === 'chat');
      setClass(screen, 'ob-session-media-screen', /^(screen-B3|screen-VID)$/.test(screen.id));
      setClass(screen, 'ob-media-compact', /^(screen-B3|screen-VID)$/.test(screen.id)&&height<600);
      if(screen.classList.contains('ob-session-media-screen'))fitMediaDrawer(screen);
      if (log && logState && logState.follow) log.scrollTop = log.scrollHeight;
    } else {
      setClass(doc.documentElement, 'ob-session-viewport', false); setClass(doc.body, 'ob-session-viewport', false); setClass(doc.body, 'ob-session-keyboard', false);
      doc.querySelectorAll('.ob-conversation-screen,.ob-session-media-screen,.ob-media-compact').forEach(function (el) { setClass(el, 'ob-conversation-screen', false); setClass(el, 'ob-session-media-screen', false); setClass(el, 'ob-media-compact', false); });
      if (savedPageY !== null) { var y = savedPageY; savedPageY = null; root.scrollTo(0, y); }
    }
  }
  function scheduleViewport() { if (!frame) frame = root.requestAnimationFrame(viewport); }
  function boot() {
    if (!root.__obPhotoNavigationEarly) root.addEventListener('popstate', photoPopState, true);
    ['paid-chat-input', 'free-chat-input', 'expert-chat-input'].forEach(function (id) {
      var input = node(id); bindComposer(input);
      var log = node(id.replace('-input', '-messages'));
      if (log && input) createView(log, composerBar(input), log.closest('#screen-A4,#screen-A3,#db-panel-live-session'), false);
    });
    mediaView(node('screen-B3')); mediaView(node('screen-VID')); mediaView(node('expert-rtc-area'), true);
    if (root.OB_CLIENT_CONTEXT) root.OB_CLIENT_CONTEXT.register('session-conversation-files', {teardown: reset, credentialRotated: reset});
    root.addEventListener('resize', scheduleViewport, {passive: true}); root.addEventListener('orientationchange', scheduleViewport, {passive: true});
    doc.addEventListener('fullscreenchange', photoFullscreenChanged);
    if (root.visualViewport) { root.visualViewport.addEventListener('resize', scheduleViewport, {passive: true}); root.visualViewport.addEventListener('scroll', scheduleViewport, {passive: true}); }
    doc.addEventListener('click',function(e){var target=e.target&&e.target.closest&&e.target.closest('[data-ob-session-files]');if(target){e.preventDefault();e.stopPropagation();openHistory(target.getAttribute('data-ob-session-files'));}},true);
    root.addEventListener('ob:session-attachment', function (message) { event(message.detail); }); root.addEventListener('focus', sync); doc.addEventListener('visibilitychange', function () { if (!doc.hidden) sync(); });
    if (root.MutationObserver) { observer = new MutationObserver(function () { scheduleViewport(); }); ['view-5', 'db-panel-live-session'].forEach(function (id) { var target = node(id); if (target) observer.observe(target, {attributes: true, attributeFilter: ['class'], subtree: true}); }); }
    sync(); fetchTick = root.setInterval(function () { if (!doc.hidden) sync(); }, 1000);
  }
  root.OBSessionConversation = {beforeAppend: beforeAppend, afterAppend: afterAppend, handleEvent: event, sideChatEnabled: sideChatEnabled, refresh: sync, openHistory: openHistory, handlePhotoNavigation: photoPopState};
  if (root.__OB_TEST_HOOKS__) root.__OB_TEST_HOOKS__.sessionConversation = {validate: validate, viewForRole:viewForRole, beforeAppend: beforeAppend, afterAppend: afterAppend, ownerCurrent: ownerCurrent, active: active, reset: reset, stores: stores, get views(){return views;}, get photoViewer(){return photoViewer;}, sync: sync, viewport: viewport, captureFile: captureFile, upload: upload, cancel: cancel, load: load, download: download, openPhoto: openPhoto, closePhoto: closePhoto, discardUnprojectedDrafts: discardUnprojectedDrafts, photoFullscreenChanged: photoFullscreenChanged};
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot, {once: true}); else boot();
})(window);
