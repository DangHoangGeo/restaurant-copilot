// Disposable B5 stack only (project coorder-b5-local). Commits synthetic data.
// Runs the runbook's two-round exercise over HTTP against a real database:
// lost answers, parallel retries, intentional repeats, changed contents,
// older clients, a failed job dispatch, close retries and send/close races.
// Every case asserts exact before/after counts. Stop the stack with
// --no-backup afterwards.
//
// Expects two Next.js servers built from the candidate: 127.0.0.1:3149 with
// jobs skipped, and 127.0.0.1:3150 whose job queue is an unreachable local
// address (QSTASH_TOKEN set, QSTASH_URL=http://127.0.0.1:9).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

const api = 'http://127.0.0.1:55481';
const servers = { main: 'http://127.0.0.1:3149', failingQueue: 'http://127.0.0.1:3150' };
const container = 'supabase_db_coorder-b5-local';
assert.equal(process.env.API_URL, api);
const apikey = process.env.ANON_KEY;
assert.ok(apikey);
for (const [name, port, local] of [['db', 5432, 55482], ['kong', 8000, 55481]]) {
  const ports = execFileSync('docker', ['port', 'supabase_' + name + '_coorder-b5-local', port + '/tcp'], { encoding: 'utf8' });
  assert.ok(ports.split('\n').some(line => ['0.0.0.0:', '127.0.0.1:'].some(host => line === host + local)));
}
// A reset restarts PostgREST. Wait until its schema cache has the B5
// function: anonymous callers are then refused (401/403) rather than told
// it does not exist (404).
for (let attempt = 0; ; attempt++) {
  const ready = await fetch(api + '/rest/v1/rpc/submit_customer_order_round', {
    method: 'POST', headers: { apikey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_restaurant_id: randomUUID(), p_session_id: randomUUID(),
      p_submission_id: randomUUID(), p_items: [], p_source: 'guest' }),
  }).then(r => r.status === 401 || r.status === 403, () => false);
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
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// ── Seed: pilot fixture with a signed-in staff member at branch A ────────
const fixture = readFileSync('infra/test_data/pilot_branch_fixture.sql', 'utf8').trimEnd();
assert.ok(fixture.endsWith('ROLLBACK;'));
assert.equal(one('SELECT count(*) FROM auth.users'), '0', 'Requires a fresh disposable stack');
const password = randomBytes(24).toString('hex');
sql(fixture.slice(0, -'ROLLBACK;'.length) + `
  UPDATE auth.users u SET encrypted_password=extensions.crypt('${password}',extensions.gen_salt('bf')),
    created_at=now(),updated_at=now(),email_confirmed_at=now(),confirmation_token='',recovery_token='',email_change_token_new='',email_change='',
    instance_id='00000000-0000-0000-0000-000000000000',raw_user_meta_data='{}',
    raw_app_meta_data=jsonb_build_object('provider','email','providers',ARRAY['email'],
      'restaurant_id',p.restaurant_id,'role',p.role)
    FROM public.users p WHERE p.id=u.id;
  COMMIT;
`);
const a = one("SELECT id FROM public.restaurants WHERE subdomain='pilot-a'");
// The runbook fixture: ¥900 bowl plus a ¥100 topping, no further charges.
one(`UPDATE public.restaurants SET tax=0 WHERE id='${a}'`);
const bowl = one(`SELECT id FROM public.menu_items WHERE restaurant_id='${a}' AND name_en='Pho'`);
const egg = one(`SELECT id FROM public.toppings WHERE menu_item_id='${bowl}'`);
const BOWL = [{ menuItemId: bowl, quantity: 1, topping_ids: [egg] }];

