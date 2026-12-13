(function () {
  'use strict';
  var player = document.getElementById('ob-demo-player');
  var video = document.getElementById('ob-demo-video');
  var play = document.getElementById('ob-demo-play');
  var error = document.getElementById('ob-demo-error');
  var home = document.getElementById('mkt-page-home');
  var marketing = document.getElementById('view-1');
  if (!player || !video || !play || !home || !marketing) return;
  var section = document.getElementById('ownlybiz-demo');
  var header = section && section.querySelector('.section-header');
  var title = document.getElementById('ob-demo-title');
  if (!section || !header || !title) return;
  function active() { return home.classList.contains('active') && marketing.classList.contains('active'); }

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
  var jump = document.getElementById('ob-demo-jump');
  if (jump) jump.addEventListener('click', function (event) {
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
  play.addEventListener('click', function () {
    message('');
    play.disabled = true;
    // Keep play() directly within the user's click for browser media policies.
    var started = video.play();
    if (started && typeof started.then === 'function') started.then(function () {
      play.disabled = false;
    }, function (failure) {
      play.disabled = false;
      reflectPlayback();
      if (active() && failure.name !== 'AbortError') message('Playback could not start. Use the video controls to try again.');
    });
    else play.disabled = false;
  });
  video.addEventListener('play', function () { message(''); reflectPlayback(); });
  video.addEventListener('pause', reflectPlayback);
  video.addEventListener('ended', reflectPlayback);
  video.addEventListener('error', function () { reflectPlayback(); message('The demo could not load. Please try again later.'); });
  video.addEventListener('loadedmetadata', fitPlayer);
  reflectPlayback();
  fitPlayer();
  window.addEventListener('resize', fitPlayer);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitPlayer);

  // Retain the native inline player, but stop playback when its route is left.
  var visibility = new MutationObserver(function () {
    if (!active()) video.pause();
    else fitPlayer();
  });
  visibility.observe(home, { attributes: true, attributeFilter: ['class'] });
  visibility.observe(marketing, { attributes: true, attributeFilter: ['class'] });
}());
