import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import test from 'node:test';

const require=createRequire(import.meta.url);
const site=require('../lib/expert-public.js');
const render=require('../lib/expert-render.js');
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');

function renderReader(schedule, inherited, book=true) {
  const reader={id:'fixture-reader',display_name:'River',status:'active',suite_enabled:true,
    book_later_enabled:book,reader_schedule:schedule};
  const expert=site.publicExpertProjection({id:'fixture-owner',name:'Fixture',slug:'fixture',website_published:1,
    marketplace_public:{enabled:true,settings:{website_enabled:true,website_published:true},experts:[reader]}});
  const profile=site.publicProfileProjection({expert,availability:inherited});
  const pages=site.publishedPublicPages(expert);
  const page=pages.find(item=>item.page==='expert-profile');
  assert.ok(page);
  return {html:render.renderExpertFirstPaint({expert,profile},page,pages), reader:page.content};
}

const slot={day_of_week:2,start_time:'12:15',end_time:'13:15',is_active:1};
test('public reader first paint projects independent windows and zone',()=>{
  const result=renderReader({mode:'independent',timezone:'Europe/Paris',weekly:{1:[{start_time:'09:15',end_time:'10:15',private_note:'discard me'}]}},[slot]);
  assert.match(result.html,/Monday 09:15–10:15/);
  assert.match(result.html,/Europe\/Paris/);
  assert.doesNotMatch(result.html,/12:15|discard me/);
  assert.deepEqual(result.reader.reader_schedule.weekly[1],[{start_time:'09:15',end_time:'10:15'}]);
});
test('inherited reader shows business hours; independent empty schedule remains empty',()=>{
  assert.match(renderReader({mode:'inherited'},[slot]).html,/Tuesday 12:15–13:15/);
  assert.doesNotMatch(renderReader({mode:'independent',weekly:{}},[slot]).html,/12:15/);
});
test('reader with booking disabled has no booking-hours section',()=>{
  assert.doesNotMatch(renderReader({mode:'inherited'},[slot],false).html,/Booking hours/);
});
test('classic inline application scripts compile independently',()=>{
  let count=0;
  for(const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)){
    if(!match[2].trim() || /\bsrc\s*=/.test(match[1]) || /\btype\s*=\s*["'](?:module|application\/[^"']+)/i.test(match[1]))continue;
    new vm.Script(match[2],{filename:'inline-'+(++count)+'.js'});
  }
  assert(count>100);
});
for(const name of ['reader-workspace','reader-workspaces','marketplace-finance','marketplace-owner','marketplace-preparation','session-packages-client','reader-onboarding','reader-booking-actions','session-receipt-presentation','one-to-one-video','marketplace-admin','platform-tracking']){
  test(name+' candidate script compiles independently',()=>{
    const source=readFileSync(new URL('../assets/'+name+'.js',import.meta.url),'utf8');
    new vm.Script(source,{filename:name+'.js'});
  });
}
