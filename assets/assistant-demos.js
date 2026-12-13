(function () {
  'use strict';

  const drawer = document.getElementById('ob-guidance-drawer');
  const dialog = document.getElementById('ob-assistant-demo-dialog');
  if (!drawer || !dialog) return;

  const demos = [
    {id: 'intro', title: 'Send one link.', duration: '0:59', directory: 'send-one-link-20261211', file: 'film.mp4', page: '/demos/meet-ownlybiz'},
    {id: 'booking', title: 'Set up your public booking page', duration: '2:15', directory: 'booking-page-demo', file: 'walkthrough.mp4', page: '/how/booking-page-demo'},
    {id: 'session', title: 'See a live session from both sides', duration: '3:21', directory: 'live-session-demo', file: 'walkthrough.mp4', page: '/how/live-session-demo'},
    {id: 'overview', title: 'From a booking link to a receipt', duration: '1:15', directory: 'overview-demo', file: 'overview.mp4', page: '/demos/overview'},
    {id: 'assistant', title: 'Check bookings and create a promo code', duration: '1:24', directory: 'demo-howtos-20261211/personal-assistant', file: 'walkthrough.mp4', page: '/demos/personal-assistant'},
    {id: 'email', title: 'Send a campaign from Email Center', duration: '1:36', directory: 'demo-howtos-20261211/email-center', file: 'walkthrough.mp4', page: '/demos/email-center'},
    {id: 'domain', title: 'Connect your own domain', duration: '1:34', directory: 'demo-howtos-20261211/custom-domain', file: 'walkthrough.mp4', page: '/demos/custom-domain'},
    {id: 'editor', title: 'Edit your website and add a content page', duration: '1:27', directory: 'demo-howtos-20261211/website-editor', file: 'walkthrough.mp4', page: '/demos/website-editor'}
  ].map(Object.freeze);
  const list = document.getElementById('ob-assistant-demo-list');
  const title = document.getElementById('ob-assistant-demo-title');
  const video = document.getElementById('ob-assistant-demo-video');
  const error = document.getElementById('ob-assistant-demo-error');
  let returnFocus;

  function media(demo, file) {
    return '/assets/' + demo.directory + '/' + file;
  }

  function get(id) {
    return demos.find(demo => demo.id === id) || null;
  }

  for (const demo of demos) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.obDemoId = demo.id;
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-controls', dialog.id);
    const poster = document.createElement('img');
    poster.alt = '';
    poster.loading = 'lazy';
    poster.width = 80;
    poster.height = 45;
    poster.src = media(demo, 'poster.jpg');
    const name = document.createElement('span');
    name.textContent = demo.title;
    const runtime = document.createElement('span');
    runtime.className = 'ob-assistant-demo-runtime';
    runtime.textContent = demo.duration;
    button.append(poster, name, runtime);
    list.append(button);
  }

  function open(id, trigger) {
    const demo = get(id);
    if (!demo || drawer.hidden) return false;
    returnFocus = trigger || document.activeElement;
    title.textContent = demo.title;
    error.hidden = true;
    error.querySelector('a').href = 'https://ownlybiz.com' + demo.page;
    const captions = document.createElement('track');
    captions.kind = 'captions';
    captions.label = 'English';
    captions.srclang = 'en';
    captions.src = media(demo, 'english.vtt');
    video.replaceChildren(captions);
    video.poster = media(demo, 'poster.jpg');
    video.src = media(demo, demo.file);
    if (!dialog.open) dialog.showModal();
    return true;
  }

  function close() {
    if (!dialog.open) return;
    video.pause();
    video.removeAttribute('src');
    video.removeAttribute('poster');
    video.replaceChildren();
    video.load();
    dialog.close();
    const target = returnFocus?.isConnected ? returnFocus : document.getElementById('ob-guidance-title');
    target.focus({preventScroll: true});
    returnFocus = null;
  }

  drawer.addEventListener('click', event => {
    const button = event.target.closest('button[data-ob-demo-id]');
    if (button) open(button.dataset.obDemoId, button);
  });
  document.getElementById('ob-assistant-demo-close').addEventListener('click', close);
  dialog.addEventListener('keydown', event => {
    if (event.key === 'Escape') event.stopPropagation();
  });
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    close();
  });
  video.addEventListener('error', () => {
    if (dialog.open && video.error) error.hidden = false;
  });
  window.addEventListener('pagehide', close);
  window.OBAssistantDemos = Object.freeze({get, open, close, ids: Object.freeze(demos.map(demo => demo.id))});
}());
