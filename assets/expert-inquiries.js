(function (root) {
  'use strict';

  var options = null,
    owner = '',
    generation = 0,
    cardSequence = 0,
    loading = null,
    aiInbox, aiSettings,
    cards = new Map(),
    polls = new Map();
  function node(tag, text, cls) {
    var n = document.createElement(tag);
    if (text != null) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  }
  function stop() {
    polls.forEach(clearTimeout);
    polls.clear();
  }
  function currentOwner() {
    return options && String(options.owner() || '');
  }
  function scope() {
    var id = currentOwner();
    if (id !== owner) {
      stop();
      owner = id;
      generation++;
      loading = null;
      cards.clear();
      if (aiSettings) aiSettings.remove();
      aiSettings = null;
      const openedFor = id;
      aiInbox = root.OBSupportAI?.workspace('expert', options.request, () => !!openedFor && currentOwner() === openedFor);
      var list = document.getElementById('contact-inbox-list');
      if (list) list.replaceChildren();
    }
    return generation;
  }
  function request(path, opts) {
    return options.request('/api/experts/me/contact-messages' + path, opts || {});
  }
  function say(card, text) {
    card.note.textContent = text;
  }
  function read(id) {
    var g = scope();
    return request('/' + encodeURIComponent(id) + '/read', {
      method: 'PUT'
    }).then(function () {
      if (g !== generation || currentOwner() !== owner) return;
      var c = cards.get(id);
      if (c) {
        c.row.is_read = 1;
        c.unread.textContent = '';
        c.read.disabled = true;
        c.read.textContent = 'Read';
      }
      var badge = document.getElementById('contact-inbox-badge');
      if (badge) {
        var n = Math.max(0, Number(badge.textContent || 0) - 1);
        badge.textContent = String(n);
        badge.style.display = n ? 'inline' : 'none';
      }
    });
  }
  function stateLabel(reply) {
    if (reply.status === 'unconfirmed_checked' || reply.delivery_checked === true) return 'Unconfirmed delivery · Status checked';
    return {
      received: 'Received',
      queued: 'Queued',
      sending: 'Unconfirmed',
      unconfirmed: 'Unconfirmed — check status; do not resend',
      failed: 'Failed — not sent',
      sent: 'Sent to email provider'
    }[reply.status] || 'Unconfirmed';
  }
  function setTime(element, value) {
    var date = new Date(typeof value === 'number' ? value * 1000 : value);
    var valid = value != null && Number.isFinite(date.getTime());
    element.textContent = valid ? date.toLocaleString() : 'Time unavailable';
    if (valid) element.dateTime = date.toISOString();
    else element.removeAttribute('datetime');
  }
  function renderHistory(c, replies) {
    var ordered = replies.slice().sort(function (a, b) {
      return (Number(a.created_at) || 0) - (Number(b.created_at) || 0) || String(a.id).localeCompare(String(b.id));
    });
    var snapshot = JSON.stringify(ordered);
    if (snapshot !== c.historySnapshot) {
      c.history.replaceChildren();
      ordered.forEach(function (reply) {
        var box = node('li', null, 'ob-inquiry-reply');
        var metadata = node('div', null, 'ob-inquiry-entry-meta');
        var time = node('time');
        setTime(time, reply.created_at);
        metadata.append(node('strong', reply.attribution === 'requester' ? 'Requester' : (root.OBSupportAI?.attribution(reply.attribution, 'Expert') || 'You · Expert')), time);
        box.append(metadata, node('div', stateLabel(reply), 'ob-inquiry-delivery'), node('strong', reply.subject, 'ob-inquiry-subject'), node('p', reply.body));
        if (reply.support_ai && reply.status === 'unconfirmed' && !reply.delivery_checked) {
          var reconcile = node('button', 'I checked the delivery', 'btn btn-secondary btn-sm');
          reconcile.type = 'button';
          reconcile.onclick = async function () {
            if (!root.confirm('Check your email provider before continuing. This will let you write a new reply.')) return;
            var g = scope();
            reconcile.disabled = true;
            try {
              await options.request('/api/support-ai/expert/cases/' + encodeURIComponent(c.row.id) + '/takeover',
                {method:'POST', body:JSON.stringify({checked_delivery:true})});
              if (g === generation && currentOwner() === owner) await history(c);
            } catch (e) {
              if (g === generation && currentOwner() === owner) { say(c, 'Could not confirm the delivery check. Refresh this inquiry.'); reconcile.disabled = false; }
            }
          };
          box.append(reconcile);
        }
        c.history.append(box);
      });
      c.historySnapshot = snapshot;
    }
    c.historyLoaded = true;
    c.historyStatus.textContent = ordered.length ? (ordered.length === 100 ? 'Showing the latest 100 replies saved here.' : '') : 'No replies saved here yet.';
    c.summary.textContent = ordered.length ? (ordered.length === 100 ? '100 recent saved replies' : ordered.length + ' saved ' + (ordered.length === 1 ? 'reply' : 'replies')) : 'No saved replies';
    c.retryHistory.hidden = true;
  }
  function controls(c) {
    var d = c.draft,
      submitted = !!d.id;
    c.subject.readOnly = submitted;
    c.body.readOnly = submitted;
    c.send.disabled = c.busy || c.blocked || !c.available || submitted && !d.retryable && d.status !== 'not_recorded';
    c.send.textContent = submitted ? 'Retry same reply' : 'Send reply';
    c.check.hidden = !submitted && !c.blocked;
    c.another.hidden = !['sent','unconfirmed_checked'].includes(d.status);
  }
  function schedule(c) {
    if (c.details.hidden || polls.has(c.row.id) || c.pollCount >= 12) return;
    c.pollCount++;
    polls.set(c.row.id, setTimeout(function () {
      polls.delete(c.row.id);
      if (!c.details.hidden && document.getElementById('db-panel-contact-inbox')?.classList.contains('active')) history(c);
    }, 5000));
  }
  async function history(c) {
    var g = scope(), sequence = ++c.historySequence, draftGeneration = c.draftGeneration, draftId = c.draft.id;
    if (!owner || cards.get(c.row.id) !== c) return;
    c.historyStatus.textContent = c.historyLoaded ? 'Refreshing saved replies…' : 'Loading saved replies…';
    c.retryHistory.hidden = true;
    try {
      var result = await request('/' + encodeURIComponent(c.row.id) + '/replies');
      if (g !== generation || currentOwner() !== owner || cards.get(c.row.id) !== c || sequence !== c.historySequence || draftGeneration !== c.draftGeneration || draftId !== c.draft.id) return;
      c.available = result.capability?.native_reply_available === true;
      c.form.hidden = !c.available;
      c.fallback.hidden = c.available;
      if (!Array.isArray(result.replies)) throw new Error('Reply history unavailable');
      renderHistory(c, result.replies);
      var own = (result.replies || []).find(function (r) {
        return r.id === c.draft.id;
      });
      if (own) {
        c.draft.status = own.delivery_checked ? 'unconfirmed_checked' : own.status;
        c.draft.retryable = own.retryable === true;
        c.draft.subject = own.subject;
        c.draft.body = own.body;
        c.subject.value = own.subject;
        c.body.value = own.body;
        say(c, stateLabel(own));
        if (own.status === 'queued' && !own.retryable) schedule(c);
      } else if (c.draft.id) {
        c.draft.status = 'not_recorded';
        say(c, 'This reply is not recorded yet. Retry the same reply to check or queue it safely.');
      }
      // A reply from another tab, or a worker crash, must not permit a new operation.
      var pending = (result.replies || []).find(function (r) {
        return !r.delivery_checked && ['queued', 'sending', 'unconfirmed'].includes(r.status);
      });
      c.blocked = !!(pending && !c.draft.id && (c.body.value || c.subject.value !== 'Re: Your inquiry'));
      if (c.blocked) say(c, 'Another reply is queued or unconfirmed. Your draft is retained; check status before sending.');
      if (pending && !c.draft.id && !c.blocked) {
        c.draft = {
          id: pending.id,
          subject: pending.subject,
          body: pending.body,
          status: pending.status,
          retryable: pending.retryable === true
        };
        c.subject.value = pending.subject;
        c.body.value = pending.body;
        say(c, stateLabel(pending));
        if (pending.status === 'queued' && !pending.retryable) schedule(c);
      }
      c.mail.hidden = !!pending;
      if (pending && !c.available) say(c, 'An earlier reply is queued or unconfirmed. Check its status before sending elsewhere.');
      controls(c);
    } catch (e) {
      if (g === generation && currentOwner() === owner && cards.get(c.row.id) === c && sequence === c.historySequence && draftGeneration === c.draftGeneration) {
        c.historyStatus.textContent = c.historyLoaded ? 'Could not refresh saved replies. The last loaded history and your draft are retained.' : 'Could not load saved replies. Your draft is retained.';
        c.retryHistory.hidden = false;
      }
    }
  }
  async function send(c) {
    if (c.busy || c.blocked || !c.available) return;
    var g = scope();
    if (c.draft.id && !c.draft.retryable && c.draft.status !== 'not_recorded') return;
    if (!c.draft.id) {
      var subject = c.subject.value.trim(),
        body = c.body.value.trim();
      if (!subject || subject.length > 200 || !body || body.length > 5000) {
        say(c, 'Add a subject and a reply of up to 5,000 characters.');
        return;
      }
      c.draft = {
        id: crypto.randomUUID(),
        subject: subject,
        body: body,
        status: 'unconfirmed'
      };
    }
    c.historySequence++;
    c.draftGeneration++;
    c.busy = true;
    controls(c);
    say(c, 'Submitting reply…');
    try {
      var result = await request('/' + encodeURIComponent(c.row.id) + '/replies', {
        method: 'POST',
        body: JSON.stringify({
          reply_id: c.draft.id,
          subject: c.draft.subject,
          body: c.draft.body
        })
      });
      if (g !== generation || currentOwner() !== owner) return;
      c.historySequence++;
      c.draft.status = result.reply.status;
      c.draft.retryable = result.reply.retryable === true;
      say(c, stateLabel(result.reply));
      c.pollCount = 0;
      await history(c);
    } catch (e) {
      if (g === generation && currentOwner() === owner) {
        c.draft.status = 'unconfirmed';
        say(c, 'Submission could not be confirmed. Your reply is retained. Check status before trying again.');
      }
    } finally {
      if (g === generation && currentOwner() === owner) {
        c.busy = false;
        controls(c);
      }
    }
  }
  function make(row) {
    var c = {
      row: row,
      draft: {
        id: null,
        status: null
      },
      available: false,
      busy: false,
      historySequence: 0,
      draftGeneration: 0,
      pollCount: 0
    };
    c.element = node('article', null, 'ob-inquiry-card');
    var id = 'ob-inquiry-thread-' + generation + '-' + (++cardSequence);
    c.open = node('button', null, 'ob-inquiry-toggle');
    c.open.type = 'button';
    c.open.setAttribute('aria-expanded', 'false');
    c.open.setAttribute('aria-controls', id);
    var header = node('span', null, 'ob-inquiry-heading');
    c.name = node('strong');
    c.name.id = id + '-name';
    c.unread = node('span', null, 'ob-inquiry-unread');
    c.chevron = node('span', '⌄', 'ob-inquiry-chevron');
    c.chevron.setAttribute('aria-hidden', 'true');
    c.aiBadge = node('span', '', 'ob-inquiry-delivery');
    header.append(c.name, c.unread, c.aiBadge, c.chevron);
    c.address = node('span', null, 'ob-inquiry-address');
    c.timestamp = node('time', null, 'ob-inquiry-date');
    var metadata = node('span', null, 'ob-inquiry-metadata');
    metadata.append(c.address, c.timestamp);
    c.preview = node('span', null, 'ob-inquiry-preview');
    c.summary = node('span', 'View conversation', 'ob-inquiry-summary');
    c.open.append(header, metadata, c.preview, c.summary);
    c.read = node('button', 'Mark read', 'btn btn-secondary btn-sm');
    c.read.type = 'button';
    var actions = node('div', null, 'ob-inquiry-actions');
    actions.append(c.read);
    c.details = node('section', null, 'ob-inquiry-details');
    c.details.id = id;
    c.details.hidden = true;
    c.details.setAttribute('role', 'region');
    c.details.setAttribute('aria-labelledby', c.name.id);
    var title = node('h3', 'Conversation history', 'ob-inquiry-history-title');
    var scopeNote = node('p', 'Original inquiry and replies sent here.', 'ob-inquiry-history-scope');
    var original = node('article', null, 'ob-inquiry-original');
    var originalMeta = node('div', null, 'ob-inquiry-entry-meta');
    c.originalSender = node('strong');
    c.originalTime = node('time');
    originalMeta.append(c.originalSender, c.originalTime);
    c.message = node('p', null, 'ob-inquiry-message');
    original.append(originalMeta, c.message);
    c.historyStatus = node('p', null, 'ob-inquiry-history-status');
    c.historyStatus.setAttribute('role', 'status');
    c.historyStatus.setAttribute('aria-live', 'polite');
    c.retryHistory = node('button', 'Retry loading replies', 'btn btn-secondary btn-sm');
    c.retryHistory.type = 'button';
    c.retryHistory.hidden = true;
    c.retryHistory.onclick = function () { history(c); };
    c.form = node('div', null, 'ob-inquiry-composer');
    c.form.hidden = true;
    var subjectLabel = node('label', 'Subject');
    c.subject = node('input');
    c.subject.maxLength = 200;
    c.subject.value = 'Re: Your inquiry';
    subjectLabel.append(c.subject);
    var bodyLabel = node('label', 'Your reply');
    c.body = node('textarea');
    c.body.maxLength = 5000;
    c.body.rows = 5;
    bodyLabel.append(c.body);
    c.send = node('button', 'Send reply', 'btn btn-primary btn-sm');
    c.send.type = 'button';
    c.check = node('button', 'Check reply status', 'btn btn-secondary btn-sm');
    c.check.type = 'button';
    c.check.hidden = true;
    c.another = node('button', 'Write another reply', 'btn btn-secondary btn-sm');
    c.another.type = 'button';
    c.another.hidden = true;
    c.form.append(subjectLabel, bodyLabel, c.send, c.another);
    c.fallback = node('div', null, 'ob-inquiry-fallback');
    c.fallback.hidden = true;
    c.fallback.append(node('p', 'Connect an email provider in Email settings to reply here. For now, reply using your email app.'));
    c.mail = node('a', 'Reply in email app', 'btn btn-secondary btn-sm');
    var settings = node('button', 'Email settings', 'btn btn-secondary btn-sm');
    settings.type = 'button';
    settings.onclick = function () {
      options.settings();
    };
    c.fallback.append(c.mail, settings);
    c.note = node('p', null, 'ob-inquiry-note');
    c.note.setAttribute('role', 'status');
    c.history = node('ol', null, 'ob-inquiry-history');
    c.history.setAttribute('aria-label', 'Saved expert replies');
    c.aiHost = node('div');
    c.details.append(title, scopeNote, original, c.history, c.historyStatus, c.retryHistory, c.aiHost, c.form, c.fallback, c.check, c.note);
    c.element.append(c.open, actions, c.details);
    c.open.onclick = function () {
      c.details.hidden = !c.details.hidden;
      c.open.setAttribute('aria-expanded', String(!c.details.hidden));
      if (c.details.hidden && polls.has(c.row.id)) { clearTimeout(polls.get(c.row.id)); polls.delete(c.row.id); }
      if (!c.details.hidden) {
        aiInbox?.thread(c.aiHost, c.row.id, (state, label) => {
          c.aiBadge.textContent = label;
          if (c.lastAiState && c.lastAiState !== state && ['queued','sent','unconfirmed','human'].includes(state)) history(c);
          c.lastAiState = state;
        });
        if (!c.row.is_read) read(c.row.id).catch(function () {
          say(c, 'Could not mark this inquiry read.');
        });
        history(c);
      }
    };
    c.read.onclick = function () {
      if (!c.row.is_read) read(c.row.id).catch(function () {
        say(c, 'Could not mark this inquiry read.');
      });
    };
    c.send.onclick = function () {
      send(c);
    };
    c.check.onclick = function () {
      history(c);
    };
    c.another.onclick = function () {
      if (!['sent','unconfirmed_checked'].includes(c.draft.status)) return;
      c.historySequence++;
      c.draftGeneration++;
      c.draft = {
        id: null,
        status: null
      };
      c.body.value = '';
      say(c, '');
      controls(c);
      c.body.focus();
    };
    return c;
  }
  function update(c, row) {
    c.row = row;
    c.name.textContent = row.sender_name;
    c.address.textContent = row.sender_email;
    c.message.textContent = row.message;
    c.originalSender.textContent = 'Client · ' + String(row.sender_name || row.sender_email || 'Client');
    c.preview.textContent = String(row.message || '').length > 160 ? String(row.message).slice(0, 160) + '…' : String(row.message || '');
    setTime(c.timestamp, row.created_at);
    setTime(c.originalTime, row.created_at);
    c.read.disabled = !!row.is_read;
    c.read.textContent = row.is_read ? 'Read' : 'Mark read';
    c.unread.textContent = row.is_read ? '' : 'Unread';
    c.mail.href = 'mailto:' + encodeURIComponent(row.sender_email);
  }
  async function load() {
    if (!options) return;
    var g = scope(),
      list = document.getElementById('contact-inbox-list');
    if (!list || !owner) return;
    if (loading) return loading;
    var status = document.getElementById('ob-inquiries-load-status');
    if (!status) {
      status = node('p', null, 'ob-inquiry-note');
      status.id = 'ob-inquiries-load-status';
      status.setAttribute('role', 'status');
      list.before(status);
    }
    status.textContent = 'Loading inquiries…';
    loading = request('').then(function (data) {
      if (g !== generation || currentOwner() !== owner) return;
      status.textContent = data.messages?.length ? '' : 'No inquiries yet.';
      if (!cards.size) list.replaceChildren();
      var ids = new Set(),
        position = 0;
      (data.messages || []).forEach(function (row) {
        ids.add(row.id);
        var c = cards.get(row.id);
        if (!c) {
          c = make(row);
          cards.set(row.id, c);
        }
        update(c, row);
        var at = list.children[position++];
        if (at !== c.element) list.insertBefore(c.element, at || null);
        if (!c.details.hidden) history(c);
      });
      cards.forEach(function (c, id) {
        if (!ids.has(id) && !c.draft.id && !c.body.value && c.subject.value === 'Re: Your inquiry') {
          c.element.remove();
          cards.delete(id);
        }
      });
      if (aiInbox) {
        if (!aiSettings) { aiSettings = node('div'); list.before(aiSettings); }
        aiInbox.queue(aiSettings, Array.from(ids), (id, label) => { const card = cards.get(id); if (card) card.aiBadge.textContent = label; });
      }
      var badge = document.getElementById('contact-inbox-badge');
      if (badge) {
        badge.textContent = String(data.unread_count || 0);
        badge.style.display = data.unread_count ? 'inline' : 'none';
      }
    }).catch(function () {
      if (g === generation) status.textContent = 'Could not load inquiries. Existing replies and drafts are retained.';
    }).finally(function () {
      if (g === generation) loading = null;
    });
    return loading;
  }
  async function markAllRead() {
    var g = scope();
    try {
      await request('/read-all', {
        method: 'PUT'
      });
      if (g === generation && currentOwner() === owner) await load();
    } catch {
      var s = document.getElementById('ob-inquiries-load-status');
      if (s) s.textContent = 'Could not mark inquiries read. Your drafts are retained.';
    }
  }
  root.OBExpertInquiries = {
    configure: function (value) {
      options = value;
    },
    load: load,
    leave: stop,
    markAllRead: markAllRead
  };
})(window);
