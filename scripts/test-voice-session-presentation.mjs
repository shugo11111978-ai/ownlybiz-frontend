import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source = readFileSync(new URL('../assets/voice-session-presentation.js', import.meta.url), 'utf8');
function element() {
  const attrs = {};
  return {textContent: '', hidden: false, style: {setProperty() {}}, setAttribute(k,v) { attrs[k] = String(v); }, getAttribute(k) { return attrs[k]; }, removeAttribute(k) { delete attrs[k]; }};
}
function harness() {
  let generation = 1;
  const surfaces = Array.from({length:3}, () => {
    const children = Object.fromEntries(['name','initials','photo'].map(key => ['[data-voice-'+key+']', element()]));
    return {children, querySelector(selector) { return children[selector] || null; }};
  });
  const doc = {readyState:'loading', addEventListener() {}, querySelectorAll(selector) { return selector === '[data-voice-role="client"]' ? surfaces : []; }};
  const root = {document:doc, addEventListener() {}, OB_CLIENT_CONTEXT:{principal:()=> 'client-a', identityGeneration:()=>generation, credentialGeneration:()=>1},
    obPublicExpertImageUrl:url => /^https:\/\/|^\/(?!\/)/.test(url) ? url : ''};
  root.window = root; vm.runInNewContext(source, root);
  return {root, api:root.OB_VOICE_PRESENTATION, surfaces, changeIdentity() { generation++; }};
}
const controls = {active:true,ready:true,sid:'session-a',role:'client',channel:'voice',microphoneEnabled:true};
function connected(overrides = {}) { return {controls,owned:true,health:{voice_connected:true,transport_connected:true},now:1000,activity:{sid:'session-a',role:'client',channel:'voice',supported:true,fresh:true,level:0,sampledAt:1000},...overrides}; }
test('measured silence is connected and never implies mute; actual sound, stale and unsupported remain distinct', () => {
  const {api} = harness();
  assert.equal(api.describe(connected()).label,'Connected');
  assert.equal(api.describe(connected()).activityLabel,'Quiet');
  assert.equal(api.describe(connected()).muted,false);
  assert.equal(api.describe(connected({activity:{...connected().activity,level:.25}})).level,.25);
  for (const activity of [{...connected().activity,supported:false}, {...connected().activity,fresh:false}, {...connected().activity,sid:'old'}, {...connected().activity,role:'expert'}, {...connected().activity,level:NaN}, {...connected().activity,sampledAt:-10000}]) {
    const state=api.describe(connected({activity})); assert.equal(state.measured,false); assert.equal(state.level,0); assert.equal(state.label,'Connected');
  }
  assert.equal(api.describe(connected({activity:{...connected().activity,level:10}})).level,1);
});
test('Marketplace voice keeps the measured indicator and uses the connection warning for its state', () => {
  const {api} = harness(), activity={...connected().activity,level:.25};
  assert.equal(api.describe(connected({activity})).activityLabel,'Incoming audio');
  const state=api.describe(connected({activity,marketplace:true}));
  assert.equal(state.activityLabel,'');assert.equal(state.measured,true);assert.equal(state.level,.25);
  for(const [warning,phase] of [['recovering','recovering'],['checking','checking'],['retry','retry']]){
    assert.equal(api.describe(connected({activity,marketplace:true,warning})).phase,phase);
  }
});
test('terminal and recovery take precedence over connected transport; playback requires a user action', () => {
  const {api} = harness();
  assert.equal(api.describe(connected({terminal:true,warning:'recovering'})).phase,'ended');
  assert.equal(api.describe(connected({warning:'recovering'})).phase,'recovering');
  assert.equal(api.describe(connected({recovery:{recovery:'failed'}})).phase,'retry');
  assert.equal(api.describe(connected({health:{transport_connected:false}})).phase,'connecting');
  assert.equal(api.describe(connected({health:{transport_connected:true,transport_recovered:true,inbound_observed:false}})).phase,'waiting');
  const blocked=api.describe(connected({health:{playback_blocked:true},activity:{...connected().activity,level:.6}}));
  assert.equal(blocked.label,'Tap to hear audio'); assert.equal(blocked.level,0); assert.equal(blocked.measured,false);
  const muted=api.describe(connected({controls:{...controls,microphoneEnabled:false}}));
  assert.equal(muted.label,'Connected'); assert.equal(muted.micLabel,'Your microphone is muted');
});
test('accepted expert identity binds all three surfaces with safe URLs and stale image callbacks cannot alter replacement', () => {
  const h=harness(), first={name:'Maya Chen',website_content:{profile_image:'/portrait-one.webp'}};
  h.root._currentExpert=first; assert.equal(h.api.bindClient(first),true);
  const image=h.surfaces[0].children['[data-voice-photo]'], oldLoad=image.onload, oldError=image.onerror;
  const second={name:'Noah Reed',avatar_url:'https://example.test/two.webp'};
  h.root._currentExpert=second; h.api.bindClient(second);
  oldLoad(); oldError(); assert.equal(image.hidden,true); assert.equal(image.getAttribute('src'),'https://example.test/two.webp');
  for (const surface of h.surfaces) {
    assert.equal(surface.children['[data-voice-name]'].textContent,'Noah Reed');
    assert.equal(surface.children['[data-voice-initials]'].textContent,'NR');
    surface.children['[data-voice-photo]'].onload(); assert.equal(surface.children['[data-voice-photo]'].hidden,false);
  }
  image.onerror(); assert.equal(image.hidden,true); assert.equal(h.surfaces[0].children['[data-voice-initials]'].hidden,false);
  const stale=image.onload; h.changeIdentity(); stale(); assert.equal(image.hidden,true);
  h.api.resetClient(); assert.equal(image.getAttribute('src'),undefined); assert.equal(h.surfaces[0].children['[data-voice-name]'].textContent,'Expert');
});
test('selected mini expert never inherits owner portrait; unsafe image and literal HTML remain harmless', () => {
  const h=harness(), expert={name:'Owner',avatar_url:'/owner.webp',selected_marketplace_expert_id:'mini-a'}, mini={id:'mini-a',display_name:'<img onerror=alert(1)>'};
  h.root._currentExpert=expert; h.root._selectedMarketplaceExpert=mini;
  assert.equal(h.api.bindClient(expert,mini),true);
  for(const surface of h.surfaces) { assert.equal(surface.children['[data-voice-photo]'].getAttribute('src'),undefined); assert.equal(surface.children['[data-voice-name]'].textContent,mini.display_name); }
  assert.equal(h.api.bindClient(expert,{id:'mini-other'}),false);
  const unsafe={name:'Alex',avatar_url:'javascript:alert(1)'};h.root._currentExpert=unsafe;h.api.bindClient(unsafe);
  assert.equal(h.surfaces[0].children['[data-voice-photo]'].getAttribute('src'),undefined);
});
test('saved website_content object and JSON string use the same identity contract as the public website', () => {
  const {api}=harness();
  for(const website_content of [{name:'Saved name',profile_image:'/saved.webp'},JSON.stringify({name:'Saved name',profile_image:'/saved.webp'})]) {
    const value=api.profile({website_content,avatar_url:'/older-avatar.webp'});
    assert.equal(value.name,'Saved name');assert.equal(value.image,'/saved.webp');
  }
  assert.equal(api.profile({name:'Name',website_content:'null'}).name,'Name');
});
test('source has no capture, recording, billing or stat polling authority', () => {
  assert.doesNotMatch(source,/getInboundMediaProgress|getStats\(|getUserMedia|AudioContext|MediaRecorder|fetch\(/);
  const css=readFileSync(new URL('../assets/voice-session-presentation.css',import.meta.url),'utf8');
  assert.doesNotMatch(css,/@keyframes|infinite/); assert.match(css,/prefers-reduced-motion/); assert.match(css,/safe-area-inset-bottom/);
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  assert.equal((html.match(/data-voice-role="client"/g)||[]).length,3);
  assert.equal((html.match(/data-voice-role="expert"/g)||[]).length,1);
  assert.equal((html.match(/class="ob-voice-button" data-voice-mute/g)||[]).length,4);
  assert.doesNotMatch(html,/obVoiceMeter|obVoicePulse|obVoiceBreath|voiceRing|enhanceVoiceViz|tuneVoiceMeters/);
  for(const id of ['voice-timer-a3','voice-timer-a4','voice-timer-B','a4-voice-cost','ob-client-voice-live-cost','expert-rtc-remote-video','expert-rtc-local-video']) assert.equal((html.match(new RegExp('id="'+id+'"','g'))||[]).length,1,id+' preserved once');
});
