/* Owner-only controls. A setup card calls the same settings API from either entry point. */
(function (root) {
  'use strict';

  const catalog = {
    ga4: {
      name: 'Google Analytics 4', badge: 'G', field: 'Measurement ID', example: 'G-XXXXXXXXXX',
      pattern: /^G-[A-Z0-9]{4,20}$/i, purpose: 'Analytics', events: 'Website visits, services, checkout and purchases.',
      prompt: 'Which Google Analytics property should receive your website events?',
      help: 'In Analytics, open Admin → Data streams and select your web stream. Copy its Measurement ID.',
      url: 'https://analytics.google.com/analytics/web/', intent: /\b(?:ga4|google analytics)\b/i
    },
    google_ads: {
      name: 'Google Ads', badge: 'Ads', field: 'Conversion ID', example: 'AW-123456789',
      pattern: /^AW-\d{5,20}$/i, purpose: 'Marketing', events: 'Paid purchases sent to your purchase conversion action.',
      prompt: 'Which Google Ads purchase conversion should receive sales?',
      help: 'In Goals → Conversions, open your purchase action. Under Tag setup, choose Use Google Tag Manager to find its conversion ID and label.',
      url: 'https://ads.google.com/', intent: /\b(?:google ads|adwords)\b/i
    },
    meta: {
      name: 'Meta Pixel', badge: 'M', field: 'Pixel or dataset ID', example: '123456789012345',
      pattern: /^\d{5,32}$/, purpose: 'Marketing', events: 'Website visits, leads, checkout and purchases.',
      prompt: 'Which Meta dataset do you use for website events?',
      help: 'Open Events Manager → Data sources. Select your website dataset and copy its ID from Settings.',
      url: 'https://business.facebook.com/events_manager2/', intent: /\b(meta|facebook|instagram)\b/i
    },
    gtm: {
      name: 'Google Tag Manager', badge: 'GTM', field: 'Web container ID', example: 'GTM-XXXXXXX',
      pattern: /^GTM-[A-Z0-9]{4,20}$/i, purpose: 'Analytics and Marketing', events: 'Connect other platforms using compatible tags in your web container.',
      prompt: 'Which Tag Manager web container do you use for this website?',
      help: 'Open Tag Manager, select your web container and copy the GTM ID from the workspace header. Preview and publish your tags inside Tag Manager.',
      url: 'https://tagmanager.google.com/', intent: /\b(gtm|tag manager)\b/i
    },
    tiktok: {
      name: 'TikTok Pixel', badge: 'TT', field: 'Pixel ID', example: 'C1234567890ABCDEFGHI',
      pattern: /^[A-Z0-9]{18,24}$/i, purpose: 'Marketing', events: 'Website visits, checkout and purchases.',
      prompt: 'Which TikTok web pixel should receive customer events?',
      help: 'In TikTok Ads Manager, open Tools → Events → Data sources. Select your web pixel and copy its Pixel ID.',
      url: 'https://ads.tiktok.com/', intent: /\btik\s?tok\b/i
    },
    microsoft_uet: {
      name: 'Microsoft Advertising', badge: 'UET', field: 'UET tag ID', example: '12345678',
      pattern: /^\d{5,15}$/, purpose: 'Marketing', events: 'Website visits and events for your UET conversion goals.',
      prompt: 'Which Microsoft Advertising UET tag belongs to this website?',
      help: 'In Microsoft Advertising, open Conversion tracking → UET tags. Copy the tag ID for your website.',
      url: 'https://ads.microsoft.com/', intent: /\b(microsoft|bing|uet)\b/i
    }
  };
  const $ = id => document.getElementById(id);
  const endpoint = '/api/website/me/tracking';
  let snapshot = null;
  let active = null;
  let generation = 0;
  let aiAllowed = false;
  let loading = null;
  let startSequence = 0;
  let diagnostic = null;
  let diagnosticGeneration = 0;

  function node(tag, text, css) {
    const result = document.createElement(tag);
    if (text) result.textContent = text;
    if (css) result.className = css;
    return result;
  }
  function button(text, callback, primary) {
    const element = node('button', text, primary ? 'ob-trk-btn ob-trk-primary' : 'ob-trk-btn');
    element.type = 'button';
    element.addEventListener('click', callback);
    return element;
  }
  function providerLink(provider, text) {
    const link = node('a', text, 'ob-trk-link');
    link.href = provider.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    return link;
  }
  function capture() {
    const authority = root.OB_CLIENT_CONTEXT;
    const current = authority && authority.capture('customer-events-settings');
    if (!current || current.role !== 'expert' || !current.token || !authority.isCurrent(current, {exactCredential:true})) return null;
    if (root.obSupportSessionActive && root.obSupportSessionActive()) return null;
    if (root.obIsMiniSuiteRoute?.() || /^\/mini-suite(?:\/|$)/.test(location.pathname)) return null;
    if (root.OB_MARKETPLACE_WORKSPACE && root.OB_MARKETPLACE_WORKSPACE.context().workspace === 'marketplace') return null;
    return current;
  }
  async function call(method, payload, actionPath='actions') {
    const user = capture();
    if (!user) throw new Error('Open your expert workspace to manage connections.');
    const epoch = generation;
    const base = String(root.OWNLYBIZ_API_URL || root._OB_BACKEND || root.OWNLY_API || '').replace(/\/$/, '');
    if (!base) throw new Error('Website settings are unavailable right now.');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const options = {method, cache:'no-store', credentials:'omit', redirect:'error', referrerPolicy:'no-referrer', signal:controller.signal,
        headers:{Accept:'application/json', Authorization:'Bearer ' + user.token}};
      if (payload) {
        options.headers['Content-Type'] = 'application/json';
        options.body = JSON.stringify(payload);
      }
      const response = await root.fetch(base + endpoint + (payload ? '/' + actionPath : ''), options);
      const result = await response.json().catch(() => null);
      if (epoch !== generation || !capture() || !root.OB_CLIENT_CONTEXT.isCurrent(user, {exactCredential:true})) throw new Error('The expert workspace changed. Open settings again.');
      if (!response.ok || !result?.tracking) {
        if (response.status === 409) throw new Error('These settings changed elsewhere. Reopen the connection to review the latest values.');
        if (response.status === 403) throw new Error('This account cannot manage these website connections.');
        if (actionPath === 'ga4' && response.status === 400) throw new Error('Check the Measurement ID and API secret for this web stream.');
        if (response.status === 400) throw new Error('Check the public ID, conversion label and delivery route, then try again.');
        throw new Error('Website settings could not be verified. Refresh the connections to check their status.');
      }
      return result;
    } finally { clearTimeout(timeout); }
  }
  function publicURL() {
    if (!snapshot || !snapshot.published || !snapshot.public_url) return '';
    try {
      const url = new URL(snapshot.public_url);
      return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
    } catch (_) { return ''; }
  }
  function siteLabel() {
    try { const url = new URL(publicURL()); return url.host + (url.pathname === '/' ? '' : url.pathname); }
    catch (_) { return snapshot && snapshot.slug ? snapshot.slug + ' website' : 'your website'; }
  }
  function readConnections() {
    if (loading) return loading;
    const epoch = generation;
    const pending = call('GET').then(result => {
      if (epoch === generation) snapshot = result.tracking;
      return result.tracking;
    }).finally(() => { if (loading === pending) loading = null; });
    loading = pending;
    return pending;
  }
  function saved(provider) {
    return (snapshot && snapshot.connections || []).find(item => item.provider === provider);
  }
  function needsGa4Secret(connection) {
    return connection?.provider==='ga4' && connection.route!=='gtm' && connection.transport!=='measurement_protocol';
  }
  function diagnosticStop() {
    diagnosticGeneration++;
    if (diagnostic) diagnostic.close();
    diagnostic = null;
  }
  function closeAction() {
    const field=active && mount()?.querySelector('[data-tracking-credential]');
    if (field) field.value='';
    diagnosticStop();
    active = null;
    const card = $('ob-tracking-assist-card');
    if (card) { card.replaceChildren(); card.hidden = true; }
    startSequence++;
  }
  function clear() {
    generation++;
    aiAllowed = false;
    loading = null;
    snapshot = null;
    closeAction();
    const workspace = $('ob-tracking-workspace');
    if (workspace) workspace.replaceChildren();
  }
  function finish() {
    const {assisted, provider} = active;
    closeAction();
    refreshList();
    const target = assisted ? $('ob-guidance-ai-input') : document.querySelector('[data-tracking-provider="'+provider+'"] button:last-child');
    if (target) target.focus({preventScroll:true});
  }
  function mount() { return $(active && active.assisted ? 'ob-tracking-assist-card' : 'ob-tracking-manual'); }
  function refreshList() {
    const workspace = $('ob-tracking-workspace');
    if (!workspace) return;
    workspace.replaceChildren();
    const grid = node('div', '', 'ob-trk-grid');
    for (const [key, spec] of Object.entries(catalog)) {
      const current = saved(key);
      const box = node('section', '', 'ob-trk-provider');
      const badge = node('span', spec.badge, 'ob-trk-badge ob-trk-badge-' + key);
      badge.setAttribute('aria-hidden', 'true');
      const name = node('h3', spec.name);
      const status = needsGa4Secret(current) ? 'Needs connection' : current ? (current.status === 'configured' ? 'Configured' : 'Saved ID') : 'Available';
      box.append(badge, name, node('span', status, 'ob-trk-status'), node('p', spec.events));
      const actions = node('div', '', 'ob-trk-actions');
      if (aiAllowed) actions.append(button(current && current.status === 'configured' ? 'Manage with assistant' : 'Set up with assistant', () => open(key, true), true));
      actions.append(button(aiAllowed ? 'Manual setup' : 'Set up', () => open(key, false)));
      box.dataset.trackingProvider = key;
      box.append(actions);
      grid.append(box);
    }
    workspace.append(grid);
    const manual = node('div'); manual.id = 'ob-tracking-manual'; workspace.append(manual);
  }
  async function loadWorkspace() {
    const container = $('ob-tracking-workspace');
    if (!container || container.closest('[hidden]') || !capture() || active) return;
    const epoch = generation;
    if (!snapshot) container.replaceChildren(node('p', 'Loading connections…'));
    if (root.obCheckTrackingAssistantAccess) root.obCheckTrackingAssistantAccess();
    try {
      await readConnections();
      if (epoch === generation && !(active && !active.assisted)) refreshList();
    } catch (error) {
      if (epoch === generation) container.replaceChildren(node('p', error.message),button('Try again', loadWorkspace));
    }
  }
  function render(title) {
    const target = mount();
    if (!target) return null;
    target.hidden = false;
    if(active.assisted) status('');
    const card = node('section', '', 'ob-trk-card');
    const header = node('div', '', 'ob-trk-action-head');
    header.append(node('span', active.assisted ? 'Personal Assistant' : 'Customer events', 'ob-trk-context'));
    header.append(button(active.assisted ? 'Cancel' : 'Close', () => {
      if (active.busy) return;
      if (active.assisted) note('assistant',active.stage === 'result' ? active.resultHeading+'.' : 'Setup cancelled.');
      finish();
    }));
    card.append(header, node('h3', title));
    target.replaceChildren(card);
    if (active.assisted) {
      const empty=$('ob-guidance-empty');
      if (empty) empty.hidden=true;
      requestAnimationFrame(() => { if (card.isConnected) card.scrollIntoView({block:'nearest'}); });
    }
    return card;
  }
  function open(provider, assisted, publicId, fromReply) {
    const owner=capture();
    if (!owner || (active && active.busy)) return false;
    if (assisted && (!aiAllowed || (root.obExpertTrackingAssistantAllowed && !root.obExpertTrackingAssistantAllowed()))) return false;
    if (assisted && $('ob-guidance-drawer').hidden && !root.obPhase1OpenGuidance?.(document.activeElement)) return false;
    closeAction();
    const action = {assisted, provider, principal:owner.principal, busy:false, stage:'loading'};
    if (publicId) action.id = publicId;
    active = action;
    if (assisted && !fromReply) note('user',provider ? 'Set up '+catalog[provider].name : 'Set up website tracking');
    const card = render('Loading your tracking setup…');
    if (!card) return false;
    card.scrollIntoView({block:'nearest'});
    readConnections().then(() => {
      if (active !== action) return;
      action.revision = snapshot.revision;
      refreshList();
      if (provider && catalog[provider]) {
        if (assisted && action.id) takeId(action.id); else fields();
      } else choose();
    }).catch(error => {
      if (active !== action) return;
      const pane = render('Couldn’t load your connections');
      pane.append(node('p',error.message),button('Retry',() => open(provider,assisted)));
    });
    return true;
  }
  function choose() {
    active.stage='platform';
    const pane = render('Which platform would you like to connect?');
    const action=active;
    if(action.assisted&&root.OBAssistantQuiz){
      const valid=()=>active===action&&!action.busy&&action.principal===capture()?.principal;
      const question='Which platform would you like to connect?';
      const heading=pane.querySelector('h3');if(heading)heading.textContent='Website tracking';
      root.OBAssistantQuiz.render(pane,{label:question,options:Object.entries(catalog).map(([value,spec])=>({label:spec.name,value})),
        onSelect:key=>{if(valid()&&Object.hasOwn(catalog,key))selectPlatform(key);},
        onCustom:()=>{if(valid())root.OBAssistantQuiz.focusComposer();}});
      return;
    }
    const choices = node('div', '', 'ob-trk-actions');
    for (const [key, spec] of Object.entries(catalog)) choices.append(button(spec.name, () => selectPlatform(key)));
    pane.append(choices);
  }
  function field(form, title, value, example) {
    const label = node('label', title);
    const input = node('input');
    input.type = 'text'; input.autocomplete = 'off'; input.spellcheck = false; input.maxLength = 90;
    input.placeholder = example;
    input.value = value || '';
    label.append(input); form.append(label);
    return input;
  }
  function fields() {
    const action = active, key = action.provider, spec = catalog[key], existing = saved(key);
    if (action.assisted) { askField(); return; }
    const pane = render(spec.name);
    const form = node('form', '', 'ob-trk-form');
    const first = field(form, spec.field, action.id ?? existing?.id, spec.example);
    const second = key === 'google_ads' ? field(form, 'Purchase conversion label', action.label ?? existing?.label, 'Your conversion label') : null;
    const help = node('details'); help.append(node('summary','Where do I find it?'),node('p',spec.help),providerLink(spec,'Open '+spec.name+' ↗'));
    form.append(help);
    if (key === 'gtm') {
      const guide = node('details');
      guide.append(node('summary','Set up event triggers'),node('p','Use Custom Event triggers in your container. Common events include page_view, view_item, begin_checkout, booking_confirmed and purchase. Purchase includes value, currency and a transaction ID.'));
      form.append(guide);
    }
    let via = null;
    if (key !== 'gtm' && saved('gtm')?.status === 'configured') {
      const routeLabel = node('label', 'Delivery');
      via = node('select');
      for (const [value,text] of [['native','Direct connection'],['gtm','Already routed by my GTM container']]) {
        const option = node('option',text); option.value = value; via.append(option);
      }
      via.value = action.route || existing?.route || 'native'; routeLabel.append(via); form.append(routeLabel);
    }
    const validation = node('p','','ob-trk-error'); validation.setAttribute('role','alert');
    const actions = node('div','','ob-trk-actions');
    const review = button('Review connection',() => {},true); review.type='submit';
    actions.append(review);
    if (existing?.status === 'configured' || needsGa4Secret(existing)) {
      if (!needsGa4Secret(existing)) actions.append(button('Test website', () => result('Test '+spec.name)));
      actions.append(button('Disconnect', () => { action.removing = true; reviewCard(); }));
    }
    form.append(validation,actions); pane.append(form);
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (active !== action) return;
      let id = first.value.trim();
      if (key === 'google_ads' && /^\d+$/.test(id)) id='AW-'+id;
      if (['ga4','gtm','google_ads'].includes(key)) id=id.toUpperCase();
      const label = second ? second.value.trim() : '';
      if (!spec.pattern.test(id)) { validation.textContent='Paste only the public '+spec.field.toLowerCase()+' shown in '+spec.name+'.'; first.focus(); return; }
      if (second && !/^[\w-]{1,64}$/.test(label)) { validation.textContent='Copy the purchase conversion label from Google Ads.'; second.focus(); return; }
      Object.assign(action,{id,label,route:key==='gtm'?'gtm':via?.value || 'native',removing:false});
      reviewCard();
    });
    first.focus({preventScroll:true}); pane.scrollIntoView({block:'nearest'});
  }
  function secureGa4Field(pane) {
    const group=node('div','','ob-trk-form');
    const label=node('label','Measurement Protocol API secret');
    const input=node('input');
    input.type='password'; input.autocomplete='off'; input.spellcheck=false;
    input.setAttribute('autocapitalize','none'); input.maxLength=128;
    input.dataset.trackingCredential='ga4';
    const help=node('details');
    help.append(node('summary','Where do I find the secret?'),
      node('p','In Google Analytics, open Admin → Data streams, select this web stream, then open Measurement Protocol API secrets. Create a secret and copy its value.'),
      providerLink(catalog.ga4,'Open Google Analytics ↗'));
    label.append(input);
    group.append(label,node('p','Paste it in this private field. Your secret stays out of chat.'),help);
    pane.append(group);
    return input;
  }
  function reviewCard() {
    const action = active, spec = catalog[action.provider];
    const current = saved(action.provider);
    action.stage='review';
    const pane = render(action.removing ? 'Disconnect '+spec.name+'?' : 'Review your connection');
    const rows = node('dl', '', 'ob-trk-review');
    function row(label,value) { rows.append(node('dt',label),node('dd',value)); }
    row('Website',siteLabel()); row('Platform',spec.name);
    row(spec.field, action.removing ? current?.id : action.id);
    if (!action.removing) {
      if (action.label) row('Purchase label',action.label);
      row('Visitor permission',action.route === 'gtm' ? catalog.gtm.purpose : spec.purpose);
      row('Delivery',action.route==='gtm'?'Your Tag Manager container':action.provider==='ga4'?'Server-side':'Direct');
      pane.append(node('p',spec.events));
    }
    pane.append(rows);
    if (action.assisted && !action.removing && action.provider!=='gtm' && saved('gtm')?.status==='configured') {
      const label=node('label','Delivery'),select=node('select');
      for (const [value,title] of [['native','Direct connection'],['gtm','Already routed by my GTM container']]) {
        const option=node('option',title); option.value=value; select.append(option);
      }
      select.value=action.route;
      select.addEventListener('change',() => {action.route=select.value;reviewCard();});
      label.append(select); pane.append(label);
    }
    let secretField=null;
    if (action.provider==='ga4' && action.route==='native' && !action.removing) {
      const connected=current?.id===action.id && current?.transport==='measurement_protocol';
      if (!connected || action.replaceSecret) secretField=secureGa4Field(pane);
      else pane.append(button('Replace API secret',() => {action.replaceSecret=true;reviewCard();}));
    }
    if (action.provider==='google_ads' && !action.removing) {
      pane.append(node('p','If you also import GA4 purchases, choose one primary purchase goal in Google Ads.'));
    }
    if (action.provider==='gtm' && !action.removing) pane.append(node('p','Enable each destination once, either here or in your container. Tags in the container need matching triggers.'));
    const recovery = node('p','','ob-trk-error'); recovery.setAttribute('role','alert');
    const controls=node('div','','ob-trk-actions');
    const confirm=button(action.removing?'Disconnect':snapshot.published?'Connect to website':'Save connection', async () => {
      if (action.busy || action !== active) return;
      const owner=capture();
      if (!owner || owner.principal!==action.principal) { clear(); return; }
      if (secretField && !/^[A-Za-z0-9_-]{12,128}$/.test(secretField.value.trim())) {
        recovery.textContent='Paste the API secret from this Google Analytics web stream.';
        secretField.focus(); return;
      }
      action.busy = true; confirm.disabled = true; back.disabled = true;
      recovery.textContent = action.removing ? 'Disconnecting…' : 'Applying your connection…';
      action.requestId ||= root.crypto.randomUUID();
      const payload={action:action.removing?'disconnect':'connect',request_id:action.requestId,base_revision:action.revision,provider:action.provider,acknowledgement:'apply_to_website'};
      if (!action.removing) Object.assign(payload,{id:action.id,route:action.route,...(action.label?{label:action.label}:{})});
      try {
        // The private value exists only in the dedicated request, never in action, snapshot or a chat turn.
        const request = secretField ? call('POST',{...payload,api_secret:secretField.value.trim()},'ga4') : call('POST',payload);
        if (secretField) {secretField.value='';secretField.disabled=true;}
        const data=await request;
        if (active !== action) return;
        snapshot=data.tracking;
        refreshList();
        if (action.removing) { const done=render(spec.name+' disconnected'); done.append(button('Done',finish)); }
        else if (action.provider==='ga4' && action.route==='native' && saved('ga4')?.transport!=='measurement_protocol') {
          const pending=render('Google Analytics needs a connection');
          pending.append(node('p','Add the API secret for this web stream to start sending events.'),button('Open connection',()=>open('ga4',action.assisted)));
        } else result(data.receipt?.effect==='draft' ? 'Saved for publication' : spec.name+' configured');
      } catch(error) {
        if (active !== action) return;
        recovery.textContent=error.message;
        const check=button('Refresh settings',() => open(action.provider,action.assisted));
        controls.replaceChildren(check);
      } finally { action.busy=false; }
    },true);
    const back=button('Back',() => { action.removing=false; fields(); });
    controls.append(confirm,back); pane.append(recovery,controls); (secretField || confirm).focus({preventScroll:true});
  }
  function result(heading) {
    const action=active, spec=catalog[action.provider], pane=render(heading);
    action.stage='result';action.resultHeading=heading;
    const routed = action.provider !== 'gtm' && saved(action.provider)?.route === 'gtm';
    const testProvider = routed ? 'gtm' : action.provider;
    const url=publicURL();
    pane.append(node('p',url?'Open your website to see how your cookie choice affects events.':'Publish your website when ready, then test this connection.'));
    const output=node('ol','','ob-trk-test-results'); output.setAttribute('role','log'); output.setAttribute('aria-live','polite');
    const seen=new Set();
    function line(text) { if (!seen.has(text)) {seen.add(text);output.append(node('li',text));} }
    const launch=button('Open test website',() => {
      if (typeof root.obExpertTrackingOpenTest !== 'function') { line('The test viewer is unavailable. Reopen this page to try again.');return; }
      diagnosticStop(); seen.clear(); output.replaceChildren();
      const epoch=diagnosticGeneration;
      try {
        line('Opening the test website…');
        diagnostic=root.obExpertTrackingOpenTest(url, data => {
          if (active!==action || epoch!==diagnosticGeneration || !capture() || !data || (data.provider && data.provider!==testProvider)) return;
          const label=typeof data.event==='string' && /^[a-z][a-z0-9_]{0,48}$/.test(data.event) ? data.event.replace(/_/g,' ') : 'Event';
          const status={external:'Check events in '+spec.name+' after opening your website. Live updates are available on your Ownlybiz website address.',waiting_consent:'Waiting for visitor permission.',ready:'Test website is ready.',dispatched:(routed ? 'Your GTM container received ' : 'Your tag received ')+label+'.',blocked:data.event ? label+' blocked on the website.' : 'The test window was blocked. Allow the pop-up and try again.',error:'The website could not complete this check.'};
          if (testProvider==='ga4' && data.status==='google_received') line('Google’s collection endpoint accepted '+label+'. Check Realtime to confirm it appears.');
          else if (testProvider==='ga4' && data.status==='delivery_unconfirmed') line('Delivery of '+label+' is unconfirmed. Check Google Analytics Realtime.');
          else if (testProvider==='ga4' && data.status==='already_attempted') line('A delivery attempt already exists for '+label+'.');
          else if (status[data.status]) line(status[data.status]);
        });
      } catch (_) {line('The test window could not open. Allow the pop-up and try again.');}
    },true);
    if (action.provider==='ga4' && !routed) pane.append(node('p','Open Reports → Realtime in Google Analytics to confirm your test event. Server-side events support a limited set of acquisition and device reports.'));
    if (action.provider !== 'ga4') pane.append(node('p','Isolated pixels may limit ad attribution. Verify results in your platform before running campaigns.'));
    if (routed) pane.append(node('p','This test checks your Tag Manager container. Open '+spec.name+' to verify that its tag received the event.'));
    if (url) pane.append(launch,output,providerLink(spec,'Check receipt in '+spec.name+' ↗'));
    pane.append(button('Done',() => {if(action.assisted) note('assistant',heading+'.');finish();}));
  }

  function note(role, text) { root.obAssistantShowSetupTurn?.(role,text); }
  function status(text) {
    const region=$('ob-guidance-ai-status');
    if (region) region.textContent=text;
  }
  function platform(text) {
    return Object.keys(catalog).find(key => catalog[key].intent.test(text));
  }
  function standaloneId(key, text) {
    let id=text.trim();
    if (key==='google_ads' && /^\d+$/.test(id)) id='AW-'+id;
    if (['ga4','google_ads','gtm'].includes(key)) id=id.toUpperCase();
    return catalog[key].pattern.test(id) ? id : '';
  }
  function selectPlatform(key) {
    const action=active;
    if (!action || !catalog[key]) return;
    if (action.assisted) {
      note('assistant','Which platform would you like to connect?');
      note('user',catalog[key].name);
    }
    Object.assign(action,{provider:key,id:'',label:'',removing:false,route:saved(key)?.route || (key==='gtm'?'gtm':'native')});
    fields();
  }
  function askField() {
    const action=active, spec=catalog[action.provider], current=saved(action.provider);
    const label=action.stage==='label';
    action.stage=label ? 'label' : 'id';
    const question=label ? 'What’s the purchase conversion label?' : 'What’s your '+spec.name+' '+spec.field.toLowerCase()+'?';
    action.question=question;
    const pane=render(question);
    pane.append(node('p',label ? 'Paste the label from your purchase conversion action.' : 'Paste the public ID here. It looks like '+spec.example+'.'));
    const help=node('details');
    help.append(node('summary','Where do I find it?'),node('p',spec.help),providerLink(spec,'Open '+spec.name+' ↗'));
    pane.append(help);
    const existing=label ? current?.label : current?.id;
    if(root.OBAssistantQuiz){
      const valid=()=>active===action&&!action.busy&&action.principal===capture()?.principal;
      const options=existing?[{value:'saved',label:'Use saved '+(label?'label':'ID')}]:[];
      options.push({value:'help',label:'Show me where to find it'});
      root.OBAssistantQuiz.render(pane,{label:label?'How would you like to add the conversion label?':'How would you like to add your public ID?',options,
        customLabel:label?'Enter the conversion label':'Enter my public ID',onCustom:()=>{if(valid())root.OBAssistantQuiz.focusComposer();},
        onSelect:value=>{if(!valid())return;if(value==='help'){help.open=true;help.scrollIntoView({block:'nearest'});}else if(value==='saved'&&existing){label?takeLabel(existing):takeId(existing);}}});
    }else if(existing) pane.append(button('Use saved '+(label ? 'label' : 'ID'),() => label ? takeLabel(existing) : takeId(existing)));
    if(!label && (current?.status==='configured' || needsGa4Secret(current))) {
      const options=node('div','','ob-trk-actions');
      if (!needsGa4Secret(current)) options.append(button('Test website',() => result('Test '+spec.name)));
      options.append(button('Disconnect',() => {action.removing=true;reviewCard();}));
      pane.append(options);
    }
    const input=$('ob-guidance-ai-input');
    if(input) input.focus({preventScroll:true});
  }
  function takeId(text) {
    const action=active, spec=catalog[action.provider], id=standaloneId(action.provider,text);
    if(!id) {status('Paste the public '+spec.field.toLowerCase()+', for example '+spec.example+'.');return;}
    if(action.question) note('assistant',action.question);
    note('user',spec.field+' added');
    action.id=id;
    action.route=saved(action.provider)?.route || (action.provider==='gtm'?'gtm':'native');
    action.removing=false;
    if(action.provider==='google_ads') {action.stage='label';askField();} else reviewCard();
  }
  function takeLabel(text) {
    if(!/^[\w-]{1,64}$/.test(text)) {status('Paste only the conversion label from your purchase action.');return;}
    note('assistant',active.question);
    note('user','Purchase label added');
    active.label=text;
    reviewCard();
  }
  function resume() {
    const action=active;
    if(!action || !action.paused) return;
    action.paused=false;status('');
    if(action.stage==='platform') choose();
    else if(action.stage==='review') reviewCard();
    else if(action.stage==='result') result(action.resultHeading);
    else askField();
  }
  function pause() {
    if(!active || active.paused) return;
    active.paused=true;
    const target=mount();
    diagnosticStop();
    target.replaceChildren(button('Resume tracking setup',resume));
  }
  function beginChat(key,id,fromReply) {
    if(!capture()) return false;
    if(open(key,true,id,fromReply)) return true;
    if(!root.obCheckTrackingAssistantAccess) return false;
    const attempt=++startSequence, owner=capture();
    status('Checking setup access…');
    root.obCheckTrackingAssistantAccess().then(allowed => {
      if(attempt!==startSequence || !owner || !capture() || !root.OB_CLIENT_CONTEXT.isCurrent(owner,{exactCredential:true}) || $('ob-guidance-drawer').hidden) return;
      if(!allowed || !open(key,true,id,fromReply)) status('Assisted setup is unavailable. You can manage connections in Website → Customer events.');
    }).catch(()=>{if(attempt===startSequence) status('Setup access could not be checked. Please try again.');});
    return true;
  }
  function handleQuestion(raw) {
    const text=raw.trim();
    // Raw installation snippets and credentials must never enter assistant history.
    if (/<\/?[a-z][^>]*>|-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:sk_(?:test|live)_|GOCSPX-|ya29\.|AIza[\w-]{10,}|EAA[\w-]{10,}|(?:gh[pousr]_|github_pat_|xox[baprs]-|AKIA|ASIA)[A-Za-z0-9_-]{10,}|eyJ[\w-]+\.[\w-]+\.[\w-]+|Bearer\s+\S+)|\b(?:access[_ -]?token|api[_ -]?(?:key|secret)|client[_ -]?secret|password)\s*[:=]\s*\S+/i.test(text)) {
      status('Use only a public tag ID. Keep scripts, passwords and private keys out of chat.');
      return true;
    }
    const action=active?.assisted && active;
    if(action) {
      if(/^(?:cancel|stop|never mind|nevermind|cancel (?:the )?setup)[.!]?$/i.test(text)) {
        if(!action.busy){note('assistant',action.stage==='result' ? action.resultHeading+'.' : 'Setup cancelled.');finish();}
        return true;
      }
      if (action.provider==='ga4' && mount()?.querySelector('[data-tracking-credential]')) {
        status('Use the private API secret field above. Cancel setup to return to chat.');
        return true;
      }
      if(action.paused && /^(?:resume|continue)(?: (?:the )?(?:tracking )?setup)?[.!]?$/i.test(text)){resume();return true;}
      if(!action.paused) {
        if(action.busy || action.stage==='loading'){status('One moment while I check your connection.');return true;}
        if(/^(?:where|how).*(?:find|copy|get).*(?:id|label|it)\b/i.test(text) && action.provider){
          note('user','Where do I find it?'); note('assistant',catalog[action.provider].help);return true;
        }
        const key=platform(text);
        if(action.stage==='platform' && key && text.split(/\s+/).length<=5){selectPlatform(key);return true;}
        const tokens=text.match(/[\w-]+/g) || [];
        if(action.stage==='id') {
          const ids=[...new Set(tokens.map(token=>standaloneId(action.provider,token)).filter(Boolean))];
          if(ids.length>1){status('I found more than one ID. Which one should receive events?');return true;}
          if(ids.length){takeId(ids[0]);return true;}
        }
        if(action.stage==='label' && /\s/.test(text)) {
          const offered=text.match(/(?:\blabel\s*(?:is|[:=])|\b(?:can you )?use)\s+([\w-]{1,64})(?=[?.,!\s]|$)/i);
          if(offered){takeLabel(offered[1]);return true;}
          if(tokens.slice(1).some(word=>/[\d_-]/.test(word) || /[a-z][A-Z]/.test(word))) {
            status('Please paste just the purchase conversion label.');return true;
          }
        }
        const distinctQuestion=/\s/.test(text) && /^(?:(?:can|could|would|will|do|does|how|what|when|why|where|should|please|tell|help|show|explain|review|write|draft|list|find|check|change|open|summarize|i (?:need|want))\b)/i.test(text);
        if(!distinctQuestion) {
          if(action.stage==='id'){takeId(text);return true;}
          if(action.stage==='label'){takeLabel(text);return true;}
          if(action.stage==='platform'){status('Choose a platform above or type its name.');return true;}
          if(action.stage==='review'){status('Review the connection above, then use the confirmation button.');return true;}
        }
        if(!distinctQuestion && action.stage!=='result') return true;
        pause();
      }
    }
    const tokens=text.match(/[\w-]+/g) || [];
    const unlabelled=tokens.find(token=>/^\d{5,32}$/.test(token) || (/\d/.test(token) && catalog.tiktok.pattern.test(token)));
    if(action && unlabelled && !platform(text) && tokens.length>1) {
      status('Choose the tracking platform before pasting a public tag ID.');return true;
    }
    const words=tokens;
    const prefixed=['ga4','google_ads','gtm'].find(key => words.some(word=>catalog[key].pattern.test(word)));
    const match=platform(text);
    const bare=words.length===1 && (/^\d{5,32}$/.test(text) || (/\d/.test(text) && catalog.tiktok.pattern.test(text)));
    const informational=/^(?:what(?:’s| is| does| are)|why|when|does|is|are|compare|explain|tell me about)\b/i.test(text);
    const requested=!informational && /\b(?:connect|set(?:\s+up)?|setup|install|configure|add|enable|implement|track|want|would like|i['’]d like|help me|start tracking)\b/i.test(text) && !!(match || /\b(?:tracking|tags?|pixels?|customer events)\b/i.test(text));
    if(!prefixed && !bare && !requested) return false;
    const key=prefixed || match || null;
    if(!beginChat(key,key && words.find(word=>catalog[key].pattern.test(word)))) status('Open your expert workspace to set up tracking.');
    return true;
  }
  function initialize() {
    root.addEventListener('ownlybiz:surface-changed', event => {
      if (event.detail?.surface_id==='website.events') loadWorkspace();
    });
    root.addEventListener('ownlybiz:workspace-changed',() => { clear(); loadWorkspace(); });
    root.OB_CLIENT_CONTEXT?.register('expert-customer-events',{teardown:clear,changed:clear,credentialRotated:clear});
    loadWorkspace();
  }
  root.OBTrackingSetup=Object.freeze({
    handleQuestion, openAssistant:() => beginChat(null),
    isApplying:() => !!(active?.assisted && active.busy),
    acceptsHandoff:text => !active && !!capture() && !!(platform(text) || /\b(?:tracking|tags?|pixels?|customer events|conversions?)\b/i.test(text)) && !/^(?:what|why|when|does|is|are|compare|explain|tell me about)\b/i.test(text.trim()),
    openFromReply:() => !active && !$('ob-guidance-drawer').hidden && beginChat(null,'',true),
    assistantAvailability:allowed => {
      const changed = aiAllowed!==allowed;
      aiAllowed=allowed;
      if (!allowed && active?.assisted) closeAction();
      if (changed && snapshot && !active) refreshList();
    },
    closeAssistantAction:() => { startSequence++; if (active?.assisted) closeAction(); }
  });
  if (document.readyState==='loading') document.addEventListener('DOMContentLoaded',initialize,{once:true}); else initialize();
})(window);
