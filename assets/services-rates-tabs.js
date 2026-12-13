/* Native Services & Rates navigation. Form modules own their data and save actions. */
(function (root) {
  'use strict';
  var keys = ['rates', 'packages', 'prepaid'];
  var selected = 'rates';
  var lastRoute = '';

  function render() {
    var shell = document.getElementById('db-panel-payments');
    if (!shell) return;
    shell.dataset.obPricingTab = selected;
    keys.forEach(function (key) {
      var tab = document.getElementById('ob-pricing-tab-' + key);
      var panel = document.getElementById('ob-pricing-panel-' + key);
      if (tab) {
        tab.setAttribute('aria-selected', String(key === selected));
        tab.tabIndex = key === selected ? 0 : -1;
      }
      if (panel) panel.hidden = key !== selected;
    });
  }

  function select(key, focus) {
    if (keys.indexOf(key) < 0) return false;
    selected = key;
    render();
    if (focus) {
      var tab = document.getElementById('ob-pricing-tab-' + key);
      if (tab) tab.focus();
    }
    return true;
  }

  function syncRoute() {
    var shell = document.getElementById('db-panel-payments');
    var route = root.location.pathname + root.location.search;
    if (route !== lastRoute && shell && shell.classList.contains('active') && shell.classList.contains('show-pricing')) {
      lastRoute = route;
      if (/^\/dash\/[^/]+\/pricing\/?$/.test(root.location.pathname)) {
        var key = new URLSearchParams(root.location.search).get('pricing_tab');
        if (keys.indexOf(key) >= 0) selected = key;
      }
    }
    render();
  }

  function reset() { lastRoute = ''; select('rates'); }

  function boot() {
    var list = document.getElementById('ob-services-rates-tabs');
    if (!list) return;
    list.addEventListener('click', function (event) {
      var tab = event.target.closest('[data-pricing-tab]');
      if (tab && list.contains(tab)) select(tab.dataset.pricingTab);
    });
    list.addEventListener('keydown', function (event) {
      var tab = event.target.closest('[data-pricing-tab]');
      if (!tab || !list.contains(tab)) return;
      var index = keys.indexOf(tab.dataset.pricingTab);
      if (event.key === 'ArrowRight') index = (index + 1) % keys.length;
      else if (event.key === 'ArrowLeft') index = (index + keys.length - 1) % keys.length;
      else if (event.key === 'Home') index = 0;
      else if (event.key === 'End') index = keys.length - 1;
      else return;
      event.preventDefault();
      select(keys[index], true);
    });
    root.addEventListener('ownlybiz:dashboard-panel-changed', syncRoute);
    root.addEventListener('popstate', syncRoute);
    if (root.OB_CLIENT_CONTEXT && typeof root.OB_CLIENT_CONTEXT.register === 'function') {
      root.OB_CLIENT_CONTEXT.register('services-rates-tabs', { teardown: reset, changed: reset });
    }
    syncRoute();
  }

  root.OBServicesRatesTabs = { select: select };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})(window);
