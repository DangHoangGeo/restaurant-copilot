// Disposable B4 stack only (project coorder-b4-local). Commits synthetic data.
// Proves menu, checkout and table turnover boundaries over HTTP against a real
// database. Stop the stack with --no-backup afterwards.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

const api = 'http://127.0.0.1:55471';
const origin = 'http://127.0.0.1:3148';
const app = origin + '/api/v1/';
const container = 'supabase_db_coorder-b4-local';
assert.equal(process.env.API_URL, api);
const apikey = process.env.ANON_KEY;
assert.ok(apikey);
for (const [name, port, local] of [['db', 5432, 55472], ['kong', 8000, 55471]]) {
  const ports = execFileSync('docker', ['port', 'supabase_' + name + '_coorder-b4-local', port + '/tcp'], { encoding: 'utf8' });
  assert.ok(ports.split('\n').some(line => ['0.0.0.0:', '127.0.0.1:'].some(host => line === host + local)));
}

// A reset restarts PostgREST; owner routes fail closed until it answers.
for (let attempt = 0; ; attempt++) {
  const ready = await fetch(api + '/rest/v1/', { headers: { apikey } }).then(r => r.ok, () => false);
  if (ready) break;
  assert.ok(attempt < 60, 'REST API ready');
  await new Promise(resolve => setTimeout(resolve, 500));
}

function sql(input) {
  return execFileSync('docker', ['exec', '-i', '-e', 'PGPASSWORD=postgres', container,
    'psql', '-XqAt', '-v', 'ON_ERROR_STOP=1', '-h', '127.0.0.1', '-U', 'postgres', '-d', 'postgres'], {
    input, encoding: 'utf8',
  }).trim();
}
const one = query => sql(query + ';');
const rows = query => (one(query) || '').split('\n').filter(Boolean);

