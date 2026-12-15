/* Expert session layout only. The native runtime owns media, notes and billing. */
(function (root) {
  'use strict';
  function text(value) { return value == null ? '' : String(value); }
  function channel(room) {
    var value = text(room && room.session && room.session.channel).toLowerCase();
    return /^(chat|voice|video)$/.test(value) ? value : '';
  }
  function ended(room) {
    var terminal = /^(ended|completed|cancelled|canceled|declined|expired|failed|settling)$/;
    return !!(room && (room.terminal || terminal.test(text(room.status).toLowerCase()) || terminal.test(text(room.session && room.session.status).toLowerCase())));
  }
  function describe(owner, controls) {
    var rooms = owner && owner.roomsById || {}, focusedId = text(owner && owner.focusedRoomId), mediaId = text(owner && owner.rtcSessionId);
    var focused = rooms[focusedId], media = rooms[mediaId], focusedMode = channel(focused), mediaMode = channel(media);
    if (!mediaId || ended(media)) mediaMode = '';
    else if (!mediaMode && controls && controls.active && controls.role === 'expert' && text(controls.sid) === mediaId) mediaMode = text(controls.channel);
    if (!/^(voice|video)$/.test(mediaMode)) mediaMode = '';
    return {
      focusedMode: focusedMode || (focusedId ? 'loading' : 'idle'),
      focusedState: ended(focused) ? 'ended' : focusedMode ? 'open' : 'empty',
      mediaMode: mediaMode || 'none',
      docked: !!(mediaMode && focusedId !== mediaId),
      mediaReadiness: !focusedId && !mediaId,
      filesSettings: !!((focusedMode && !ended(focused)) || mediaMode)
    };
  }
  function attribute(node, name, value) { if (node && node.getAttribute(name) !== value) node.setAttribute(name, value); }
  function show(node, visible, display) {
    if (!node) return;
    if (node.hidden !== !visible) node.hidden = !visible;
    var next = visible ? display : 'none';
    if (node.style.display !== next) node.style.display = next;
  }
  function project(owner) {
    var doc = root.document, byId = function (id) { return doc.getElementById(id); }, rtc = byId('expert-rtc-area');
    // Mini mode deliberately borrows the same media node and has its own owner.
    if (rtc && rtc.closest && rtc.closest('#ob-mini-expert-rtc-mount')) return null;
    var api = root.OB_RTC, controls = api && api.getCallControlsState ? api.getCallControlsState() : null;
    var state = describe(owner, controls), pane = byId('ob-expert-live-focus-pane');
    attribute(pane, 'data-session-mode', state.focusedMode);
    attribute(pane, 'data-session-state', state.focusedState);
    attribute(rtc, 'data-media-mode', state.mediaMode);
    show(byId('ob-expert-media-ready-card'), state.mediaReadiness, '');
    show(byId('ob-expert-conversation-card'), state.focusedMode === 'chat', 'flex');
    show(byId('ob-expert-session-files-settings'), state.filesSettings, '');
    if (state.mediaMode === 'voice' && root.OB_VOICE_PRESENTATION && root.OB_VOICE_PRESENTATION.prepareExpert) {
      root.OB_VOICE_PRESENTATION.prepareExpert(owner.rtcSessionId);
    }
    show(byId('expert-rtc-voice-viz'), state.mediaMode === 'voice', '');
    show(byId('expert-rtc-video-box'), state.mediaMode === 'video', 'block');
    show(byId('rtc-cam-btn'), state.mediaMode === 'video', '');
    return state;
  }
  root.OB_EXPERT_SESSION_PRESENTATION = Object.freeze({describe: describe, project: project});
})(window);
