import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import { handleMaintenance } from '../../supabase/functions/create-monthly-partitions/handler.ts';

test('coverage monitor alerts locally without repairing or exposing errors', async (t) => {
  const alerts = [];
  const server = createServer(async (request, response) => {
    let body = '';
    for await (const chunk of request) body += chunk;
    alerts.push(JSON.parse(body));
    response.writeHead(204).end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());

  const env = {
    INTERNAL_FUNCTION_SECRET: 'local-only',
    SUPABASE_URL: 'http://127.0.0.1',
    SUPABASE_SERVICE_ROLE_KEY: 'placeholder',
    PARTITION_MAINTENANCE_ALERT_WEBHOOK_URL: 'http://127.0.0.1:' + server.address().port,
  };
  const calls = [];
  const logs = [];
  let result = { data: { healthy: false } };
  const client = {
    rpc: async (name, args) => {
      calls.push([name, args.p_months_ahead]);
      return result;
    },
    from: () => ({ insert: async row => { logs.push(row); return {}; } }),
  };
  const invoke = (query, secret = env.INTERNAL_FUNCTION_SECRET) => handleMaintenance(
    new Request('http://localhost/?' + query, { headers: { 'x-internal-function-secret': secret } }),
    name => env[name], () => client,
  );

  assert.equal((await invoke('mode=check', 'wrong')).status, 401);
  assert.equal((await invoke('monthsAhead=3abc')).status, 400);
  assert.equal((await invoke('mode=unknown')).status, 400);
  assert.equal(calls.length, 0);
  assert.equal(alerts.length, 0);
  assert.equal((await invoke('mode=check')).status, 500);
  assert.deepEqual(calls, [['get_order_partition_health', 3]]);
  assert.equal(alerts[0].metadata.mode, 'check');
  assert.equal(logs[0].level, 'ERROR');

  result = { error: { message: 'private payload' } };
  const failed = await invoke('');
  assert.equal(failed.status, 500);
  assert.equal(alerts.length, 2);
  assert.doesNotMatch(JSON.stringify([alerts, logs, await failed.json()]), /private payload|local-only/);

  result = { data: { healthy: true } };
  assert.equal((await invoke('mode=check')).status, 200);
  result = { data: { success: true, health: { healthy: true } } };
  assert.equal((await invoke('')).status, 200);
  assert.deepEqual(calls.at(-1), ['create_monthly_order_partitions', 3]);
  assert.equal(alerts.length, 2);
});