// ── Seed: pilot fixture, committed, with signed-in staff for branch A ─────
const fixture = readFileSync('infra/test_data/pilot_branch_fixture.sql', 'utf8').trimEnd();
assert.ok(fixture.endsWith('ROLLBACK;'));
assert.equal(one('SELECT count(*) FROM auth.users'), '0', 'Requires a fresh disposable stack');
const password = randomBytes(24).toString('hex');
sql(fixture.slice(0, -'ROLLBACK;'.length) + `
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
const [a, b, c] = rows('SELECT id FROM public.restaurants ORDER BY subdomain');
const org = one("SELECT organization_id FROM public.organization_restaurants WHERE restaurant_id='" + a + "'");

async function signIn() {
  const email = one(`SELECT u.email FROM auth.users u JOIN public.organization_members m ON m.user_id=u.id
    WHERE m.role='founder_full_control' AND m.organization_id='${org}'`);
  const response = await fetch(api + '/auth/v1/token?grant_type=password', {
    method: 'POST', headers: { apikey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(response.status, 200, 'founder sign-in');
  const session = await response.json();
  return 'sb-127-auth-token=base64-' + Buffer.from(JSON.stringify(session)).toString('base64url');
}
const founderCookie = await signIn();
async function founder(method, path, body, status = 200) {
  const response = await fetch(app + path, {
    method, redirect: 'error',
    headers: { cookie: founderCookie, origin, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  assert.equal(response.status, status, method + ' ' + path + ' ' + text.slice(0, 200));
  return text ? JSON.parse(text) : null;
}

// A guest phone: its own cookie jar, like a separate private browser.
function guest() {
  let cookie = '';
  async function call(method, path, body) {
    const response = await fetch(app + path, {
      method, redirect: 'error',
      headers: { 'Content-Type': 'application/json', origin, cookie },
      body: body ? JSON.stringify(body) : undefined,
    });
    const proof = response.headers.getSetCookie().find(value => value.startsWith('coorder_guest='));
    if (proof) cookie = proof.split(';')[0];
    return { status: response.status, body: await response.json().catch(() => null) };
  }
  return {
    call,
    async seat(restaurantId, tableId) {
      const res = await call('POST', 'customer/session/create', { restaurantId, tableId, guests: 2 });
      this.restaurantId = restaurantId;
      this.sessionId = res.body?.sessionId;
      return res;
    },
    order(items, restaurantId = this.restaurantId, sessionId = this.sessionId) {
      return call('POST', 'customer/orders/create', { restaurantId, sessionId, items });
    },
    info(sessionId = this.sessionId, restaurantId = this.restaurantId) {
      const params = new URLSearchParams({ restaurantId, sessionId });
      return call('GET', 'customer/orders/session-info?' + params);
    },
    check(sessionId = this.sessionId, restaurantId = this.restaurantId) {
      const params = new URLSearchParams({ restaurantId, sessionId });
      return call('GET', 'customer/session/check?' + params);
    },
  };
}

const table = branch => one(`INSERT INTO public.tables (restaurant_id,name,capacity)
  VALUES ('${branch}','B4-'||substr(gen_random_uuid()::text,1,8),4) RETURNING id`);
const itemCount = branch => Number(one(`SELECT count(*) FROM public.order_items WHERE restaurant_id='${branch}'`));
const ticketSnapshot = branch => one(`SELECT coalesce(string_agg(id||':'||quantity||':'||price_at_order||':'||status, ',' ORDER BY id),'')
  FROM public.order_items WHERE restaurant_id='${branch}'`);
const results = [];
const pass = line => { results.push(line); console.log('PASS ' + line); };

// ── 1. Shared dish reaches A and B through the real sync ─────────────────
const sharedItem = one(`WITH cat AS (
    INSERT INTO public.organization_menu_categories (organization_id,name_en,name_ja,name_vi)
    VALUES ('${org}','Ramen','ラーメン','Mì ramen') RETURNING id),
  item AS (
    INSERT INTO public.organization_menu_items (organization_id,category_id,name_en,name_ja,name_vi,
      description_en,description_ja,description_vi,price)
    SELECT '${org}',id,'Shoyu ramen','醤油ラーメン','Mì ramen shoyu','Soy broth','醤油スープ','Nước dùng shoyu',1000 FROM cat
    RETURNING id),
  size AS (
    INSERT INTO public.organization_menu_item_sizes (organization_id,organization_menu_item_id,size_key,name_en,name_ja,name_vi,price)
    SELECT '${org}',id,'L','Large','大盛り','Lớn',1200 FROM item)
  INSERT INTO public.organization_menu_item_toppings (organization_id,organization_menu_item_id,name_en,name_ja,name_vi,price)
  SELECT '${org}',id,'Chashu','チャーシュー','Thịt xá xíu',150 FROM item RETURNING organization_menu_item_id`);
await founder('PATCH', 'owner/organization/shared-menu/items/' + sharedItem, { description_en: 'Rich soy broth' });
const branchDish = branch => one(`SELECT id FROM public.menu_items WHERE restaurant_id='${branch}' AND organization_menu_item_id='${sharedItem}'`);
const ramenA = branchDish(a);
const ramenB = branchDish(b);
assert.ok(ramenA && ramenB && ramenA !== ramenB);
assert.equal(one(`SELECT count(*) FROM public.menu_items WHERE restaurant_id='${c}' AND organization_menu_item_id IS NOT NULL`), '0');
pass('shared dish synced to A and B only, each with its own copy');

// ── 2. Branch B keeps its own price through later shared syncs ───────────
const dishState = id => one(`SELECT price::numeric(12,2)||'|'||price_overridden||'|'||coalesce(description_en,'') FROM public.menu_items WHERE id='${id}'`);
await founder('PUT', `owner/menu/menu-items/${ramenB}?branchId=${b}`, { price: 1300 });
assert.equal(dishState(ramenB), '1300.00|true|Rich soy broth');
await founder('PATCH', 'owner/organization/shared-menu/items/' + sharedItem, { price: 1050, description_en: 'Richer soy broth' });
assert.equal(dishState(ramenA), '1050.00|false|Richer soy broth');
assert.equal(dishState(ramenB), '1300.00|true|Richer soy broth');
await founder('PUT', `owner/menu/menu-items/${ramenB}?branchId=${b}`, { price: 1050 });
assert.equal(dishState(ramenB), '1050.00|false|Richer soy broth');
await founder('PUT', `owner/menu/menu-items/${ramenB}?branchId=${b}`, { price: 1300 });
assert.equal(dishState(ramenB), '1300.00|true|Richer soy broth');
pass('B price 1300 survives a shared change to 1050; A follows; matching the shared price clears the mark');

// ── 3. Guest menu shows each branch's price, translation and options ─────
async function menuDish(branch, id) {
  const res = await fetch(app + 'customer/menu?restaurantId=' + branch, { headers: { origin } });
  assert.equal(res.status, 200);
  const payload = await res.json();
  const categories = payload.categories ?? payload.data?.categories ?? payload;
  const dish = categories.flatMap(category => category.menu_items ?? []).find(item => item.id === id);
  assert.ok(dish, 'dish on guest menu');
  return dish;
}
const shownA = await menuDish(a, ramenA);
const shownB = await menuDish(b, ramenB);
assert.equal(Number(shownA.price), 1050);
assert.equal(Number(shownB.price), 1300);
assert.equal(shownA.name_ja, '醤油ラーメン');
assert.equal(shownA.description_ja, '醤油スープ');
assert.deepEqual(shownA.menu_item_sizes.map(size => [size.size_key, size.name_ja, Number(size.price)]), [['L', '大盛り', 1200]]);
assert.deepEqual(shownA.toppings.map(t => [t.name_ja, Number(t.price)]), [['チャーシュー', 150]]);
pass('guest menu: A 1050 and B 1300, Japanese name, description, size and topping');

// ── 4. Correct branch, table, size and topping reach checkout ────────────
const sizeL = one(`SELECT id FROM public.menu_item_sizes WHERE menu_item_id='${ramenA}' AND size_key='L'`);
const chashu = one(`SELECT id FROM public.toppings WHERE menu_item_id='${ramenA}'`);
const phoA = one(`SELECT id FROM public.menu_items WHERE restaurant_id='${a}' AND name_en='Pho'`);
const tableA = table(a);
const party1 = guest();
const seat1 = await party1.seat(a, tableA);
assert.equal(seat1.status, 200);
const firstSend = await party1.order([
  { menuItemId: ramenA, quantity: 1, menu_item_size_id: sizeL, topping_ids: [chashu] },
  { menuItemId: phoA, quantity: 2 },
]);
assert.equal(firstSend.status, 200, JSON.stringify(firstSend.body));
assert.equal(Number(firstSend.body.totalAmount), 1200 + 150 + 2 * 900);
const firstOrder = firstSend.body.orderId;
assert.equal(one(`SELECT table_id||'|'||restaurant_id FROM public.orders WHERE id='${firstOrder}'`), tableA + '|' + a);
assert.deepEqual(rows(`SELECT menu_item_id||'|'||coalesce(menu_item_size_id::text,'-')||'|'||coalesce(nullif(array_to_string(topping_ids,','),''),'-')||'|'||quantity||'|'||price_at_order
  FROM public.order_items WHERE order_id='${firstOrder}' ORDER BY price_at_order DESC`),
  [`${ramenA}|${sizeL}|${chashu}|1|1350.00`, `${phoA}|-|-|2|900.00`]);
pass('A table ticket: large ramen with chashu 1350 + 2 pho 900 = 3150');

// ── 5. B's dishes and session stay out of A's checkout ───────────────────
const beforeIsolation = itemCount(a) + itemCount(b);
const crossDish = await party1.order([{ menuItemId: ramenB, quantity: 1 }, { menuItemId: phoA, quantity: 1 }]);
assert.equal(crossDish.status, 409);
assert.deepEqual(crossDish.body.unavailableItemIds, [ramenB]);
assert.equal((await party1.order([{ menuItemId: phoA, quantity: 1 }], b)).status, 403);
assert.equal(itemCount(a) + itemCount(b), beforeIsolation);
pass("B's dish refused at A's checkout by name, nothing written; A's party cannot write to B");

// ── 6. Weekday follows the branch clock ──────────────────────────────────
// Kiritimati (UTC+14) and Pago Pago (UTC-11) are always on different days.
const isoDay = zone => ({ Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 })[
  new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: zone }).format(new Date())];
const ahead = isoDay('Pacific/Kiritimati');
assert.notEqual(ahead, isoDay('Pacific/Pago_Pago'));
one(`UPDATE public.menu_items SET weekday_visibility=ARRAY[${ahead}] WHERE id='${ramenA}'`);
one(`UPDATE public.restaurants SET timezone='Pacific/Kiritimati' WHERE id='${a}'`);
assert.equal((await party1.order([{ menuItemId: ramenA, quantity: 1 }])).status, 200);
one(`UPDATE public.restaurants SET timezone='Pacific/Pago_Pago' WHERE id='${a}'`);
const offDay = await party1.order([{ menuItemId: ramenA, quantity: 1 }]);
assert.equal(offDay.status, 409);
assert.deepEqual(offDay.body.unavailableItemIds, [ramenA]);
one(`UPDATE public.restaurants SET timezone='Asia/Tokyo' WHERE id='${a}'`);
one(`UPDATE public.menu_items SET weekday_visibility=ARRAY[1,2,3,4,5,6,7] WHERE id='${ramenA}'`);
pass('weekday: accepted on the branch day, refused when the branch clock is on another day');

// ── 7. Sell out the last bowl during an open cart ────────────────────────
const ticketsBefore = ticketSnapshot(a);
const bBefore = ticketSnapshot(b);
const outcomes = { accepted: 0, refused: 0 };
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
// [guest waits, manager waits] in ms: either side leads, whatever the server's speed.
for (const [guestWaits, managerWaits] of [[0, 0], [0, 400], [0, 5], [600, 0], [15, 0], [0, 150], [60, 0], [150, 0]]) {
  await founder('PUT', `owner/menu/menu-items/${ramenA}?branchId=${a}`, { available: true });
  const before = itemCount(a);
  const [send] = await Promise.all([
    wait(guestWaits).then(() =>
      party1.order([{ menuItemId: ramenA, quantity: 1 }, { menuItemId: phoA, quantity: 1 }])),
    wait(managerWaits).then(() =>
      founder('PUT', `owner/menu/menu-items/${ramenA}?branchId=${a}`, { available: false })),
  ]);
  if (send.status === 200) {
    outcomes.accepted++;
    assert.equal(itemCount(a), before + 2, 'whole cart accepted');
  } else {
    assert.equal(send.status, 409);
    assert.deepEqual(send.body.unavailableItemIds, [ramenA]);
    assert.equal(itemCount(a), before, 'nothing written on refusal');
    outcomes.refused++;
    const rest = await party1.order([{ menuItemId: phoA, quantity: 1 }]);
    assert.equal(rest.status, 200, 'rest of the cart sends');
    assert.equal(itemCount(a), before + 1);
  }
  const shown = await menuDish(a, ramenA);
  assert.equal(shown.available, false, 'guest menu shows it sold out');
}
assert.ok(outcomes.refused > 0, 'at least one round refused the sold-out bowl');
assert.ok(outcomes.accepted > 0, 'at least one round sent before the sell-out');
const ticketsAfter = ticketSnapshot(a);
assert.ok(ticketsBefore.split(',').every(row => ticketsAfter.includes(row)), 'earlier tickets unchanged');
assert.equal(ticketSnapshot(b), bBefore);
assert.equal(one(`SELECT available FROM public.menu_items WHERE id='${ramenB}'`), 't');
pass(`sell-out race x8 (${outcomes.accepted} accepted whole, ${outcomes.refused} refused by name then rest sent); earlier tickets and B unchanged`);

// ── 7b. Selling a shared dish is each branch's own choice ───────────────
// The owner's screen reads this workspace back before it claims a change.
async function workspaceDish(branch, id) {
  const workspace = await founder('GET', 'owner/branch-menu/workspace?branchId=' + branch);
  return workspace.categories.flatMap(category => category.menu_items).find(dish => dish.id === id);
}
await founder('PUT', `owner/menu/menu-items/${ramenA}?branchId=${a}`, { available: false });
assert.equal((await workspaceDish(a, ramenA)).available, false);
assert.equal((await workspaceDish(b, ramenB)).available, true);
assert.equal((await menuDish(b, ramenB)).available, true, 'guests at B can still order it');
await founder('PATCH', 'owner/organization/shared-menu/items/' + sharedItem, { price: 1060, available: true });
const hiddenA = await workspaceDish(a, ramenA);
const ownB = await workspaceDish(b, ramenB);
assert.equal(hiddenA.available, false, 'a shared save does not put a hidden dish back on sale');
assert.deepEqual([Number(hiddenA.price), Number(hiddenA.company_price.price)], [1060, 1060]);
assert.deepEqual([Number(ownB.price), Number(ownB.company_price.price)], [1300, 1060]);
assert.deepEqual(ownB.company_price.sizes, { L: 1200 });
// Asking through the wrong branch changes neither copy.
await founder('PUT', `owner/menu/menu-items/${ramenB}?branchId=${a}`, { available: false }, 404);
assert.equal((await workspaceDish(b, ramenB)).available, true);
assert.equal(ticketSnapshot(a), ticketsAfter, 'accepted tickets unchanged by menu edits');
await founder('PUT', `owner/menu/menu-items/${ramenA}?branchId=${a}`, { available: true });
pass('hidden at A only: B keeps selling at its own 1300, a shared save keeps A hidden, tickets unchanged');

// ── 8. Close A's seating and seat another party ──────────────────────────
one(`UPDATE public.orders SET status='completed' WHERE session_id='${party1.sessionId}'`);
const closed = await party1.check();
assert.equal(closed.status, 200);
assert.equal(closed.body.sessionStatus, 'expired');
const afterClose = await party1.order([{ menuItemId: phoA, quantity: 1 }]);
assert.equal(afterClose.status, 409);
assert.equal(afterClose.body.code, 'SESSION_CLOSED');
const party2 = guest();
const seat2 = await party2.seat(a, tableA);
assert.equal(seat2.status, 200);
assert.equal(seat2.body.isNewSession, true);
assert.notEqual(party2.sessionId, party1.sessionId);
const fresh = await party2.info();
assert.equal(fresh.status, 200);
assert.equal((fresh.body.order?.items ?? fresh.body.order?.order_items ?? []).length, 0, 'new seating starts empty');
assert.equal(Number(fresh.body.order?.total_amount ?? 0), 0);
assert.equal((await party2.info(party1.sessionId)).status, 403, 'no access to previous party history');
assert.equal((await party2.order([{ menuItemId: phoA, quantity: 1 }], a, party1.sessionId)).status, 403);
assert.equal((await party1.info(party2.sessionId)).status, 403, 'previous party cannot see the new seating');
assert.equal((await party1.order([{ menuItemId: phoA, quantity: 1 }], a, party2.sessionId)).status, 403);
const join = await party2.call('POST', 'customer/session/join',
  { restaurantId: a, sessionId: party1.sessionId, passcode: seat1.body.sessionCode });
assert.equal(join.status, 400, 'closed seating cannot be joined, even with its code');
pass('turnover: closed seating expired; new party starts empty with no read or write access to the previous one, and vice versa');

// ── 9. Simultaneous scans of an empty table ──────────────────────────────
const tableS = table(a);
const scanners = Array.from({ length: 8 }, guest);
const scans = await Promise.all(scanners.map(phone => phone.seat(a, tableS)));
const created = scans.filter(res => res.status === 200 && res.body.isNewSession === true).length;
const active = Number(one(`SELECT count(*) FROM public.orders WHERE table_id='${tableS}' AND status IN ('new','serving')`));
console.log('simultaneous scans:', JSON.stringify({ statuses: scans.map(res => res.status), created, active }));
assert.equal(active, 1, 'one active seating per table');
assert.equal(created, 1, 'one phone opened the seating');
assert.ok(scans.every(res => res.status === 200 ? res.body.sessionId === scans.find(r => r.status === 200).body.sessionId : res.status === 403));
pass('8 simultaneous scans: one seating opened, the others must join with its code');

console.log(JSON.stringify({ b4: 'local pass', checks: results.length, run: randomUUID().slice(0, 8) }));
