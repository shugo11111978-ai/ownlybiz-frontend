import assert from 'node:assert/strict';
import fs from 'node:fs';
import {loadFixtureHandler,requestFixture,root} from './public-application-fixture.mjs';
import {eligiblePublicUrl,ordinaryLinkClick,validRoute,ROUTE_MEDIA} from '../assets/public-route-contract.mjs';

const {handler,calls}=loadFixtureHandler();
const read=filename=>fs.readFileSync(root+'/'+filename,'utf8');
const posts=JSON.parse(read('data/ownlybiz-blog-posts.json'));
assert.equal(posts.length,31,'all published articles preserved');
function dataFrom(html) {const match=html.match(/<script id="ob-public-application-data" type="application\/json">([\s\S]*?)<\/script>/);assert(match,'inert route data present');return JSON.parse(match[1]);}
function bodyFrom(html) {return html.match(/<!--OB_PUBLIC_ROUTE_START-->([\s\S]*?)<!--OB_PUBLIC_ROUTE_END-->/)?.[1];}
const decode=value=>String(value||'').replace(/&quot;/g,'"').replace(/&gt;/g,'>').replace(/&lt;/g,'<').replace(/&amp;/g,'&');
function meta(html,kind,key) {
 const tag=[...html.matchAll(/<meta\b[^>]*>/g)].map(match=>match[0]).find(tag=>tag.includes(kind+'="'+key+'"'));
 return decode(tag?.match(/content="([^"]*)"/)?.[1]);
}
function assertMetadata(html,route) {
 assert.equal(decode(html.match(/<title>([\s\S]*?)<\/title>/)?.[1]),route.title);
 assert.equal(decode(html.match(/<link\b[^>]*rel="canonical"[^>]*href="([^"]*)"/)?.[1]),route.canonical);
 for (const [key,value] of Object.entries({description:route.description,robots:route.robots,'twitter:card':route.twitterCard,'twitter:title':route.title,'twitter:description':route.description,'twitter:image':route.image})) assert.equal(meta(html,'name',key),value,'direct '+route.path+' '+key);
 for (const [key,value] of Object.entries({'og:title':route.title,'og:description':route.description,'og:url':route.canonical,'og:type':route.type,'og:image':route.image})) assert.equal(meta(html,'property',key),value,'direct '+route.path+' '+key);
 const schema=html.match(/<script id="ob-blog-schema" type="application\/ld\+json">([\s\S]*?)<\/script>/);
 assert.deepEqual(schema?JSON.parse(schema[1]):null,route.schema);
}
const home=await requestFixture(handler,'/');assert.equal(home.status,200);
const data=dataFrom(home.body),core=Object.keys(data.routes);
assert.equal(data.version,1);assert.equal(core.length,15);assert.equal(data.articles.length,31);
const nav=home.body.match(/<nav\b[\s\S]*?<\/nav>/)?.[0];
assert(nav);assert.equal((nav.match(/href="\/contact"/g)||[]).length,1);
assert(nav.indexOf('href="/contact"')>nav.indexOf('href="/blog"'));
assert(nav.indexOf('href="/contact"')<nav.indexOf('href="/login"'));
for (const route of core) {
 const result=await requestFixture(handler,route);
 assert.equal(result.status,200,route);assert.equal(result.headers.vary,'Accept');assert.equal(result.headers['cache-control'],'no-store');
 const direct=dataFrom(result.body).routes[route];assert(validRoute(direct,route),route+' valid inert payload');
 assertMetadata(result.body,direct);
 assert.equal(bodyFrom(result.body),direct.content,route+' complete current HTML equals route payload before JS');
 assert.equal(direct.content,data.routes[route].content,route+' same current offer/content snapshot');
 assert(!/<script\b|\son[a-z]+\s*=/.test(direct.content),route+' no executable route markup');
 assert.match(direct.content,/<h1\b/,route+' meaningful direct first paint');
 assert(result.body.includes('<title>'+direct.title+'</title>'),route+' title agrees');
 assert(result.body.includes('href="'+direct.canonical+'"'),route+' canonical agrees');
 assert(result.body.includes('src="/assets/public-router.mjs"'));
 assert(!/src="\/assets\/(?:home-public|marketing-public|marketing-demo)\.js"/.test(result.body),'legacy lifecycle excluded');
 assert(!/<link rel="preload" as="script"/.test(result.body),'no full app preloading');
 const parsed=JSON.parse(result.body.match(/<script id="ob-public-offer-data">window\.__OB_PUBLIC_OFFER__=([\s\S]*?);<\/script>/)[1]);
 assert.equal(parsed.catalog_revision,7701);
 if (route==='/login' || route==='/signup') assert.equal(result.headers['x-robots-tag'],'noindex,nofollow');
}
// Entry-independent route contracts: Login's private indexing policy must never
// leak into Home/Features, and article cards/schema must not leak into other pages.
for (const entry of ['/', '/login', '/signup', '/signup?plan=scale&interval=annual&entry=pricing', '/blog/'+posts[0].slug]) {
 const result=await requestFixture(handler,entry),embedded=dataFrom(result.body);
 for (const destination of core) assert.deepEqual(embedded.routes[destination],data.routes[destination],entry+' -> '+destination+' destination metadata/content');
 assert.match(embedded.routes['/'].robots,/^index,/);
 assert.equal(embedded.routes['/login'].robots,'noindex,nofollow');
 assert.equal(embedded.routes['/signup'].robots,'noindex,nofollow');
 assert.equal(embedded.routes['/'].twitterCard,'summary');
}
assert.match(data.routes['/pricing'].content,/\$41<sub>/,'synthetic authoritative price rendered');
assert.match(data.routes['/pricing'].content,/data-ob-offer-interval="annual"/,'pricing controls are inert and explicit');
for (const page of ['/', '/pricing']) {
 assert.match(data.routes[page].content,/<header class="ob-offer-heading">/,'authored offer header retained');
 assert(!data.routes[page].content.includes('ob-public-offer-data'),'document bootstrap never enters offer header/fragment');
}
assert.equal((home.body.match(/<script id="ob-public-offer-data">/g)||[]).length,1,'document has one offer bootstrap');
for (const post of posts) {
 const route='/blog/'+post.slug;
 const html=await requestFixture(handler,route);
 const json=await requestFixture(handler,route,{headers:{accept:ROUTE_MEDIA}});
 assert.equal(html.status,200);assert.equal(json.status,200);
 assert.equal(json.headers['content-type'],ROUTE_MEDIA);assert.equal(json.headers.vary,'Accept');assert.equal(json.headers['cache-control'],'no-store');
 const payload=JSON.parse(json.body);assert.equal(payload.version,1);assert(validRoute(payload.route,route));
 assert.equal(bodyFrom(html.body),payload.route.content,'article HTML/JSON are one renderer');assert(payload.route.content.includes(post.title.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')));
 assert.equal(payload.route.type,'article');assert(payload.route.schema);assertMetadata(html.body,payload.route);
 if (post.slug === 'price-and-run-a-30-minute-mock-interview') {
   const download = '<a class="ob-blog-read" href="/assets/worksheets/mock-interview-feedback-sheet.pdf" download>';
   const buttonAt = payload.route.content.indexOf(download);
   assert(buttonAt > 0 && buttonAt < payload.route.content.indexOf('id="guide-section-1"'), 'worksheet download precedes article sections');
   assert.equal(fs.readFileSync(root + '/assets/worksheets/mock-interview-feedback-sheet.pdf').subarray(0,5).toString(), '%PDF-');
 }
}
for (const url of ['/features/missing','/blog/not-published','/blog/'+posts[0].slug+'/deeper']) assert.equal((await requestFixture(handler,url)).status,404,url+' real 404');
for (const [url,host,method] of [['/','ownlybiz.com','GET'],['/login','ownlybiz.com','GET'],['/blog/'+posts[0].slug+'?private=1','ownlybiz.com','GET'],['/blog/'+posts[0].slug,'expert.example','GET'],['/blog/'+posts[0].slug,'ownlybiz.com','POST']]) {
 const response=await requestFixture(handler,url,{host,method,headers:{accept:ROUTE_MEDIA}});assert.equal(response.status,404,'unsupported fragment contract');
}
for (const url of ['/login?resume=signup','/features?session=private','/signup?native_signup=1','/signup?signup_verify=synthetic','/signup?signup_intent=synthetic','/signup?signup_resume=synthetic','/signup?resume=1','/signup?checkout_session_id=synthetic','/signup?plan=pro&plan=scale','/signup?interval=unknown','/auth/complete']) {
 const response=await requestFixture(handler,url);assert.equal(response.status,200);assert(!response.body.includes('id="ob-public-application-data"'),url+' native full app fallback');
}
const preview=loadFixtureHandler({env:{VERCEL_ENV:'preview'}});
const noindex=await requestFixture(preview.handler,'/features');assert.equal(noindex.headers['x-robots-tag'],'noindex,nofollow');assert.equal(dataFrom(noindex.body).routes['/blog'].robots,'noindex,nofollow');

const paths=new Set([...core,...data.articles]);
for (const href of ['/features','/login','/signup','/signup?plan=pro&interval=annual&entry=pricing','/signup/?plan=launch&utm_campaign=example','/pricing?utm_campaign=example','/legal/terms','/blog/'+posts[0].slug]) assert(eligiblePublicUrl(href,'https://ownlybiz.com/',paths));
for (const href of ['/signup?native_signup=1','/signup?signup_verify=synthetic','/signup?plan=pro&plan=scale','/signup?interval=unknown','/signup?entry=other','/signup?email=example','/login?resume=signup','/login?expert=sample','/features?token=private','https://other.example/features','https://user:pass@ownlybiz.com/features','/blog/unknown','javascript:alert(1)']) assert.equal(eligiblePublicUrl(href,'https://ownlybiz.com/',paths),null);
const link=attributes=>({hasAttribute:name=>Object.hasOwn(attributes,name),getAttribute:name=>attributes[name]||null});
assert(ordinaryLinkClick({button:0},link({})));
for (const event of [{button:1},{button:0,defaultPrevented:true},{button:0,metaKey:true},{button:0,ctrlKey:true},{button:0,altKey:true},{button:0,shiftKey:true}]) assert.equal(ordinaryLinkClick(event,link({})),false);
for (const attrs of [{target:'_blank'},{download:''},{ping:'/audit'},{'data-native-navigation':''}]) assert.equal(ordinaryLinkClick({button:0},link(attrs)),false);
for (const content of ['<script>alert(1)</script>','<button onclick="evil()">x</button>','<a href="javascript:evil()">x</a>']) assert.equal(validRoute({...data.routes['/'],content},'/'),false);
assert(calls.every(path=>['/api/config','/api/billing/public-offer'].includes(path)),'public HTTP test never authenticates or requests account services');
console.log(JSON.stringify({status:'PASS',coreRoutes:core.length,articles:posts.length,contracts:'direct SSR/current offer/metadata/article JSON/fallback/query/click semantics',externalRequests:0}));