// The iPad closes a bill with a direct update as signed-in staff.
const staffEmail = one(`SELECT u.email FROM auth.users u JOIN public.users p ON p.id=u.id WHERE p.role='server' AND p.restaurant_id='${a}'`);
const staffToken = await fetch(api + '/auth/v1/token?grant_type=password', {
  method: 'POST', headers: { apikey, 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: staffEmail, password }),
}).then(r => r.json()).then(body => body.access_token);
assert.ok(staffToken, 'staff sign-in');
async function staffClose(orderId, { subtotal, discount = 0 }) {
  const response = await fetch(api + '/rest/v1/orders?id=eq.' + orderId, {
    method: 'PATCH',
    headers: { apikey, Authorization: 'Bearer ' + staffToken, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({
      status: 'completed', payment_method: 'cash', discount_amount: discount,
      tax_amount: 0, tip_amount: 0, total_amount: subtotal - discount, updated_at: new Date().toISOString(),
    }),
  });
  const body = await response.json().catch(() => null);
  return { status: response.status, rows: Array.isArray(body) ? body.length : 0, code: body?.code };
}

// A guest phone with its own cookie jar.
function guest(server = servers.main) {
  let cookie = '';
  async function call(method, path, body, signal) {
    const response = await fetch(server + '/api/v1/' + path, {
      method, redirect: 'error', signal,
      headers: { 'Content-Type': 'application/json', origin: server, cookie },
      body: body ? JSON.stringify(body) : undefined,
    });
    const proof = response.headers.getSetCookie().find(value => value.startsWith('coorder_guest='));
    if (proof) cookie = proof.split(';')[0];
    return { status: response.status, body: await response.json().catch(() => null) };
  }
  return {
    call,
    get cookie() { return cookie; },
    set cookie(value) { cookie = value; },
    async seat(tableId) {
      const res = await call('POST', 'customer/session/create', { restaurantId: a, tableId, guests: 2 });
      this.sessionId = res.body?.sessionId;
      return res;
    },
    send(items, submissionId, signal) {
      const body = { restaurantId: a, sessionId: this.sessionId, items };
      if (submissionId) body.submissionId = submissionId;
      return call('POST', 'customer/orders/create', body, signal);
    },
  };
}

const newTable = () => one(`INSERT INTO public.tables (restaurant_id,name,capacity)
  VALUES ('${a}','B5-'||substr(gen_random_uuid()::text,1,8),4) RETURNING id`);
// Durable state of one seating: kitchen lines, quantities, total, sends.
function state(sessionId) {
  const [lines, qty, total, sends, rounds, status, orderId] = one(`SELECT
      (SELECT count(*) FROM public.order_items oi WHERE oi.order_id=o.id),
      (SELECT coalesce(sum(oi.quantity),0) FROM public.order_items oi WHERE oi.order_id=o.id),
      o.total_amount::numeric(12,2),
      (SELECT count(*) FROM public.order_submissions s WHERE s.order_id=o.id),
      (SELECT count(DISTINCT oi.submission_id) FROM public.order_items oi WHERE oi.order_id=o.id),
      o.status, o.id
    FROM public.orders o WHERE o.session_id='${sessionId}'`).split('|');
  return { lines: Number(lines), qty: Number(qty), total: Number(total), sends: Number(sends), rounds: Number(rounds), status, orderId };
}
const counts = s => ({ lines: s.lines, qty: s.qty, total: s.total, sends: s.sends, rounds: s.rounds, status: s.status });
const results = [];
function pass(name, before, after) {
  results.push({ name, before, after });
  console.log(`PASS ${name}\n     before ${JSON.stringify(before)}\n     after  ${JSON.stringify(after)}`);
}

// ── 1. Reopening the same seating creates no ticket ──────────────────────
const tableR = newTable();
const party = guest();
assert.equal((await party.seat(tableR)).status, 200);
const s0 = counts(state(party.sessionId));
const reseat = await party.seat(tableR);
assert.equal(reseat.status, 200);
assert.equal(reseat.body.isNewSession, false);
assert.deepEqual(counts(state(party.sessionId)), s0);
assert.deepEqual(s0, { lines: 0, qty: 0, total: 0, sends: 0, rounds: 0, status: 'new' });
pass('reopen the same authorized seating: no ticket', s0, s0);

// ── 2. Lost answer after commit, then the same send twice at once ────────
const round1 = randomUUID();
const lost = await party.send(BOWL, round1); // committed; the phone never sees this
assert.equal(lost.status, 200);
const retries = await Promise.all([party.send(BOWL, round1), party.send(BOWL, round1)]);
assert.deepEqual(retries.map(r => [r.status, r.body.replayed, r.body.submissionId]), [[200, true, round1], [200, true, round1]]);
assert.ok(retries.every(r => Number(r.body.totalAmount) === 1000));
const s1 = counts(state(party.sessionId));
assert.deepEqual(s1, { lines: 1, qty: 1, total: 1000, sends: 1, rounds: 1, status: 'serving' });
pass('lost answer + 2 concurrent retries: one bowl, one kitchen line, ¥1,000', s0, s1);

// ── 3. Connection cut early and late in the request, then two retries ──
// Early: before the body arrives. Late: after the send has usually committed.
const probe = guest();
assert.equal((await probe.seat(newTable())).status, 200);
const probeStart = performance.now();
assert.equal((await probe.send(BOWL, randomUUID())).status, 200);
const sendMs = performance.now() - probeStart;
for (const [label, cutAfterMs] of [['early', 3], ['late', Math.round(sendMs * 0.9)]]) {
  const cutoff = guest();
  assert.equal((await cutoff.seat(newTable())).status, 200);
  const c0 = counts(state(cutoff.sessionId));
  const cutRound = randomUUID();
  const controller = new AbortController();
  const inFlight = cutoff.send(BOWL, cutRound, controller.signal).then(() => ({ answered: true }), error => ({ aborted: error.name }));
  await sleep(cutAfterMs);
  controller.abort();
  const firstAttempt = await inFlight;
  await sleep(1500);
  const landedBeforeRetry = state(cutoff.sessionId).sends;
  const cutRetries = await Promise.all([cutoff.send(BOWL, cutRound), cutoff.send(BOWL, cutRound)]);
  assert.ok(cutRetries.every(r => r.status === 200 && r.body.submissionId === cutRound));
  assert.equal(cutRetries.filter(r => r.body.replayed === false).length, landedBeforeRetry ? 0 : 1);
  const c1 = counts(state(cutoff.sessionId));
  assert.deepEqual(c1, { lines: 1, qty: 1, total: 1000, sends: 1, rounds: 1, status: 'serving' });
  const how = firstAttempt.answered ? 'answered before the cut' : landedBeforeRetry ? 'cut after commit' : 'cut before commit';
  pass(`connection cut ${label} at ${cutAfterMs} ms (${how}) + 2 retries: one bowl`, c0, c1);
}

// ── 4. Six identical requests at the same moment ─────────────────────────
const tableP = newTable();
const burst = guest();
assert.equal((await burst.seat(tableP)).status, 200);
const p0 = counts(state(burst.sessionId));
const burstRound = randomUUID();
const burstReplies = await Promise.all(Array.from({ length: 6 }, () => burst.send(BOWL, burstRound)));
assert.ok(burstReplies.every(r => r.status === 200));
assert.equal(burstReplies.filter(r => r.body.replayed === false).length, 1);
const p1 = counts(state(burst.sessionId));
assert.deepEqual(p1, { lines: 1, qty: 1, total: 1000, sends: 1, rounds: 1, status: 'serving' });
pass('6 identical sends in parallel: one accepted, five replayed', p0, p1);

// ── 5. The same bowl again as a deliberate second round ──────────────────
const round2 = randomUUID();
const second = await party.send(BOWL, round2);
assert.equal(second.status, 200);
assert.equal(second.body.replayed, false);
assert.equal(Number(second.body.totalAmount), 2000);
const s2 = counts(state(party.sessionId));
assert.deepEqual(s2, { lines: 2, qty: 2, total: 2000, sends: 2, rounds: 2, status: 'serving' });
const lineRounds = one(`SELECT string_agg(oi.submission_id::text, ',' ORDER BY oi.created_at)
  FROM public.order_items oi JOIN public.orders o ON o.id=oi.order_id WHERE o.session_id='${party.sessionId}'`);
assert.equal(lineRounds, `${round1},${round2}`);
pass('intentional second round: two bowls, two submission references, ¥2,000', s1, s2);

// ── 6. Changed contents under the first submission are refused ───────────
const changed = await party.send([{ menuItemId: bowl, quantity: 2, topping_ids: [egg] }], round1);
assert.equal(changed.status, 409);
assert.equal(changed.body.code, 'SUBMISSION_CHANGED');
const otherParty = guest();
assert.equal((await otherParty.seat(newTable())).status, 200);
const other0 = counts(state(otherParty.sessionId));
const borrowed = await otherParty.send(BOWL, round1);
assert.equal(borrowed.status, 409, 'another seating cannot reuse a submission');
assert.equal(borrowed.body.code, 'SUBMISSION_CHANGED');
const stranger = guest();
stranger.sessionId = party.sessionId;
assert.equal((await stranger.send(BOWL, round1)).status, 403, 'a retry still needs the guest proof');
assert.deepEqual(counts(state(party.sessionId)), s2);
assert.deepEqual(counts(state(otherParty.sessionId)), other0);
pass('changed contents, another seating or no guest proof under round 1: refused, nothing written', s2, counts(state(party.sessionId)));

// ── 7. Older guest build without submission IDs ──────────────────────────
const legacy = guest();
assert.equal((await legacy.seat(newTable())).status, 200);
const l0 = counts(state(legacy.sessionId));
assert.equal((await legacy.send(BOWL)).status, 200);
assert.equal((await legacy.send(BOWL)).status, 200);
const l1 = counts(state(legacy.sessionId));
assert.deepEqual(l1, { lines: 2, qty: 2, total: 2000, sends: 2, rounds: 2, status: 'serving' });
assert.equal(one(`SELECT string_agg(DISTINCT source, ',') FROM public.order_submissions s JOIN public.orders o ON o.id=s.order_id WHERE o.session_id='${legacy.sessionId}'`), 'guest_legacy');
pass('older build: each request is a new send, recorded as guest_legacy', l0, l1);

// ── 8. Job dispatch fails after the commit ───────────────────────────────
const queueDown = guest(servers.failingQueue);
assert.equal((await queueDown.seat(newTable())).status, 200);
const q0 = counts(state(queueDown.sessionId));
const queueRound = randomUUID();
const firstTry = await queueDown.send(BOWL, queueRound);
assert.equal(firstTry.status, 200, 'accepted although its jobs could not be queued');
assert.equal(firstTry.body.replayed, false);
const retryTry = await queueDown.send(BOWL, queueRound);
assert.equal(retryTry.status, 200);
assert.equal(retryTry.body.replayed, true);
const q1 = counts(state(queueDown.sessionId));
assert.deepEqual(q1, { lines: 1, qty: 1, total: 1000, sends: 1, rounds: 1, status: 'serving' });
pass('job queue unreachable: send accepted once, retry replayed, nothing duplicated', q0, q1);

// ── 9. ¥100 discount, ¥1,900 at the till, confirmation retried ───────────
const order = state(party.sessionId).orderId;
// Audit rows name the monthly partition (orders_YYYY_MM).
const closeTransitions = () => Number(one(`SELECT count(*) FROM public.audit_logs WHERE table_name ~ '^orders(_|$)' AND record_id='${order}'
  AND changes->'new'->>'status'='completed' AND coalesce(changes->'old'->>'status','')<>'completed'`));
const close1 = await staffClose(order, { subtotal: 2000, discount: 100 });
assert.deepEqual([close1.status, close1.rows], [200, 1]);
const close2 = await staffClose(order, { subtotal: 2000, discount: 100 });
assert.deepEqual([close2.status, close2.rows], [200, 1]);
assert.equal(closeTransitions(), 1, 'finalized exactly once');
assert.equal(one(`SELECT total_amount::numeric(12,2)||'|'||discount_amount::numeric(12,2)||'|'||status FROM public.orders WHERE id='${order}'`), '1900.00|100.00|completed');
const s3 = counts(state(party.sessionId));
assert.deepEqual({ ...s3, total: undefined }, { lines: 2, qty: 2, total: undefined, sends: 2, rounds: 2, status: 'completed' });
pass('¥100 discount, ¥1,900 recorded; retried confirmation: one close, two bowls', s2, s3);

// ── 10. After close: a retry still gets its answer, a new send is refused ─
const lateRetry = await party.send(BOWL, round2);
assert.equal(lateRetry.status, 200);
assert.equal(lateRetry.body.replayed, true);
const lateSend = await party.send(BOWL, randomUUID());
assert.equal(lateSend.status, 409);
assert.equal(lateSend.body.code, 'SESSION_CLOSED');
assert.deepEqual(counts(state(party.sessionId)), s3);
pass('after close: retry of round 2 replayed, new send refused visibly, nothing written', s3, counts(state(party.sessionId)));

// ── 11. A send races the close ───────────────────────────────────────────
// A guest send passes through Next.js and the staff close goes straight to
// the REST API, so close delays are spread across the measured send time.
// A negative fraction holds the guest back instead, so the close leads at any speed.
const raceOutcomes = { includedBeforeClose: 0, refusedAfterClose: 0 };
for (const fraction of [-3, -1, -0.3, 0, 0.3, 0.6, 1, 2]) {
  const racer = guest();
  assert.equal((await racer.seat(newTable())).status, 200);
  const started = performance.now();
  assert.equal((await racer.send(BOWL, randomUUID())).status, 200);
  const delay = Math.round(fraction * (performance.now() - started));
  const r0 = state(racer.sessionId);
  // The staff loads the bill now; the guest sends while it is on screen.
  const billed = r0.total;
  const [late, close] = await Promise.all([
    sleep(Math.max(0, -delay)).then(() => racer.send(BOWL, randomUUID())),
    sleep(Math.max(0, delay)).then(() => staffClose(r0.orderId, { subtotal: billed })),
  ]);
  if (late.status === 200) {
    // The late bowl landed first, so the stale bill must not close.
    assert.notEqual(close.status, 200, 'stale bill refused');
    assert.equal(close.code, 'CO412');
    assert.deepEqual(counts(state(racer.sessionId)), { lines: 2, qty: 2, total: 2000, sends: 2, rounds: 2, status: 'serving' });
    const reload = await staffClose(r0.orderId, { subtotal: state(racer.sessionId).total });
    assert.equal(reload.status, 200, 'reloaded bill closes');
    raceOutcomes.includedBeforeClose++;
  } else {
    assert.equal(late.status, 409);
    assert.equal(late.body.code, 'SESSION_CLOSED');
    assert.equal(close.status, 200);
    raceOutcomes.refusedAfterClose++;
  }
  const r1 = state(racer.sessionId);
  assert.equal(r1.status, 'completed');
  assert.equal(r1.total, r1.lines * 1000, 'every bowl billed');
}
const unbilled = one(`SELECT count(*) FROM public.orders o WHERE o.restaurant_id='${a}' AND o.status='completed'
  AND abs(o.total_amount - o.tax_amount + o.discount_amount - (SELECT coalesce(sum(oi.price_at_order*oi.quantity),0)
    FROM public.order_items oi WHERE oi.order_id=o.id AND oi.status<>'canceled')) > 0.01`);
assert.equal(unbilled, '0', 'no closed bill misses an item');
assert.ok(raceOutcomes.includedBeforeClose > 0 && raceOutcomes.refusedAfterClose > 0, JSON.stringify(raceOutcomes));
pass(`send vs close x8 (${raceOutcomes.includedBeforeClose} included then stale bill refused and reloaded, ${raceOutcomes.refusedAfterClose} refused after close); 0 unbilled items`,
  { racesRun: 8 }, { ...raceOutcomes, unbilledClosedOrders: 0 });

console.log(JSON.stringify({ b5: 'local pass', checks: results.length, run: randomUUID().slice(0, 8) }));
