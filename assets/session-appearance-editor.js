(function (root) {
  'use strict';

  const $ = name => document.getElementById('ob-room-' + name);
  const modes = ['chat', 'voice', 'video'];
  const defaults = {
    accent: '', surface: 'standard', corners: 'standard', chat_accent: '', chat_incoming: '',
    chat_text: 'standard', voice_accent: '', voice_portrait: 'standard', video_accent: '', video_nameplate: 'standard'
  };
  const looks = [
    { name: 'Original', colors: ['#f3eee4', '#fffdf8', '#824026'], settings: {} },
    { name: 'Seaglass', colors: ['#d8eee7', '#bce1d4', '#166252'], settings: {
      accent: '#166252', surface: 'tinted', corners: 'soft', chat_incoming: '#d9efe5', voice_portrait: 'circle', video_nameplate: 'light'
    } },
    { name: 'Mulberry', colors: ['#ecddea', '#dfc6df', '#703858'], settings: {
      accent: '#703858', surface: 'tinted', corners: 'soft', chat_incoming: '#f1ddeb', chat_text: 'large',
      voice_accent: '#754c83', voice_portrait: 'rounded', video_nameplate: 'dark'
    } },
    { name: 'Ember', colors: ['#f5ddc7', '#f1bf98', '#943c21'], settings: {
      accent: '#943c21', surface: 'tinted', corners: 'tailored', chat_incoming: '#ffe1bf',
      voice_portrait: 'square', video_accent: '#713b29', video_nameplate: 'dark'
    } }
  ];
  const colors = {
    accent: ['Room accent', 'Standard', '#6654a4'],
    chat_accent: ['Client bubbles', 'Shared', '#824026'],
    chat_incoming: ['Expert bubbles', 'Standard', '#fffdf8'],
    voice_accent: ['Portrait accent', 'Shared', '#5946ac'],
    video_accent: ['Video accent', 'Shared', '#313933']
  };
  let card, draft = {...defaults}, mode = 'chat', expertName = '', notifyChange;

  function element(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text) el.textContent = text;
    return el;
  }
  function same(a, b) { return Object.keys(defaults).every(key => a[key] === b[key]); }
  function normalized(value) { return {...defaults, ...root.OBSessionAppearance.normalize(value)}; }
  function read() { return root.OBSessionAppearance.normalize(draft); }
  function forSave() { return {...draft}; }
  function change(key, value, fromInput) {
    if (draft[key] === value) return;
    draft[key] = value;
    render();
    if (!fromInput) notifyChange();
  }

  function buildColor(field) {
    const key = field.dataset.roomColorField;
    const [title, fallback] = colors[key];
    const label = element('label', '', title), row = element('div', 'room-color-row');
    const swatch = element('span', 'room-color-swatch'), input = element('input');
    input.type = 'color'; input.id = 'ob-room-' + key;
    label.htmlFor = input.id;
    const output = element('span', 'room-color-value');
    output.id = input.id + '-value';
    input.setAttribute('aria-describedby', output.id);
    const reset = element('button', 'room-color-reset', 'Use ' + fallback.toLowerCase());
    reset.type = 'button'; reset.id = input.id + '-reset'; reset.setAttribute('aria-label', 'Use ' + fallback.toLowerCase() + ' color for ' + title.toLowerCase());
    input.addEventListener('input', () => change(key, input.value, true));
    input.addEventListener('change', () => change(key, input.value, true));
    reset.addEventListener('click', () => { change(key, ''); input.focus(); });
    swatch.append(input); row.append(swatch, output, reset); field.append(label, row);
  }

  function buildLook(look) {
    const button = element('button', 'room-look');
    button.type = 'button'; button.dataset.look = look.name;
    const sample = element('span', 'room-look-art'); sample.setAttribute('aria-hidden', 'true');
    look.colors.forEach((value, i) => sample.style.setProperty('--sample-' + i, value));
    sample.append(element('i', 'room-look-paper'), element('i', 'room-look-bubble'));
    const label = element('span', 'room-look-label', look.name);
    const selected = element('span', 'room-look-check', '✓'); selected.setAttribute('aria-hidden', 'true');
    label.append(selected); button.append(sample,label); $('looks').append(button);
    button.addEventListener('click', () => {
      const next = normalized(look.settings);
      if (same(next,draft)) return;
      draft = next; render(); notifyChange();
    });
  }

  function render() {
    if (!card) return;
    for (const [key, [, fallback, base]] of Object.entries(colors)) {
      const input = $(key), color = draft[key] || (fallback === 'Shared' && draft.accent) || base;
      input.value = color; input.parentElement.style.backgroundColor = color;
      $(key + '-value').textContent = draft[key] ? color.toUpperCase() : fallback;
      $(key + '-reset').hidden = !draft[key];
    }
    for (const input of card.querySelectorAll('[data-room-setting]')) input.value = draft[input.dataset.roomSetting];
    for (const look of looks) {
      const button = $('looks').querySelector('[data-look="' + look.name + '"]');
      button.setAttribute('aria-pressed', String(same(draft, normalized(look.settings))));
    }
    const preview = $('preview');
    preview.removeAttribute('style');
    for (const [property, value] of Object.entries(root.OBSessionAppearance.tokens(draft, mode))) preview.style.setProperty(property, value);
    preview.dataset.surface = draft.surface;
    const name = expertName || 'Your expert';
    const words = name.trim().split(/\s+/);
    const initials = (Array.from(words[0])[0] + (words.length > 1 ? Array.from(words.at(-1))[0] : '')).toUpperCase();
    for (const n of preview.querySelectorAll('[data-room-expert]')) n.textContent = name;
    for (const n of preview.querySelectorAll('[data-room-initials]')) n.textContent = initials;
    for (const kind of modes) {
      $('preview-' + kind).hidden = $('fields-' + kind).hidden = kind !== mode;
      $('show-' + kind).setAttribute('aria-pressed', String(kind === mode));
    }
    $('reset').disabled = same(draft, defaults);
  }

  function fill(value, resetMode, name) {
    draft = normalized(value);
    if (typeof name === 'string') expertName = name.trim();
    if (resetMode) mode = 'chat';
    render();
  }
  function show(kind) { mode = modes.includes(kind) ? kind : 'chat'; render(); }
  function bind(markChanged) {
    const node = document.getElementById('ob-session-appearance');
    if (!node || node === card) return;
    card = node; notifyChange = markChanged;
    looks.forEach(buildLook); card.querySelectorAll('[data-room-color-field]').forEach(buildColor);
    card.querySelectorAll('[data-room-setting]').forEach(input => input.addEventListener('change', () => change(input.dataset.roomSetting, input.value, true)));
    for (const kind of modes) $('show-' + kind).addEventListener('click', () => show(kind));
    $('reset').addEventListener('click', () => {
      if (same(draft, defaults)) return;
      fill(defaults); notifyChange();
      $('looks').querySelector('button').focus();
    });
    render();
  }
  root.OBSessionAppearanceEditor = Object.freeze({bind, read, forSave, fill, show});
})(window);
