import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const assets = new URL('../assets/', import.meta.url);
const stageApi = 'https://victorious-wisdom-production-a6b0.up.railway.app';
const marker = 'ob_platform_auth_completion_v1';

function storage() {
  const values = new Map();
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key)
  };
}

function fixture(role, membershipReply, overrides = {}) {
  const user = {id: 'fixture-user', role};
  const payload = {...user, exp: Math.floor(Date.now() / 1000) + 3600};
  const token = 'fixture.' + Buffer.from(JSON.stringify(payload)).toString('base64url') + '.fixture';
  const fields = {
    'mkt-login-email': {value: 'reader@example.invalid'},
    'mkt-login-pass': {value: 'fixture password'},
    'mkt-login-btn': {textContent: 'Sign in'},
    'mkt-login-form': {reportValidity: () => true, setAttribute() {}},
    'mkt-login-error': {style: {}}
  };
  const navigations = [], requests = [], views = [];
  const location = {
    origin: 'http://localhost', hostname: 'localhost', pathname: '/login', search: '',
    assign: path => navigations.push(path), replace: path => navigations.push(path)
  };
  const sessionStorage = storage();
  const context = {
    URL, URLSearchParams, Date, AbortController, DOMException, TextEncoder, crypto: webcrypto,
    atob, btoa, setTimeout, clearTimeout, sessionStorage, localStorage: storage(), location,
    document: {getElementById: id => fields[id]},
    history: {replaceState: (_state, _title, path) => navigations.push(path)},
    addEventListener() {}, switchView: value => views.push(value),
    obResolveExpertEntry: async () => ({state: 'dashboard', slug: 'fixture-expert', published: true}),
    OBAuthSecurity: {
      async secureRequest(url, init) {
        const {origin, pathname} = new URL(url);
        requests.push({origin, pathname, init});
        let result;
        switch (pathname) {
          case '/api/auth/login': result = {user, token}; break;
          case '/api/auth/me': result = overrides.identity ? await overrides.identity(user) : {user, profile:{slug:'fixture-expert', approval_status:'approved', website_published:true}}; break;
          case '/api/billing/me': result = overrides.billing ? await overrides.billing() : {current_plan:{id:'pro'}}; break;
          case '/api/reader-memberships/me': result = await membershipReply(init); break;
          default: throw new Error('Unexpected fixture path ' + pathname);
        }
        return {ok: true, status: 200, json: async () => result};
      }
    }
  };
  context.window = context;
  vm.createContext(context);
  for (const name of ['auth-session.js', 'platform-auth.js']) {
    vm.runInContext(readFileSync(new URL(name, assets), 'utf8'), context, {filename: name});
  }
  async function login(handoff) {
    await context.OBPlatformAuth.submit({handoff});
    if (handoff && navigations[0] === '/auth/complete') {
      navigations.shift();
      location.pathname = '/auth/complete';
      await context.OBPlatformAuth.complete();
    }
    assert(requests.every(request => request.origin === stageApi));
  }
  return {context, requests, navigations, sessionStorage, views, login, token, fields};
}

const active = () => ({memberships: [{status: 'paused'}, {status: 'active'}]});
const membershipCalls = f => f.requests.filter(request => request.pathname === '/api/reader-memberships/me');
for (const handoff of [false, true]) {
  for (const role of ['expert', 'client']) {
    test(`${role} reader lands in workspaces after ${handoff ? 'public' : 'native'} sign-in`, async () => {
      const f = fixture(role, active);
      await f.login(handoff);
      assert.deepEqual(f.navigations, ['/workspaces']);
      const calls = membershipCalls(f);
      assert.equal(calls.length, 1);
      assert.equal(calls[0].init.headers.Authorization, 'Bearer ' + f.token);
      assert.equal(calls[0].init.cache, 'no-store');
      assert.equal(calls[0].init.credentials, 'omit');
      assert.equal(f.sessionStorage.getItem(marker), null);
    });
  }
}

for (const [role, next] of [['expert', '/dash/fixture-expert/settings'], ['client', '/group/saved']]) {
  test(`${role} keeps the valid saved destination`, async () => {
    const f = fixture(role, active);
    f.sessionStorage.setItem('ob_next', next);
    await f.login(true);
    assert.deepEqual(f.navigations, [next]);
    assert.equal(membershipCalls(f).length, 0);
  });
}

