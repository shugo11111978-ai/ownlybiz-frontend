import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import profile from '../lib/expert-public.js';
import view from '../lib/expert-render.js';

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const workspace=readFileSync(new URL('../assets/reader-workspace.js',import.meta.url),'utf8');
const api='https://staging-api.example',frontend='https://staging-web.example';
const uploaded='/uploads/avatars/reader-example.webp';
function block(start,end){const a=html.indexOf(start),b=html.indexOf(end,a);assert.ok(a>=0&&b>a);return html.slice(a,b);}
function renderers(){
  const context={URL,location:{origin:frontend},OWNLYBIZ_API_URL:api};context.window=context;
  vm.runInNewContext(workspace,context);
  const lines=html.split('\n');
  const attr=lines.findIndex(line=>line.startsWith('  function attr(v){ return esc(v).replace'));
  assert.match(lines[attr-1],/function esc\(v\)/);
  vm.runInNewContext(lines.slice(attr-1,attr+1).join('\n')+'\n'+
    'function clean(value){return String(value || "").trim();} function miniName(reader){return reader.name;}\n'+
    block('  function miniPhoto(', '  function miniEnabled(')+block('  function profilePhotoHtml(', '  function stripTags('),context);
  return context;
}

test('hydrated directory and detail use the API host for reader uploads, preserve absolute photos and escape attributes',()=>{
  const c=renderers();
  for(const render of [c.marketplacePhotoInner,c.profilePhotoHtml]){
    assert.ok(render({name:'Reader',avatar_url:uploaded}).includes(`src="${api}${uploaded}"`));
    assert.ok(render({name:'Reader',photo_url:'https://images.example/portrait?x=1&y=2'}).includes('src="https://images.example/portrait?x=1&amp;y=2"'));
    assert.doesNotMatch(render({name:'Reader'}),/<img/);
  }
  assert.match(html, /ob-mp-card-media[^\n]*marketplacePhotoInner\(mini\)/);
  assert.match(html, /ob-mp-profile-photo[^\n]*profilePhotoHtml\(mini\)/);
});

test('server-rendered reader detail uses the resolved native photo at first paint',()=>{
  const reader={id:'reader',name:'Reader',status:'active',avatar_url:uploaded};
  const marketplace={enabled:true,experts:[reader]},raw={name:'Practice',slug:'practice',id:'practice',marketplace_public:marketplace};
  const data=profile.publicProfileProjection({expert:raw,marketplace},api);
  const pages=profile.publishedPublicPages(data.expert),page=pages.find(p=>p.page==='expert-profile');
  assert.equal(data.marketplace.experts[0].avatar_url,api+uploaded);
  assert.equal(page.content.avatar_url,api+uploaded);
  assert.ok(view.renderExpertFirstPaint({expert:data.expert},page,pages).includes(`src="${api}${uploaded}"`));
});
