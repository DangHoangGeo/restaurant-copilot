import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { setTimeout as wait } from 'node:timers/promises';

const requireWeb = createRequire(new URL('../../web/package.json', import.meta.url));
const { createClient } = requireWeb('@supabase/supabase-js');

export function sessionClient(api, key, session) {
  return createClient(api, key, {
    accessToken: async () => session.access_token,
  });
}

async function watch(client, label, branch) {
  const events = [];
  await client.realtime.setAuth();
  const channel = client.channel('pilot-' + label);
  const table = 'order_refresh_signals';
  const filter = branch ? 'restaurant_id=eq.' + branch : undefined;
  channel.on('postgres_changes', { event: '*', schema: 'public', table, filter },
    ({ new: row }) => events.push(row.restaurant_id));
  await new Promise((resolve, reject) => {
    channel.subscribe(status => {
      if (status === 'SUBSCRIBED') resolve();
      else reject(new Error(label + ' subscription ' + status));
    });
  });
  return events;
}

async function until(predicate, label) {
  for (let i = 0; i < 80; i++) {
    if (predicate()) return;
    await wait(125);
  }
  throw new Error(label + ' missing positive delivery');
}

export async function watchOrders({ manager, staff, founder, sql, a, b }) {
  const observed = await watch(manager.client, 'manager');
  const control = await watch(staff.client, 'staff');

  await until(() => sql("SELECT count(*) FROM pg_replication_slots WHERE plugin='wal2json' AND active") === '1', 'logical slot');
  await until(() => sql("SELECT count(*) FROM realtime.subscription WHERE entity='public.order_refresh_signals'::regclass") === '2', 'both listeners');
  // Measure cold start separately. A successful channel join alone does not
  // mean the replication worker has started consuming its first change.
  let probes = 0;
  while ((!observed.length || !control.length) && probes < 10) {
    sql("UPDATE public.orders SET updated_at=now() WHERE restaurant_id='" + a + "'");
    probes++;
    await wait(1000);
  }
  assert.ok(observed.length && control.length, 'cold subscription failed');
  console.log('First delivery within ' + probes + ' one-second probes');
  await wait(500);
  assert.ok([...observed, ...control].every(branch => branch === a));
  observed.length = control.length = 0;
  sql('UPDATE public.orders SET guest_count=2;');
  await until(() => observed.length && control.length, 'order update');
  sql(`INSERT INTO public.order_items(restaurant_id,order_id,order_created_at,menu_item_id,quantity,price_at_order)
    SELECT o.restaurant_id,o.id,o.created_at,m.id,1,m.price
    FROM public.orders o JOIN public.menu_items m ON m.restaurant_id=o.restaurant_id;`);
  await until(() => observed.length >= 2 && control.length >= 2, 'orders and items');
  const expected = [a, a];
  assert.deepEqual(observed, expected);
  assert.deepEqual(control, expected);
  return async () => {
    sql('UPDATE public.orders SET guest_count=3;');
    sql('UPDATE public.order_items SET quantity=2;');
    await until(() => control.length >= 4, 'post-revocation control');
    await wait(1200);
    assert.deepEqual(observed, expected, 'revoked subscriber received data');
    assert.equal(control.length, 4);
    await manager.client.removeAllChannels();
    const old = await watch(founder.client, 'owner-a', a);
    sql('UPDATE public.orders SET guest_count=4;');
    await until(() => old.length && control.length >= 5, 'founder A');
    assert.deepEqual(old, [a]);
    await founder.client.removeAllChannels();
    const next = await watch(founder.client, 'owner-b', b);
    await staff.logout();
    await staff.orders(a, 0);
    sql('UPDATE public.orders SET guest_count=5;');
    await until(() => next.length, 'founder B');
    await wait(1200);
    assert.deepEqual(old, [a], 'old channel still active');
    assert.deepEqual(next, [b], 'wrong branch after switch');
    assert.equal(control.length, 5, 'signed out subscriber received data');
    await founder.client.removeAllChannels();
    await staff.client.removeAllChannels();
    console.log('Realtime order and item delivery and revocation passed');
  };
}