test('ordinary expert and client destinations survive an absent or unavailable membership', async () => {
  const expert = fixture('expert', () => ({memberships: [{status: 'paused'}]}));
  await expert.login(true);
  assert.deepEqual(expert.navigations, ['/dash/fixture-expert/overview']);
  const client = fixture('client', () => { throw new Error('Offline fixture'); });
  await client.login(false);
  assert.deepEqual(client.views, [4]);
  assert.deepEqual(client.navigations, []);
});

test('admin entry bypasses reader membership routing', async () => {
  const f = fixture('admin', active);
  await f.login(true);
  assert.deepEqual(f.navigations, ['/admin/dashboard']);
  assert.equal(membershipCalls(f).length, 0);
});

test('cancelling a login aborts the pending lookup and ignores a late membership result', async () => {
  const started = Promise.withResolvers(), pending = Promise.withResolvers();
  const f = fixture('client', init => { started.resolve(init.signal); return pending.promise; });
  const operation = f.login(false);
  const signal = await started.promise;
  f.context.OBPlatformAuth.cancel();
  assert.equal(signal.aborted, true);
  pending.resolve(active());
  await operation;
  assert.deepEqual(f.navigations, []);
  assert.deepEqual(f.views, []);
});

test('public expert login overlaps independent reads and opens a single application document',async()=>{
  const pending=Promise.withResolvers(), observed=new Set(), allStarted=Promise.withResolvers();
  const barrier=async(name,value)=>{
    observed.add(name);
    if(observed.size===3)allStarted.resolve();
    await pending.promise;
    return value;
  };
  const f=fixture('expert',()=>barrier('membership',{memberships:[]}),{
    identity:user=>barrier('identity',{user,profile:{slug:'fixture-expert',approval_status:'approved'}}),
    billing:()=>barrier('billing',{current_plan:{id:'pro'}})
  });
  const login=f.context.OBPlatformAuth.submit({handoff:true});
  let timer;
  try {
    await Promise.race([allStarted.promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Independent account reads did not overlap')),1500);})]);
    assert.deepEqual(f.navigations,[]);
  } finally {clearTimeout(timer);pending.resolve();}
  await login;
  assert.deepEqual(f.navigations,['/dash/fixture-expert/overview']);
  assert.equal(f.requests.filter(req=>req.pathname==='/api/billing/me').length,1);
  assert.equal(f.fields['mkt-login-btn'].disabled,true);
  f.context.OBPlatformAuth.cancel();
  assert.equal(f.fields['mkt-login-btn'].disabled,false);
});

test('the fast route uses a verified identity and does not keep another expert’s saved dashboard',async()=>{
  const mismatched=fixture('expert',()=>({memberships:[]}),{
    identity:()=>({user:{id:'different-owner',role:'expert'},profile:{slug:'different-owner',approval_status:'approved'}})
  });
  await mismatched.context.OBPlatformAuth.submit({handoff:true});
  assert.deepEqual(mismatched.navigations,[]);
  assert.match(mismatched.fields['mkt-login-error'].textContent,/could not be verified/);
  const own=fixture('expert',()=>({memberships:[]}));
  own.sessionStorage.setItem('ob_next','/dash/different-owner/settings');
  await own.context.OBPlatformAuth.submit({handoff:true});
  assert.deepEqual(own.navigations,['/dash/fixture-expert/overview']);
});

test('incomplete experts retain the native signup and approval continuation',async()=>{
  const f=fixture('expert',()=>({memberships:[]}),{
    identity:user=>({user,profile:{slug:'fixture-expert',approval_status:'draft'}})
  });
  await f.context.OBPlatformAuth.submit({handoff:true});
  assert.deepEqual(f.navigations,['/auth/complete']);
  assert(f.sessionStorage.getItem(marker));
});

test('leaving the public expert login cancels a pending destination lookup',async()=>{
  const started=Promise.withResolvers(),pending=Promise.withResolvers();
  const f=fixture('expert',()=>{started.resolve();return pending.promise});
  const lookup=f.context.OBPlatformAuth.submit({handoff:true});
  await started.promise;
  f.context.OBPlatformAuth.cancel();
  pending.resolve(active());
  await lookup;
  assert.deepEqual(f.navigations,[]);
  assert.equal(f.sessionStorage.getItem('ob_billing_snapshot_v1'),null);
});
