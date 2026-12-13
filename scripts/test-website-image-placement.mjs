import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const docApi = require('../../backend/lib/expertWebsiteDocument.js');
const { renderExpertFirstPaint } = require('../lib/expert-render.js');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
function source(start, end) {
  const i = html.indexOf(start), j = html.indexOf(end, i + start.length);
  assert(i >= 0 && j > i, start);
  return html.slice(i, j);
}
const cards = [...html.matchAll(/<article class="ob-ww-upload-item">.*?<\/article>/g)].map(match => match[0]);
assert.equal(cards.length, 9);
const fields = new Set();
for (const card of cards) {
  const id = card.match(/data-ob-media-upload="([^"]+)"/)[1];
  assert(!fields.has(id));
  fields.add(id);
  assert(card.includes('id="'+id+'" type="file"'));
  assert(card.includes("obAiOpenFieldPrompt('"+id+"-preview',true)"));
  assert(card.includes("obAiOpenFieldPrompt('"+id+"-preview')"));
}
assert(source('  function sectionManagerHtml(', '  function ensureEditor(').includes("contentImageActions('section')"));
assert(source('  function renderEditor(){\n', '  function registerDynamicAiFields()').includes("contentImageActions('header')"));
assert(source('  function fillSectionImages(', '  function collectSectionImages(').includes('Generate with AI'));

const nodes = new Map();
function node(id) {
  if (!nodes.has(id)) nodes.set(id, {
    id, style:{}, parentElement:{style:{}}, attributes:new Map(), isConnected:true,
    classList:{add(){},remove(){}}, focus(){}, querySelector(){return node('close');},
    setAttribute(name,value){this.attributes.set(name,value);},
    removeAttribute(name){this.attributes.delete(name);},
  });
  return nodes.get(id);
}
const profile = 'we-img-profile-preview', icon = 'we-img-favicon-preview', background = 'we-img-background-preview';
const results = [], requests = [], readers = [];
let revision = 1, owner = 'one', status = '';
const document = {
  getElementById:node, activeElement:node('open-button'),
  dispatchEvent(event){ results.push(event.detail); revision++; },
};
const bridge = {
  window:{}, root:{}, URL, document,
  CustomEvent:class {constructor(type,init){this.type=type;Object.assign(this,init);}},
  FileReader:class {readAsDataURL(){readers.push(this);}},
  capture:()=>owner, current:captured=>captured===owner, state:{generation:1,writeAvailable:true},
  captureAiIdentity:()=>owner, aiIdentityCurrent:captured=>captured===owner,
  websiteDraftVersion:()=>revision, setFieldStatus:value=>{status=value;}, updateHeader(){}, notify(){},
  ensureFieldModal:()=>node('ob-ai-field-modal'), aiReadyForFields:()=>true,
  editorStatus:{credits:{image_cost:24}}, baseUrl:()=> 'https://api.example.test',
  currentFieldValue:()=>'', clean:value=>String(value).trim(), esc:value=>String(value),
  syncFieldWands(){}, request(path,options={}){
    return new Promise((resolve,reject)=>requests.push({path,options,resolve,reject}));
  },
};
const context=vm.createContext(bridge);
vm.runInContext(source('  var FIELD_WANDS = {','  window.obRegisterWebsiteAiField')+
  '\nvar fieldModal=null;\n'+source('  function fieldIsCurrent(session){','  function ensureWebsiteAi()')+
  source('  function readWebsiteImage(','  function previewMediaInput('),context);
const picker=bridge.window;
const settle=()=>new Promise(resolve=>setImmediate(resolve));
function runImage(target) {
  picker.obAiOpenFieldPrompt(target);
  node('ob-ai-field-prompt').value='A calm landscape';
  picker.obAiRunFieldPrompt();
  return requests.at(-1);
}
function applyCount(){ return results.filter(event=>event?.data?.type==='image').length; }

