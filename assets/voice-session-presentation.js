/* Voice presentation only. Transport, capture, session lifecycle and billing retain their owners. */
(function (root) {
  'use strict';
  var doc = root.document, identity = null, identityRevision = 0, timer = null, lastCall = null, expertDisabledOwned = false;
  var terminalPattern = /^(ended|completed|cancelled|canceled|declined|expired|failed|settling)$/;
  function text(value) { return value == null ? '' : String(value); }
  function clean(value, fallback) { return text(value).replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 100) || fallback || ''; }
  function initials(name) { return clean(name, '?').split(/\s+/).slice(0, 2).map(function (part) { return Array.from(part)[0]; }).join('').toUpperCase(); }
  function clientContext() {
    var context = root.OB_CLIENT_CONTEXT;
    return context ? [context.principal && context.principal(), context.identityGeneration && context.identityGeneration()].join('|') : '';
  }
  function identityCurrent(record) { return !!(record && identity === record && root._currentExpert === record.expert && clientContext() === record.context); }
  function profile(expert, mini) {
    var config = expert && expert.website_content || {};
    if (typeof config === 'string') { try { config = JSON.parse(config); } catch (_) { config = {}; } }
    if (!config || typeof config !== 'object') config = {};
    if (mini) return {name: clean(mini.display_name || mini.name, 'Expert'), image: mini.avatar_url || mini.photo_url || mini.profile_photo || mini.image_url || mini.photo || mini.photoUrl || mini.picture_url || mini.image || ''};
    return {name: clean(expert && (expert.name || expert.display_name) || config.name, 'Expert'), image: config.profile_image || expert && expert.avatar_url || ''};
  }
  function nodes(selector, scope) { return Array.prototype.slice.call((scope || doc).querySelectorAll(selector)); }
  function write(node, value) { if (node && node.textContent !== value) node.textContent = value; }
  function attribute(node, key, value) { value = String(value); if (node && node.getAttribute(key) !== value) node.setAttribute(key, value); }
  function projectIdentity(surface, value, record) {
    write(surface.querySelector('[data-voice-name]'), value.name);
    var fallback = surface.querySelector('[data-voice-initials]'), image = surface.querySelector('[data-voice-photo]');
    write(fallback, initials(value.name));
    if (!image) return;
    var src = value.image && typeof root.obPublicExpertImageUrl === 'function' ? root.obPublicExpertImageUrl(value.image) : '';
    image.onload = image.onerror = null;
    if (!src || image.getAttribute('src') !== src) {
      image.hidden = true;
      image.removeAttribute('src');
      if (fallback) fallback.hidden = false;
    }
    // Name is already adjacent, so the decorative portrait has no repeated spoken label.
    image.alt = '';
    if (!src || !record) return;
    image.onload = function () {
      if (!identityCurrent(record) || image.getAttribute('src') !== src) return;
      image.hidden = false;
      if (fallback) fallback.hidden = true;
    };
    image.onerror = function () {
      if (!identityCurrent(record) || image.getAttribute('src') !== src) return;
      image.hidden = true;
      if (fallback) fallback.hidden = false;
    };
    attribute(image, 'src', src);
  }
  function bindClient(expert, mini) {
    if (!expert || root._currentExpert !== expert) return false;
    if (mini && (root._selectedMarketplaceExpert !== mini || text(expert.selected_marketplace_expert_id) !== text(mini.id))) return false;
    var value = profile(expert, mini);
    if (identityCurrent(identity) && identity.value.name === value.name && identity.value.image === value.image) return true;
    identity = {expert: expert, context: clientContext(), revision: ++identityRevision, value: value};
    nodes('[data-voice-role="client"]').forEach(function (surface) { projectIdentity(surface, value, identity); });
    return true;
  }
  function restoreClientForSession(controls) {
    if (identity || controls.role !== 'client') return;
    var expert = root._currentExpert, snapshot = root._obClientSessionSnapshot || {}, mini = root._selectedMarketplaceExpert;
    if (!expert || text(snapshot.id) !== text(controls.sid) || !snapshot.expert_id || text(expert.user_id || expert.id) !== text(snapshot.expert_id)) return;
    if (typeof root.obPublicExpertPayloadAccepted !== 'function' || !root.obPublicExpertPayloadAccepted(expert, expert.slug)) return;
    var miniId = text(snapshot.marketplace_expert_id || '');
    if (miniId) { if (!mini || text(mini.id) !== miniId) return; }
    else if (expert.selected_marketplace_expert_id) return;
    bindClient(expert, miniId ? mini : null);
  }
  function resetClient() {
    identity = null; identityRevision++;
    nodes('[data-voice-role="client"]').forEach(function (surface) { projectIdentity(surface, {name: 'Expert', image: ''}, null); });
  }
  function owned(controls) {
    return !!(controls && controls.active && controls.sid && controls.channel === 'voice' &&
      root.OB_RTC && text(root.OB_RTC.getSid && root.OB_RTC.getSid()) === text(controls.sid) &&
      root.OB_RTC.getRole && root.OB_RTC.getRole() === controls.role);
  }
  function describe(input) {
    var controls = input.controls || {}, recovery = input.recovery || {}, health = input.health || {}, warning = input.warning || '';
    var recovering = /^(reconnecting|recovering)$/.test(recovery.recovery);
    var phase = input.terminal ? 'ended' : input.scheduled ? 'scheduled' : (warning === 'retry' || warning === 'unavailable' || recovery.recovery === 'failed') ? 'retry' :
      (warning === 'recovering' || recovering) ? 'recovering' : input.marketplace && warning === 'checking' ? 'checking' : health.playback_blocked && input.owned ? 'playback' : !input.owned || warning === 'waiting' || recovery.starting || !controls.ready || health.transport_connected !== true || (health.transport_recovered !== true && health.voice_connected !== true) ? 'connecting' : health.voice_connected !== true ? 'waiting' : 'connected';
    var labels = {scheduled: 'Ready for your appointment', ended: 'Call ended', retry: 'Connection interrupted', recovering: 'Reconnecting…', checking: 'Checking connection…', connecting: 'Connecting…', waiting: 'Waiting for audio', playback: 'Tap to hear audio', connected: 'Connected'};
    var activity = input.activity || {}, age = Number(input.now) - Number(activity.sampledAt);
    var measured = phase === 'connected' && activity.sid === controls.sid && activity.role === controls.role && activity.channel === 'voice' && activity.supported === true && activity.fresh === true &&
      age >= 0 && age <= 1800 && typeof activity.level === 'number' && Number.isFinite(activity.level);
    var level = measured ? Math.max(0, Math.min(1, activity.level)) : 0;
    var remoteMuted = phase === 'connected' && activity.sid === controls.sid && activity.role === controls.role && activity.muted === true;
    return {phase: phase, label: labels[phase], muted: controls.microphoneEnabled === false,
      canMute: !!(input.owned && controls.ready && !controls.busy && !input.terminal),
      level: remoteMuted ? 0 : level, measured: measured,
      activityLabel: phase === 'scheduled' ? '' : phase !== 'connected' ? 'Waiting for audio' : remoteMuted ? 'Other microphone muted' : input.marketplace && measured ? '' : measured ? (level > 0.015 ? 'Incoming audio' : 'Quiet') : 'Voice call',
      micLabel: input.owned && controls.microphoneEnabled === false ? 'Your microphone is muted' : ''};
  }
  function terminal(controls) {
    if (controls.role === 'expert') {
      var owner = root._obExpertRealtime, room = owner && owner.roomsById && owner.roomsById[text(controls.sid)];
      return !!(room && (room.terminal || terminalPattern.test(text(room.status).toLowerCase()) || terminalPattern.test(text(room.session && room.session.status).toLowerCase())));
    }
    var snapshot = root._obClientSessionSnapshot;
    return !!(snapshot && text(snapshot.id) === text(controls.sid) && terminalPattern.test(text(snapshot.status)));
  }
  // The expert portrait is reused. Bind it before showing it, even while the
  // microphone and signaling for this call are still starting.
  function prepareExpert(sid) {
    sid = text(sid);
    if (!sid || root.obIsMiniSuiteRoute?.() || (lastCall && lastCall.role === 'expert' && text(lastCall.sid) === sid)) return;
    lastCall = {role: 'expert', sid: sid};
    render();
  }
  function render() {
    if (!doc) return;
    if (identity && !identityCurrent(identity)) resetClient();
    var api = root.OB_RTC, controls = api && api.getCallControlsState && api.getCallControlsState() || {}, valid = owned(controls);
    var expertOwner = root._obExpertRealtime;
    // A focused chat can differ from the docked voice call. Only the media
    // owner may supersede old expert controls during a handoff.
    var mediaSid = text(expertOwner && expertOwner.rtcSessionId), mediaRoom = mediaSid && expertOwner.roomsById && expertOwner.roomsById[mediaSid];
    var expertVoice = mediaRoom && mediaRoom.session && mediaRoom.session.channel === 'voice' && !root.obIsMiniSuiteRoute?.();
    if (expertVoice && controls.role === 'expert' && text(controls.sid) !== mediaSid) valid = false;
    if (valid) { lastCall = {sid: controls.sid, role: controls.role}; restoreClientForSession(controls); }
    else if (expertVoice) lastCall = {sid: mediaSid, role: 'expert'};
    var recovery = valid && api.getRecoveryState && api.getRecoveryState() || {};
    if (recovery.sid && text(recovery.sid) !== text(controls.sid)) recovery = {};
    var warning = valid && root.OB_CALL_EXPERIENCE && root.OB_CALL_EXPERIENCE.getConnectionState ? root.OB_CALL_EXPERIENCE.getConnectionState(controls.sid) : '';
    var activity = valid && api.getAudioActivity && api.getAudioActivity() || {};
    var snapshot = root._obClientSessionSnapshot;
    var marketplace = valid && (controls.role === 'expert' ? !!root.obIsMiniSuiteRoute?.() : !!snapshot?.marketplace_expert_id && text(snapshot.id) === text(controls.sid));
    var state = describe({controls: controls, marketplace: marketplace, owned: valid, recovery: recovery, warning: warning, health: valid && api.getMediaHealth && api.getMediaHealth() || {}, activity: activity, terminal: terminal(controls), now: Date.now()});
    attribute(doc.getElementById('db-panel-live-session'), 'data-voice-focused', !!(valid && controls.role === 'expert' && expertOwner && text(expertOwner.focusedRoomId) === text(controls.sid)));
    nodes('[data-voice-role]').forEach(function (surface) {
      var surfaceRole=surface.getAttribute('data-voice-role');
      var scheduled=root.OB_SCHEDULED_ENTRY&&root.OB_SCHEDULED_ENTRY.view(surfaceRole);
      if(scheduled&&scheduled.channel!=='voice')scheduled=null;
      var active = valid && surfaceRole === controls.role;
      var priorEnded = !valid && lastCall && surface.getAttribute('data-voice-role') === lastCall.role && terminal(lastCall);
      var current = scheduled ? describe({now:Date.now(),controls:{},scheduled:true}) : active ? state : describe({now: Date.now(), controls: {}, terminal: priorEnded});
      var pendingExpert = !valid && lastCall && lastCall.role === 'expert' && !root.obIsMiniSuiteRoute?.();
      if (surfaceRole === 'expert' && (active || scheduled || pendingExpert)) {
        var owner = root._obExpertRealtime, room = owner && owner.roomsById && owner.roomsById[text(scheduled ? scheduled.sid : active ? controls.sid : lastCall.sid)], session = room && room.session || {};
        if(root.OB_MINI_CALL && root.obIsMiniSuiteRoute?.())session=root.OB_MINI_CALL.session(controls.sid)||{};
        var name = clean(session.client_name || session.client_display_name, 'Client');
        write(surface.querySelector('[data-voice-name]'), name);
        write(surface.querySelector('[data-voice-initials]'), initials(name));
      }
      attribute(surface, 'data-voice-phase', current.phase);
      write(surface.querySelector('[data-voice-connection]'), current.label);
      write(surface.querySelector('[data-voice-activity-label]'), current.activityLabel);
      write(surface.querySelector('[data-voice-mic-status]'), current.micLabel);
      var playback = surface.querySelector('[data-voice-playback]');
      if (playback && playback.hidden !== (current.phase !== 'playback')) playback.hidden = current.phase !== 'playback';
      var meter = surface.querySelector('[data-voice-meter]');
      if (meter) {
        var level = String(Math.round(Math.sqrt(current.level) * 100) / 100);
        if (meter.style.getPropertyValue('--voice-level') !== level) meter.style.setProperty('--voice-level', level);
        attribute(meter, 'data-measured', current.measured);
      }
      nodes('[data-voice-mute]', surface).forEach(function (button) {
        var label = current.muted ? 'Unmute' : 'Mute';
        if (button.disabled !== !current.canMute) button.disabled = !current.canMute;
        attribute(button, 'aria-pressed', current.muted);
        attribute(button, 'aria-label', label + ' microphone');
        attribute(button, 'title', current.canMute ? label + ' microphone' : 'Microphone control available when connected');
        write(button.querySelector('[data-voice-control-label]'), label);
      });
    });
    // The expert buttons are shared with video and sit outside the voice-only portrait.
    var expertButton = doc.querySelector('#rtc-mute-btn[data-voice-mute]');
    if (expertButton && valid && controls.role === 'expert' && controls.channel === 'voice') {
      if (expertButton.disabled !== !state.canMute) expertButton.disabled = !state.canMute;
      expertDisabledOwned = true;
      write(expertButton, state.muted ? 'Unmute' : 'Mute');
      attribute(expertButton, 'aria-pressed', state.muted);
      attribute(expertButton, 'aria-label', (state.muted ? 'Unmute' : 'Mute') + ' microphone');
    } else if (expertButton && !valid && expertVoice) {
      expertButton.disabled = true; expertDisabledOwned = true;
    } else if (expertButton && expertDisabledOwned) {
      expertButton.disabled = false; expertDisabledOwned = false;
    }
    if (!valid) stop();
  }
  function tick() { if (!doc.hidden) render(); }
  function start() {
    render();
    var api = root.OB_RTC, controls = api && api.getCallControlsState && api.getCallControlsState();
    if (!doc.hidden && owned(controls) && !timer) timer = root.setInterval(tick, 500);
  }
  function stop() { if (timer) root.clearInterval(timer); timer = null; }
  if (doc) {
    doc.addEventListener('click', function (event) {
      var playback = event.target.closest && event.target.closest('[data-voice-playback]');
      if (playback && !playback.hidden) {
        var playbackSurface = playback.closest('[data-voice-role]'), playbackApi = root.OB_RTC, playbackControls = playbackApi && playbackApi.getCallControlsState && playbackApi.getCallControlsState();
        if (playbackSurface && owned(playbackControls) && playbackSurface.getAttribute('data-voice-role') === playbackControls.role && typeof playbackApi.resumePlayback === 'function') playbackApi.resumePlayback(playbackControls.sid);
        render(); return;
      }
      var button = event.target.closest && event.target.closest('[data-voice-mute]');
      if (!button || button.disabled || button.id === 'rtc-mute-btn') return;
      var surface = button.closest('[data-voice-role]'), api = root.OB_RTC, controls = api && api.getCallControlsState && api.getCallControlsState();
      if (!surface || !owned(controls) || surface.getAttribute('data-voice-role') !== controls.role || !controls.ready || controls.busy) return;
      api.toggleMute(); render();
    });
    doc.addEventListener('visibilitychange', function () { if (doc.hidden) stop(); else start(); });
    root.addEventListener('ob:rtc-controls', start);
    root.addEventListener('pagehide', stop);
    root.addEventListener('pageshow', start);
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start); else start();
  }
  root.OB_VOICE_PRESENTATION = Object.freeze({bindClient: bindClient, resetClient: resetClient, prepareExpert: prepareExpert, render: render, describe: describe, profile: profile, initials: initials});
})(typeof window !== 'undefined' ? window : globalThis);
