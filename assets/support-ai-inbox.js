(function (root) {
  'use strict';

  const modes = {
    off: ['Off', 'Generate a private draft when you choose.'],
    semi: ['Semi-automated', 'New inquiries get a private draft for you to review and send.'],
    full: ['Fully automated', 'AI sends supported answers automatically. Questions that need a person stay in your inbox.']
  };
  const statuses = {
    idle: '', generating: 'Preparing draft', draft: 'Needs approval', needs_human: 'Needs a person',
    human: 'Taken over by a person', queued: 'Reply queued', sent: 'Accepted by email provider',
    unconfirmed: 'Delivery unconfirmed'
  };
  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }
  function button(text, handle, primary) {
    const node = element('button', text, 'btn btn-sm ' + (primary ? 'btn-primary' : 'btn-secondary'));
    node.type = 'button';
    node.addEventListener('click', handle);
    return node;
  }
  function attribution(value, manualLabel) {
    if (value === 'ai' || value === 'ai_auto') return 'AI support assistant';
    if (value === 'ai_reviewed') return 'AI-assisted · Reviewed by ' + manualLabel;
    return manualLabel;
  }
  function reasonText(value) {
    const reasons = {
      human_requested:'The requester asked for a person.', unsupported:'No approved source supports an answer.',
      no_evidence:'No approved source supports an answer.', provider_unavailable:'The AI connection is unavailable.',
      stale_draft:'The conversation changed. Review the latest message.', delivery_unconfirmed:'The email provider could not confirm delivery.'
    };
    return reasons[value] || String(value || '').replace(/_/g, ' ');
  }
  function workspace(role, request, current) {
    const base = '/api/support-ai/' + role;
    function valid(host, marker) {
      return host.isConnected && current() && host._supportRender === marker;
    }
    function start(host) {
      const marker = {};
      host._supportRender = marker;
      return marker;
    }
    async function queue(host, ids, showState) {
      const marker = start(host);
      try {
        const settings = await request(base + '/settings');
        if (!valid(host, marker)) return;
        host.replaceChildren();
        host.hidden = !settings.enabled;
        if (!settings.enabled) { ids.forEach(id => showState(id, '')); return; }
        host.classList.add('ob-support-ai');
        const label = element('label', 'AI support mode');
        const select = element('select');
        select.setAttribute('aria-label', 'AI support mode');
        for (const [value, [name]] of Object.entries(modes)) {
          const opt = element('option', name);
          opt.value = value;
          select.append(opt);
        }
        select.value = settings.mode;
        label.append(select);
        const help = element('p', modes[settings.mode]?.[1]);
        const status = element('span');
        status.setAttribute('role', 'status');
        const save = button('Save mode', async () => {
          if (!valid(host, marker) || save.disabled) return;
          const selected = select.value;
          save.disabled = select.disabled = true;
          status.textContent = 'Saving…';
          try {
            const response = await request(base + '/settings', {method:'PUT',body:JSON.stringify({mode:selected,revision:Number(settings.revision || 0)})});
            if (!valid(host, marker)) return;
            const saved = response.mode || response.settings?.mode;
            if (saved !== selected) throw Error('Reload to confirm the saved mode.');
            settings.mode = saved; settings.revision = Number(response.revision ?? response.settings?.revision ?? settings.revision);
            status.textContent = modes[saved][0] + ' mode saved.';
          } catch (err) {
            if (valid(host, marker)) status.textContent = err.message || 'Could not save the mode.';
          } finally {
            if (valid(host, marker)) { select.disabled = false; save.disabled = settings.mode === select.value; }
          }
        });
        save.disabled = true;
        select.onchange = () => { help.textContent = modes[select.value][1]; status.textContent = ''; save.disabled = select.value === settings.mode; };
        const controls = element('div', '', 'ob-support-ai-actions');
        controls.append(label, save, status);
        host.append(controls, help);
        if (ids.length) {
          const response = await request(base + '/cases?ids=' + ids.map(encodeURIComponent).join(','));
          if (valid(host, marker)) ids.forEach(id => showState(id, statuses[response.cases?.[id]?.state] || ''));
        }
      } catch (err) {
        if (!valid(host, marker)) return;
        if (err.status === 403) { host.replaceChildren(); host.hidden = true; return; }
        host.hidden = false;
        host.append(element('span', 'Could not load AI support settings or queue status. '),
          button('Retry', () => { host.replaceChildren(); queue(host, ids, showState); }));
      }
    }
    async function thread(host, id, changed) {
      const marker = start(host);
      const path = base + '/cases/' + encodeURIComponent(id);
      let timer, busy = false;
      function alive() { return valid(host, marker) && !host.closest('[hidden]'); }
      function clearTimer() { if (timer) clearTimeout(timer); }
      async function read() {
        clearTimer();
        if (!alive() || busy) return;
        try {
          const data = await request(path);
          if (alive()) render(data);
        } catch (err) {
          if (!alive()) return;
          if (err.status === 403) { host.replaceChildren(); return; }
          host.replaceChildren(element('p', 'Could not load AI support for this inquiry.'), button('Retry', read));
        }
      }
      function render(data) {
        clearTimer();
        const state = data.state || 'idle';
        changed?.(state, statuses[state] || '');
        const title = element('strong', state === 'draft' ? 'Private AI draft' : 'AI support');
        const info = element('p', state === 'idle' ? 'Generate a draft to review before sending.' : statuses[state]);
        info.setAttribute('role', 'status');
        const actions = element('div', '', 'ob-support-ai-actions');
        const content = [title, info];
        if (Array.isArray(data.followups) && data.followups.length) {
          const history = element('section');
          history.append(element('strong', 'Requester follow-ups'));
          data.followups.forEach(turn => {
            const row = element('div');
            const date = new Date(typeof turn.created_at === 'number' ? turn.created_at * 1000 : turn.created_at);
            if (Number.isFinite(date.getTime())) row.append(element('small', date.toLocaleString()));
            row.append(element('p', turn.body));
            history.append(row);
          });
          content.push(history);
        }
        if (data.reason) content.push(element('p', reasonText(data.reason)));
        const sources = (Array.isArray(data.sources) ? data.sources : []).filter(s => typeof s === 'string');
        if (sources.length) {
          const details = element('details'), list = element('ul');
          sources.forEach(source => list.append(element('li', source)));
          details.append(element('summary', 'Answer sources (' + sources.length + ')'), list);
          content.push(details);
        }
        let area;
        if (state === 'draft') {
          const label = element('label', 'Review and edit the reply');
          area = element('textarea');
          area.value = typeof data.draft === 'string' ? data.draft : (data.draft?.body || '');
          area.rows = 5; area.maxLength = 4000;
          label.append(area);
          content.push(label);
        }
        async function act(action, payload) {
          if (!alive() || busy) return;
          clearTimer();
          busy = true;
          const controls = actions.querySelectorAll('button');
          controls.forEach(b => { b.disabled = true; });
          if (area) area.readOnly = true;
          info.textContent = action === 'approve' ? 'Submitting your reviewed reply…' : action === 'generate' ? 'Preparing a private draft…' : 'Taking over…';
          try {
            const result = await request(path + '/' + action, {method:'POST',body:JSON.stringify(payload)});
            if (alive()) {
              if (result.state) render(result);
              else { busy = false; await read(); }
            }
          } catch (err) {
            if (!alive()) return;
            if (err.status === 403) { host.replaceChildren(); return; }
            info.textContent = err.message || 'Could not confirm the action. Check the latest status.';
            // An approval may have reached the server. Re-read before a second send.
            if (action === 'approve' || err.status === 409) actions.replaceChildren(button('Check latest status', read));
            else controls.forEach(b => { b.disabled = false; });
            if (area) area.readOnly = false;
          } finally { busy = false; }
        }
        if (['idle','needs_human','human','sent'].includes(state)) actions.append(button('Generate with AI', () => act('generate', {}), state === 'idle'));
        if (state === 'draft') {
          const approve = button('Approve and send', () => {
            const body = area.value.trim();
            if (body) act('approve', {revision:data.revision,body});
          }, true);
          approve.disabled = !area.value.trim();
          area.oninput = () => { approve.disabled = !area.value.trim(); };
          actions.append(approve, button('Regenerate with AI', () => {
            const original = typeof data.draft === 'string' ? data.draft : data.draft?.body || '';
            if (area.value === original || root.confirm('Replace your edits with a new private draft?')) act('generate', {});
          }));
        }
        if (['idle','draft','generating','needs_human','queued'].includes(state)) {
          actions.append(button('Take over', () => act('takeover', {})));
        }
        if (state === 'unconfirmed') {
          const label = element('label'), checked = element('input');
          checked.type = 'checkbox';
          label.append(checked, ' I checked the email delivery status');
          content.push(element('p', 'Check delivery before replying again.'), label);
          const takeover = button('Take over', () => { if (checked.checked) act('takeover', {checked_delivery:true}); });
          takeover.disabled = true;
          checked.onchange = () => { takeover.disabled = !checked.checked; };
          actions.append(takeover);
        }
        if (['generating','queued','unconfirmed'].includes(state)) actions.append(button('Check status', read));
        host.classList.add('ob-support-ai');
        host.replaceChildren(...content, actions);
        if (state === 'generating' || state === 'queued') timer = setTimeout(read, 3500);
      }
      try {
        const settings = await request(base + '/settings');
        if (!alive()) return;
        if (!settings.enabled) { host.replaceChildren(); return; }
        await read();
      } catch (err) {
        if (alive() && err.status !== 403) host.replaceChildren(element('p', 'Could not load AI support.'), button('Retry', () => thread(host, id, changed)));
      }
    }
    return {queue, thread};
  }
  root.OBSupportAI = {workspace, attribution};
})(window);