export async function checkStorage({ founder, manager, staff, sql, a, b, c }) {
  const bucket = actor => actor.client.storage.from('restaurant-uploads');
  const org = sql("SELECT id FROM public.owner_organizations WHERE slug='pilot-ab'");
  const name = Date.now() + '.txt';
  const file = id => 'restaurants/' + id + '/' + name;
  const logo = 'organizations/' + org + '/branding/' + name;
  const options = { contentType: 'text/plain', cacheControl: '0' };
  const put = async (actor, path, value, allowed) => {
    const result = await bucket(actor).upload(path, Buffer.from(value), options);
    assert.equal(!result.error, allowed, 'upload permission ' + path.split('/')[0]);
  };
  const read = async path => {
    const url = bucket(founder).getPublicUrl(path).data.publicUrl;
    const response = await fetch(url, { cache: 'no-store' });
    assert.ok(response.ok);
    return response.text();
  };
  await put(founder, logo, 'branding', true);
  await put(founder, file(b), 'sibling', true);
  await put(manager, file(a), 'local', true);
  await put(manager, file(c), 'other', false);
  await put(staff, file(a) + '.staff', 'staff', false);
  assert.ok((await bucket(manager).update(file(a), Buffer.from('updated'), options)).data);
  assert.equal(await read(file(a)), 'updated');
  for (const path of [file(b), logo]) {
    assert.ok((await bucket(manager).update(path, Buffer.from('blocked'), options)).error);
    const result = await bucket(manager).remove([path]);
    assert.equal(result.data?.length ?? 0, 0);
  }
  assert.equal(await read(logo), 'branding');
  assert.equal(await read(file(b)), 'sibling');
  assert.equal((await bucket(manager).remove([file(a)])).data?.length, 1);
  assert.equal((await bucket(founder).remove([file(b), logo])).data?.length, 2);
  console.log('Storage upload, public URLs, replacement and deletion passed');
}

export async function checkGuests({ sql, app, a, b }) {
  const tables = sql(`INSERT INTO public.tables (restaurant_id,name,capacity)
    SELECT '${a}',gen_random_uuid()::text,2 FROM generate_series(1,2) RETURNING id`).split('\n');
  let cookie = '';
  const post = async (route, body, status) => {
    const response = await fetch(app + 'customer/session/' + route, {
      method: 'POST', headers: { 'Content-Type': 'application/json', cookie }, body: JSON.stringify(body),
    });
    assert.equal(response.status, status, 'guest ' + route);
    if (status === 200) {
      const proof = response.headers.getSetCookie().find(value => value.startsWith('coorder_guest='));
      assert.ok(proof?.includes('HttpOnly'));
      cookie = proof.split(';')[0];
    }
    return response.json();
  };
  const check = async (party, status) => {
    const params = new URLSearchParams({ restaurantId: a, sessionId: party.sessionId });
    const response = await fetch(app + 'customer/orders/session-info?' + params, { headers: { cookie } });
    assert.equal(response.status, status, 'session ownership');
  };
  const request = { restaurantId: a, tableId: tables[0] };
  const first = await post('create', request, 200);
  await check(first, 200);
  const second = await post('create', { ...request, tableId: tables[1] }, 200);
  assert.ok(first.sessionId !== second.sessionId && first.sessionCode !== second.sessionCode);
  await check(first, 403);
  await post('create', request, 403);
  const join = { restaurantId: a, sessionId: first.sessionId, passcode: first.sessionCode };
  assert.ok((await post('join', join, 200)).tableId === tables[0]);
  await check(second, 403);
  await post('join', { ...join, sessionId: second.sessionId }, 401);
  await post('join', { ...join, restaurantId: b }, 404);
  await check(first, 200);
  assert.ok((await post('join', { ...join, sessionId: second.sessionId, passcode: second.sessionCode }, 200)).tableId === tables[1]);
  sql("UPDATE public.orders SET status='completed' WHERE table_id='" + tables[0] + "'");
  await post('join', join, 400);
  console.log('Guest HTTP joins, wrong party, wrong branch and closed ticket passed');
}

