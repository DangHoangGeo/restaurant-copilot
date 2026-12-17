# B1 · Restore and future order coverage

**Waiting for hosted evidence.** The 2026-12-17 local rehearsal used A3 `6d75b4e` plus B1 changes. Keep live intake on hold. Never run the fixture, dump or restore scripts against a restaurant database.

## Reproduce locally

Use a clean environment with local Docker Desktop, free port 55432, Python 3.13, Supabase CLI 2.95.2, PostgreSQL client 18.3 and Deno 2.9.9. Run from the repository root with no linked project or inherited database settings.

```sh
python3 infra/scripts/run_pilot_recovery.py
deno check --no-lock supabase/functions/create-monthly-partitions/index.ts
deno lint supabase/functions/create-monthly-partitions/*.ts
deno test --no-lock --allow-net=127.0.0.1 infra/scripts/pilot_partition_alert.test.mjs
```

The [drill](../../infra/scripts/run_pilot_recovery.py) creates a randomly named local Supabase database stack, applies the canonical bootstrap, runs rollback checks, then commits synthetic data only in that stack. It restores a logical dump into a new database on the same local server. Temporary files and the stack are removed on exit. If interrupted, verify the generated project ID before removing only that stack.

For the migration path use the [A3 replay procedure](first_pilot_local_baseline.md) with all 29 migrations. Before seeding, substitute `infra/test_data/pilot_partition_check.sql` for the order assertion. The test deliberately expects exactly four months of initial coverage on a clean installation.

## Observed locally

- Restore from a completed archive through [manifest comparison](../../infra/test_data/pilot_restore_manifest.sql) took **3.10 seconds**. The source was idle. Both orders, the one completed ¥1,000 cash receipt, item, totals, public table counts, Auth user count, memberships, branch scopes, public policies, table grants and routine grants matched. Changing the restored receipt to ¥999 failed comparison as expected. No snapshot rows were missing. The maximum lost interval remains unknown.
- An unfiltered restore failed on the platform-generated GraphQL wrapper grant. The drill omits only that wrapper's function ACL from the restore list. Roles are shared between databases. Platform recovery, GraphQL access, stored files, provider configuration, secrets, reconnect time and service availability remain unverified.
- The first maintenance-created month originally allowed direct anonymous and authenticated reads. The [forward migration](../../supabase/migrations/20261217000000_protect_order_partitions.sql) protects existing children and changes future creation. Fresh bootstrap and migration replay passed the [same regression](../../infra/test_data/pilot_partition_check.sql). Both parents had four months attached. A missing month was detected, an orphan rejected, two children created and zero recreated on retry. Both tables accepted writes immediately before and at Tokyo midnight and the UTC boundary at 09:00 JST. Storage uses UTC. Business reporting stays on Japan time.
- The [alert test](../../infra/scripts/pilot_partition_alert.test.mjs) used simulated RPC responses and a real loopback webhook. Missing coverage and RPC failure returned 500 and alerted. Healthy calls, bad input and unauthorized calls sent no alerts. The deployed scheduler and operator delivery still need a drill.

## Rollout and monitoring

1. Confirm the A2 ledger and inspect existing child bounds, owners and direct consumers. Use a quiet window for the forward migration. It takes table locks with a three-second lock timeout. On contention let the transaction roll back and retry off peak. Never undo protection by restoring direct client grants.
2. Deploy the updated function before any monitor uses `mode=check`. Earlier versions ignore this parameter and can write. Preserve internal authentication and store secrets only in the authorized scheduler. Confirm the previous order client still writes through parent tables.
3. Prime both parents with `?monthsAhead=4` before service. Use that same parameter for the monthly maintenance invocation on the 15th at 03:00 UTC. The extra month preserves three future months across rollover. The existing default of three alone leaves a gap until the next run.
4. Independently schedule `?mode=check&monthsAhead=3` daily and after rollout. Verify a healthy response for both tables. Monitor non-2xx responses, timeouts, absent daily checks and missing monthly successes outside the function. A job that never starts cannot send its own alert. Verify the webhook destination and on-call acknowledgement with a synthetic isolated failure. Never detach a live partition to test alerts.
5. On failure inspect attachment and bounds before repair. Rerun maintenance only for absent children. Escalate conflicts or wrong bounds to the database owner. If current writes are uncertain, pause intake, reconcile existing tickets and use runbook D before reopening.

## Evidence needed to close

Obtain the owner's maximum acceptable interruption and loss interval in writing before the hosted drill. Engineering records a restricted dated report with the verified build and migration ledger, backup timestamp and recovery point, isolated restore target, elapsed time through usable service, latest recoverable accepted write, source cutoff and reconciliation. Measure the gap from the recovery point to cutoff using known writes. An idle interval cannot prove a loss bound. Compare both measurements against the agreed limits.

Include per-branch counts, latest receipts, yen totals, access tests with actual low-privilege identities, object availability, schedule history, missed-run detection, alert delivery and acknowledgement. Keep only a sanitized reference and pass/fail on the board. Any discrepancy or unknown keeps B1 open.
