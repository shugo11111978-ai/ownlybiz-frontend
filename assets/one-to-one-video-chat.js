/* A second view of the native session transcript. The existing outbox owns all writes. */
(function (root) {
  'use strict';
  if (root.OB_VIDEO_CHAT) return;
  var doc = root.document, views = [], registered = false;
  var voiceHosts = ['screen-B3', 'screen-A3', 'screen-A4'];
  function voice(host) { return voiceHosts.includes(host.id); }
  function text(value) { return value == null ? '' : String(value); }
  function make(tag, name, value) { var node = doc.createElement(tag); node.className = name || ''; if (value != null) node.textContent = value; return node; }
  function capture() {
    try {
      if (root.obIsMiniSuiteRoute && root.obIsMiniSuiteRoute()) return null;
      var api = root.OB_CLIENT_CONTEXT, owner = api && api.capture('one-to-one-video-chat');
      return owner && owner.token && owner.principal && /^(expert|client)$/.test(owner.role) && api.isCurrent(owner, {exactCredential: true}) ? owner : null;
    } catch (_) { return null; }
  }
  function ownerId(owner) {
    try { var principal = JSON.parse(owner.principal); return Array.isArray(principal) ? text(principal[0]) : ''; } catch (_) { return ''; }
  }
  function active(host) {
    var owner = capture(), rtc = root.OB_RTC;
    if (!owner || !rtc || !rtc.getSid || !rtc.getRole || !rtc.getChannel || rtc.getRole() !== owner.role) return null;
    var channel = voice(host) ? 'voice' : 'video';
    if (rtc.getChannel() !== channel || (host.id === 'expert-rtc-area' ? 'expert' : 'client') !== owner.role) return null;
    var sid = text(rtc.getSid()), session, room;
    if (!sid) return null;
    if (owner.role === 'expert') {
      var runtime = root._obExpertRealtime;
      if (!runtime || text(runtime.rtcSessionId) !== sid || !runtime.identity || text(runtime.identity.token) !== text(owner.token)) return null;
      room = runtime.roomsById && runtime.roomsById[sid];
      if (!room || room.terminal) return null;
      session = room.session;
    } else {
      session = root._obClientSessionSnapshot;
      if (text(root._obActiveSessId || root._sessId) !== sid) return null;
    }
    if (!session || text(session.id || session.session_id) !== sid || text(session.channel).toLowerCase() !== channel) return null;
    if (root.obIsTerminalSessionStatus && root.obIsTerminalSessionStatus(session.status)) return null;
    if (/^(ended|settling|cancelled|canceled|declined|expired|failed)$/.test(text(session.status).toLowerCase())) return null;
    var governed = owner.role === 'client' && !!(session.marketplace_expert_id || session.marketplaceExpertId);
    if (voice(host) && !governed) return null;
    if (governed && session.client_id && text(session.client_id) !== ownerId(owner)) return null;
    return {owner: owner, sid: sid, session: session, room: room, governed: governed, key: [owner.principal, owner.identityGeneration, owner.credentialGeneration, owner.token, sid].join('|')};
  }
  function allowed(context) {
    return !context.governed || root.OBSessionConversation?.sideChatEnabled(context.sid) === true;
  }
  function transcript(context) {
    if (!context) return [];
    if (context.owner.role === 'expert') return (context.room.messages || []).map(function (message) { return {message: message, authoritative: Number(message.room_sequence || message.roomSequence || 0) > 0 || message.delivery_status === 'sent'}; });
    var box = doc.getElementById('paid-chat-messages'), state = box && box._obClientTranscript;
    if (!state || state.sid !== context.sid || state.owner !== ownerId(context.owner) || state.credential !== context.owner.token) return [];
    return state.entries || [];
  }
  function messageKey(message) { return text(message.client_message_id || message.clientMessageId || message.id || message.message_id || message.messageId); }
  function snapshot(context) {
    var mine = ownerId(context.owner), seen = new Set();
    return transcript(context).filter(function (entry) {
      var message = entry.message || {}, key = messageKey(message), sid = text(message.session_id || message.sessionId || message.sid || context.sid);
      if (!key || !message.content || sid !== context.sid || seen.has(key)) return false;
      seen.add(key); return true;
    }).map(function (entry) {
      var message = entry.message, own = text(message.sender_id || message.senderId) === mine;
      var delivery = entry.authoritative ? 'sent' : text(entry.row && entry.row.getAttribute('data-ob-delivery-status') || message.delivery_status || message.deliveryStatus || (own ? 'pending' : 'sent'));
      return {key: messageKey(message), content: text(message.content), own: own, delivery: delivery};
    });
  }
  function announce(view) {
    var open = !view.panel.hidden, button = view.host.querySelector('[data-ob-video-action="chat"]');
    if (button) {
      button.setAttribute('aria-expanded', String(open));
      button.setAttribute('data-ob-unread', String(view.unread));
      button.setAttribute('aria-label', view.unread ? 'Chat, ' + view.unread + ' unread message' + (view.unread === 1 ? '' : 's') : 'Chat');
    }
    var signature = String(open) + '|' + view.unread;
    if (signature !== view.announced) {
      view.announced = signature;
      root.dispatchEvent(new CustomEvent('ob:video-chat', {detail: {hostId: view.host.id, open: open, unread: view.unread}}));
    }
  }
  function scrub(view) {
    view.key = ''; view.context = null; view.input.value = ''; view.composing = false;
    view.log.replaceChildren(); view.rows.clear(); view.known.clear(); view.initialized = false; view.unread = 0;
    view.panel.hidden = true; view.input.disabled = true; view.send.disabled = true;
    view.status.textContent = 'Chat becomes available when the session starts.';
    announce(view);
  }
  function paint(view, messages) {
    var follow = view.log.scrollHeight - view.log.clientHeight - view.log.scrollTop < 72;
    var keys = new Set(messages.map(function (message) { return message.key; })), ownNew = false;
    view.rows.forEach(function (row, key) { if (!keys.has(key)) { row.remove(); view.rows.delete(key); } });
    messages.forEach(function (message, index) {
      var row = view.rows.get(message.key);
      if (!view.known.has(message.key)) {
        if (view.initialized && !message.own && view.panel.hidden) view.unread += 1;
        if (view.initialized && message.own) ownNew = true;
        view.known.add(message.key);
      }
      if (!row) {
        row = make('div', 'ob-video-chat-row');
        row.bubble = make('div', 'ob-video-chat-bubble'); row.delivery = make('span', 'ob-video-chat-delivery');
        row.appendChild(row.bubble); row.appendChild(row.delivery); view.rows.set(message.key, row);
      }
      row.className = 'ob-video-chat-row' + (message.own ? ' is-mine' : '');
      if (row.bubble.textContent !== message.content) row.bubble.textContent = message.content;
      var delivery = message.own ? (message.delivery === 'failed' ? 'Not sent' : message.delivery === 'sent' ? 'Sent' : 'Sending…') : '';
      if (row.delivery.textContent !== delivery) row.delivery.textContent = delivery;
      row.setAttribute('data-ob-delivery-status', message.delivery);
      if (view.log.children[index] !== row) view.log.insertBefore(row, view.log.children[index] || null);
    });
    view.known = keys; view.initialized = true;
    if (follow || ownNew) view.log.scrollTop = view.log.scrollHeight;
  }
  function sync(view) {
    var context = active(view.host);
    if (!context || (view.key && context.key !== view.key)) scrub(view);
    var mayChat = !!context && allowed(context);
    var button = view.host.querySelector('[data-ob-video-action="chat"]');
    if (button && (voice(view.host) || view.host.id === 'screen-VID')) button.hidden = voice(view.host) ? !mayChat : !!context && !mayChat;
    if (!mayChat) { if (view.key) scrub(view); return false; }
    view.key = context.key; view.context = context;
    var enabled = text(context.session.status).toLowerCase() === 'active' && context.session.started_at != null && !!(root.OB_CHAT_OUTBOX && typeof root.OB_CHAT_OUTBOX.send === 'function');
    view.input.disabled = !enabled; view.send.disabled = !enabled;
    if (!enabled) view.status.textContent = 'Chat becomes available when the session starts.';
    else if (view.status.textContent === 'Chat becomes available when the session starts.') view.status.textContent = '';
    paint(view, snapshot(context));
    if (!view.panel.hidden) view.unread = 0;
    announce(view); return true;
  }
  function send(view) {
    var context = active(view.host);
    // The draft belongs to its rendered session. Never move it into a newly focused call.
    if (!context || !view.key || context.key !== view.key || !allowed(context)) { scrub(view); return false; }
    if (view.composing || view.input.disabled || text(context.session.status).toLowerCase() !== 'active' || context.session.started_at == null) return false;
    var content = view.input.value.trim();
    if (!content) return false;
    if (content.length > 4000) { view.status.textContent = 'Keep messages to 4,000 characters or fewer.'; return false; }
    if (!root.OB_CHAT_OUTBOX || typeof root.OB_CHAT_OUTBOX.send !== 'function') { view.status.textContent = 'Chat is still loading. Try again shortly.'; return false; }
    var accepted = root.OB_CHAT_OUTBOX.send(context.owner.role === 'expert' ? 'expert-chat-messages' : 'paid-chat-messages', context.sid, content, view.input);
    if (accepted) view.status.textContent = '';
    else view.status.textContent = 'Your message was not queued. Keep the draft and try again.';
    sync(view); return !!accepted;
  }
  function mount(host) {
    if (!host || (!voice(host) && !/^(expert-rtc-area|screen-VID)$/.test(host.id))) return null;
    var existing = views.find(function (view) { return view.host === host; }); if (existing) return existing;
    var panel = host.querySelector('[data-ob-video-chat-panel]');
    if (!panel && voice(host) && active(host)) {
      var surface = host.querySelector('[data-voice-role="client"]');
      var controls = surface && surface.querySelector('.ob-voice-actions');
      if (!controls) return null;
      var button = make('button', 'ob-voice-button', 'Chat');
      button.type = 'button'; button.hidden = true;
      button.setAttribute('data-ob-video-action', 'chat');
      panel = make('section', 'ob-voice-chat-panel'); panel.id = host.id + '-session-chat';
      panel.setAttribute('data-ob-video-chat-panel', '');
      button.setAttribute('aria-controls', panel.id);
      controls.insertBefore(button, controls.lastElementChild);
      surface.appendChild(panel);
      button.addEventListener('click', function () { if (panel.hidden) open(host); else close(host); });
    }
    if (!panel) return null;
    var view = {host: host, panel: panel, key: '', rows: new Map(), known: new Set(), initialized: false, unread: 0, composing: false};
    panel.setAttribute('aria-label', 'In-call chat'); panel.hidden = true;
    var header = make('div', 'ob-video-chat-head'), title = make('h3', '', 'Chat'), closeButton = make('button', '', 'Close chat');
    closeButton.type = 'button'; closeButton.addEventListener('click', function () { close(host); }); header.appendChild(title); header.appendChild(closeButton);
    view.log = make('div', 'ob-video-chat-log'); view.log.setAttribute('role', 'log'); view.log.setAttribute('aria-live', 'polite'); view.log.setAttribute('aria-relevant', 'additions text');
    view.log.setAttribute('aria-label', 'Messages in this session'); view.log.tabIndex = 0;
    var form = make('form', 'ob-video-chat-form'); view.input = make('textarea', 'ob-video-chat-input'); view.input.rows = 2; view.input.maxLength = 4000;
    view.input.setAttribute('aria-label', 'Message your session participant'); view.input.placeholder = 'Write a message…';
    view.send = make('button', 'ob-video-chat-send', 'Send'); view.send.type = 'submit';
    view.status = make('p', 'ob-video-chat-status'); view.status.setAttribute('role', 'status');
    form.appendChild(view.input); form.appendChild(view.send); panel.appendChild(header); panel.appendChild(view.log); panel.appendChild(form); panel.appendChild(view.status);
    form.addEventListener('submit', function (event) { event.preventDefault(); send(view); });
    view.input.addEventListener('compositionstart', function () { view.composing = true; });
    view.input.addEventListener('compositionend', function () { view.composing = false; });
    view.input.addEventListener('keydown', function (event) {
      if (event.key !== 'Enter') return;
      event.stopPropagation();
      if (event.isComposing || event.keyCode === 229 || view.composing || event.shiftKey) return;
      event.preventDefault(); send(view);
    });
    panel.addEventListener('keydown', function (event) { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(host); } });
    views.push(view); scrub(view); return view;
  }
  function open(host) {
    var view = mount(host); if (!view || !sync(view)) return false;
    view.panel.hidden = false; view.unread = 0; announce(view); view.input.focus({preventScroll: true}); view.log.scrollTop = view.log.scrollHeight; return true;
  }
  function close(host) {
    var view = views.find(function (item) { return item.host === host; }); if (!view) return;
    view.panel.hidden = true; announce(view);
    var button = host.querySelector('[data-ob-video-action="chat"]'); if (button) button.focus({preventScroll: true});
  }
  function reset() { views.forEach(scrub); }
  function refresh() {
    if (!registered && root.OB_CLIENT_CONTEXT) { root.OB_CLIENT_CONTEXT.register('one-to-one-video-chat', {teardown: reset, credentialRotated: reset}); registered = true; }
    ['expert-rtc-area', 'screen-VID'].concat(voiceHosts).forEach(function (id) { mount(doc.getElementById(id)); });
    views = views.filter(function (view) { if (view.host.isConnected) return true; scrub(view); return false; }); views.forEach(sync);
  }
  root.OB_VIDEO_CHAT = Object.freeze({open: open, close: close, refresh: refresh, reset: reset});
  if (root.__OB_TEST_HOOKS__) root.__OB_TEST_HOOKS__.videoChat = {active: active, snapshot: snapshot, mount: mount, send: send, sync: sync};
  function boot() { refresh(); root.setInterval(function () { if (!doc.hidden) refresh(); }, 500); root.addEventListener('focus', refresh); doc.addEventListener('visibilitychange', refresh); }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot, {once: true}); else boot();
})(window);
