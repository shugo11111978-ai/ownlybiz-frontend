import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// The platform and native application now share the source-owned auth module.
const authBootstrap = fs.readFileSync(new URL('../assets/auth-session.js', import.meta.url), 'utf8');

class Storage {
  constructor(values = {}) { this.values = new Map(Object.entries(values)); }
  getItem(key) { return this.values.has(key) ? this.values.get(key) : null; }
  setItem(key, value) { this.values.set(key, String(value)); }
  removeItem(key) { this.values.delete(key); }
}

function jwt(claims) {
  const encoded = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return `header.${encoded}.signature`;
}

function run({ session = {}, local = {} }) {
  const sessionStorage = new Storage(session);
  const localStorage = new Storage(local);
  const context = {
    AbortController,
    URL,
    atob: value => Buffer.from(value, 'base64').toString('binary'),
    console,
    decodeURIComponent,
    document: { getElementById: () => null },
    location: { pathname: '/', hostname: 'ownlybiz.com' },
    localStorage,
    sessionStorage,
    fetch: () => Promise.resolve({ok:true,status:200}),
    setTimeout: () => 0,
  };
  context.window = context;
  context.addEventListener = () => {};
  vm.createContext(context);
  vm.runInContext(authBootstrap, context);
  return { context, sessionStorage, localStorage };
}

const future = Math.floor(Date.now() / 1000) + 3600;
const validToken = jwt({ id: 'expert-a', role: 'expert', exp: future });
const validUser = { id: 'expert-a', role: 'expert', slug: 'alpha' };
const hydrated = run({ local: { ob_t: validToken, ob_u: JSON.stringify(validUser) } });
assert.equal(hydrated.sessionStorage.getItem('ob_t'), validToken, 'local-only token hydrates the new tab session');
assert.deepEqual(JSON.parse(hydrated.sessionStorage.getItem('ob_u')), validUser, 'matching local user hydrates the new tab session');
assert.equal(hydrated.context.OB_CLIENT_CONTEXT.token(), validToken);

const mismatched = run({ local: { ob_t: validToken, ob_u: JSON.stringify({ id: 'expert-b', role: 'expert' }) } });
assert.equal(mismatched.sessionStorage.getItem('ob_t'), null, 'mismatched identity is not restored');
assert.equal(mismatched.localStorage.getItem('ob_t'), null, 'mismatched credential is cleared');
assert.equal(mismatched.context.OB_CLIENT_CONTEXT.token(), '');

const expiredToken = jwt({ id: 'expert-a', role: 'expert', exp: Math.floor(Date.now() / 1000) - 60 });
const expired = run({ local: { ob_t: expiredToken, ob_u: JSON.stringify(validUser) } });
assert.equal(expired.sessionStorage.getItem('ob_t'), null, 'expired token is not restored');
assert.equal(expired.localStorage.getItem('ob_t'), null, 'expired local credential is cleared');

const supportToken = jwt({ id: 'support-expert', role: 'expert', exp: future });
const supportUser = { id: 'support-expert', role: 'expert', slug: 'supported' };
const support = run({
  session: { ob_support_session: '1', ob_t: supportToken, ob_u: JSON.stringify(supportUser) },
  local: { ob_t: validToken, ob_u: JSON.stringify(validUser) },
});
assert.equal(support.context.OB_CLIENT_CONTEXT.token(), supportToken, 'support session remains the active tab identity');
assert.equal(support.sessionStorage.getItem('ob_t'), supportToken);
assert.equal(support.localStorage.getItem('ob_t'), validToken, 'support bootstrap does not overwrite the normal local identity');

console.log('auth tab restoration: PASS');

const clientUser = { id:'alice-at-alpha', role:'client', client_expert_id:'expert-a', client_expert_slug:'alpha' };
const clientToken = jwt({...clientUser, exp:future});
const oldUser = { id:'original', role:'client' };
const oldToken = jwt({...oldUser, exp:future});
const old = run({
  session:{ob_t:oldToken, ob_u:JSON.stringify(oldUser)},
  local:{ob_client_token:oldToken, ownlybiz_user:JSON.stringify(oldUser)},
});
const owner = old.context.OB_CLIENT_CONTEXT;
owner.bindExpert('expert-a','alpha');
assert.equal(owner.token(),'','legacy global accounts cannot identify a client on this site');
assert.equal(old.localStorage.getItem('ob_client_token'),null);
assert.equal(old.sessionStorage.getItem('ob_u'),null);
assert.throws(()=>owner.install(oldToken,oldUser),/for this expert/);
const pending=owner.beginAuthAttempt('client-login');
owner.beginWebsite('bravo');
owner.bindExpert('expert-b','bravo');
assert.equal(pending.signal.aborted,true);
assert.equal(owner.commitAuthAttempt(pending,clientToken,clientUser),null,'a late alpha response cannot install in bravo');
assert.throws(()=>owner.install(clientToken,clientUser),/for this expert/);
owner.bindExpert('expert-a','alpha');
assert.throws(()=>owner.install(clientToken,{...clientUser,client_expert_id:'expert-b'}),/for this expert/);
owner.install(clientToken,clientUser);
const captured=owner.capture();
owner.beginRoom('room-b');
assert.equal(captured.signal.aborted,true);
assert.equal(owner.token(),'','room lookup must establish the owner before adopting a client');
owner.bindExpert('expert-b','bravo','room-b');
assert.equal(owner.token(),'');
owner.beginRoom('room-a');
owner.bindExpert('expert-a','alpha','room-a');
assert.equal(owner.token(),clientToken,'same expert account is available in their group');
assert.equal(old.localStorage.getItem('ob_t'),null);
owner.clear();
assert.equal(old.localStorage.getItem('ob_client_account_v1:expert-a'),null);
support.context.OB_CLIENT_CONTEXT.bindExpert('expert-a','alpha');
assert.equal(support.context.OB_CLIENT_CONTEXT.token(),supportToken,'support remains isolated');
console.log('owner-scoped client session lifecycle: PASS');

const verification = fs.readFileSync(new URL('../assets/email-verification.js',import.meta.url),'utf8');
async function verifyClient(client_expert_url){
  const localStorage=new Storage(), entries=new Map(),calls=[],location={search:'?token=test-credential&expert=bravo',hash:'',assign:path=>calls.push(path)};
  const context={
    AbortController,URL,URLSearchParams,setTimeout,clearTimeout,location,history:{replaceState(){}},localStorage,
    OB_OPS_TARGET_POLICY:{target:{api_base:'https://api.example.test'}},
    document:{readyState:'complete',getElementById(id){if(!entries.has(id))entries.set(id,{});return entries.get(id);}},
    fetch:async (url,{body})=>{
      assert.equal(url,'https://api.example.test/api/auth/verify-email');
      assert.deepEqual(JSON.parse(body),{token:'test-credential'});
      return {ok:true,json:async()=>({...clientUser,success:true,client_expert_name:'Alpha',client_expert_url})};
    }
  };
  context.window=context;
  vm.runInNewContext(verification,context);
  await new Promise(resolve=>setImmediate(resolve));
  const button=entries.get('ob-verify-login-btn');
  assert.equal(button.textContent,'Return to Alpha');
  assert.equal(localStorage.values.size,0,'client verification cannot trigger expert onboarding');
  button.onclick();
  return calls;
}
assert.deepEqual(await verifyClient('https://alpha.example.test/'),['https://alpha.example.test/']);
assert.deepEqual(await verifyClient('javascript:void(0)'),['/alpha']);
console.log('client email verification returns to confirmed expert: PASS');
