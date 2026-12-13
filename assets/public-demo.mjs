export function mountDemo(root) {
  const owned = new AbortController();
  const listen = (node, type, listener) => node.addEventListener(type, listener, {signal:owned.signal});
  'use strict';
  var player = root.querySelector('#' + 'ob-demo-player');
  var video = root.querySelector('#' + 'ob-demo-video');
  var play = root.querySelector('#' + 'ob-demo-play');
  var error = root.querySelector('#' + 'ob-demo-error');
  var home = root.querySelector('#' + 'mkt-page-home');
  var marketing = root.closest('#view-1');
  if (!player || !video || !play || !home || !marketing) return;
  var section = root.querySelector('#' + 'ownlybiz-demo');
  var header = section && section.querySelector('.section-header');
  var title = root.querySelector('#' + 'ob-demo-title');
  if (!section || !header || !title) return;
  // Retained BFcache DOM restores the same approved source after pagehide
  // released it. Restoration never resumes playback without a user gesture.
  const mediaSources=[video,...video.querySelectorAll('source')];
  let restored=false;
  for (const media of mediaSources) {
    const src=media.getAttribute('src');
    if (src) media.dataset.obDemoSource=src;
    else if (media.dataset.obDemoSource) {media.setAttribute('src',media.dataset.obDemoSource);restored=true;}
  }
  if (restored) video.load();
  play.disabled=false;
  function active() { return !owned.signal.aborted && home.isConnected && home.classList.contains('active') && marketing.classList.contains('active'); }

  function navigationInset() {
    var nav = marketing.querySelector('.mkt-nav');
    if (!nav || !nav.getClientRects().length) return 0;
    var style = getComputedStyle(nav), rect = nav.getBoundingClientRect();
    if (style.position === 'fixed') return Math.max(0, rect.bottom);
    if (style.position !== 'sticky') return 0;
    // A sticky nav inside an overflow container scrolls away with that container;
    // it does not cover the document's destination. Mobile nav is relative.
    for (var ancestor = nav.parentElement; ancestor && ancestor !== document.body && ancestor !== document.documentElement; ancestor = ancestor.parentElement) {
      if (/auto|scroll|hidden|overlay/.test(getComputedStyle(ancestor).overflowY)) return 0;
    }
    return Math.max(0, parseFloat(style.top) || 0) + rect.height;
  }
  function fitPlayer() {
    if (!active() || !header.getClientRects().length) return;
    var gap = parseFloat(getComputedStyle(header).marginBottom) || 0;
    var height = Math.max(120, window.innerHeight - navigationInset() - 16 - header.getBoundingClientRect().height - gap - 20);
    player.style.maxWidth = Math.min(860, height * 16 / 9) + 'px';
  }
  var jump = root.querySelector('#' + 'ob-demo-jump');
  if (jump) listen(jump, 'click', function (event) {
    if (!active() || !header.getClientRects().length) return;
    event.preventDefault();
    fitPlayer();
    var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Target the visible header, not the section's decorative padding.
    // Explicit document scrolling avoids overflow ancestors absorbing the jump.
    window.scrollTo({ top: Math.max(0, window.scrollY + header.getBoundingClientRect().top - navigationInset() - 16), behavior: reducedMotion ? 'instant' : 'smooth' });
    title.focus({ preventScroll: true });
  });

  function message(text) { if (error) { error.textContent = text; error.hidden = !text; } }
  function reflectPlayback() { play.hidden = !video.paused && !video.ended; }
  listen(play, 'click', function () {
    message('');
    play.disabled = true;
    // Keep play() directly within the user's click for browser media policies.
    var started = video.play();
    if (started && typeof started.then === 'function') started.then(function () {
      if (owned.signal.aborted) return;
      play.disabled = false;
    }, function (failure) {
      if (owned.signal.aborted) return;
      play.disabled = false;
      reflectPlayback();
      if (active() && failure.name !== 'AbortError') message('Playback could not start. Use the video controls to try again.');
    });
    else play.disabled = false;
  });
  listen(video, 'play', function () { message(''); reflectPlayback(); });
  listen(video, 'pause', reflectPlayback);
  listen(video, 'ended', reflectPlayback);
  listen(video, 'error', function () { reflectPlayback(); message('The demo could not load. Please try again later.'); });
  listen(video, 'loadedmetadata', fitPlayer);
  reflectPlayback();
  fitPlayer();
  listen(window, 'resize', fitPlayer);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitPlayer);

  return function unmountDemo() {
    if (owned.signal.aborted) return;
    owned.abort();video.pause();
    for (const media of mediaSources) media.removeAttribute('src');
    video.load();
  };
}