for(const id of fields){ picker.obAiOpenFieldPrompt(id+'-preview');assert.equal(requests.length,0);picker.obAiCloseFieldPrompt(); }
picker.obAiOpenFieldPrompt(profile,true);
assert.equal(node('ob-ai-field-run').style.display,'none');
assert(requests.at(-1).path.endsWith('saved-images?scope=website'));
picker.obAiRunFieldPrompt();
assert.equal(requests.length,1,'browsing cannot trigger generation');
const staleList=requests.at(-1);
picker.obAiOpenFieldPrompt(icon,true);
const iconList=requests.at(-1);
staleList.resolve({assets:[{url:'/old.png'}]});await settle();
assert(!node('ob-ai-saved-images').innerHTML?.includes('old.png'));
iconList.resolve({assets:[{url:'/saved.png'}]});await settle();
picker.obAiSelectSavedImage(0);picker.obAiUseFieldSuggestion();
assert.equal(results.at(-1).targetId,icon);
assert.equal(results.at(-1).data.url,'https://api.example.test/saved.png');

const pending=runImage(profile);
assert.equal(pending.options.method,'POST');assert.equal(pending.options.body.field,'profile_image');
const calls=requests.length;picker.obAiRunFieldPrompt();assert.equal(requests.length,calls);
picker.obAiCloseFieldPrompt();picker.obAiOpenFieldPrompt(icon);
pending.resolve({type:'image',url:'https://x.test/old.png'});await settle();
picker.obAiUseFieldSuggestion();assert.equal(applyCount(),1);
const bgRequest=runImage(background);
bgRequest.resolve({type:'image',url:'https://x.test/bg.png'});await settle();
picker.obAiUseFieldSuggestion();assert.equal(results.at(-1).targetId,background);
const wrongOwner=runImage(icon);owner='two';
wrongOwner.resolve({type:'image',url:'https://x.test/private.png'});await settle();picker.obAiUseFieldSuggestion();
assert.equal(applyCount(),2,'changing accounts invalidates pending previews');
const changed=runImage(icon);changed.resolve({type:'image',url:'https://x.test/stale.png'});await settle();
revision++;picker.obAiUseFieldSuggestion();assert.match(status,/draft changed/i);assert.equal(applyCount(),2);

const uploads=[];
function read(target,filename){
  bridge.root.obReadWebsiteImage({value:filename,files:[{size:100}]},target,1024,
    value=>uploads.push({target:target.id,value}));
  return readers.at(-1);
}
function finish(reader,value){reader.result='data:image/png;base64,'+value;reader.onload();reader.onloadend();}
const first=read(node(profile),'one.png'),last=read(node(profile),'two.png'),other=read(node(icon),'icon.png');
finish(other,'ICON');finish(last,'NEW');finish(first,'OLD');
assert.deepEqual(uploads.map(x=>[x.target,x.value.split(',')[1]]),[[icon,'ICON'],[profile,'NEW']]);
const gone=read(node(profile),'other.png');node(profile).isConnected=false;finish(gone,'NO');node(profile).isConnected=true;
const prior=read(node(icon),'other.png');owner='three';finish(prior,'NO');
assert.equal(uploads.length,2,'a detached placement or old login cannot write to the new editor');

const authority={user:{name:'Staging Fixture'},profile:{website_content:JSON.stringify({favicon_image:'https://x.test/icon.png'})}};
const before=docApi.projectDocument(authority);
const media={profile_image_url:'https://x.test/portrait.png',homepage_background_image_url:'https://x.test/bg.png'};
const patch=docApi.normalizeDocumentPatch(before,{media});
const stored=docApi.toPersistencePatch(authority,patch);
const reloaded=docApi.projectDocument(stored);
for(const [key,url] of Object.entries(media)) assert.equal(reloaded.media[key],url);
assert.equal(reloaded.media.favicon_image_url,before.media.favicon_image_url);
const page={page:'home',path:'/'};
const fixture={expert:{...stored.profile,name:'Staging Fixture'},slug:'fixture'};
assert.match(renderExpertFirstPaint(fixture,page,[page]),/<img class="ob-ssr-background" src="https:\/\/x.test\/bg.png"/);
const removed=docApi.normalizeDocumentPatch(reloaded,{media:{homepage_background_image_url:''}});
const restored=docApi.toPersistencePatch(stored,removed);
assert(!renderExpertFirstPaint({...fixture,expert:restored.profile},page,[page]).includes('<img class="ob-ssr-background"'));
assert.equal(docApi.projectDocument(restored).media.profile_image_url,media.profile_image_url);
console.log('Website image placement, upload ownership, library/AI dispatch, late responses, save/reload and homepage background checks passed.');
