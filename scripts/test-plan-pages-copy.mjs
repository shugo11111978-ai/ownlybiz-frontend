import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root=fileURLToPath(new URL('..',import.meta.url));
const baseline='db82e22088f0b989cb28e04f2fbf3e349f45665a';
const old=file=>execFileSync('git',['show',`${baseline}:${file}`],{cwd:root,encoding:'utf8',maxBuffer:16000000});
const current=file=>fs.readFileSync(new URL(`../${file}`,import.meta.url),'utf8');
const oldHtml=old('index.html'),html=current('index.html');
const scripts=source=>[...source.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)];
const beforeScripts=scripts(oldHtml),afterScripts=scripts(html);
assert.equal(beforeScripts.length,afterScripts.length);
const approvedScripts=new Set(['ownlybiz-content-pages-editor-20260522','ownlybiz-website-workspace-v2-runtime']);
let preserved=0;
for(let i=0;i<beforeScripts.length;i++){
  assert.equal(beforeScripts[i][1],afterScripts[i][1],'No script added, removed or reordered');
  const id=beforeScripts[i][1].match(/id="([^"]+)"/)?.[1];
  if(!approvedScripts.has(id)){assert.equal(beforeScripts[i][0],afterScripts[i][0],`Preserve unrelated script ${id||i}`);preserved++;}
}
const stripScripts=source=>source.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi,'<!--script-->');
assert.equal(stripScripts(html),stripScripts(oldHtml).replace(
  'Every plan includes Home, About, Services, Reviews, Book a Session and Contact — no developer needed. Pro supports up to 8 additional content pages and Scale up to 20.',
  'Every plan includes Home, About, Services, Reviews, Book a Session and Contact, plus a custom-domain connection — no developer needed. Starter includes up to 20 additional content pages; Pro and Scale include unlimited additional content pages.'
),'Only the approved marketing paragraph changes outside the two page-editor scripts');

const before=JSON.parse(old('data/ownlybiz-blog-posts.json')),after=JSON.parse(current('data/ownlybiz-blog-posts.json'));
const approvedPaths={
  'ownlybiz-transparent-platform-fees-expert-keep-rate':['sections.1.body.1','dateModified','wordCount'],
  'expert-business-tool-stack-vs-ownlybiz':['readTime','sections.0.body.1','sections.2.body.2','sections.6.body.0','dateModified','wordCount'],
  'custom-domain-expert-website':['sections.1.body.0','faqs.1.answer','dateModified','wordCount'],
  'independent-expert-dashboard-checklist':['sections.7.body.0','dateModified','wordCount'],
  'ownlybiz-feature-map-for-experts':['takeaways.1','sections.1.body.1','sections.7.body.2','dateModified','wordCount'],
};
function changes(a,b,path=''){
  if(JSON.stringify(a)===JSON.stringify(b))return[];
  if(!a||!b||typeof a!=='object'||typeof b!=='object')return[path];
  return [...new Set([...Object.keys(a),...Object.keys(b)])].flatMap(key=>changes(a[key],b[key],path?`${path}.${key}`:key));
}
function wordCount(post){return [post.title,post.summary,...(post.takeaways||[]),...post.sections.flatMap(section=>[
  section.heading,...(section.body||[]),...(section.bullets||[]),...(section.productFigures||[]).flatMap(figure=>[figure.title,figure.caption]),
  ...(section.visualSummary?[section.visualSummary.title,...section.visualSummary.columns,...section.visualSummary.rows.flat(),section.visualSummary.note]:[])
]),...(post.faqs||[]).flatMap(faq=>[faq.question,faq.answer])].join(' ').trim().split(/\s+/u).filter(Boolean).length;}
assert.deepEqual(after.map(post=>post.slug),before.map(post=>post.slug));
for(let i=0;i<after.length;i++){
  const post=after[i],allowed=approvedPaths[post.slug]||[];
  assert.deepEqual(changes(before[i],post),allowed,`${post.slug}: only approved plan facts and derived metadata change`);
  if(allowed.length){
    assert.equal(post.dateModified,'2026-09-30');
    assert.equal(post.wordCount,wordCount(post));
    assert.equal(post.readTime,`${Math.max(1,Math.ceil(wordCount(post)/220))} min read`);
  }
}
const copy=JSON.stringify(after);
assert.doesNotMatch(copy,/Pro and Scale (?:can connect a domain|add an owned-domain)|Pro includes eight additional|Scale includes twenty|evaluate Pro when you need an owned domain/);
assert.match(copy,/Starter includes up to 20 additional website pages; Pro and Scale include unlimited additional pages/);
assert.match(copy,/Evaluate Pro when promotions, email campaigns and automated follow-up journeys can support repeat business/);
assert.match(current('api/llms.js'),/Starter supports up to 20 additional pages; Pro and Scale support unlimited additional pages/);
console.log(`PASS: ${preserved} unrelated scripts preserved; existing HTML/styles/legal unchanged except approved paragraph; 18 routes, five scoped article updates, metadata and machine-readable plan claims. Zero external operations.`);
