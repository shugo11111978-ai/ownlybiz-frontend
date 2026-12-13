import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const base='https://api.fixture.invalid';
function mockResponse(status,type,location,bytes='sample'){
  const headers=new Map([['content-type',type],['location',location]]);
  return {status,ok:status>=200&&status<300,headers:{get:k=>headers.get(k)},arrayBuffer:async()=>Buffer.from(bytes)};
}
async function run(route,replies){
  const requests=[],headers=new Map(),module={exports:{}};
  const source=readFileSync(new URL('../api/'+route,import.meta.url),'utf8');
  vm.runInNewContext(source,{module,URL,URLSearchParams,Buffer,process:{env:{OWNLYBIZ_API_URL:base}},fetch:async(url,init)=>{
    requests.push({url:String(url),redirect:init.redirect});
    assert.equal(init.redirect,'manual');
    assert.equal(new URL(url).origin,base);
    assert(requests.length<=replies.length);
    return replies[requests.length-1];
  }});
  const res={setHeader:(name,val)=>headers.set(name,val),status(n){this.code=n;return this;},send(bytes){this.body=bytes;},end(){this.ended=true;}};
  await module.exports({headers:{},query:{id:'sample',slug:'sample'}},res);
  return {requests,headers,res};
}
test('favicon lookup serves an image from the API-owned upload location',async()=>{
  const result=await run('experts/favicon.js',[mockResponse(302,null,'/uploads/reader-photo.png'),mockResponse(200,'image/png')]);
  assert.equal(result.requests.length,2);assert.equal(result.requests[1].url,base+'/uploads/reader-photo.png');
  assert.equal(result.res.code,200);assert.equal(result.headers.get('Content-Type'),'image/png');
});
test('default favicon stays local and requires a single upstream read',async()=>{
  const result=await run('experts/favicon.js',[mockResponse(302,null,'/favicon.svg')]);
  assert.equal(result.requests.length,1);assert.equal(result.headers.get('Location'),'/favicon.svg');assert.equal(result.res.code,302);
});
test('unavailable owned upload uses a local fallback',async()=>{
  const result=await run('experts/favicon.js',[mockResponse(302,null,'/api/media/website/sample'),mockResponse(404,'application/json')]);
  assert.equal(result.requests.length,2);assert.equal(result.headers.get('Location'),'/favicon.svg');
});
test('website media returns the owned response body and refuses to follow a redirect',async()=>{
  const ok=await run('media/website/[id].js',[mockResponse(200,'image/jpeg')]);assert.equal(ok.res.code,200);assert.equal(ok.res.body.toString(),'sample');
  const redirected=await run('media/website/[id].js',[mockResponse(302,null,'/api/media/website/other')]);assert.equal(redirected.res.code,502);assert.equal(redirected.requests.length,1);
});
