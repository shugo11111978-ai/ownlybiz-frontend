(function () {
  'use strict';
  var escape = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var number = function (v) { return Number(v || 0).toLocaleString(); };
  var money = function (v) { return '$' + (Number(v || 0) / 1000000).toFixed(6); };
  function render(scope) {
    var today = new Date().toISOString().slice(0, 10), from = new Date(Date.parse(today) - 29 * 86400000).toISOString().slice(0, 10);
    return '<section id="ob-ai-usage-' + escape(scope) + '" class="ob-ai-usage"><h3>Usage &amp; cost transparency</h3><p>Provider usage and estimated USD cost for ' + (scope === 'admin' ? 'Admin AI' : 'Expert AI') + '.</p>' +
      '<form data-usage-filter class="ob-ai-scope-filters"><label>From (UTC)<input type="date" name="from" value="' + from + '" required></label><label>To (UTC)<input type="date" name="to" value="' + today + '" required></label><button type="submit" class="btn">Update report</button></form>' +
      '<div data-usage-status role="status" style="margin:12px 0"></div><div data-usage-content></div></section>';
  }
  function chart(data, metric) {
    var label = metric === 'estimated_cost_microusd' ? 'Estimated USD (priced requests only)' : metric === 'tokens' ? 'Text tokens' : 'Provider requests';
    var points = data.daily, value = function (p) { return metric === 'tokens' ? p.input_tokens + p.output_tokens : p[metric]; };
    var max = Math.max.apply(null, points.map(value).concat([1])), width = 760, height = 170, step = (width - 20) / Math.max(points.length, 1);
    var bars = points.map(function (p, i) { var v = value(p), h = v / max * 126, shown = metric === 'estimated_cost_microusd' ? money(v) : number(v); return '<rect x="' + (10 + i * step).toFixed(2) + '" y="' + (140 - h).toFixed(2) + '" width="' + Math.max(1, step - 2).toFixed(2) + '" height="' + h.toFixed(2) + '" fill="#196e82"><title>' + escape(p.day + ': ' + shown) + '</title></rect>'; }).join('');
    return '<p><strong>' + label + '</strong> · Daily UTC · Peak ' + (metric === 'estimated_cost_microusd' ? money(max === 1 && points.every(function (p) { return !value(p); }) ? 0 : max) : number(Math.max.apply(null, points.map(value).concat([0])))) + '</p><svg role="img" aria-label="' + label + ' by day. Exact daily values are available in the table below." viewBox="0 0 ' + width + ' ' + height + '" class="ob-ai-scope-chart"><line x1="10" x2="750" y1="141" y2="141" stroke="#ccd5df"/>' + bars + '<text x="10" y="162" font-size="12" fill="currentColor">' + escape(data.range.from) + '</text><text x="750" y="162" text-anchor="end" font-size="12" fill="currentColor">' + escape(data.range.to) + '</text></svg><div class="ob-ai-scope-chart-axis" aria-hidden="true"><span>' + escape(data.range.from) + '</span><span>' + escape(data.range.to) + '</span></div>';
  }
  function rates(row) {
    var r = row.rates || {}, labels = { input_usd_per_million: 'input / 1M', output_usd_per_million: 'output / 1M', cached_input_usd_per_million: 'cached input / 1M', image_usd_per_unit: 'image / unit' };
    return escape(row.price_basis.replace(/_/g, ' ')) + '<br><small>' + Object.keys(labels).map(function (k) { return labels[k] + ': ' + (r[k] == null ? 'unknown' : '$' + Number(r[k])); }).join('<br>') + '<br>' + escape(row.price_version || 'No rate version') + '</small>';
  }
  function cost(row) { if (!row.requests) return 'No recorded usage'; return (row.requests > row.unpriced_requests ? money(row.estimated_cost_microusd) : 'Unknown') + (row.unpriced_requests ? '<br><small>' + number(row.unpriced_requests) + ' unpriced</small>' : ''); }
  function table(headers, body) { return '<p class="ob-ai-scope-scroll-hint">Scroll horizontally to see all columns.</p><div class="ob-ai-scope-table-scroll" tabindex="0" role="region" aria-label="AI usage table, horizontally scrollable"><table class="ob-ai-scope-table"><thead><tr>' + headers.map(function (h) { return '<th>' + h + '</th>'; }).join('') + '</tr></thead><tbody>' + body + '</tbody></table></div>'; }
  function row(cells) { return '<tr>' + cells.map(function (v) { return '<td>' + v + '</td>'; }).join('') + '</tr>'; }
  function content(data) {
    var t = data.totals, historical = data.historical_unattributed;
    var summary = '<div class="ob-ai-scope-metrics">' + [
      ['Recorded attempts', number(t.requests)], ['Estimated USD', cost(t)], ['Input / output tokens', number(t.input_tokens) + ' / ' + number(t.output_tokens)],
      ['Images', number(t.image_units)], ['Failed / uncertain', number(t.failed_requests)], ['Pending', number(t.pending_requests)], ['Cancelled / not dispatched', number(t.cancelled_requests)], ['Missing usage', number(t.missing_usage_requests)]
    ].map(function (p) { return '<div><small>' + p[0] + '</small><div class="ob-ai-scope-metric-value">' + p[1] + '</div></div>'; }).join('') + '</div>';
    var breakdown = data.breakdown.map(function (r) { return row([escape(r.feature), escape(r.provider_id) + '<br>' + escape(r.provider_type) + '<br>' + escape(r.model), number(r.requests), number(r.input_tokens) + ' / ' + number(r.output_tokens) + '<br><small>Cached: ' + number(r.cached_input_tokens) + '</small>', number(r.image_units), cost(r), number(r.failed_requests) + ' / ' + number(r.pending_requests), rates(r)]); }).join('');
    var daily = data.daily.map(function (r) { return row([escape(r.day), number(r.requests), number(r.input_tokens + r.output_tokens), number(r.image_units), cost(r)]); }).join('');
    var actors = data.actors.map(function (r) { return row([escape(r.actor_id === 'unknown' ? 'Not recorded for this call path' : r.actor_id), number(r.requests), number(r.input_tokens + r.output_tokens), number(r.image_units), cost(r)]); }).join('');
    return summary + '<p>Tracking started ' + escape(new Date(data.tracking_started_at * 1000).toISOString()) + '. Estimated costs exclude unknown charges.</p>' +
      '<label>Graph <select data-usage-metric><option value="estimated_cost_microusd">Estimated USD</option><option value="requests">Requests</option><option value="tokens">Text tokens</option></select></label><div data-usage-chart>' + chart(data, 'estimated_cost_microusd') + '</div>' +
      '<h4>Feature, provider &amp; model breakdown</h4>' + (breakdown ? table(['Feature', 'Provider / model', 'Requests', 'Input / output', 'Images', 'Estimated USD', 'Failed / pending', 'USD rate snapshot'], breakdown) : '<p>No tracked requests in this date range.</p>') +
      '<details style="margin:16px 0"><summary>Daily values</summary>' + table(['UTC day', 'Requests', 'Text tokens', 'Images', 'Estimated USD'], daily) + '</details>' +
      '<details style="margin:16px 0"><summary>Expert / actor usage</summary><p>Actor IDs appear where recorded at dispatch. No message content is included.</p>' + table(['Actor ID', 'Requests', 'Text tokens', 'Images', 'Estimated USD'], actors) + '</details>' +
      '<details style="margin:16px 0"><summary>Scope comparison &amp; historical coverage</summary>' + table(['Scope', 'Requests', 'Estimated USD', 'Unpriced'], ['admin', 'expert', 'unattributed'].map(function (s) { return row([escape(s), number(data.scopes[s].requests), cost(data.scopes[s]), number(data.scopes[s].unpriced_requests)]); }).join('')) +
      '<p>Legacy reference (unattributed): ' + number(historical.requests) + ' recorded requests, ' + number(historical.input_tokens) + ' input and ' + number(historical.output_tokens) + ' output tokens. Cost unknown. Includes historical and current records and may overlap tracked requests. Never add this reference to the scope totals above.</p></details>' +
      '<details open style="margin:16px 0"><summary>How these numbers are calculated</summary><ul>' + data.notes.map(function (n) { return '<li>' + escape(n) + '</li>'; }).join('') + '</ul></details>';
  }
  function mount(scope, request) {
    var root = document.getElementById('ob-ai-usage-' + scope); if (!root) return;
    var form = root.querySelector('[data-usage-filter]'), status = root.querySelector('[data-usage-status]'), target = root.querySelector('[data-usage-content]'), generation = 0;
    async function load(event) {
      if (event) event.preventDefault(); var run = ++generation;
      status.textContent = 'Loading usage report…';
      try {
        var data = await request('/api/ai/scope-usage?scope=' + encodeURIComponent(scope) + '&from=' + encodeURIComponent(form.elements.from.value) + '&to=' + encodeURIComponent(form.elements.to.value));
        if (run !== generation || !root.isConnected) return;
        target.innerHTML = content(data); status.textContent = '';
        target.querySelector('[data-usage-metric]').addEventListener('change', function (event) { target.querySelector('[data-usage-chart]').innerHTML = chart(data, event.target.value); });
      } catch (_) { if (run !== generation || !root.isConnected) return; target.innerHTML = ''; status.textContent = 'Usage report unavailable. Choose valid dates covering no more than 366 days, or try a shorter period.'; }
    }
    form.addEventListener('submit', load); load();
  }
  window.OB_AI_SCOPE_USAGE = { render: render, mount: mount };
})();
