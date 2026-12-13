(function (root) {
  'use strict';
  if (root.OB_EXPERT_NOTES) return;
  var views = {live: null, client: null};
  var generation = 0;
  function byId(id) { return document.getElementById(id); }
  function text(value) { return value == null ? '' : String(value); }
  function token() {
    var owner = root._obExpertRealtime;
    if (owner && owner.identity && owner.identity.token) return text(owner.identity.token);
    try { return sessionStorage.getItem('ob_t') || localStorage.getItem('ob_t') || ''; } catch (_) { return ''; }
  }
  function principal() {
    var owner = root._obExpertRealtime || {};
    return text(owner.principalKey) + ':' + text(owner.principalGeneration) + ':' + token();
  }
  function make(tag, className, value) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (value != null) node.textContent = text(value);
    return node;
  }
  function clearNode(node) { while (node && node.firstChild) node.removeChild(node.firstChild); }
  function current(view) {
    return views[view.kind] === view && view.principal === principal() && view.generation === generation;
  }
  function button(label, className, action) {
    var node = make('button', 'ob-notes-text-button ' + (className || ''), label);
    node.type = 'button'; node.addEventListener('click', action); return node;
  }
  function dateLabel(note) {
    var value = note.started_at || note.created_at;
    if (value == null || value === '' || Number(value) === 0) return 'Session note';
    var numeric = Number(value);
    var date = new Date(Number.isFinite(numeric) && numeric > 0 ? (numeric < 100000000000 ? numeric * 1000 : numeric) : value);
    return Number.isFinite(date.getTime()) ? date.toLocaleDateString([], {month: 'short', day: 'numeric', year: 'numeric'}) : 'Session note';
  }
  function metaLabel(note) {
    var channel = /^(chat|voice|video)$/.test(text(note.channel)) ? text(note.channel) : '';
    var value = note.started_at || note.created_at;
    var numeric = Number(value);
    var date = new Date(Number.isFinite(numeric) && numeric > 0 ? (numeric < 100000000000 ? numeric * 1000 : numeric) : (value == null || value === '' || numeric === 0 ? NaN : value));
    var time = Number.isFinite(date.getTime()) ? date.toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'}) : '';
    return [channel ? channel.charAt(0).toUpperCase() + channel.slice(1) + ' session' : 'Session', time].filter(Boolean).join(' · ');
  }
  function render(view) {
    if (!current(view)) return;
    var container = byId(view.kind === 'live' ? 'live-client-note-history' : 'cd-client-note-history');
    if (!container) return;
    clearNode(container);
    container.setAttribute('aria-busy', view.loading ? 'true' : 'false');
    var header = make('div', 'ob-notes-history-header');
    header.appendChild(make('h3', '', view.kind === 'live' ? 'Previous notes' : 'Session notes'));
    if (view.kind === 'live') header.appendChild(button('Client Info', '', function () { openClient(view.clientId); }));
    container.appendChild(header);
    var message = make('p', 'ob-notes-history-message');
    message.setAttribute('role', 'status');
    if (view.error) message.textContent = view.kind === 'live' ? 'Notes could not load. Your current draft is safe.' : 'Notes could not load. Try again to see this client’s saved notes.';
    else if (view.loading && !view.notes.length) message.textContent = 'Loading notes…';
    else if (!view.notes.length) message.textContent = view.kind === 'live' ? 'No previous notes yet. Notes you save here will be ready next time.' : 'No saved notes yet. Add notes during a live session to keep the context here.';
    else message.textContent = view.kind === 'live' ? 'Your private notes from earlier sessions.' : 'Private to you. Newest sessions first.';
    container.appendChild(message);
    var list = make('div', 'ob-notes-history-list');
    view.notes.forEach(function (note, index) {
      var item = make('details', 'ob-notes-history-item');
      item.open = index === 0;
      var summary = make('summary', '', dateLabel(note));
      summary.appendChild(make('span', 'ob-notes-history-meta', metaLabel(note)));
      item.appendChild(summary);
      item.appendChild(make('div', 'ob-notes-history-body', note.expert_notes));
      list.appendChild(item);
    });
    container.appendChild(list);
    if (view.error) container.appendChild(button('Try again', 'ob-notes-history-more', function () { load(view, view.offset || 0); }));
    else if (view.hasMore) {
      var more = button(view.loading ? 'Loading…' : 'Load older notes', 'ob-notes-history-more', function () { load(view, view.nextOffset); });
      more.disabled = view.loading; container.appendChild(more);
    }
  }
  function load(view, offset) {
    if (!current(view) || view.loading) return Promise.resolve(false);
    view.loading = true; view.error = false; view.offset = offset; render(view);
    var base = text(root.OWNLYBIZ_API_URL || root._OB_BACKEND || '').replace(/\/+$/, '');
    var path = view.kind === 'live' ? '/api/sessions/' + encodeURIComponent(view.sessionId) + '/notes' : '/api/experts/me/clients/' + encodeURIComponent(view.clientId) + '/notes';
    return root.fetch(base + path + '?limit=10&offset=' + offset, {headers: {'Authorization': 'Bearer ' + token()}, cache: 'no-store'})
      .then(function (response) { return response.json().then(function (data) { if (!response.ok) throw new Error('notes_unavailable'); return data; }); })
      .then(function (data) {
        if (!current(view)) return false;
        if (text(data.client_id) !== view.clientId || (view.kind === 'live' && text(data.session_id) !== view.sessionId)) throw new Error('notes_owner_mismatch');
        var rows = (Array.isArray(data.notes) ? data.notes : []).filter(function (note) {
          return note && text(note.session_id) && text(note.expert_notes).trim() && (view.kind !== 'live' || text(note.session_id) !== view.sessionId);
        });
        view.notes = offset ? view.notes.concat(rows.filter(function (note) { return !view.notes.some(function (prior) { return text(prior.session_id) === text(note.session_id); }); })) : rows;
        view.hasMore = !!data.has_more;
        view.nextOffset = Number(data.next_offset);
        if (!Number.isFinite(view.nextOffset) || view.nextOffset <= offset) view.hasMore = false;
        return true;
      }).catch(function () { if (current(view)) view.error = true; return false; })
      .then(function (result) { if (current(view)) { view.loading = false; render(view); } return result; });
  }
  function start(kind, clientId, sessionId, force) {
    clientId = text(clientId); sessionId = text(sessionId);
    var prior = views[kind];
    if (!clientId || !token()) {
      views[kind] = null;
      clearNode(byId(kind === 'live' ? 'live-client-note-history' : 'cd-client-note-history'));
      return;
    }
    if (!force && prior && current(prior) && prior.clientId === clientId && prior.sessionId === sessionId) return;
    var view = {kind: kind, clientId: clientId, sessionId: sessionId, principal: principal(), generation: generation, notes: [], loading: false, error: false, hasMore: false, nextOffset: 0};
    views[kind] = view; load(view, 0);
  }
  function project(session) {
    session = session || {};
    var help = byId('live-session-notes-help');
    if (help) help.textContent = session.client_id ? 'Private to you. Saved automatically in Client Info.' : 'Select a session to take private notes.';
    start('live', session.client_id, session.id);
  }
  function saved(sessionId) {
    var owner = root._obExpertRealtime || {};
    var room = owner.roomsById && owner.roomsById[text(sessionId)];
    var clientId = text(room && room.session && room.session.client_id);
    ['live', 'client'].forEach(function (kind) {
      var view = views[kind];
      if (view && current(view) && view.clientId === clientId && (kind === 'client' || view.sessionId !== text(sessionId))) start(kind, view.clientId, view.sessionId, true);
    });
  }
  function clear() {
    generation += 1; views.live = null; views.client = null;
    clearNode(byId('live-client-note-history')); clearNode(byId('cd-client-note-history'));
    var help = byId('live-session-notes-help'); if (help) help.textContent = 'Select a session to take private notes.';
  }
  function openClient(clientId) {
    var nav = document.querySelector('[data-ob-panel="clients"]');
    if (typeof root.dbNav === 'function') root.dbNav(nav, 'clients');
    if (typeof root.openClientDetail === 'function') root.openClientDetail(clientId);
    else showClient(clientId);
  }
  function showClient(clientId) {
    start('client', clientId, '', true);
  }
  function clearClient() {
    views.client = null;
    clearNode(byId('cd-client-note-history'));
  }
  root.OB_EXPERT_NOTES = {project: project, clear: clear, saved: saved, openClient: openClient, showClient: showClient, clearClient: clearClient};
  function boot() {
    var owner = root._obExpertRealtime;
    var room = owner && owner.roomsById && owner.roomsById[text(owner.focusedRoomId)];
    if (room && room.session) project(room.session);
    var detail = byId('clients-detail-view');
    if (root.__obCurrentClientDetailId && detail && detail.style.display !== 'none') showClient(root.__obCurrentClientDetailId);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, {once: true}); else boot();
})(window);
