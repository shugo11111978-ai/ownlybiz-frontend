import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {buildFeaturesShell} from '../lib/build-features-shell.mjs';
import {elementRange} from '../lib/build-expert-shell.mjs';
const source=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const build=buildFeaturesShell(source);
const element=(html,id)=>{const range=elementRange(html,id);return html.slice(range.start,range.end);};
for (const html of [source,build.html]) {
 const nav=element(html,'mkt-nav'),menu=element(nav,'mkt-menu');
 assert(menu.includes('id="mkt-links"'));assert(menu.includes('id="mkt-nav-actions"'),'both groups share one mobile flow container');
 assert(menu.indexOf('id="mkt-links"')<menu.indexOf('id="mkt-nav-actions"'));
 assert(nav.indexOf('id="mkt-hamburger"')<nav.indexOf('id="mkt-menu"'),'keyboard order is brand, menu button, then items');
 assert.match(element(nav,'mkt-hamburger'),/aria-controls="mkt-menu"/);assert.match(element(nav,'mkt-hamburger'),/aria-expanded="false"/);
 assert.equal((nav.match(/id="mkt-menu"/g)||[]).length,1);
}
const menuRules=source.slice(source.indexOf('  /* One mobile menu owns'),source.indexOf('  /* Hero */',source.indexOf('  /* One mobile menu owns')));
assert.match(menuRules,/\.mkt-nav\{display:grid;/);assert.match(menuRules,/\.mkt-menu\{display:none;grid-column:1 \/ -1;/);
assert.match(menuRules,/\.mkt-links\{display:flex;position:static;/);assert.match(menuRules,/#mkt-nav-actions\{display:flex;position:static;/);
assert(!/position:absolute|z-index:|\.mkt-links\.mobile-open|\.nav-actions\.mobile-open/.test(menuRules),'no competing overlay panels');
assert.match(menuRules,/max-height:70dvh;overflow-y:auto;/,'short viewports keep all menu actions reachable');
assert.match(source,/\.mkt-menu\{display:contents;\}/,'desktop keeps the authored distribution');

function fixture() {
 const handlers={document:{},window:{}},classes=new Set(),buttonClasses=new Set(),attrs={'aria-expanded':'false'};let focus=0;
 const classList=set=>({toggle(name,on){if(on===undefined)on=!set.has(name);on?set.add(name):set.delete(name);return on;},contains:name=>set.has(name)});
 const menu={classList:classList(classes)};
 const button={classList:classList(buttonClasses),getAttribute:key=>attrs[key],setAttribute(key,value){attrs[key]=value;},addEventListener(type,fn){handlers.button=fn;},focus(){focus++;},getClientRects:()=>[{}]};
 const context={window:{addEventListener(type,fn){handlers.window[type]=fn;}},document:{readyState:'complete',documentElement:{getAttribute:()=> '1'},getElementById:id=>id==='mkt-menu'?menu:id==='mkt-hamburger'?button:null,addEventListener(type,fn){handlers.document[type]=fn;}}};
 return {context,handlers,classes,attrs,get focus(){return focus;}};
}
const publicMenu=fixture();vm.runInNewContext(build.files.get(build.manifest.menuUrl.slice(1)),publicMenu.context);
publicMenu.handlers.button();assert(publicMenu.classes.has('mobile-open'));assert.equal(publicMenu.attrs['aria-expanded'],'true');
publicMenu.handlers.document.keydown({key:'Escape'});assert(!publicMenu.classes.has('mobile-open'));assert.equal(publicMenu.attrs['aria-expanded'],'false');assert.equal(publicMenu.focus,1);
publicMenu.handlers.button();publicMenu.handlers.document['ob:public-route']();assert(!publicMenu.classes.has('mobile-open'));assert.equal(publicMenu.attrs['aria-expanded'],'false');
publicMenu.handlers.button();publicMenu.handlers.window.pageshow();assert(!publicMenu.classes.has('mobile-open'));
const nativeMenu=fixture();const start=source.indexOf('function setMktMenuOpen('),end=source.indexOf('function toggleDbSidebar()',start);
vm.runInNewContext(source.slice(start,end),nativeMenu.context);
nativeMenu.context.toggleMktMenu();assert(nativeMenu.classes.has('mobile-open'));assert.equal(nativeMenu.attrs['aria-expanded'],'true');
nativeMenu.handlers.document.keydown({key:'Escape'});assert(!nativeMenu.classes.has('mobile-open'));assert.equal(nativeMenu.focus,1);assert.equal(nativeMenu.attrs['aria-expanded'],'false');
nativeMenu.context.toggleMktMenu();nativeMenu.context.setMktMenuOpen(false);assert(!nativeMenu.classes.has('mobile-open'));assert.equal(nativeMenu.attrs['aria-expanded'],'false');
console.log(JSON.stringify({status:'PASS',scope:'one authored menu container, native/public open-close-Escape state, normal-flow layout contract',externalRequests:0,browserHitTesting:'requires ordinary CUA'}));
