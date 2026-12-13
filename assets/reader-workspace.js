(function (root) {
  'use strict';
  // A persistent view over the native reader transport. Draft nodes are owned by
  // this workspace instance and survive polling, messages and tab changes.
  var active = null;
  var tabs = [['today', 'Today'], ['work', 'Work'], ['calendar', 'Calendar'], ['clients', 'Clients'], ['earnings', 'Earnings'], ['profile', 'Profile and availability']];
  var days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  function photoUrl(value) {
    if (typeof value !== 'string' || !value) return '';
    try { var url = new URL(value, root.OWNLYBIZ_API_URL || root._OB_BACKEND || root.location.origin); return ['https:', 'http:'].includes(url.protocol) ? url.href : ''; }
    catch (_) { return ''; }
  }
  function el(tag, text, cls) { var n = document.createElement(tag); if (text != null) n.textContent = text; if (cls) n.className = cls; return n; }
  function copy(v) { return JSON.parse(JSON.stringify(v)); }
  function equal(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  function text(n, v) { v = String(v == null ? '' : v); if (n.textContent !== v) n.textContent = v; }
  function shortName(name) { var p = String(name || 'Client').trim().split(/\s+/); return p[0] + (p.length > 1 ? ' ' + Array.from(p[p.length - 1])[0] + '.' : ''); }
  function initials(name) { return String(name || 'Reader').trim().split(/\s+/).slice(0, 2).map(function (p) { return Array.from(p)[0]; }).join('').toUpperCase(); }
  function money(cents, currency) { if (cents == null || cents === '' || !Number.isFinite(Number(cents))) return 'Being prepared'; try { return new Intl.NumberFormat(undefined, { style: 'currency', currency: currency || 'USD' }).format(Number(cents) / 100); } catch (_) { return 'Being prepared'; } }
  function time(value) { var n = Number(value); if (!Number.isFinite(n) || n <= 0) return null; return n > 100000000000 ? n : n * 1000; }
  function relative(value) { var t = time(value); if (!t) return 'Time unavailable'; var s = Math.max(0, Math.floor((Date.now() - t) / 1000)); return s < 60 ? 'Just now' : s < 3600 ? Math.floor(s / 60) + ' min ago' : s < 86400 ? Math.floor(s / 3600) + ' hours ago' : Math.floor(s / 86400) + ' days ago'; }
  function clock(seconds) { seconds = Math.max(0, Math.floor(seconds)); return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0'); }
  function chip(label, kind) { return el('span', label, 'mp-chip' + (kind ? ' mp-chip--' + kind : '')); }
  function button(label, fn, kind) { var n = el('button', label, 'mp-btn' + (kind ? ' mp-btn--' + kind : '')); n.type = 'button'; n.addEventListener('click', fn); return n; }
  function avatar(name) { return el('span', initials(name), 'rws-avatar'); }
  function empty(message) { return el('p', message, 'rws-empty'); }
  function field(parent, label, name, value, type) { var wrap = el('label', label, 'rws-field'), input = el(type === 'textarea' ? 'textarea' : type === 'select' ? 'select' : 'input'); if (input.tagName === 'INPUT') input.type = type || 'text'; input.name = name; input.value = value == null ? '' : value; wrap.append(input); parent.append(wrap); return input; }
  function moneyMode(session) { var mode = session && (session.stripe_mode || session.mode || session.payment_mode || session.payment_environment); if (mode === 'test' || mode === 'live') return mode; if (session && typeof session.is_test === 'boolean') return session.is_test ? 'test' : 'live'; return null; }
  function create(host, state, bridge) {
    var closed = false, currentState = state, api = bridge.api, currentBridge = bridge, key = bridge.key;
    var panels = {}, nav = {}, selected = 'today', operations = null, finance = null, financeBusy = false, mode = null, financialError = '', lastFinance = 0;
    var pulseAt = 0, expiresAt = 0, onlinePreference = false, availabilityBusy = false, availabilityError = '', statusTimer, incoming = null, acknowledged = new Set(), requestSound = root.OB_CALL_EXPERIENCE.createRequestSound(syncSound);
    var profileForm, profileDirty = false, profileBusy = false, photoBusy = false, profileBase = null, profilePhoto = '', operationsForms = {}, formStates = {}, operationBusy = false, sessionId = '', writtenMounted = false, groupsMounted = false;
    var financeSignature='', blockerSignature='',lastTermsMode=undefined, chatDrafts=new Map(), termsDrafts=new Map(),setupView=null,setupAutoChecked=false,setupJourney=new URLSearchParams(location.search).get('setup')==='1';
    var scope = function () { return currentState.data && currentState.data.suite || {}; };
    var expert = function () { return currentState.data && currentState.data.expert || {}; };
    var owner = function () { return currentState.data && currentState.data.owner || {}; };
    var isCurrent = function () { return !closed && host.isConnected && currentBridge.current(); };
    function notice(message, error) {
      if (!isCurrent()) return;
      var inSession = sessionStatus && selected === 'work' && workChosen === 'live' && currentState.openSession;
      var target = inSession ? sessionStatus : globalStatus;
      text(inSession ? globalStatus : sessionStatus || globalStatus, '');
      text(target, message); target.dataset.error = String(!!error);
    }
    function choose(tab) { if ((currentState.mediaSessionId || root.OBReaderServices && root.OBReaderServices.groupActive()) && tab !== 'work') return; if (!panels[tab]) tab = 'today'; if(selected!==tab)host.scrollTop=0; selected = tab; Object.keys(panels).forEach(function (name) { panels[name].hidden = name !== tab; if(nav[name]){nav[name].setAttribute('aria-current', name === tab ? 'page' : 'false');nav[name].dataset.mobileCurrent=String(name===tab||(tab==='calendar'&&name==='work'));} }); text(heading, tab==='setup'?'Welcome to your reader workspace':tabs.find(function (t) { return t[0] === tab; })[1]);if(setupView&&terms){if(tab==='setup')setupView.body('terms').append(terms);else if(terms.parentNode!==panels.earnings)panels.earnings.insertBefore(terms,earningsSummary.nextSibling);}if(backSetup)backSetup.hidden=tab==='setup'||!(setupJourney||currentState.data&&currentState.data.setup&&!currentState.data.setup.complete); if(finance)renderTerms();if (tab === 'earnings') refreshFinance(true); syncSessionFocus(); }
    function action(fn, target) { if (target) target.disabled = true; var result;
      try{result=fn();}catch(error){result=Promise.reject(error);}
      return Promise.resolve(result).then(function (value) { return value!==false; }).catch(function (error) { notice(error.message || 'This action could not be completed.', true); return false; }).finally(function () { if (target && isCurrent()) target.disabled = false; }); }
    function confirmAction(title, detail, label, fn) {
      var dialog = el('dialog', null, 'rws-dialog'), content = el('div', null, 'rws-dialog-content'); content.append(el('h2', title), el('p', detail)); var actions = el('div', null, 'rws-actions');
      actions.append(button('Keep working', function () { dialog.close(); }), button(label, function (event) { action(fn, event.currentTarget).then(function (ok) { if (ok) dialog.close(); }); }, 'danger')); content.append(actions); dialog.append(content); host.append(dialog); dialog.addEventListener('close', function () { dialog.remove(); }, { once: true }); dialog.showModal();
    }
    function sessionAction(id, verb, target) {
      var run = function () { if(verb!=='accept')requestSound.closeRequest(id); return currentBridge.sessionAction(id, verb).then(function (result) { if(result!==false)refreshFinance(true); return result; }); };
      if (verb === 'decline' || verb === 'end') confirmAction(verb === 'end' ? 'End this session?' : 'Decline this request?', verb === 'end' ? 'The session will end for you and the client. Final charges and reader earnings follow the recorded session.' : 'The client will be told that you cannot take this request.', verb === 'end' ? 'End session' : 'Decline request', run);
      else action(run, target);
    }
    function bookingAction(id, status, target) { var run = function () { return currentBridge.bookingStatus(id, status); }; if (status === 'declined' || status === 'cancelled') confirmAction(status === 'cancelled' ? 'Cancel this booking?' : 'Decline this booking?', 'The appointment status will change for the client. Existing payment and cancellation rules still apply.', status === 'cancelled' ? 'Cancel booking' : 'Decline booking', run); else action(run, target); }
    host.replaceChildren(); host.classList.add('rws-app');
    var shell = el('div', null, 'rws-shell'), header = el('header', null, 'rws-header'), top = el('div', null, 'rws-top'), brand = el('div', null, 'rws-brand'), businessAvatar = avatar(owner().name), brandCopy = el('div'), businessName = el('strong', owner().name || 'Your business');
    var readerIdentity=el('small',(expert().display_name||expert().name||'Reader')+' · Reader workspace','rwo-identity');brandCopy.append(businessName,readerIdentity); brand.append(businessAvatar, brandCopy);
    var topActions = el('div', null, 'rws-actions'), switchLink = el('a', 'Switch business', 'mp-btn'); switchLink.href = '/workspaces';
    switchLink.addEventListener('click', function (event) {
      if (currentState.mediaSessionId || root.OBReaderServices?.groupActive()) event.preventDefault();
    });
    var soundKey='ob-reader-sound:'+String(owner().id||'')+':'+String(expert().id||''), originalTitle=document.title;
    function soundPreference() { try { return root.localStorage.getItem(soundKey); } catch (_) { return null; } }
    function rememberSound(on) { try { root.localStorage.setItem(soundKey,on?'on':'off'); } catch (_) {} }
    function syncSound(){
      if(!soundButton || !isCurrent())return;
      var ready=requestSound.audioReady();
      text(soundButton,ready?'Turn request sound off':soundPreference()==='on'?'Resume request sound':'Enable request sound');
      soundButton.setAttribute('aria-pressed',String(ready));
    }
    var soundButton = button('Enable request sound', async function () {
      if(requestSound.audioReady()){rememberSound(false);requestSound.toggleSound();}
      else {rememberSound(true);if(!await requestSound.enableSound()&&isCurrent())notice('Sound is unavailable. Requests still appear in your workspace.',true);}
      syncSound();
    });
    syncSound();
    var person = button(expert().display_name || expert().name || 'Your profile', function () { choose('profile'); }); person.prepend(avatar(expert().display_name || expert().name)); topActions.append(switchLink, soundButton, person); top.append(brand, topActions);
    var navigation = el('nav', null, 'rws-nav'); navigation.setAttribute('aria-label', 'Reader workspace'); tabs.forEach(function (tab) { var b = button(tab[1], function () { choose(tab[0]); }); b.replaceChildren(el('span',tab[1],'rws-nav-desktop-label'),el('span',tab[0]==='profile'?'Profile':tab[1],'rws-nav-mobile-label'));b.setAttribute('aria-label',tab[1]);b.dataset.rwsTab = tab[0]; nav[tab[0]] = b; navigation.append(b); }); header.append(top, navigation);
    var main = el('main', null, 'rws-main'), heading = el('h1', 'Today'), contextLine = el('p', null, 'rws-muted'), globalStatus = el('p', null, 'mp-status'), expiryLine = el('p', null, 'rws-expiry'); globalStatus.setAttribute('role', 'status'); globalStatus.setAttribute('aria-live', 'polite'); var backSetup=button('Back to your setup',function(){choose('setup');});backSetup.classList.add('rwo-back');backSetup.hidden=true;main.append(heading, contextLine, expiryLine, globalStatus,backSetup);
    tabs.forEach(function (tab) { var p = el('section', null, 'rws-panel'); p.dataset.rwsPanel = tab[0]; p.setAttribute('aria-label', tab[1]); panels[tab[0]] = p; main.append(p); }); shell.append(header, main); host.append(shell);
    // Today: the availability preference and the actual server lease are distinct.
    var availability = el('section', null, 'mp-card rws-availability'), switchButton = button('', toggleAvailability), availabilityCopy = el('div'), availabilityTitle = el('h2'), availabilityDetail = el('p', null, 'rws-muted'), availabilityRates = el('p', null, 'rws-muted'), availabilityReason = el('div', null, 'rws-blocker'), hoursSummary = el('div', null, 'rws-hours-summary');
    switchButton.className = 'rws-switch'; switchButton.setAttribute('role', 'switch'); switchButton.setAttribute('aria-label', 'Available for live requests'); switchButton.append(el('span'));
    availabilityCopy.append(availabilityTitle, availabilityDetail, availabilityRates, button('Change rates',function(){choose('profile');operationsForms.rates&&operationsForms.rates.scrollIntoView({block:'start'});}), availabilityReason); hoursSummary.append(el('small', "Today's hours"), el('strong', 'Loading schedule…'), button('Change hours', function () { choose('profile'); operationsForms.hours && operationsForms.hours.scrollIntoView({ block: 'start' }); })); availability.append(switchButton, availabilityCopy, hoursSummary);
    var todayColumns = el('div', null, 'rws-columns'), todayLeft = el('div', null, 'rws-stack'), todayRight = el('aside', null, 'rws-stack'), needs = el('section'), coming = el('section'), todayMoney = el('section', null, 'mp-card rws-card'); needs.append(el('h2', 'Needs your response')); var needsList = el('div', null, 'rws-stack'); needs.append(needsList); coming.append(el('h2', 'Coming up')); var comingList = el('div', null, 'rws-stack'); coming.append(comingList); todayLeft.append(needs, coming); var todayProfile=el('section',null,'mp-card rws-card'),todayAgreement=el('section',null,'mp-card rws-card');todayProfile.append(el('h2','Your public profile'),el('strong',expert().display_name||expert().name||'Your profile'),el('p',expert().title||'Complete your profile to introduce yourself to clients.','rws-muted'),button('Edit profile',function(){choose('profile');}));if(owner().slug&&expert().id){var previewLink=el('a','View public profile','mp-btn');previewLink.href='/'+encodeURIComponent(owner().slug)+'/experts/'+encodeURIComponent(expert().id);previewLink.target='_blank';previewLink.rel='noopener';todayProfile.append(previewLink);}todayAgreement.append(el('h2','Your agreement'),el('p','Review your commission terms and accepted agreements. Existing booked work keeps its recorded terms.','rws-muted'),button('View commission terms',function(){choose('earnings');terms.scrollIntoView({block:'start'});}));todayRight.append(todayMoney,todayProfile,todayAgreement); todayColumns.append(todayLeft, todayRight); panels.today.append(availability, todayColumns);
    var workFilters = el('div', null, 'rws-actions'), workViews = {}, workChosen = 'live'; ['live', 'written', 'groups'].forEach(function (name) { var b = button(name === 'live' ? 'Live and booked work' : name === 'written' ? 'Written readings' : 'Groups', function () { if (root.OBReaderServices && root.OBReaderServices.groupActive() && name !== 'groups') { notice('Leave the group room before opening other work.', true); return; } if(currentState.mediaSessionId && name !== 'live'){notice('End the live media session before opening other work.',true);return;} workChosen = name; Object.keys(workViews).forEach(function (k) { workViews[k].hidden = k !== name; }); renderLists(); syncSessionFocus(); }); b.dataset.workTab = name; workFilters.append(b); var view = el('div', null, 'rws-stack'); view.hidden = name !== workChosen; workViews[name] = view; }); workFilters.append(button('Appointments',function(){choose('calendar');}));panels.work.append(workFilters, workViews.live, workViews.written, workViews.groups);
    var sessionHost = el('section', null, 'mp-card rws-card rws-session'), sessionHeader = el('div', null, 'rws-session-header'), sessionClient = el('h2'), sessionMetrics = el('div', null, 'rws-session-metrics'), timerValue = el('strong', '0:00'), billingValue = el('span'), estimatedValue = el('span'), connectionValue = el('span'), sessionMode = chip('', 'warning');
    sessionMetrics.append(timerValue, billingValue, estimatedValue, connectionValue, sessionMode); sessionHeader.append(sessionClient, sessionMetrics); var mediaMount = el('div'); mediaMount.id = 'ob-mini-expert-rtc-mount'; var startMedia = button('Start call', function (event) { action(currentBridge.startMedia, event.currentTarget); }, 'primary');
    var conversation = el('section', null, 'rws-conversation'), chatHead = el('div', null, 'rws-conversation-head');
    var chatTitle = el('h3', 'Client chat'); chatTitle.id = 'rws-client-chat-title';
    conversation.setAttribute('aria-labelledby', chatTitle.id);
    var sharing = el('details', null, 'rws-session-sharing'), sharingSummary = el('summary', 'Sharing settings');
    var options = el('fieldset'), sideChat = el('input'), files = el('input'), permissionStatus = el('p', null, 'mp-status');
    var permissions = null;
    function checkOption(input, title, key) {
      var label = el('label'); input.type = 'checkbox'; label.append(input, document.createTextNode(title));
      input.addEventListener('change', function () { savePermission(key, input.checked); });
      return label;
    }
    var chatOption = checkOption(sideChat, 'Text chat during this call', 'side_chat_enabled');
    options.append(el('legend', 'For you and the client'), chatOption, checkOption(files, 'Share photos and PDFs', 'files_enabled'));
    permissionStatus.setAttribute('role', 'status'); sharing.append(sharingSummary, options, permissionStatus);
    chatHead.append(chatTitle, sharing);
    var messages = el('div', null, 'rws-messages'); messages.id = 'ob-mini-session-messages';
    messages.setAttribute('role', 'log'); messages.setAttribute('aria-labelledby', chatTitle.id); messages.setAttribute('aria-live', 'polite');
    var chatPaused = el('p', null, 'rws-muted'); chatPaused.hidden = true;
    var chatEmpty = el('p', 'Messages you share with the client appear here.', 'rws-chat-empty');
    var compose = el('form', null, 'rws-compose'), chatInput = el('textarea');
    chatInput.id = 'ob-mini-session-input'; chatInput.name = 'message'; chatInput.rows = 1; chatInput.maxLength = 4000;
    chatInput.setAttribute('aria-label', 'Message the client'); chatInput.placeholder = 'Message the client…';
    var send = el('button', 'Send', 'mp-btn mp-btn--primary'); send.type = 'submit'; compose.append(chatInput, send);
    function sizeMessage() {
      chatInput.style.height = '44px';
      if (!chatInput.hidden) chatInput.style.height = Math.min(124, Math.max(44, chatInput.scrollHeight)) + 'px';
    }
    chatInput.addEventListener('input', function () { if (sessionId) chatDrafts.set(sessionId, chatInput.value); sizeMessage(); });
    chatInput.addEventListener('keydown', function (event) {
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.keyCode !== 229) {
        event.preventDefault(); if (!send.disabled) compose.requestSubmit();
      }
    });
    send.addEventListener('pointerdown', function (event) { if (document.activeElement === chatInput && event.button === 0) event.preventDefault(); });
    compose.addEventListener('submit', function (event) {
      event.preventDefault();
      if (send.disabled || !canSendText(sessionId) || !chatInput.value.trim()) return;
      var draftSession = sessionId;
      action(currentBridge.sendMessage, send).then(function (ok) {
        if (ok && sessionId === draftSession) { chatDrafts.set(draftSession, chatInput.value); sizeMessage(); }
      });
    });
    conversation.append(chatHead, messages, chatPaused, compose);
    var end = button('End session', function () { if (currentState.openSession) sessionAction(currentState.openSession.id, 'end'); }, 'danger');
    var sessionStatus = el('p', null, 'mp-status rws-session-status'); sessionStatus.setAttribute('role','status');
    var sessionFooter = el('div', null, 'rws-session-footer'), workspaceReturn = button('Workspace', function () { choose('today'); });
    workspaceReturn.classList.add('rws-session-return'); sessionFooter.append(workspaceReturn, end);
    sessionHost.append(sessionHeader, mediaMount, startMedia, conversation, sessionStatus, sessionFooter); sessionHost.hidden = true;
    var details=el('details',null,'rws-client-context'), noteDrafts=new Map(), noteBase='', noteSession='', noteEditor=el('textarea'), noteFeedback=el('p',null,'mp-status'), historyBox=el('div');
    var noteLabel=el('label','Private session notes');noteEditor.maxLength=8000;noteEditor.placeholder='Write a private note…';noteLabel.append(noteEditor);noteFeedback.role='status';
    var saveNote=button('Save notes',function(event){
      var id=sessionId,submitted=noteEditor.value,previous=noteBase;
      action(async function(){
        var result=await api('/sessions/'+encodeURIComponent(id)+'/notes',{method:'POST',body:{notes:submitted,previous_notes:previous}});
        if(!isCurrent()||id!==sessionId)return;
        noteBase=result.expert_notes??submitted;
        noteDrafts.set(id,{base:noteBase,value:noteEditor.value});text(noteFeedback,noteEditor.value===submitted?'Notes saved.':'Notes saved. Your newer edits are still here.');
      },event.currentTarget);
    });
    noteEditor.addEventListener('input',function(){if(noteSession)noteDrafts.set(noteSession,{base:noteBase,value:noteEditor.value});});
    details.append(el('summary','Client history and private notes'),el('p','The client cannot see your notes.','rws-muted'),noteLabel,saveNote,noteFeedback,historyBox);sessionHost.insertBefore(details,sessionFooter);
    async function loadNoteHistory(){
      var id=sessionId, captured=currentBridge.current;if(!id||!details.open)return;
      try{
        var result=await api('/sessions/'+encodeURIComponent(id)+'/notes?limit=10');
        if(!isCurrent()||!captured()||sessionId!==id)return;
        historyBox.replaceChildren(el('h3','Previous sessions with this client'));
        (result.notes||[]).forEach(function(entry){historyBox.append(el('p',dateLabel(entry.ended_at||entry.created_at)+' · '+entry.expert_notes));});
        if(!result.notes?.length)historyBox.append(empty('No previous notes for this client.'));
      }catch(error){if(isCurrent()&&sessionId===id)text(noteFeedback,error.message||'Could not load previous notes.');}
    }
    details.addEventListener('toggle',loadNoteHistory);
    var workList = el('div', null, 'rws-stack'); workViews.live.append(sessionHost, workList); var writtenHost = el('div'); writtenHost.id = 'ob-reader-written-work'; workViews.written.append(writtenHost); var groupsHost = el('div'); groupsHost.id = 'ob-reader-group-work'; workViews.groups.append(groupsHost);
    var calendarList = el('div', null, 'rws-stack'); panels.calendar.append(el('p', 'Appointments shown in your reader timezone. Existing booked times stay unchanged.', 'rws-muted'), calendarList);
    var clientList = el('div', null, 'rws-grid'); panels.clients.append(el('p', 'Clients from your assigned work. Personal email addresses are not shown here.', 'rws-muted'), clientList);
    var modeLabel = el('label', 'Payments mode', 'rws-mode'), modeSelect = el('select'); modeSelect.setAttribute('aria-label', 'Payments mode'); [['test', 'TEST money'], ['live', 'Live money']].forEach(function (v) { var o = el('option', v[1]); o.value = v[0]; modeSelect.append(o); }); modeLabel.append(modeSelect); modeSelect.addEventListener('change', function () { mode = modeSelect.value; renderFinance(); }); var earningsSummary = el('div', null, 'rws-grid'), terms = el('section', null, 'mp-card rws-card'), earningsRows = el('div'), payoutRows = el('div'); panels.earnings.append(modeLabel, earningsSummary, terms, el('h2', 'Your work and earnings'), earningsRows, el('h2', 'Payment activity'), payoutRows, el('p', 'Settled amounts come from the statement. Refunds, holds and reservations remain visible; they do not erase the original work.', 'rws-muted'));
    buildProfile();
    var setupPanel=el('section',null,'rws-panel');setupPanel.dataset.rwsPanel='setup';setupPanel.setAttribute('aria-label','Reader setup');panels.setup=setupPanel;main.append(setupPanel);setupView=root.OB_READER_ONBOARDING.setup(setupPanel,{open:function(step){if(step==='terms'){choose('setup');terms.scrollIntoView({block:'start'});}else{choose('profile');var target=step==='profile'?profileForm:operationsForms[step];if(target)target.scrollIntoView({block:'start'});}},today:function(){setupJourney=false;history.replaceState(history.state,'',location.pathname);choose('today');}});choose('today');
    function zone() { return operations && operations.document.schedule.timezone || owner().timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; }
    function dateLabel(value) { var t = time(value); if (!t) return 'Time unavailable'; try { return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone: zone() }).format(t) + ' · ' + zone().replace(/_/g, ' '); } catch (_) { return new Date(t).toISOString() + ' · UTC'; } }
    function bookingTime(b) { var absolute = b.scheduled_at || b.starts_at || b.start_at; if (absolute) return dateLabel(absolute); return [b.scheduled_date, b.scheduled_time].filter(Boolean).join(' ') + ' · ' + (b.scheduled_timezone || b.timezone ? (b.scheduled_timezone || b.timezone).replace(/_/g, ' ') + ' (stored booking timezone)' : 'recorded time; timezone unavailable'); }
    function keyed(hostNode, rows, prefix, render) { var wanted = new Set(); rows.forEach(function (row, index) { var id = prefix + String(row.id || index), node = Array.from(hostNode.children).find(function (n) { return n.dataset.rowKey === id; }), signature = JSON.stringify(row); wanted.add(id); if (!node || node.dataset.signature !== signature) { var next = render(row); next.dataset.rowKey = id; next.dataset.signature = signature; if (node) node.replaceWith(next); else hostNode.append(next); } }); Array.from(hostNode.children).forEach(function (n) { if (!wanted.has(n.dataset.rowKey) && !(hostNode===messages && !n.dataset.rowKey)) n.remove(); }); }
    function sessionShare(s){var sm=moneyMode(s),w=finance&&(finance.work||[]).find(function(w){return w.type==='session'&&String(w.id)===String(s.id)&&w.mode===sm;});return w&&w.compensation&&Number.isSafeInteger(w.compensation.readerShareBps)?'Reader share · '+(w.compensation.readerShareBps/100)+'%':'Reader share · Being prepared';}
    function shareNode(s){var n=el('p',sessionShare(s),'rws-muted');n.dataset.sessionShare=String(s.id);return n;}
    function sessionCard(s) {
      var card = el('article', null, 'mp-card rws-work-card'), who = shortName(s.client_name), body = el('div', null, 'rws-work-body'), title = el('h3', who), meta = el('p', (s.channel || 'Chat') + ' · ' + relative(s.created_at), 'rws-muted'), actions = el('div', null, 'rws-actions');
      body.append(title, meta); if (s.rate_per_min != null && Number.isFinite(Number(s.rate_per_min))) body.append(el('p', money(Number(s.rate_per_min) * 100) + ' per minute', 'rws-muted')); body.append(shareNode(s)); var sm = moneyMode(s); if (sm === 'test') body.append(chip('TEST', 'warning'));
      if (s.status === 'pending') { var accept = button(s.channel === 'chat' ? 'Accept chat' : 'Answer', function (event) { sessionAction(s.id, 'accept', event.currentTarget); }, 'accept'); actions.append(accept, button('Decline', function () { sessionAction(s.id, 'decline'); }, 'danger')); }
      else if (s.status === 'active') actions.append(button('Open session', function (event) { action(function () { return currentBridge.openSession(s.id); }, event.currentTarget); }, 'primary'));
      else body.append(chip(['ended', 'completed'].includes(s.status) ? 'Completed' : s.status === 'declined' ? 'Declined' : 'Closed'));
      card.append(avatar(who), body, actions); return card;
    }
    function bookingCard(b) { var card = el('article', null, 'mp-card rws-work-card'), who = shortName(b.client_name || b.client_user_name), body = el('div', null, 'rws-work-body'), actions = el('div', null, 'rws-actions'); body.append(el('h3', who), el('p', bookingTime(b), 'rws-muted'), el('p', (b.channel || 'Session') + ' · ' + (b.duration_min || 30) + ' min', 'rws-muted')); if (b.status === 'pending') actions.append(button('Confirm', function (event) { bookingAction(b.id, 'confirmed', event.currentTarget); }, 'primary'), button('Decline', function () { bookingAction(b.id, 'declined'); }, 'danger')); if (b.status === 'confirmed'){
        var eligibility=b.start_eligibility, start=button('Start session',function(event){action(function(){return currentBridge.bookingStart(b.id);},event.currentTarget);},'primary');
        start.disabled=eligibility?.available!==true;actions.append(start,button('Cancel',function(){bookingAction(b.id,'cancelled');},'danger'));
        if(start.disabled)body.append(el('p',eligibility?.opens_at&&time(eligibility.opens_at)>Date.now()?'You can start at '+dateLabel(eligibility.opens_at):'Starting is currently unavailable.','rws-muted'));
      }
      if(root.OBReaderBookingActions?.eligible(b))actions.append(button('Reschedule',function(){
        var captured=currentBridge.current;
        root.OBReaderBookingActions.open(b,'move',function(path,body,requestId){return api(path,{method:'PUT',body:body,requestId:requestId});},
          function(){return isCurrent()&&captured();},function(){currentBridge.refresh();});
      }));
      var cancelled=root.OBReaderBookingActions?.cancellationMessage(b);if(cancelled)body.append(el('p',cancelled,'rws-muted'));
      card.append(avatar(who), body, actions); return card; }
    function renderLists() {
      var sessions = currentState.sessions || [], bookings = currentState.bookings || [], pending = sessions.filter(function (s) { return s.status === 'pending'; }), next = bookings.filter(function (b) { return b.status==='confirmed'; });
      var waiting = pending.map(function(s){return {id:'live-'+s.id,session:s};}).concat(bookings.filter(function(b){return b.status==='pending';}).map(function(b){return {id:'booking-'+b.id,booking:b};}));
      keyed(needsList, waiting, 'request:', function(row){return row.session ? sessionCard(row.session) : bookingCard(row.booking);}); if (!waiting.length) needsList.replaceChildren(empty('No requests waiting for your response.'));
      keyed(comingList, next.slice(0, 3), 'upcoming:', bookingCard); if (!next.length) comingList.replaceChildren(empty('No upcoming appointments.'));
      keyed(workList, sessions.filter(function (s) { return !currentState.openSession || s.id !== currentState.openSession.id; }), 'session:', sessionCard); if (!sessions.length) workList.replaceChildren(empty('Your live work will appear here.'));
      keyed(calendarList, bookings, 'booking:', bookingCard); if (!bookings.length) calendarList.replaceChildren(empty('No appointments assigned to you yet.'));
      keyed(clientList, currentState.clients || [], 'client:', function (c) { var card = el('article', null, 'mp-card rws-card'); card.append(avatar(c.name), el('h2', shortName(c.name)), el('p', (c.activity_count || 0) + ' activities · ' + relative(c.last_activity_at), 'rws-muted')); return card; }); if (!(currentState.clients || []).length) clientList.replaceChildren(empty('Clients will appear after work is assigned to you.'));
      if (!writtenMounted && root.OBReaderServices) { root.OBReaderServices.mount(writtenHost, api, key); writtenMounted = true; }
      // Group media is mounted only on demand; its existing lifecycle remains native.
      if (workChosen === 'groups' && !groupsMounted && root.OBReaderServices) { root.OBReaderServices.mountGroups(groupsHost, api, key); groupsMounted = true; }
      updateIncoming(pending);host.querySelectorAll('[data-session-share]').forEach(function(n){var s=sessions.find(function(s){return String(s.id)===n.dataset.sessionShare;});if(s)text(n,sessionShare(s));});
    }
    function syncSessionFocus(){
      var held = !!currentState.mediaSessionId || !!root.OBReaderServices?.groupActive();
      Object.keys(nav).forEach(function (key) { nav[key].disabled = held && key !== 'work'; });
      person.disabled = held;
      switchLink.setAttribute('aria-disabled', String(held));
      host.dataset.sessionFocus=String(selected==='work'&&workChosen==='live'&&!!currentState.openSession&&!['ended','completed','cancelled','declined','expired','failed'].includes(currentState.openSession.status));}
    var readThrough=new Map(),readPending=new Set();
    async function markVisibleMessagesRead(){
      var id=sessionId;
      if(!isCurrent()||!id||document.hidden||selected!=='work'||workChosen!=='live'||!messages.getClientRects().length||readPending.has(id))return;
      var sequence=(currentState.messages||[]).reduce(function(high,m){var n=Number(m.room_sequence);return Number.isSafeInteger(n)?Math.max(high,n):high;},0);
      if(sequence<1||sequence<=(readThrough.get(id)||0))return;
      readPending.add(id);
      try{await api('/sessions/'+encodeURIComponent(id)+'/messages/read',{method:'POST',body:{through_sequence:sequence}});if(isCurrent())readThrough.set(id,sequence);}
      catch(_){/* Retry on a subsequent refresh while this transcript is visible. */}
      finally{readPending.delete(id);}
    }
    var incomingChatSequence=new Map(),unreadChats=new Map();
    function updateChatAlerts(session){
      var id=String(session.id), newest=(currentState.messages||[]).filter(function(m){return String(m.sender_id)!==String(session.expert_id);})
        .reduce(function(high,m){return Math.max(high,Number(m.room_sequence)||0);},0);
      var prior=incomingChatSequence.get(id);incomingChatSequence.set(id,newest);
      if(!document.hidden && selected==='work' && workChosen==='live'){unreadChats.delete(id);return;}
      if(prior!=null && newest>prior){unreadChats.set(id,true);requestSound.notifyMessage();document.title='New client message · '+originalTitle;}
    }
    function canSendText(id) {
      var s = currentState.openSession;
      return isCurrent() && !!s && String(s.id) === String(id) && s.status === 'active' &&
        ((s.channel || 'chat') === 'chat' || permissions?.id === String(id) && permissions.value?.side_chat_enabled === true);
    }
    function updateSharing() {
      var s = currentState.openSession;
      if (!s || !permissions || permissions.id !== String(s.id)) return;
      var state = permissions.value, media = ['voice','video'].includes(s.channel), enabled = canSendText(s.id);
      sharing.hidden = s.status !== 'active' || state?.can_manage === false;
      options.disabled = !state?.can_manage || permissions.saving;
      sideChat.checked = !media || state?.side_chat_enabled === true; chatOption.hidden = !media;
      files.checked = state?.files_enabled === true;
      chatInput.hidden = send.hidden = !enabled;
      chatPaused.hidden = !media || enabled || s.status !== 'active';
      text(chatPaused, state ? 'Text chat is off for this call.' : 'Loading call chat…');
      text(permissionStatus, permissions.error || (!state ? 'Loading sharing settings…' : permissions.saving ? 'Saving…' : ''));
      permissionStatus.dataset.error = String(!!permissions.error);
      text(chatEmpty, 'Messages you share with the client appear here.');
      chatEmpty.hidden = !!currentState.messages?.length || !chatPaused.hidden;
      sessionHost.dataset.channel = s.channel || 'chat';
      conversation.dataset.textEnabled = String(enabled);
    }
    function adoptPermissions(store, data) {
      if (!isCurrent() || store !== permissions || !data || !Number.isSafeInteger(data.revision) ||
          typeof data.side_chat_enabled !== 'boolean' || typeof data.files_enabled !== 'boolean') return;
      if (store.value && store.value.revision > data.revision) {
        if (typeof data.can_manage === 'boolean') store.value.can_manage = data.can_manage;
        updateSharing(); return;
      }
      store.value = Object.assign({}, store.value, data);
      updateSharing();
    }
    async function loadPermissions(store) {
      if (!isCurrent() || store !== permissions || store.loading || store.saving || Date.now() < store.refreshAt) return;
      store.loading = true; store.refreshRequested = false;
      try {
        var data = await api('/sessions/' + encodeURIComponent(store.id) + '/permissions');
        if (!isCurrent() || store !== permissions) return;
        store.error = ''; adoptPermissions(store, data);
      } catch (error) {
        if (isCurrent() && store === permissions) store.error = error.message || 'Sharing settings could not load.';
      } finally {
        store.loading = false; store.refreshAt = store.refreshRequested ? 0 : Date.now() + 15000;
        if (store === permissions && isCurrent()) { updateSharing(); if (store.refreshRequested) loadPermissions(store); }
      }
    }
    async function savePermission(key, value) {
      var store = permissions;
      if (!store?.value?.can_manage || store.saving || currentState.openSession?.status !== 'active') return;
      store.saving = true; store.error = ''; updateSharing();
      try {
        var data = await api('/sessions/' + encodeURIComponent(store.id) + '/permissions', {
          method:'PUT', body:{[key]:value, expected_revision:store.value.revision}
        });
        adoptPermissions(store, data);
        if (store === permissions && isCurrent()) root.OBSessionConversation?.handleEvent({type:'session_attachment_settings', session_id:store.id});
      } catch (error) {
        if (store !== permissions || !isCurrent()) return;
        store.error = error.message || 'Sharing settings could not be saved.';
        store.refreshRequested = true; store.refreshAt = 0;
      } finally {
        store.saving = false;
        if (store === permissions && isCurrent()) {
          updateSharing(); if (store.refreshRequested) loadPermissions(store);
        }
      }
    }
    function permissionsEvent(data) {
      if (!permissions || permissions.id !== String(data.session_id || data.sessionId)) return;
      if (data.type === 'session_attachment_settings') {
        permissions.refreshRequested = true; permissions.refreshAt = 0;
        loadPermissions(permissions);
      } else adoptPermissions(permissions, data);
    }
    function renderSession() {
      syncSessionFocus();workspaceReturn.disabled=!!currentState.mediaSessionId;workspaceReturn.title=currentState.mediaSessionId?'End the current call before returning to your workspace.':'';var s = currentState.openSession; sessionHost.hidden = !s; if (!s) { if(sessionId)chatDrafts.set(sessionId,chatInput.value); sessionId = ''; permissions = null; return; }
      if (sessionId !== String(s.id)) { if(sessionId)chatDrafts.set(sessionId,chatInput.value); sessionId = String(s.id);noteSession=sessionId; permissions={id:sessionId, value:null, refreshAt:0}; sharing.open=false; text(sessionStatus, '');
        var draft=noteDrafts.get(sessionId);noteBase=draft?draft.base:String(s.expert_notes||'');noteEditor.value=draft?draft.value:noteBase;
        historyBox.replaceChildren();noteFeedback.textContent='';details.open=false;
        chatInput.value = chatDrafts.get(sessionId) || ''; sizeMessage(); messages.replaceChildren(chatEmpty); messages.dataset.tail=''; workChosen = 'live'; choose('work'); Object.keys(workViews).forEach(function (k) { workViews[k].hidden = k !== 'live'; }); }
      text(sessionClient, shortName(s.client_name) + ' · ' + (s.channel || 'Chat')); var terminal=['ended','completed','cancelled','declined','expired','failed'].includes(s.status); compose.hidden=terminal;end.hidden=terminal;var media = ['voice', 'video'].includes(s.channel);
      updateSharing(); if (!terminal) loadPermissions(permissions);
      startMedia.hidden = terminal || !media || currentState.mediaRetryId!==String(s.id);
      text(startMedia, 'Retry ' + (s.channel || 'call'));
      if (media&&!terminal) currentBridge.mountMedia(s.channel);
      var rows = currentState.messages || [], tail = rows[rows.length - 1], last = messages.dataset.tail || '';
      var scroll = root.OBSessionConversation?.beforeAppend(messages);
      chatEmpty.hidden = !!rows.length || !chatPaused.hidden;
      keyed(messages, currentState.messages || [], 'message:', function (m) {
        var mine=String(m.sender_id||'')===String(s.expert_id), bubble=el('div',null,'rws-message'+(mine?' rws-message--mine':''));
        bubble.dataset.obSentAt=String(time(m.sent_at)||0);
        bubble.append(el('strong',mine?'You':shortName(s.client_name)),el('p',m.content||''));
        var deliveryLabel={pending:'Sending…',failed:'Delivery failed',unconfirmed:'Delivery unconfirmed'}[m.delivery_status];
        if(deliveryLabel)bubble.append(el('small',deliveryLabel));
        return bubble;
      });
      var nextTail = tail ? String(tail.id) : '';
      if (nextTail && nextTail !== last) {
        root.OBSessionConversation?.afterAppend(messages, scroll, !last || String(tail.sender_id) === String(s.expert_id));
      }
      messages.dataset.tail = nextTail;
      updateChatAlerts(s);markVisibleMessagesRead();tickSession();
    }
    function tickSession() {
      var s = currentState.openSession; if (!s) return; var started = time(s.started_at || s.start_time || (s.channel==='chat'?s.accepted_at:null)), ended=time(s.ended_at || s.end_time), terminal=['ended','completed','cancelled','declined','expired','failed'].includes(s.status), elapsed = started ? Math.max(0, ((terminal ? (ended || started) : Date.now()) - started) / 1000) : null;
      text(timerValue, elapsed == null ? 'Starting…' : clock(elapsed)); var mediaWaiting=['voice','video'].includes(s.channel)&&!time(s.started_at||s.start_time);var free = Math.max(0, Number(s.free_minutes || 0) * 60), rate = s.rate_per_min == null ? NaN : Number(s.rate_per_min), adjusted=Number(s.billing_pause_secs)>0||Number(s.billing_pause_started_at)>0, billable = elapsed == null ? 0 : Math.max(0, elapsed - free), sm = moneyMode(s);
      text(billingValue, terminal ? 'Session ended · see settled earnings in your statement' : mediaWaiting ? 'Billing has not started' : adjusted ? 'Billing adjusted by server' : elapsed != null && elapsed < free ? 'Free minutes · ' + clock(free - elapsed) + ' remaining' : Number.isFinite(rate) ? 'Billing at ' + money(rate * 100) + '/min' : 'Billing details being prepared');
      var work = finance && (finance.work || []).find(function (w) { return w.type === 'session' && String(w.id) === String(s.id) && w.mode === sm; }), comp = work && work.compensation;
      if (!mediaWaiting && !adjusted && comp && Number.isSafeInteger(comp.readerShareBps) && Number.isSafeInteger(comp.rateCentsPerMinute) && elapsed != null) text(estimatedValue, 'Estimated · ' + money(Math.floor(billable / 60 * comp.rateCentsPerMinute * comp.readerShareBps / 10000), work.currency) + ' · final settlement may differ');
      else text(estimatedValue, 'Estimated earnings · Being prepared');
      var connected = currentBridge.connected(); text(connectionValue, terminal ? 'Completed session' : ['voice','video'].includes(s.channel) ? currentBridge.mediaStatus(s) : connected ? 'Workspace connected' : 'Reconnecting · billing follows server state'); sessionMode.hidden = sm !== 'test'; text(sessionMode, 'TEST');
    }
    function updateIncoming(pending) {
      document.title=pending.length?'('+pending.length+') Reader requests · '+originalTitle:unreadChats.size?'New client message · '+originalTitle:originalTitle;
      if (incoming && !pending.some(function (s) { return String(s.id) === incoming.id; })) { requestSound.closeRequest(incoming.id); incoming.dialog.close(); incoming = null; }
      var request = pending.find(function (s) { return !acknowledged.has(String(s.id)) && (!time(s.request_expires_at) || time(s.request_expires_at) > Date.now()); }); if (!request || incoming) return;
      var dialog = el('dialog', null, 'rws-dialog rws-incoming'), content = el('div', null, 'rws-dialog-content'), countdown = el('p', null, 'rws-countdown'), actions = el('div', null, 'rws-actions');
      content.append(chip('New ' + (request.channel || 'chat') + ' request', 'violet'),el('p',owner().name||'Your business','rws-incoming-business'), avatar(request.client_name), el('h2', shortName(request.client_name)), el('p', 'A client is asking to speak with you now.'));var facts=el('div',null,'rws-incoming-facts'),rateFact=el('div');rateFact.append(el('small','Client rate'),el('strong',request.rate_per_min!=null&&Number.isFinite(Number(request.rate_per_min))?money(Number(request.rate_per_min)*100)+'/min':'Being prepared'));facts.append(rateFact);content.append(facts,countdown); if (moneyMode(request) === 'test') content.append(chip('TEST', 'warning'));
      actions.append(button(request.channel === 'chat' ? 'Accept chat' : 'Answer', function (event) { var b = event.currentTarget; action(function () { return currentBridge.sessionAction(request.id, 'accept'); }, b).then(function (ok) { if (ok) { acknowledged.add(String(request.id)); if(dialog.open)dialog.close(); } }); }, 'accept'), button('Decline', function () { acknowledged.add(String(request.id)); dialog.close(); sessionAction(request.id, 'decline'); }, 'danger'), button('Review in Work', function () { acknowledged.add(String(request.id)); dialog.close(); choose('work'); })); content.append(actions); dialog.append(content); host.append(dialog); incoming = { id: String(request.id), dialog: dialog, countdown: countdown, expiry: time(request.request_expires_at) }; dialog.addEventListener('cancel', function () { acknowledged.add(String(request.id)); }); dialog.addEventListener('close', function () { requestSound.closeRequest(request.id); if (incoming && incoming.dialog === dialog) incoming = null; dialog.remove(); }); dialog.showModal(); requestSound.incoming(request.id, incoming.expiry?Math.max(0,(incoming.expiry-Date.now())/1000):90); tick();
    }
    function availabilityBlocker() {
      if (!operations) return { text: 'Loading your availability…' };
      var setup=currentState.data?.setup;
      var reasons=setup?.availability?.blockers||[];
      if(reasons.includes('reader_membership_unavailable'))return {text:'This reader profile is paused. Contact your business owner.'};
      if(setup?.live_service_count===0)return {text:'No live services selected. Review your services and rates.',tab:'profile'};
      if(reasons.includes('reader_terms_required'))return {text:'Review the commission terms for your services',tab:'setup'};
      if(!setup?.complete)return {text:'Finish setup before taking live requests',tab:'setup'};
      if(reasons.includes('reader_business_not_ready'))return {text:'Your business needs to complete its payment setup. Contact your business owner.'};
      if(setup.availability?.can_go_available===true)return null;
      if(availabilityError==='reader_rates_required')return {text:'Set your rates first',tab:'profile'};
      if(!['chat','voice','video'].some(function(ch){return operations.allowed?.[ch]&&operations.document.offered?.[ch]!==false;}))return {text:'Review your available live services',tab:'profile'};
      if(setup.availability?.payment_check_required)return {text:'Business payment readiness is being checked. Refresh to check again.'};
      return null;
    }
    function renderAvailability() {
      var blocked = availabilityBlocker(), projection=currentState.data?.setup?.availability;
      var online = onlinePreference && expiresAt > Date.now(), busy=online && projection?.status==='busy';
      switchButton.hidden = !!blocked && !online; switchButton.disabled = availabilityBusy; switchButton.setAttribute('aria-checked', String(online)); availability.dataset.available = String(online); text(availabilityTitle, busy ? 'You are in a session' : online ? "You're available for live requests" : "You're not taking live requests");
      var pulse = pulseAt ? 'Last check-in ' + Math.max(0, Math.floor((Date.now() - pulseAt) / 1000)) + ' seconds ago.' : 'Waiting for your first check-in.';
      text(availabilityDetail, (online ? 'Clients can request your available live services while this workspace is visible and checking in. ' : onlinePreference && pulseAt && expiresAt <= Date.now() ? 'Your check-in expired. Clients no longer see you as available. ' : 'Clients can still book your published hours and send written requests when those services are available. ') + pulse);
      var blockerKey=JSON.stringify(blocked);if(blockerKey!==blockerSignature){blockerSignature=blockerKey;availabilityReason.replaceChildren(); if (blocked) { if (blocked.tab) availabilityReason.append(button(blocked.text, function () { choose(blocked.tab); }, 'primary')); else availabilityReason.append(el('p', blocked.text)); }}
      if (operations) { var rates = operations.document.rates_cents; text(availabilityRates, 'Your rates: ' + ['chat', 'voice', 'video'].filter(function(ch){return operations.allowed?.[ch]&&operations.document.offered?.[ch]!==false;}).map(function (ch) { return ch + ' ' + (rates[ch] == null ? 'business rate' : money(rates[ch])); }).join(' · ') + ' per minute'); var schedule = operations.document.schedule, today = new Date(new Date().toLocaleString('en-US', { timeZone: zone() })).getDay(), intervals = schedule.weekly && schedule.weekly[today] || []; text(hoursSummary.querySelector('strong'), schedule.mode === 'inherited' ? 'Using business hours' : intervals.length ? intervals.map(function (v) { return v.start_time + '–' + v.end_time; }).join(', ') : 'Closed for bookings today'); }
    }
    async function toggleAvailability() {
      if (!operations || availabilityBusy) return; availabilityBusy = true; renderAvailability(); var captured = currentBridge.current; try { var desired = !(onlinePreference && expiresAt > Date.now());
        if(desired && soundPreference()!=='off')requestSound.armForOnline();
        var saved = await api('/reader-operations/me', { method: 'PUT', body: { expected_revision: operations.revision, online: desired } }); if (!isCurrent() || !captured()) return; operations = saved; onlinePreference = saved.document.online === true; availabilityError = ''; if (desired) { var pulse = await api('/reader-operations/presence', { method: 'POST', body: {} }); if (!isCurrent() || !captured()) return; presence({ detail: { expiresAt: pulse.presence_expires_at, onlinePreference: pulse.online_preference === true } }); } else expiresAt = 0; notice(desired ? 'Your availability is saved.' : 'You are no longer taking new live requests. Existing work stays available.'); } catch (error) { availabilityError = error.code || ''; notice(error.code === 'reader_operations_conflict' ? 'Your choices changed elsewhere. Reload your availability before trying again.' : error.message || 'Availability could not be saved.', true); await loadOperations(false); } finally { availabilityBusy = false; renderAvailability(); }
    }
    function presence(event) { if (!isCurrent()) return; var d = event.detail || {}; if (!Number.isSafeInteger(d.expiresAt)) return; pulseAt = Date.now(); expiresAt = d.expiresAt * 1000; onlinePreference = d.onlinePreference === true; renderAvailability(); }
    async function loadOperations(initial) { var captured = currentBridge.current; try { var data = await api('/reader-operations/me'); if (!isCurrent() || !captured()) return; operations = data; onlinePreference = data.document.online === true; if (initial) buildOperations(); renderAvailability(); } catch (error) { if (isCurrent()) { availabilityError = error.code || ''; notice('Rates and availability could not load. ' + (error.message || ''), true); } } }
    function buildProfile() {
      var card = el('section', null, 'mp-card rws-card'); card.append(el('h2', 'Your public profile'), el('p', 'Help clients know who they will speak with.', 'rws-muted')); profileForm = el('form', null, 'rws-form'); var grid = el('div', null, 'rws-grid'); profileBase = copy(expert());
      [['Display name', 'display_name'], ['Title', 'title'], ['Specialty', 'specialty']].forEach(function (v) { var i = field(grid, v[0], v[1], expert()[v[1]] || (v[1] === 'display_name' ? expert().name : '')); i.maxLength = v[1] === 'title' ? 140 : 120; if (v[1] === 'display_name') i.required = true; }); profileForm.append(grid); var bio = field(profileForm, 'Bio', 'bio', expert().bio || '', 'textarea'); bio.id = 'ob-mini-bio'; bio.rows = 5; bio.maxLength = 1200;
      var photo = el('div', null, 'rws-photo'), preview = el('img'); preview.alt = 'Your reader profile'; profilePhoto = expert().avatar_url || ''; if (profilePhoto) preview.src = photoUrl(profilePhoto); else preview.hidden = true; var upload = field(photo, 'Required profile photo · JPEG, PNG or WebP, up to 5 MB', 'photo', '', 'file'); upload.accept = 'image/jpeg,image/png,image/webp'; photo.prepend(preview); var photoStatus = el('p', null, 'mp-status'); photoStatus.setAttribute('role', 'status'); photo.append(photoStatus); upload.addEventListener('change', async function () { var file = upload.files && upload.files[0]; if (!file || profileBusy || photoBusy) return; if (file.size > 5 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { text(photoStatus, 'Choose a JPEG, PNG or WebP image up to 5 MB.'); return; } var form = new FormData(); form.append('file', file); photoBusy = true; upload.disabled = true; save.disabled = true; text(photoStatus, 'Uploading photo…'); var captured = currentBridge.current; try { var result = await api('/experts/mini-suite/profile/photo', { method: 'POST', body: form }); if (!isCurrent() || !captured()) return; profilePhoto = result.full_url || result.url; preview.src = photoUrl(profilePhoto); preview.hidden = false; text(photoStatus, 'Your reader photo is saved.');currentBridge.refresh(); } catch (error) { text(photoStatus, error.message || 'Photo upload failed.'); } finally { photoBusy = false; if (isCurrent()) { upload.disabled = false; upload.value = ''; save.disabled = false; } } });
      profileForm.append(photo); var status = el('p', null, 'mp-status'); status.setAttribute('role', 'status'); var save = el('button', 'Save profile', 'mp-btn mp-btn--primary'); save.type = 'submit'; profileForm.append(save, status); profileForm.addEventListener('input', function () { profileDirty = true; }); profileForm.addEventListener('submit', async function (event) { event.preventDefault(); if (profileBusy || photoBusy || !profileForm.reportValidity()) return; var body = {}; ['display_name', 'title', 'specialty', 'bio'].forEach(function (name) { body[name] = profileForm.elements[name].value; }); profileBusy = true; save.disabled = true; upload.disabled = true; text(status, 'Saving profile…'); var captured = currentBridge.current; try { var result = await api('/experts/mini-suite/profile', { method: 'PUT', body: body }); if (!isCurrent() || !captured()) return; profileBase = copy(result.expert || body); profileDirty = ['display_name','title','specialty','bio'].some(function(name){return profileForm.elements[name].value !== body[name];}); text(status, profileDirty ? 'Profile saved. Your newer edits are still here.' : 'Your profile is saved.'); currentBridge.refresh(); } catch (error) { text(status, error.message || 'Profile could not be saved.'); } finally { profileBusy = false; if (isCurrent()) {save.disabled = false; upload.disabled = false;} } }); card.append(profileForm); panels.profile.append(card); }
    function operationSection(name, title, detail) { var card = el('section', null, 'mp-card rws-card'), form = el('form', null, 'rws-form'), status = el('p', null, 'mp-status'); card.append(el('h2', title), el('p', detail, 'rws-muted'), form); status.setAttribute('role', 'status'); formStates[name] = { dirty: false, version:0, base: null, status: status }; form.addEventListener('input', function () { formStates[name].dirty = true;formStates[name].version++; }); form.addEventListener('change', function () { formStates[name].dirty = true;formStates[name].version++; }); operationsForms[name] = card; panels.profile.append(card); return form; }
    function saveControls(form, name, read) { var save = el('button', 'Save ' + name, 'mp-btn mp-btn--primary'); save.type = 'submit'; var reload = button('Reload saved ' + name, function () { if (!Object.keys(formStates).some(function(key){return formStates[key].dirty;}) || root.confirm('Reload all saved rates and hours? Unsaved rates, hours and date exceptions will be discarded.')) loadOperations(true); }); form.append(el('div', null, 'rws-actions')); form.lastChild.append(save, reload); form.append(formStates[name].status); form.addEventListener('submit', function (event) { event.preventDefault(); saveOperation(name, form, read, save); }); }
    function schedulePart(document, name) { if (name === 'rates') return {rates:document.rates_cents, offered:document.offered||{}}; var s = document.schedule; if (name === 'exceptions') return s.exceptions; var result = copy(s); delete result.exceptions; return result; }
    async function saveOperation(name, form, read, save) {
      if (operationBusy || !operations || !form.reportValidity()) return; var fs = formStates[name], body; try { if (!equal(fs.base, schedulePart(operations.document, name))) throw Error('These saved ' + name + ' changed elsewhere. Reload them before saving your draft.'); body = read(); body.expected_revision = operations.revision; } catch (error) { text(fs.status, error.message); return; }
      var submittedVersion=fs.version; operationBusy = true; save.disabled = true; text(fs.status, 'Saving…'); var captured = currentBridge.current; try { var revision = operations.revision, data = await api('/reader-operations/me', { method: 'PUT', body: body }); if (!isCurrent() || !captured()) return; if (data.revision !== revision + 1) throw Error('Save was not confirmed. Reload before continuing.'); operations = data; fs.base = copy(schedulePart(data.document, name)); fs.dirty = fs.version !== submittedVersion; text(fs.status, fs.dirty ? 'Saved. Your newer edits are still here.' : 'Your ' + name + ' are saved.'); renderAvailability();currentBridge.refresh(); } catch (error) { text(fs.status, error.code === 'reader_operations_conflict' ? 'These choices changed elsewhere. Reload before saving again.' : error.message || 'Save failed. Your draft is still here.'); } finally { operationBusy = false; if (isCurrent()) save.disabled = false; }
    }
    function buildOperations() {
      Object.keys(operationsForms).forEach(function (name) { operationsForms[name].remove(); }); operationsForms = {}; formStates = {}; var d = operations.document, p = operations.policy;
      var rates = operationSection('rates','Your services and rates','Choose the live services you offer and set the rate for each one.'), rateGrid=el('div',null,'rws-grid');
      ['chat','voice','video'].forEach(function(ch){
        var permitted=operations.allowed?.[ch]===true;
        var enabled=field(rateGrid,'Offer '+ch,'offer-'+ch,'','checkbox');
        enabled.checked=permitted && d.offered?.[ch]!==false;enabled.disabled=!permitted;
        var input=field(rateGrid,ch+' · USD per minute',ch,d.rates_cents[ch]==null?'':(d.rates_cents[ch]/100).toFixed(2),'number');
        input.min=(p.minimum_rate_cents/100).toFixed(2);input.max=(p.maximum_rate_cents/100).toFixed(2);input.step='.01';input.placeholder='Use business rate';
        function sync(){input.disabled=!enabled.checked||!operations.features.reader_rates.effective;}
        enabled.addEventListener('change',sync);sync();
      });
      rates.append(rateGrid,el('p','Allowed range: '+money(p.minimum_rate_cents)+'–'+money(p.maximum_rate_cents)+' per minute.','rws-muted'));
      formStates.rates.base=copy(schedulePart(d,'rates'));
      saveControls(rates,'rates',function(){
        var values={},offered={};
        ['chat','voice','video'].forEach(function(ch){
          var input=rates.elements[ch];offered[ch]=rates.elements['offer-'+ch].checked;
          if(offered[ch]&&!input.disabled&&input.value!=='')values[ch]=Math.round(Number(input.value)*100);
        });
        return {offered:offered,rates_cents:values};
      });
      var hours = operationSection('hours', 'Your hours', 'Choose weekly hours and booking notice. All times use the timezone below.'), schedule = copy(d.schedule), scheduleMode = field(hours, 'Schedule', 'mode', '', 'select'); [['inherited', 'Use business hours'], ['independent', 'Use my own hours']].forEach(function (v) { var o = el('option', v[1]); o.value = v[0]; scheduleMode.append(o); }); scheduleMode.value = schedule.mode; var own = el('fieldset'), zoneSelect = field(own, 'Timezone', 'timezone', '', 'select'), zones = ['UTC', schedule.timezone || owner().timezone || zone()]; try { zones = zones.concat(Intl.supportedValuesOf('timeZone')); } catch (_) {} Array.from(new Set(zones)).sort().forEach(function (name) { var o = el('option', name.replace(/_/g, ' ')); o.value = name; zoneSelect.append(o); }); zoneSelect.value = schedule.timezone || owner().timezone || zone();
      days.forEach(function (day, index) { windowsEditor(own, day, schedule.weekly[index], function (windows) { schedule.weekly[index] = windows; formStates.hours.dirty = true;formStates.hours.version++; }); }); function scheduleModeChanged() { own.hidden = scheduleMode.value !== 'independent'; own.disabled = own.hidden; } scheduleMode.addEventListener('change', scheduleModeChanged); scheduleModeChanged(); hours.append(own); var timing = el('div', null, 'rws-grid'); [['Buffer between appointments (minutes)', 'buffer_minutes', 0, 240, 0], ['Minimum notice (minutes)', 'minimum_notice_minutes', 0, 10080, 0], ['Booking horizon (days)', 'booking_horizon_days', 1, 365, 365]].forEach(function (v) { var input = field(timing, v[0], v[1], schedule[v[1]] == null ? v[4] : schedule[v[1]], 'number'); input.min = v[2]; input.max = v[3]; input.step = '1'; input.required = true; }); hours.append(timing); formStates.hours.base = copy(schedulePart(d, 'hours')); saveControls(hours, 'hours', function () { if (!operations.features.reader_availability.effective) throw Error('Your business has not enabled personal booking hours.'); var next = copy(operations.document.schedule); next.mode = scheduleMode.value; if (next.mode === 'independent') { next.timezone = zoneSelect.value; next.weekly = copy(schedule.weekly); } ['buffer_minutes', 'minimum_notice_minutes', 'booking_horizon_days'].forEach(function (name) { next[name] = Number(hours.elements[name].value); }); return { schedule: next }; });
      var exceptions = operationSection('exceptions', 'Date exceptions', 'Close a date or use different hours without changing your weekly schedule.'), dates = copy(d.schedule.exceptions || []), list = el('div', null, 'rws-stack');
      function drawDates() { list.replaceChildren(); dates.forEach(function (item, index) { var row = el('div', null, 'rws-date-exception'), date = field(row, 'Exception date', 'exception-date-' + index, item.date, 'date'); date.required = true; date.addEventListener('change', function () { item.date = date.value; }); windowsEditor(row, 'This date', item.windows, function (windows) { item.windows = windows; formStates.exceptions.dirty = true;formStates.exceptions.version++; }); row.append(button('Remove date', function () { dates.splice(index, 1); formStates.exceptions.dirty = true;formStates.exceptions.version++; drawDates(); }, 'danger')); list.append(row); }); }
      exceptions.append(list, button('Add date exception', function () { if (dates.length >= 90) { text(formStates.exceptions.status, 'You can save up to 90 date exceptions.'); return; } dates.push({ date: '', windows: [] }); formStates.exceptions.dirty = true;formStates.exceptions.version++; drawDates(); })); drawDates(); formStates.exceptions.base = copy(d.schedule.exceptions || []); saveControls(exceptions, 'exceptions', function () { if (!operations.features.reader_availability.effective) throw Error('Your business has not enabled personal booking hours.'); var next = copy(operations.document.schedule); next.exceptions = copy(dates); return { schedule: next }; });
    }
    function windowsEditor(parent, label, source, save) { var windows = copy(source || []), section = el('div', null, 'rws-day'); function draw() { section.replaceChildren(); var heading = el('label', null, 'rws-day-toggle'), open = el('input'); open.type = 'checkbox'; open.checked = windows.length > 0; heading.append(open, document.createTextNode(label)); section.append(heading); open.addEventListener('change', function () { windows = open.checked ? [{ start_time: '09:00', end_time: '17:00' }] : []; save(copy(windows)); draw(); }); if (!windows.length) section.append(el('span', 'Closed', 'rws-muted')); windows.forEach(function (w, index) { var row = el('div', null, 'rws-time-row'), from = field(row, 'From', label + '-from-' + index, w.start_time, 'time'), to = field(row, 'To', label + '-to-' + index, w.end_time, 'time'); from.setAttribute('aria-label', label + ' from, interval ' + (index + 1)); to.setAttribute('aria-label', label + ' to, interval ' + (index + 1)); from.required = to.required = true; [from, to].forEach(function (input) { input.addEventListener('change', function () { w.start_time = from.value; w.end_time = to.value; save(copy(windows)); }); }); row.append(button('Remove', function () { windows.splice(index, 1); save(copy(windows)); draw(); })); section.append(row); }); if (windows.length && windows.length < 8) section.append(button('Add hours', function () { windows.push({ start_time: '09:00', end_time: '17:00' }); save(copy(windows)); draw(); })); } draw(); parent.append(section); }
    async function refreshFinance(force) { var membership = scope().membership_id; if (!membership || financeBusy || (!force && Date.now() - lastFinance < 15000)) return; financeBusy = true; var captured = currentBridge.current; try { var report = await api('/marketplace-finance/statement?expertId=' + encodeURIComponent(owner().id) + '&membershipId=' + encodeURIComponent(membership)); if (!isCurrent() || !captured()) return; finance = report; financialError = ''; lastFinance = Date.now(); if (!mode) { var available = Array.from(new Set((report.statements || []).map(function (s) { return s.mode; }))); mode = available.includes('live') && !available.includes('test') ? 'live' : 'test'; } modeSelect.value = mode; renderFinance(); } catch (error) { financialError = error.message || 'Your statement could not load.'; if (isCurrent()) renderFinance(); } finally { financeBusy = false; } }
    function figure(label, cents, currency) { var card = el('section', null, 'mp-card rws-card'); card.append(el('small', label), el('strong', money(cents, currency), 'rws-figure')); if (mode === 'test') card.append(chip('TEST', 'warning')); return card; }
    function renderFinance() {
      var effectivePolicies=(finance?.policies||[]).filter(function(p){return !p.withdrawnAt&&time(p.effectiveAt)<=Date.now();}).map(function(p){return p.id;});var signature=JSON.stringify([mode,finance,financialError,effectivePolicies]);if(signature===financeSignature){tickSession();return;}financeSignature=signature;
      earningsSummary.replaceChildren(); earningsRows.replaceChildren(); payoutRows.replaceChildren(); todayMoney.replaceChildren(); todayMoney.append(el('h2', 'Your earnings'), button('View statement', function () { choose('earnings'); })); if (!finance) { earningsRows.append(empty(financialError || 'Your statement is being prepared.')); todayMoney.append(empty(financialError || 'Your statement is being prepared.')); return; }
      var statements = (finance.statements || []).filter(function (s) { return s.mode === mode; }), statement = statements.find(function (s) { return s.currency === 'usd'; }) || statements[0];
      if (statement) { [['Earned before reversals', 'earnedCents'], ['Reversed','reversedCents'], ['Recovery balance','recoveryCents'], ['Available balance', 'availableCents'], ['On hold', 'heldCents'], ['Reserved', 'reservedCents']].forEach(function (v) { earningsSummary.append(figure(v[0], statement[v[1]], statement.currency)); }); todayMoney.append(el('strong', money(statement.earnedCents-statement.reversedCents, statement.currency), 'rws-figure')); if (mode === 'test') todayMoney.append(chip('TEST', 'warning')); todayMoney.append(el('p', 'Net earnings after reversals · ' + mode + ' money', 'rws-muted'));todayMoney.append(el('p','Reversed '+money(statement.reversedCents,statement.currency)+' · '+(statement.recoveryCents>0?'Recovery balance '+money(statement.recoveryCents,statement.currency):'Still owed '+money(Math.max(0,statement.dueCents),statement.currency)),'rws-muted')); }
      var rows = (finance.sources || []).filter(function (r) { return r.mode === mode; }).sort(function (a, b) { return Number(b.earnedAt) - Number(a.earnedAt); }); if (!rows.length) earningsRows.append(empty('No settled work in this payments mode yet.'));
      rows.forEach(function (r) { var row = el('article', null, 'mp-card rws-earning-row'), title = r.service ? String(r.service).replace(/_/g, ' ') : 'Completed work', details = el('div'); details.append(el('h3', title), el('p', dateLabel(r.earnedAt), 'rws-muted')); var amount = el('div', null, 'rws-earning-amount'); amount.append(el('strong', money(Number(r.readerCents || 0) - Number(r.reversedReaderCents || 0), r.currency))); if (mode === 'test') amount.append(chip('TEST', 'warning')); if (r.reversedReaderCents) details.append(chip('Reversed · ' + money(r.reversedReaderCents, r.currency), 'danger')); if (r.work && r.work.type === 'session') details.append(button('View session', function (event) { action(function () { return currentBridge.openSession(r.work.id); }, event.currentTarget); })); row.append(details, amount); earningsRows.append(row); });
      (finance.payouts || []).filter(function (p) { return p.mode === mode; }).forEach(function (p) { var row = el('article', null, 'mp-card rws-earning-row'); row.append(el('p', p.status === 'owner_recorded' ? 'Paid outside Ownlybiz' : p.status === 'paid' ? 'Sent through Stripe · completed' : p.statusLabel || 'Being prepared'), el('strong', money(p.amountCents, p.currency))); if (mode === 'test') row.append(chip('TEST', 'warning')); payoutRows.append(row); }); if (!payoutRows.children.length) payoutRows.append(empty('No payment activity in this mode yet.')); renderTerms(); renderLists(); tickSession();
    }
    function renderTerms() {
      var termsMode=selected==='setup'?(currentState.data&&currentState.data.setup&&currentState.data.setup.payment&&currentState.data.setup.payment.mode):mode;lastTermsMode=termsMode;terms.querySelectorAll('input[data-policy-id]').forEach(function(input){termsDrafts.set(input.dataset.policyId,input.checked);}); terms.replaceChildren(); terms.append(el('h2', 'Commission terms'));if(!['test','live'].includes(termsMode)){terms.append(empty('The business payment mode is being prepared. Commission terms cannot be accepted until it is confirmed.'));return;}var policies = (finance.policies || []).filter(function (p) { return !p.withdrawnAt && p.mode === termsMode && (!p.membershipId || p.membershipId === scope().membership_id) && time(p.effectiveAt)<=Date.now(); }).sort(function (a, b) { return Number(b.effectiveAt) - Number(a.effectiveAt) || Number(b.revision) - Number(a.revision); });
      var selectedPolicies=new Map();policies.forEach(function(p){var k=String(p.currency||'usd')+'|'+String(p.service||'*')+'|'+String(p.membershipId||'*');if(!selectedPolicies.has(k))selectedPolicies.set(k,p);});policies=Array.from(selectedPolicies.values());
      if(!policies.length){
        var future=(finance.policies||[]).filter(function(policy){return !policy.withdrawnAt && policy.mode===termsMode && (!policy.membershipId||policy.membershipId===scope().membership_id) && time(policy.effectiveAt)>Date.now();}).sort(function(a,b){return a.effectiveAt-b.effectiveAt;})[0];
        terms.append(empty(future?'Your commission terms are scheduled for '+dateLabel(future.effectiveAt)+'. Return then to review and accept.':'The business has not published commission terms for this mode yet.'));
        return;
      }
      policies.forEach(function (p) { var accepted = (finance.acceptances || []).some(function (a) { return a.policyId === p.id && a.membershipId === scope().membership_id; }), row = el('div', null, 'rws-terms-row'); row.append(el('p', (p.service ? String(p.service).replace(/_/g, ' ') : 'All services') + ' · reader share ' + ((10000 - p.marketplaceBps) / 100) + '% · applies from ' + dateLabel(p.effectiveAt))); var detail=el('details',null,'rws-commission-details');detail.open=false;detail.append(el('summary','Commission details'));var summary=el('p','You receive '+((10000-p.marketplaceBps)/100)+'%; the business commission is '+(p.marketplaceBps/100)+'%. Reader amounts are rounded down to the cent. Any fraction stays with the business. Currency: '+String(p.currency||'usd').toUpperCase()+'.');detail.append(summary,el('p','These terms cover '+(p.service?String(p.service).replace(/_/g,' '):'all services')+' for new work, from '+dateLabel(p.effectiveAt)+'.'+(Number.isSafeInteger(p.revision)?' Terms version '+p.revision+'.':'')));if(finance.feeStatus)detail.append(el('p',finance.feeStatus));row.append(detail);if (termsMode === 'test') row.append(chip('TEST', 'warning')); if (accepted) row.append(chip('Terms accepted', 'success')); else { var label = el('label', null, 'rws-check'), checkbox = el('input'); checkbox.type = 'checkbox';checkbox.dataset.policyId=p.id;checkbox.checked=termsDrafts.get(p.id)===true; label.append(checkbox, document.createTextNode('I have reviewed and accept these commission terms for new work.')); var accept = button('Accept terms', function (event) { if (!checkbox.checked) { notice('Confirm that you accept these terms before continuing.', true); return; } var operationId = 'reader-terms-' + (root.crypto.randomUUID ? root.crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2)); action(function () { return api('/marketplace-finance/command', { method: 'POST', body: { type: 'acceptPolicy', expertId: owner().id, membershipId: scope().membership_id, mode: termsMode, operationId: operationId, policyId: p.id, confirm: true } }).then(function () { notice('Terms accepted.', false);availabilityError = ''; currentBridge.refresh();return refreshFinance(true); }); }, event.currentTarget); }, 'primary'); row.append(label, accept); } terms.append(row); });
    }
    function tick() {
      if (!isCurrent()) return; renderAvailability(); tickSession(); if (incoming) { if (incoming.expiry) { var remaining = Math.max(0, Math.ceil((incoming.expiry - Date.now()) / 1000)); text(incoming.countdown, 'Respond within ' + clock(remaining)); if (!remaining) { acknowledged.add(incoming.id); incoming.dialog.close(); currentBridge.refresh(); } } else text(incoming.countdown, 'Waiting for the server response deadline'); }
      var expiry = time(scope().expires_at); if (expiry && expiry <= Date.now()) { expire(); return; } text(expiryLine, expiry && expiry - Date.now() < 300000 ? 'Your reader session expires soon. Switch business to open a fresh session when you are ready.' : '');
    }
    function expire() { var business = owner().id; dispose(); currentBridge.expire(business); }
    function update(next, nextBridge) { if (closed) return; currentState = next; currentBridge = nextBridge; text(businessName, owner().name || 'Your business');text(readerIdentity,(expert().display_name||expert().name||'Reader')+' · Reader workspace');var setupData=currentState.data&&currentState.data.setup;setupView.update(setupData,expert(),owner());if(finance&&selected==='setup'&&lastTermsMode!==(setupData&&setupData.payment&&setupData.payment.mode))renderTerms();if(setupData&&!setupAutoChecked){setupAutoChecked=true;if(setupJourney)choose('setup');}backSetup.hidden=selected==='setup'||!setupData||(!setupJourney&&setupData.complete); text(contextLine, new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long', timeZone: zone() }).format(new Date()) + ' · ' + zone().replace(/_/g, ' ')); renderLists(); renderSession(); refreshFinance(false); if (!profileDirty) { ['display_name', 'title', 'specialty', 'bio'].forEach(function (name) { var value = expert()[name] || (name === 'display_name' ? expert().name : '') || ''; if (profileForm.elements[name].value !== value) profileForm.elements[name].value = value; }); } tick(); }
    function dispose() { if (closed) return; closed = true; document.title=originalTitle; clearInterval(statusTimer); root.removeEventListener('ob-reader-presence', presence); if (incoming) { incoming.dialog.close(); incoming = null; } requestSound.reset(); host.classList.remove('rws-app'); }
    root.addEventListener('ob-reader-presence', presence); statusTimer = setInterval(tick, 1000); loadOperations(true); refreshFinance(true); update(state, bridge);
    return { key: key, host: host, canSendText:canSendText, permissionsEvent:permissionsEvent, focusChat:function(id){if (!isCurrent() || String(currentState.openSession?.id)!==String(id)) return; if (canSendText(id)) { chatInput.scrollIntoView({block:'nearest'}); chatInput.focus({preventScroll:true}); } else if (!sharing.hidden) { sharing.open=true; sharingSummary.focus(); }}, endCall:function(id){if(isCurrent() && String(currentState.openSession?.id)===String(id))sessionAction(id,'end');}, update: update, dispose: dispose, refreshOperations: function () { return loadOperations(false); }, showError: function (error) { notice(error.message || 'Connection interrupted. Your unsaved work is kept here.', true); }, expire: expire };
  }
  root.OB_READER_WORKSPACE = Object.freeze({
    render: function (host, state, bridge) { if (!active || active.key !== bridge.key || active.host !== host) { if (active) active.dispose(); active = create(host, state, bridge); } else active.update(state, bridge); return true; },
    canSendText:function(id){return !!active && active.canSendText(id);},
    permissionsEvent:function(data){if(active)active.permissionsEvent(data);},
    focusChat:function(id){if(active)active.focusChat(id);},
    endCall:function(id){if(active)active.endCall(id);},
    error: function (error) { if (active) active.showError(error); },
    expire: function () { if (active) active.expire(); },
    dispose: function () { if (active) active.dispose(); active = null; },
    photoUrl: photoUrl,
    shortName: shortName
  });
})(window);