export async function checkPlatform({ api, apikey, password, sql }) {
  // A separate synthetic operator. No real account or service key is used.
  const { randomUUID } = await import('node:crypto');
  const id = randomUUID();
  const email = id + '@example.invalid';
  sql(`INSERT INTO auth.users(id,email,aud,role,instance_id,encrypted_password,
    email_confirmed_at,created_at,updated_at,confirmation_token,recovery_token,email_change_token_new,
    email_change,raw_app_meta_data,raw_user_meta_data) VALUES
    ('${id}','${email}','authenticated','authenticated','00000000-0000-0000-0000-000000000000',
    extensions.crypt('${password}',extensions.gen_salt('bf')),now(),now(),now(),'','','','',
    '{"provider":"email","providers":["email"]}','{}');
    INSERT INTO public.platform_admins(user_id,email) VALUES ('${id}','${email}')`);
  const client = createClient(api, apikey, { auth: { persistSession: false, autoRefreshToken: false } });
  const login = await client.auth.signInWithPassword({ email,password });
  assert.ok(!login.error, 'platform password login');
  async function access(actor, expected) {
    const { data, error } = await actor.rpc('check_is_platform_admin');
    assert.ok(!error, 'platform access query');
    assert.equal(data, expected, 'platform access');
    const rows = await actor.from('platform_admins').select('id').eq('user_id', id);
    assert.equal(rows.data?.length, expected ? 1 : 0);
  }
  await access(client, false);
  const enrolled = await client.auth.mfa.enroll({ factorType: 'totp' });
  assert.ok(!enrolled.error, 'local TOTP enrollment');
  const factorId = enrolled.data.id;
  assert.match(factorId, /^[a-f0-9-]{36}$/);
  const code = requireWeb('speakeasy').totp({ secret: enrolled.data.totp.secret, encoding: 'base32' });
  const verified = await client.auth.mfa.challengeAndVerify({ factorId, code });
  assert.ok(!verified.error, 'local TOTP verification');
  await access(client, false);
  // Raw binding is refused; only the audited database procedure may set it.
  assert.throws(() => sql(`UPDATE public.platform_admins SET mfa_factor_id='${factorId}' WHERE user_id='${id}'`));
  const setFactor = (factor, reference) => sql(`SELECT public.approve_platform_admin_factor('${id}',
    ${factor ? `'${factor}'` : 'NULL'},'pilot-operator','${reference}')`);
  setFactor(factorId, 'b2-approve');
  await access(client, true);
  assert.ok(!(await client.auth.refreshSession()).error, 'refresh');
  await access(client, true);
  const { data: { session } } = await client.auth.getSession();
  const previous = sessionClient(api, apikey, session);
  assert.ok(!(await client.auth.signOut()).error);
  await access(previous, false);
  // Sign in again with the approved factor. Use the next TOTP window so the
  // earlier code is not replayed.
  assert.ok(!(await client.auth.signInWithPassword({ email, password })).error, 'second login');
  await access(client, false);
  await wait((30 - (Date.now() / 1000) % 30) * 1000 + 500);
  const nextCode = requireWeb('speakeasy').totp({ secret: enrolled.data.totp.secret, encoding: 'base32' });
  assert.ok(!(await client.auth.mfa.challengeAndVerify({ factorId, code: nextCode })).error, 'second TOTP');
  await access(client, true);
  // Removal revokes every session, including this approved one and its refresh token.
  setFactor(null, 'b2-remove');
  await access(client, false);
  assert.ok((await client.auth.refreshSession()).error, 'removal revokes refresh');
  const events = sql(`SELECT string_agg(action || ':' || sessions_revoked, ',' ORDER BY created_at)
    FROM public.platform_admin_factor_events WHERE user_id='${id}'`);
  assert.equal(events.trim(), 'approved:0,removed:1', 'factor events audited');
  console.log('Platform password denial, audited TOTP approval, refresh, logout and revoking removal passed');
}
