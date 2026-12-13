import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const source=html.slice(html.indexOf('  var expertNotices='),html.indexOf('  function startExpertNotifications(){'));
function fixture(){
  const nodes=new Map(),writes=[];let current=true,active=true,visible=true;
  const panel={classList:{contains:()=>active}},messages={dataset:{obSessionId:'A'},getClientRects:()=>visible?[{}]:[]};
  nodes.set('db-panel-live-session',panel);nodes.set('expert-chat-messages',messages);
  const items=[{id:'notice:'+'a'.repeat(32),kind:'client_message',unread:true,priority:'action',title:'Unread client messages',action:{resource_id:'A'}},
    {id:'notice:'+'b'.repeat(32),kind:'client_message',unread:true,priority:'action',title:'Other client',action:{resource_id:'B'}},
    {id:'notice:'+'c'.repeat(32),kind:'booking_request',unread:true,priority:'action',title:'Booking',action:{resource_id:'A'}}];
  const doc={hidden:false,getElementById:id=>nodes.get(id)||null,createElement:()=>({style:{},setAttribute(){},remove(){nodes.delete(this.id);}}),body:{appendChild(node){nodes.set(node.id,node);}}};
  const root={window:null,document:doc,Set,Array,String,Number,Date,JSON,sessionStorage:{getItem(){return null;},setItem(){}},_obExpertRealtime:{focusedRoomId:'A'},currentUser:()=>({id:'expert',role:'expert'}),isExpertDashRoute:()=>true,esc:x=>x,attr:x=>x,ts:x=>x,captureOwnerOperation:()=>({}),ownerOperationCurrent:()=>current,setTimeout:()=>1,clearTimeout(){},toast(){},api:async(path,options)=>{if(path==='/read'){writes.push(options.body.ids);return {};}return {items:structuredClone(items),unread_count:3};}};root.window=root;
  vm.createContext(root);vm.runInContext(source,root);
  return {root,doc,nodes,writes,items,panel,messages,setActive:v=>active=v,setVisible:v=>visible=v,setCurrent:v=>current=v};
}
const a=fixture();await a.root.fetchExpertNotifications();
assert.deepEqual(JSON.parse(JSON.stringify(a.writes)),[[a.items[0].id]],'only the visible conversation is acknowledged');
assert.equal(a.root.expertNotices.unread,2);
assert(!a.nodes.get('ob-expert-notice-alert').innerHTML.includes('Unread client messages'));
assert(a.nodes.get('ob-expert-notice-alert').innerHTML.includes('Other client'));
assert(a.nodes.get('ob-expert-notice-alert').innerHTML.includes('Booking'));
for(const change of [f=>f.setActive(false),f=>f.setVisible(false),f=>f.doc.hidden=true,f=>f.messages.dataset.obSessionId='B']){
  const f=fixture();change(f);await f.root.fetchExpertNotifications();assert.equal(f.writes.length,0,'hidden, inactive and mismatched transcripts are not read');
}
const b=fixture();b.root._obExpertRealtime.focusedRoomId='B';await b.root.fetchExpertNotifications();
assert.equal(b.writes.length,0,'focus without transcript projection cannot acknowledge the wrong room');
b.root._obExpertRealtime.focusedRoomId='A';b.root.renderExpertNoticeAlert();
assert(!b.nodes.get('ob-expert-notice-alert').innerHTML.includes('Unread client messages'),'opening a conversation immediately suppresses its existing popup');
const c=fixture();c.root.api=async(path)=>{if(path==='/read')throw Error('offline');return {items:structuredClone(c.items),unread_count:3};};await c.root.fetchExpertNotifications();
assert.equal(c.root.expertNotices.unread,3,'failed acknowledgement stays unread');
assert(!c.nodes.get('ob-expert-notice-alert').innerHTML.includes('Unread client messages'),'failed acknowledgement does not interrupt the visible conversation');
const d=fixture();d.root.api=async(path)=>{if(path==='/read'){d.setCurrent(false);return{};}return {items:structuredClone(d.items),unread_count:3};};await d.root.fetchExpertNotifications();
assert.equal(d.root.expertNotices.items[0].unread,true,'late read completion cannot update a changed account');
const e=fixture();e.root.api=async(path)=>path==='/read'?{}:{items:structuredClone(e.items.slice(0,2)),unread_count:5};await e.root.fetchExpertNotifications();
assert.equal(e.root.expertNotices.unread,4,'acknowledging a visible item preserves the server count for notices outside the returned page');
console.log('PASS visible conversation notification suppression, exact read scope, background alerts and ownership races');
