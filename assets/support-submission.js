(function (root) {
  'use strict';
  if (root.OBSupportSubmission) return;
  const memory = new Map();

  async function hash(value) {
    const bytes = await root.crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
    return Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, '0')).join('');
  }

  async function send(channel, payload, dispatch) {
    const inquiry = channel.startsWith('expert-inquiry:');
    const context = channel === 'contact' || inquiry ? null : root.OB_CLIENT_CONTEXT;
    const actor = context?.principal?.() || '';
    const captured = context?.capture?.('support-submission');
    function requireCurrentActor() {
      if ((context?.principal?.() || '') !== actor || (captured && !context.isCurrent(captured, { exactCredential: true }))) {
        throw new Error('Your account changed. Reopen support to continue.');
      }
    }
    // Store only operation IDs and digests, never credentials or message text.
    const [owner, fingerprint] = await Promise.all([hash(JSON.stringify(actor)), hash(JSON.stringify(payload))]);
    requireCurrentActor();
    const storageKey = 'ob-support-pending-v1:' + channel + ':' + owner;
    let intent = memory.get(storageKey);
    if (!intent) {
      try { intent = JSON.parse(root.sessionStorage.getItem(storageKey)); } catch (_) {}
    }
    if (!intent || intent.fingerprint !== fingerprint || typeof intent.key !== 'string') {
      intent = { fingerprint, key: root.crypto.randomUUID() };
    }
    memory.set(storageKey, intent);
    try { root.sessionStorage.setItem(storageKey, JSON.stringify(intent)); } catch (_) {}
    const result = await dispatch({ 'Idempotency-Key': intent.key });
    requireCurrentActor();
    if (result?.success !== true || (!inquiry && !/^[a-zA-Z0-9_-]{1,100}$/.test(result.ticket_id || ''))) {
      throw new Error('The support request could not be confirmed.');
    }
    if (memory.get(storageKey)?.key === intent.key) {
      memory.delete(storageKey);
      try { root.sessionStorage.removeItem(storageKey); } catch (_) {}
    }
    return result;
  }

  const disclosures = new WeakMap();
  function scopeOf(node, slug) {
    if (node?.dataset.supportAiPublic === 'platform') return 'platform';
    const owner = slug || root._obResolveExpertSlug?.();
    return owner ? 'expert/' + encodeURIComponent(owner) : '';
  }
  function mountDisclosure(node) {
    if (!node || disclosures.has(node)) return;
    const state = {scope:'', ready:false, pending:false, time:0};
    disclosures.set(node, state);
    async function refresh() {
      const scope = scopeOf(node);
      if (!scope || (scope === state.scope && (state.pending || Date.now() - state.time < 30000))) return;
      if (scope !== state.scope) node.querySelector('input').checked = false;
      state.scope = scope; state.ready = false; state.pending = true; node.hidden = false;
      const notice = node.querySelector('[data-support-ai-notice]');
      notice.textContent = 'Replies arrive by email. You can ask for a person to handle your request.';
      try {
        const base = String(root.OWNLYBIZ_API_URL || root._OB_BACKEND || '').replace(/\/+$/, '');
        const res = await fetch(base + '/api/support-ai/public/' + scope, {credentials:'omit',cache:'no-store'});
        if (!res.ok) throw Error('unavailable');
        const data = await res.json();
        if (state.scope !== scope || !node.isConnected) return;
        if (!['off','semi','full'].includes(data.mode)) throw Error('unknown mode');
        node.hidden = data.enabled === false;
        const owner = scope === 'platform' ? 'Ownlybiz Support' : 'this business';
        notice.textContent = ({
          off:'A person at '+owner+' may use AI to draft your email reply.',
          semi:'AI may draft a reply. A person at '+owner+' reviews it before it is emailed to you.',
          full:'An AI support assistant may answer your question by email. A person at '+owner+' handles questions that need review.'
        })[data.mode];
        state.mode = data.enabled===false?'off':data.mode; state.ready = true; state.time = Date.now();
      } catch (_) {
        if (state.scope === scope) notice.textContent = 'Your request will go to a person. Replies arrive by email.';
      } finally { if (state.scope === scope) state.pending = false; }
    }
    const parent = node.parentElement;
    parent?.addEventListener('focusin', refresh);
    if (typeof IntersectionObserver === 'function') {
      const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) refresh(); });
      observer.observe(parent || node);
      state.dispose = () => { observer.disconnect(); parent?.removeEventListener('focusin', refresh); };
    } else {
      refresh();
      state.dispose = () => parent?.removeEventListener('focusin', refresh);
    }
    return () => { state.dispose(); disclosures.delete(node); };
  }
  function preference(node, slug) {
    const state = disclosures.get(node);
    const scope = scopeOf(node, slug);
    return !state?.ready || !scope || scope !== state.scope || node.querySelector('input').checked
      ? {human_requested:true} : {disclosed_mode:state.mode};
  }
  root.OBSupportSubmission = {send, mountDisclosure, preference};
  // The monolithic shell retains its forms while navigating. The public router
  // mounts and disposes route-specific disclosures as it swaps fragments.
  if (root.document?.getElementById('view-4')) {
    root.document.querySelectorAll('[data-support-ai-public]').forEach(mountDisclosure);
  }
})(globalThis);
