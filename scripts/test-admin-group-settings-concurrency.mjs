import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const start=html.indexOf('  async function ensureRtcSettingsCard(){');
const end=html.indexOf('  var groupAdminConfig=',start);
assert(start>0&&end>start);
const source=html.slice(start,end);

function fixture(){
  const cards=[],pending=[];
  let credential='owned-admin-a',mounted=true;
  function card(id){return {id,replaceWith(next){const index=cards.indexOf(this);assert(index>=0);cards.splice(index,1,next);}};}
  const panel={querySelector(){return this;},get firstChild(){return cards[0];},insertBefore(node,before){const index=before?cards.indexOf(before):cards.length;cards.splice(index<0?cards.length:index,0,node);}};
  const document={
    getElementById(id){return id==='admin-panel-platform-settings'?(mounted?panel:null):cards.find(node=>node.id===id)||null;},
    createElement(){return {set innerHTML(id){this.firstChild=card(id);}};},
  };
  const context=vm.createContext({document,token:()=>credential,adminApi:()=>new Promise(resolve=>pending.push(resolve)),renderRtcCard:()=> 'ob-one-to-one-sfu-card',renderGroupSettingsCard:()=> 'ob-group-admin-settings'});
  vm.runInContext(source,context);
  return {cards,pending,ensure:()=>context.ensureRtcSettingsCard(),switchAccount(){credential='owned-admin-b';},leavePanel(){mounted=false;}};
}

const concurrent=fixture();
const first=concurrent.ensure(),second=concurrent.ensure();
concurrent.pending[1]({settings:{}});await second;
concurrent.pending[0]({settings:{}});await first;
assert.equal(concurrent.cards.filter(node=>node.id==='ob-one-to-one-sfu-card').length,1,'overlapping settings loads must not duplicate 1:1 media controls');
assert.equal(concurrent.cards.filter(node=>node.id==='ob-group-admin-settings').length,1,'overlapping settings loads must not duplicate group controls');
const switched=fixture(),loading=switched.ensure();switched.switchAccount();switched.pending[0]({settings:{}});await loading;assert.equal(switched.cards.length,0,'a previous account response must not render');
const departed=fixture(),navigation=departed.ensure();departed.leavePanel();departed.pending[0]({settings:{}});await navigation;assert.equal(departed.cards.length,0,'a detached settings panel must not render');
console.log(JSON.stringify({status:'PASS',concurrentControls:true,accountSwitch:true,departedPanel:true}));
