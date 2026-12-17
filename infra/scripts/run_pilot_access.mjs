// Disposable B2 stack only. Commits synthetic identities for HTTP tests.
// Stop the dedicated stack with --no-backup after running this file.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';

const extra = process.argv.includes('--boundaries') ? await import('./pilot_boundaries.mjs') : null;
const api = 'http://127.0.0.1:55431';
const app = 'http://127.0.0.1:3146/api/v1/';
assert.equal(process.env.API_URL, api);
const apikey = process.env.ANON_KEY;
assert.ok(apikey);
for (const [container, port, local] of [['db', 5432, 55432], ['kong', 8000, 55431]]) {
  const ports = execFileSync('docker', ['port', 'supabase_' + container + '_coorder-b2-local', port + '/tcp'], { encoding: 'utf8' });
  assert.ok(ports.split('\n').some(line => ['0.0.0.0:', '127.0.0.1:'].some(host => line === host + local)));
}

function sql(input) {
  return execFileSync('psql', ['-XqAt', '-v', 'ON_ERROR_STOP=1',
    'postgresql://postgres:postgres@127.0.0.1:55432/postgres'], {
    input, encoding: 'utf8', env: { PATH: process.env.PATH },
  }).trim();
}

const fixture = readFileSync('infra/test_data/pilot_branch_fixture.sql', 'utf8').trimEnd();
assert.ok(fixture.endsWith('ROLLBACK;'));
assert.equal(sql('SELECT count(*) FROM auth.users'), '0', 'Requires a fresh disposable stack');
const password = randomBytes(24).toString('hex');
sql(fixture.slice(0, -'ROLLBACK;'.length) + `
  WITH seats AS (
    INSERT INTO public.tables (restaurant_id,name,capacity)
    SELECT id,'T1',2 FROM public.restaurants WHERE subdomain IN ('pilot-b','pilot-c')
    RETURNING id,restaurant_id
  )
  INSERT INTO public.orders (restaurant_id,table_id,session_id,total_amount)
  SELECT restaurant_id,id,gen_random_uuid(),0 FROM seats;
  INSERT INTO public.users (id,email,restaurant_id,role)
    SELECT m.user_id,u.email,r.id,CASE WHEN m.role='branch_general_manager' THEN 'manager' ELSE 'owner' END
    FROM public.organization_members m JOIN auth.users u ON u.id=m.user_id
    JOIN public.organization_restaurants o ON o.organization_id=m.organization_id
    JOIN public.restaurants r ON r.id=o.restaurant_id WHERE r.subdomain='pilot-a';
  UPDATE auth.users u SET encrypted_password=extensions.crypt('${password}',extensions.gen_salt('bf')),
    created_at=now(),updated_at=now(),email_confirmed_at=now(),confirmation_token='',recovery_token='',email_change_token_new='',email_change='',
    instance_id='00000000-0000-0000-0000-000000000000',raw_user_meta_data='{}',
    raw_app_meta_data=jsonb_build_object('provider','email','providers',ARRAY['email'],
      'restaurant_id',p.restaurant_id,'role',p.role)
    FROM public.users p WHERE p.id=u.id;
  COMMIT;
`);
const [a,b,c] = sql('SELECT id FROM public.restaurants ORDER BY subdomain').split('\n');
const active = 'owner/organization/active-branch';
const settings = 'restaurant/settings';
const exportPath = 'owner/finance/monthly/export?year=2026&month=12';

async function login(role) {
  const email = sql(`SELECT u.email FROM auth.users u JOIN public.users p ON p.id=u.id
    LEFT JOIN public.organization_members m ON m.user_id=u.id WHERE coalesce(m.role,p.role)='${role}'`);
  const response = await fetch(api + '/auth/v1/token?grant_type=password', {
    method: 'POST', headers: { apikey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(response.status, 200, role + ' login');
  const session = await response.json();
  const cookie = 'sb-127-auth-token=base64-' + Buffer.from(JSON.stringify(session)).toString('base64url');
  return {
    client: extra?.sessionClient(api, apikey, session),
    async logout() {
      const res = await fetch(api + '/auth/v1/logout?scope=local', {
        method: 'POST', headers: { apikey, Authorization: 'Bearer ' + session.access_token },
      });
      assert.ok(res.ok, 'staff sign-out');
    },
    async web(path, status, branch, switchTo) {
      const res = await fetch(app + path, {
        method: switchTo ? 'PUT' : 'GET',
        headers: { cookie: cookie + (branch ? '; x-coorder-active-branch=' + branch : ''), 'Content-Type': 'application/json' },
        body: switchTo ? JSON.stringify({ restaurant_id: switchTo }) : undefined,
        redirect: 'error',
      });
      assert.equal(res.status, status, role + ' ' + path);
      if (switchTo) assert.equal((res.headers.get('set-cookie') ?? '').includes('x-coorder-active-branch='), status === 200);
      return res;
    },
    async orders(branch, count) {
      const res = await fetch(api + '/rest/v1/orders?select=restaurant_id', {
        headers: { apikey, Authorization: 'Bearer ' + session.access_token, 'x-soder-active-restaurant-id': branch },
      });
      assert.equal(res.status, 200);
      const rows = await res.json();
      assert.equal(rows.length, count, role + ' visible orders');
      assert.ok(rows.every(row => row.restaurant_id === branch));
    },
  };
}
const founder = await login('founder_full_control');
await founder.web(active, 200, a, b);
assert.equal((await (await founder.web(active, 200, b)).json()).restaurant_id, b);
await founder.web(active, 403, b, c);
await founder.web(settings, 200, b);
await founder.web(exportPath, 200, b);
await founder.orders(a, 2);
await founder.orders(b, 1);
await founder.orders(c, 0);
const manager = await login('branch_general_manager');
await manager.web(active, 200, a, a);
await manager.web(active, 403, a, b);
assert.equal((await (await manager.web(active, 200, b)).json()).restaurant_id, a);
await manager.web(settings, 200, a);
await manager.web(exportPath, 403, a);
await manager.orders(a, 2);
await manager.orders(b, 0);
const staff = await login('server');
await staff.orders(a, 2);
await staff.orders(b, 0);
await staff.web(settings, 403, a);
await staff.web(exportPath, 403, a);
await extra?.checkStorage({ founder, manager, staff, sql, a, b, c });
const verifyRevocation = await extra?.watchOrders({ manager, staff, founder, sql, a, b });
const revoked = await login('founder_operations');
sql("UPDATE public.organization_members SET is_active=false WHERE role='branch_general_manager'");
await verifyRevocation?.();
for (const actor of [manager, revoked]) {
  await actor.orders(a, 0);
  await actor.web(active, 401, a);
  await actor.web(settings, 401, a);
  await actor.web(exportPath, 403, a);
}
assert.equal((await fetch(app + active, { headers: { cookie: 'x-coorder-active-branch=' + a } })).status, 401);
await extra?.checkGuests({ sql, app, a, b });
await extra?.checkPlatform({ api, apikey, password, sql });
console.log('B2 signed-in branch, legacy settings, export, direct order and revocation checks passed');
