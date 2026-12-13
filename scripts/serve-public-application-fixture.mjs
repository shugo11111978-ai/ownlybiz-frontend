import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {root,publicFixtures,loadFixtureHandler} from './public-application-fixture.mjs';
const port=8917,origin='http://127.0.0.1:'+port;
const {handler}=loadFixtureHandler({origin});
const types={'.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.mp4':'video/mp4'};
const policy="default-src 'self' data: blob:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; frame-src 'none'; media-src 'self'; object-src 'none'; form-action 'self'; base-uri 'self'";
// Only build-time API constant substitution for this isolated fixture. No
// fetch/history/XHR wrappers or actual external backend forwarding exist.
function localEnvironment(html) {return html.replace(/window\.OWNLYBIZ_API_URL=(?:"https:\/\/[^"\n]+"|'https:\/\/[^'\n]+')/g,'window.OWNLYBIZ_API_URL='+JSON.stringify(origin));}
const server=http.createServer(async(req,res)=>{
 res.setHeader('Content-Security-Policy',policy);res.setHeader('Cache-Control','no-store');
 const url=new URL(req.url,origin),pathname=url.pathname;
 const send=(status,body,type='application/json')=>{res.statusCode=status;res.setHeader('Content-Type',type);res.end(req.method==='HEAD'?undefined:body);};
 if (!['GET','HEAD'].includes(req.method)) {
   // A synthetic local rejection demonstrates form readiness without creating
   // accounts, changing passwords, or accepting credentials against any service.
   req.resume();
   if (req.method==='POST' && pathname==='/api/auth/login') {send(401,JSON.stringify({error:'Invalid email or password (local preview)'}));return;}
   if (req.method==='POST' && pathname==='/api/auth/forgot-password') {send(200,JSON.stringify({success:true}));return;}
   send(403,JSON.stringify({success:false,error:'Local preview only. No account action was performed.'}));return;
 }
 if (pathname==='/__fixture/status') {send(200,JSON.stringify({mode:'local-public-fixture',externalRequests:false,deadlineSeconds:1200}));return;}
 if (publicFixtures.has(pathname)) {send(200,JSON.stringify(publicFixtures.get(pathname)));return;}
 if (pathname.startsWith('/api/')) {send(404,JSON.stringify({success:false,error:'No fixture endpoint'}));return;}
 if (pathname.startsWith('/assets/') || pathname==='/favicon.svg') {
   let target;try {target=path.resolve(root,'.'+decodeURIComponent(pathname));} catch (_) {send(400,'Invalid path','text/plain');return;}
   if (!target.startsWith(root+path.sep) || !fs.existsSync(target) || !fs.statSync(target).isFile()) {send(404,'Not found','text/plain');return;}
   const bytes=fs.readFileSync(target),type=types[path.extname(target)]||'application/octet-stream';
   // Native demo seeking uses the normal HTTP byte-range contract.
   const range=req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
   if (range) {const start=Number(range[1]),end=range[2]?Math.min(Number(range[2]),bytes.length-1):bytes.length-1;
     if (start>end || start>=bytes.length) {res.setHeader('Content-Range','bytes */'+bytes.length);send(416,'','text/plain');return;}
     res.setHeader('Content-Range',`bytes ${start}-${end}/${bytes.length}`);res.setHeader('Accept-Ranges','bytes');send(206,bytes.subarray(start,end+1),type);return;}
   res.setHeader('Accept-Ranges','bytes');send(200,bytes,type);return;
 }
 try {
   const adapter={setHeader:(key,value)=>res.setHeader(key,value),status(code){res.statusCode=code;return adapter;},send(body){res.end(req.method==='HEAD'?undefined:/text\/html/.test(String(res.getHeader('Content-Type')))?localEnvironment(String(body)):body);},end(){res.end();}};
   await handler({url:req.url,method:req.method,headers:{...req.headers,host:'127.0.0.1:'+port}},adapter);
 } catch (_) {send(500,JSON.stringify({error:'Fixture render failed'}));}
});
server.on('upgrade',(_req,socket)=>socket.destroy());
let stopping=false;
function stop() {if (stopping) return;stopping=true;server.close(()=>process.exit(0));server.closeAllConnections();setTimeout(()=>process.exit(1),2000).unref();}
for (const signal of ['SIGTERM','SIGINT']) process.on(signal,stop);
setTimeout(stop,1200000).unref();
server.listen(port,'127.0.0.1',()=>console.log(JSON.stringify({origin,mode:'synthetic-local-public',pid:process.pid,deadlineSeconds:1200,externalForwarding:false})));
