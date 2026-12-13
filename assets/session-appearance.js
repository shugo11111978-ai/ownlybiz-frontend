// Presentation for the client's private room and Website Editor previews.
(function (root) {
  'use strict';
  let active = null;
  let displayed = '';
  const defaults = {accent: '', surface: 'standard', corners: 'standard'};
  const channels = ['chat', 'voice', 'video'];
  const options = {
    chat_text: {large: '18px', larger: '20px'},
    voice_portrait: {circle: '50%', rounded: '20px', square: '0px'},
    video_nameplate: {dark: '#211c19', light: '#ffffff'},
  };
  let applied = {};
  let nameplateObserver = null;

  function normalize(value) {
    value = value && typeof value === 'object' ? value : defaults;
    const color = hex => typeof hex === 'string' && /^#[0-9a-f]{6}$/i.test(hex) ? hex.toLowerCase() : '';
    const style = {
      accent: color(value.accent),
      surface: value.surface === 'tinted' ? 'tinted' : 'standard',
      corners: ['soft', 'tailored'].includes(value.corners) ? value.corners : 'standard',
    };
    for (const field of ['chat_accent', 'voice_accent', 'video_accent', 'chat_incoming']) {
      const hex = color(value[field]);
      if (hex) style[field] = hex;
    }
    for (const [field, allowed] of Object.entries(options)) {
      if (typeof value[field] === 'string' && Object.hasOwn(allowed, value[field])) style[field] = value[field];
    }
    return style;
  }

  function rgb(hex) {
    return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  }

  function mix(base, accent, fraction) {
    return '#' + base.map((n, i) => Math.round(n + (accent[i] - n) * fraction).toString(16).padStart(2, '0')).join('');
  }

  function foreground(parts) {
    const linear = parts.map(n => {
      const s = n / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    const luminance = linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
    return (luminance + 0.05) ** 2 >= 0.0525 ? '#000000' : '#ffffff';
  }

  function palette(style, accent) {
    const result = {};
    const parts = rgb(accent || '#6654a4');
    if (accent) {
      result['--ob-room-accent'] = accent;
      result['--ob-room-on-accent'] = foreground(parts);
    }
    if (style.surface === 'tinted') {
      result['--ob-room-tint'] = mix([255, 255, 255], parts, 0.07);
      result['--ob-room-dark-tint'] = mix([20, 25, 22], parts, 0.14);
    }
    return result;
  }

  function tokens(value, channel) {
    const style = normalize(value);
    const accent = channels.includes(channel) && style[channel + '_accent'] || style.accent;
    const result = palette(style, accent);
    if (style.corners !== 'standard') result['--ob-room-radius'] = style.corners === 'soft' ? '20px' : '6px';
    if (style.chat_incoming) {
      result['--ob-room-incoming'] = style.chat_incoming;
      result['--ob-room-on-incoming'] = foreground(rgb(style.chat_incoming));
    }
    if (style.chat_text) result['--ob-room-chat-font'] = options.chat_text[style.chat_text];
    if (style.voice_portrait) result['--ob-room-portrait-radius'] = options.voice_portrait[style.voice_portrait];
    if (style.video_nameplate) {
      result['--ob-room-nameplate'] = options.video_nameplate[style.video_nameplate];
      result['--ob-room-on-nameplate'] = style.video_nameplate === 'dark' ? '#ffffff' : '#211c19';
    }
    return result;
  }

  function compareNameplates(view, enabled) {
    if (!enabled) {
      if (nameplateObserver) nameplateObserver.disconnect();
      nameplateObserver = null;
      return;
    }
    if (nameplateObserver) return;
    const fallback = view.querySelector?.('#vid-nametag');
    const stage = fallback?.parentElement;
    if (!stage) return;
    function compare() {
      const peer = stage.querySelector('.ob-call-peer-label')?.textContent.trim();
      fallback.toggleAttribute('data-room-duplicate', !!peer && peer === fallback.textContent.trim());
    }
    compare();
    nameplateObserver = new MutationObserver(compare);
    nameplateObserver.observe(stage, {childList: true, characterData: true, subtree: true});
  }

  function paint(value) {
    const style = normalize(value);
    const signature = JSON.stringify(style);
    if (signature === displayed) return;
    const view = root.document.getElementById('view-5');
    if (!view) return;
    displayed = signature;
    const values = tokens(style);
    for (const channel of channels) {
      const override = style[channel + '_accent'];
      view.toggleAttribute('data-room-' + channel + '-accent', !!override);
      if (override) {
        for (const [name, color] of Object.entries(palette(style, override))) {
          values[name.replace('--ob-room-', '--ob-room-' + channel + '-')] = color;
        }
      }
    }
    for (const name of Object.keys(applied)) {
      if (!(name in values)) view.style.removeProperty(name);
    }
    for (const [name, value] of Object.entries(values)) {
      if (applied[name] !== value) view.style.setProperty(name, value);
    }
    applied = values;
    view.toggleAttribute('data-room-accent', !!style.accent);
    view.toggleAttribute('data-room-tinted', style.surface === 'tinted');
    view.toggleAttribute('data-room-corners', style.corners !== 'standard');
    view.toggleAttribute('data-room-incoming', !!style.chat_incoming);
    view.toggleAttribute('data-room-chat-font', !!style.chat_text);
    view.toggleAttribute('data-room-portrait', !!style.voice_portrait);
    view.toggleAttribute('data-room-nameplate', !!style.video_nameplate);
    compareNameplates(view, !!style.video_nameplate);
  }

  function clear() {
    if (active && active.controller) active.controller.abort();
    active = null;
    paint(defaults);
  }

  function sessionId(session) {
    return session ? String(session.id || session.session_id || '') : '';
  }

  function clientMatches(owner, session) {
    if (!owner || owner.role !== 'client' || !owner.token || !session || !session.client_id
        || /^(ended|completed|cancell?ed|declined|expired|failed|settling)$/.test(session.status || '')) return false;
    try { return String(JSON.parse(owner.principal)[0]) === String(session.client_id); }
    catch (_) { return false; }
  }

  function publicAppearance(session) {
    const expert = root._currentExpert;
    if (!expert || !session.expert_id || String(expert.user_id || expert.id || '') !== String(session.expert_id)
        || !expert.slug || root.__obPublicExpertPayloadAppliedSlug !== expert.slug || ![true, 1, '1'].includes(expert.website_published)) return null;
    let content = expert.website_content;
    if (typeof content === 'string') {
      try { content = JSON.parse(content); } catch (_) { return null; }
    }
    return content && content.session_appearance;
  }

  function current(record) {
    const session = root._obClientSessionSnapshot;
    return active === record && clientMatches(record.owner, session) && sessionId(session) === record.sid
      && String(session.expert_id || '') === record.expert && String(root._obActiveSessId || root._sessId || '') === record.sid
      && root.OB_CLIENT_CONTEXT.isCurrent(record.owner, {exactCredential: true});
  }

  async function readAppearance(record) {
    const controller = new AbortController();
    record.controller = controller;
    const timeout = root.setTimeout(() => controller.abort(), 10000);
    try {
      const base = String(root.OWNLYBIZ_API_URL || root._OB_BACKEND || '').replace(/\/+$/, '');
      if (!/^https?:\/\//.test(base)) return;
      const response = await root.fetch(base + '/api/sessions/' + encodeURIComponent(record.sid) + '/appearance', {
        signal: controller.signal, cache: 'no-store', headers: {Authorization: 'Bearer ' + record.owner.token},
      });
      if (!response.ok) {
        if ([401, 403, 404].includes(response.status) && current(record)) paint(defaults);
        return;
      }
      const payload = await response.json();
      if (!current(record)) return;
      const appearance = payload && payload.session_appearance;
      paint(appearance || defaults);
      record.loaded = !!appearance && typeof appearance === 'object' && !Array.isArray(appearance);
    } catch (_) {
      // An unavailable appearance service must never interrupt an active session.
    } finally {
      root.clearTimeout(timeout);
      record.controller = null;
      record.retryAt = Date.now() + 30000;
    }
  }

  function sync(owner, session) {
    const sid = sessionId(session);
    if (!sid || !clientMatches(owner, session) || !session.expert_id
        || String(root._obActiveSessId || root._sessId || '') !== sid) {
      if (active) clear();
      return;
    }
    const expert = String(session.expert_id);
    if (!active || active.sid !== sid || active.expert !== expert
        || active.owner.token !== owner.token || active.owner.identityGeneration !== owner.identityGeneration) {
      clear();
      active = {sid, expert, owner, controller: null, loaded: false, retryAt: 0};
    }
    if (active.loaded) return;
    if (active.profile !== root._currentExpert || active.websiteContent !== root._currentExpert?.website_content) {
      active.profile = root._currentExpert;
      active.websiteContent = active.profile?.website_content;
      paint(publicAppearance(session) || defaults);
    }
    if (!active.controller && Date.now() >= active.retryAt) readAppearance(active);
  }

  root.OBSessionAppearance = Object.freeze({normalize, tokens, sync});
  root.document.addEventListener('DOMContentLoaded', function () {
    if (root.OB_CLIENT_CONTEXT) root.OB_CLIENT_CONTEXT.register('client-room-appearance', {teardown: clear, credentialRotated: clear});
  }, {once: true});
})(window);
