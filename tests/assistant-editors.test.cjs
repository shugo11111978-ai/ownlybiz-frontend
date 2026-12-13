const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(path.join(__dirname,'../assets/assistant-editors.js'),'utf8');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
function setup(overrides={}){
  const nodes=new Map();
  class Node{constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.hidden=false;this.listeners={};this.style={};}append(...nodes){this.children.push(...nodes);}prepend(n){this.children.unshift(n);}after(n){nodes.set(n.id,n);}replaceChildren(...n){this.children=n;}addEventListener(k,fn){this.listeners[k]=fn;}scrollIntoView(){} }
  nodes.set('ob-assistant-practice-card',new Node('div'));
  const calls=[],confirms=[],logs=[],notices=[];
  const status={eligible:true,configured:true,website_configured:true,website_copy_configured:true,media_configured:true,email_configured:true,email_media_configured:true,topup_eligible:false,credits:{available:52,preview_cost:7,image_cost:25}};
  const root={obAssistantShowSetupTurn:(...args)=>logs.push(args),obAiWebsiteRequest:async p=>{calls.push(p);return status;},obAiSetWebsiteStatus:()=>{},confirm:t=>{confirms.push(t);return true;},_showToast:t=>notices.push(t),...overrides};
  vm.runInNewContext(source,{window:root,document:{getElementById:id=>nodes.get(id),createElement:tag=>new Node(tag)},AbortController});
  return {root,api:root.OBAssistantEditors,nodes,calls,confirms,logs,notices,status};
}
const tick=()=>new Promise(r=>setImmediate(r));
(async()=>{
 let f=setup(),api=f.api;
 for(const [text,kind] of [['Create a page about meditation','page'],['Write a newsletter about my classes','email'],['Make a homepage image of a forest','image'],['How much does an AI image cost?',''],['Configure my email provider',''],['I need help with my support inquiry email','']])assert.equal(api.detect(text),kind,text);
 for(const text of ['How do I change my video session colors?', 'Can I change how my voice calls look?', 'Make my chat bubbles teal', 'Open session appearance', 'Make my chat text larger', 'Customize my video name label', 'Change my voice portrait shape', 'How do I change my voice session preset?'])assert.equal(api.detect(text),'session-appearance',text);
 for(const text of ['Set my video rate to $5', 'What did my last chat cost?', 'What do my upcoming sessions look like?', 'Change the price of my voice calls'])assert.equal(api.detect(text),'',text);
 assert.equal(api.quote('page',f.status,true).cost,32);assert.equal(api.quote('email-image',f.status,false).cost,25);
 assert.equal(api.quote('page',{credits:{available:0}},false),null);
 assert.equal(api.quote('page',{credits:{available:null,preview_cost:4}},false),null);
 assert.equal((await api.nativeConsent('page',true,()=>true)).cost,32);assert.equal(f.calls.length,1);assert.match(f.confirms[0],/32 AI credits/);assert.match(f.confirms[0],/52 credits/);
 f=setup({confirm:()=>false});assert.equal(await f.api.nativeConsent('image',false),false);
 f=setup();f.status.credits.available=1;assert.equal(await f.api.nativeConsent('image',false),false);assert.equal(f.confirms.length,0);assert.match(f.notices[0],/No purchasable/);
 f=setup();f.status.email_configured=false;assert.equal(await f.api.nativeConsent('email',false),false);assert.equal(f.confirms.length,0);
 f=setup();assert.equal(await f.api.nativeConsent('page',false,()=>false),false);assert.equal(f.confirms.length,0);
 let release;f=setup({obAiWebsiteRequest:()=>new Promise(r=>release=r)});const pending=f.api.nativeConsent('page',false);assert.equal(await f.api.nativeConsent('page',false),false);release(f.status);assert.equal((await pending).cost,7);
 f=setup();let handed=null;const requested=[];f.root.OBEmailCenterV1={openAssistantDraft:x=>{handed=x;return true;}};
 const host={current:()=>true,busy:()=>{},navigate:()=>true,request:async p=>{requested.push(p);return p.includes('overview')?{overview:{entitlement:{eligible:true}}}:f.status;}};
 assert.equal(f.api.handle('Write a newsletter about winter meditation',host),true);await tick();
 assert.equal(handed,null);assert.equal(f.api.active(),true);assert.equal(requested.length,2);assert(requested.every(p=>!p.includes('generate')));
 f.api.handle('ai',host);await tick();assert.equal(handed.mode,'ai');assert.match(handed.brief,/winter meditation/);assert.equal(f.api.active(),false);
 f=setup();const denied={...host,request:async p=>p.includes('overview')?{overview:{entitlement:{eligible:false,reason:'Plan access disabled'}}}:f.status};handed=null;f.root.OBEmailCenterV1={openAssistantDraft:x=>{handed=x;}};
 f.api.handle('Create an email about classes',denied);await tick();f.api.handle('manual',denied);await tick();assert.equal(handed,null);
 // Existing-page edits select a real page and field, then reuse the native edit hook.
 f=setup();let existingHandoff=null;f.root.OBWebsiteWorkspace={open:()=>true,load:async()=>({document:{}})};f.root.obAssistantOpenExistingPage=x=>{existingHandoff=x;return true;};
 const editHost={...host,request:async p=>p==='/api/website/me'?{website:{document:{custom_pages:[{id:'page-meditation',title:'Meditation',sections:[{id:'intro',title:'Getting started'}]}]}}}:f.status};
 f.api.handle('Rewrite my meditation page for beginners',editHost);await tick();
 const clickLabel=label=>{const button=f.nodes.get('ob-assistant-editor-card').children.find(n=>n.tagName==='BUTTON'&&n.textContent===label);assert(button,'Button '+label);button.listeners.click();};
 clickLabel('Meditation');clickLabel('Getting started — body');clickLabel('Prepare AI draft');await tick();
 assert.equal(existingHandoff.pageId,'page-meditation');assert.equal(existingHandoff.sectionId,'intro');assert.equal(existingHandoff.fieldId,'ob-cp-body-input');assert.match(existingHandoff.brief,/beginners/);
 // Placement corrections reuse the brief and move to the chosen native destination.
 f=setup();let imageHandoff=null;f.root.OBWebsiteWorkspace={open:()=>true,load:async()=>({})};f.root.obAssistantOpenWebsiteImage=x=>{imageHandoff=x;return true;};
 f.api.handle('Make a forest image for my website',{...host,request:async p=>p==='/api/website/me'?{website:{document:{custom_pages:[]}}}:f.status});await tick();f.api.handle('homepage background',host);f.api.handle('Actually use the contact placement instead',host);f.api.handle('AI',host);await tick();assert.equal(imageHandoff.targetId,'we-img-contact-preview');assert.match(imageHandoff.brief,/forest/);
 // An account switch during the quote, or inside confirmation, cannot approve spend.
 let owner='expert-a';f=setup({OB_CLIENT_CONTEXT:{capture:()=>({owner}),isCurrent:x=>x.owner===owner},obAiWebsiteRequest:()=>new Promise(r=>release=r)});
 const switched=f.api.nativeConsent('page',false);owner='expert-b';release(f.status);assert.equal(await switched,false);assert.equal(f.confirms.length,0);
 owner='expert-a';f=setup({OB_CLIENT_CONTEXT:{capture:()=>({owner}),isCurrent:x=>x.owner===owner},confirm:()=>{owner='expert-b';return true;}});assert.equal(await f.api.nativeConsent('page',false),false);
 // The actual native top-up handler creates checkout for the selected pack and opens its URL.
 const checkoutHook=html.match(/window\.obAiBuyCredits = function\(packId\)\{([\s\S]*?)\n  \};/)[1];
 let checkoutRequest=null,checkoutUrl=null;const topup={open:()=>({opener:null,location:{replace:u=>checkoutUrl=u},close:()=>{}})};
 vm.runInNewContext('window.buy=function(packId){'+checkoutHook+'}',{window:topup,editorStatus:{topup_eligible:true},status:()=>{},location:{href:'https://staging.example/dashboard'},URL,request:async(p,o)=>{checkoutRequest={p,o};return {url:'https://checkout.stripe.com/test-fixture'};}});
 topup.buy('pack-fixture');await tick();assert.equal(checkoutRequest.p,'/api/ai/website-editor/credits/checkout');assert.equal(checkoutRequest.o.body.pack_id,'pack-fixture');assert.equal(checkoutUrl,'https://checkout.stripe.com/test-fixture');
 // Native Email Center drops old-owner data before any consumer or credit UI sees it.
 const parity=html.split('<script id="ownlybiz-expert-email-center-parity-js">')[1].split('</script>')[0];
 const emailApi=parity.match(/function api\(path, opts\)\{([\s\S]*?)\n  \}/)[0];
 let emailOwner='owner-a',resolveEmail,creditUpdates=0;
 const apiContext={BASE:'https://fixture.invalid',emailGeneration:0,tok:()=>emailOwner,window:{obCreationAiFetch:()=>new Promise(r=>resolveEmail=r),obAiSetWebsiteStatus:()=>creditUpdates++},emailStale:()=>Object.assign(Error('Changed'),{stale:true})};
 apiContext.emailCurrent=(generation,owner)=>generation===apiContext.emailGeneration&&owner===emailOwner;
 const actualEmailApi=vm.runInNewContext(emailApi+';api',apiContext),oldRequest=actualEmailApi('/ai/generate',{method:'POST',body:{prompt:'Owner A brief'}});
 apiContext.emailGeneration++;emailOwner='owner-b';resolveEmail({ok:true,json:async()=>({draft:{subject:'Owner A draft'},credit_status:{credits:{available:10}}})});
 await assert.rejects(oldRequest,e=>e.stale===true);assert.equal(creditUpdates,0);
 const scrub=parity.match(/function scrubEmailCenter\(\)\{([\s\S]*?)\n  \}/)[0];let cleared=0;
 const scrubContext={emailGeneration:0,emailInitialState:{draft:null,aiPrompt:'',tab:'campaigns'},state:{draft:{subject:'Old owner'},aiPrompt:'Private brief',assistantBrief:'Private brief'},clearImportPoll:()=>{},$:()=>({replaceChildren:()=>cleared++})};
 vm.runInNewContext(scrub+';scrubEmailCenter()',scrubContext);assert.equal(scrubContext.state.draft,null);assert.equal(scrubContext.state.aiPrompt,'');assert.equal(scrubContext.state.assistantBrief,undefined);assert.equal(cleared,1);
 // Exercise native handoffs themselves with exact special-character briefs.
 const pageHook=html.match(/window\.obAssistantOpenContentPage = function\(options\)\{([\s\S]*?)\n  \};/)[1];
 const prompt={value:''},checkbox={checked:true},modal={classList:{contains:()=>true}},card={prepend:()=>{}};
 let created=0;const native={obAiOpenContentPagePrompt:()=>{},obAddContentPage:()=>created++};
 vm.runInNewContext('window.openHook=function(options){'+pageHook+'}',{window:native,requirePageCapacity:()=>{},document:{getElementById:id=>({'ob-ai-page-prompt':prompt,'ob-ai-page-image':checkbox,'ob-ai-page-modal':modal,'ob-content-pages-card':card}[id]),createElement:()=>({scrollIntoView:()=>{}})}});
 native.openHook({mode:'ai',brief:'Forest <calm> & "winter"'});assert.equal(prompt.value,'Forest <calm> & "winter"');assert.equal(checkbox.checked,false);assert.equal(created,0);native.openHook({mode:'manual',brief:'My exact brief'});assert.equal(created,1);
 // Parse every executable inline script after editing, including the actual async native handlers.
 let parsed=0;for(const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){if(/type\s*=\s*["'](?:application\/ld\+json|application\/json|importmap)/i.test(m[1])||!m[2].trim())continue;new vm.Script(m[2]);parsed++;}
 assert(parsed>100);console.log('Assistant editor functional checks passed; '+parsed+' inline scripts parsed.');
})().catch(e=>{console.error(e);process.exitCode=1;});
