/* Geometry shared by fixed client screens and checkout sheets. */
(function (root) {
  'use strict';
  var doc = root.document, visual = root.visualViewport;
  var observers = [], frame = 0, settle = 0;

  function measure() {
    // Safari can shrink innerHeight at the same time as the visual viewport.
    // A fixed element still uses the layout viewport as its coordinate system.
    var layout = Math.max(doc.documentElement.clientHeight, root.innerHeight);
    var height = visual && visual.height > 0 ? visual.height : root.innerHeight;
    var room = Math.max(0, layout - height);
    // Discard any leftover pan once the keyboard has closed. Do not resize
    // or reposition the user's content underneath a deliberate pinch zoom.
    var top = visual ? Math.max(0, Math.min(visual.offsetTop || 0, room)) : 0;
    return {
      top: Math.round(top), height: Math.round(height),
      keyboard: room > 100, zoomed: !!visual && visual.scale > 1.01
    };
  }

  function schedule() {
    if (frame) return;
    frame = root.requestAnimationFrame(function () {
      frame = 0;
      observers.forEach(function (notify) { notify(); });
    });
  }
  function transition() {
    schedule();
    // A change of focus (including into a card iframe) can finish panning
    // after the last resize. Sample once after the keyboard animation.
    root.clearTimeout(settle);
    settle = root.setTimeout(schedule, 450);
  }
  function watch(notify) {
    observers.push(notify);
    if (observers.length > 1) return;
    if (visual) {
      visual.addEventListener('scroll', schedule, {passive: true});
      visual.addEventListener('resize', transition, {passive: true});
    }
    ['resize', 'orientationchange', 'pageshow', 'focus', 'blur'].forEach(function (name) {
      root.addEventListener(name, transition, {passive: true});
    });
    doc.addEventListener('focusin', transition);
    doc.addEventListener('focusout', transition);
  }
  root.OBClientViewport = {measure: measure, watch: watch};
})(window);
