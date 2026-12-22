# A3 · Reproduce the pilot candidate locally

Use a disposable copy of the candidate, excluding ignored configuration and installed dependencies. For a committed revision run `git archive HEAD | tar -x -C "$sandbox"` into an empty directory. Include the reviewed changes explicitly when testing before commit. Confirm no inherited database, payment, telemetry or queue credentials. Never copy the developer's web/.env or SOder/Info.plist. Use unique local Supabase project IDs and confirm that the intended ports are free before startup.

## Web

From the disposable web directory, use Node 22.22.2 and npm 10.9.7 for the observed local baseline. CI uses Node 20. Do not infer CI results from the local run.

1. Install with `npm ci`. Run `npm run test:ci`, `npx tsc --noEmit --incremental false` and `npm run lint`. Use the loopback values below, without Redis or QStash variables. The rate limiter test needs its in-memory fallback.
2. Run `npm run build` with the additional build-only values. Verify exit status and creation of .next/BUILD_ID. These placeholders exercise compilation only. Never use them to serve traffic or test live integrations.

```sh
export NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
export NEXT_PUBLIC_SUPABASE_ANON_KEY=test-anon-key
export SUPABASE_SERVICE_ROLE_KEY=test-service-role-key
export NEXT_PUBLIC_APP_URL=http://127.0.0.1:3000
export NEXT_PUBLIC_ROOT_DOMAIN=localhost
export NEXT_TELEMETRY_DISABLED=1
npm ci
npm run test:ci
npx tsc --noEmit --incremental false
npm run lint
UPSTASH_REDIS_URL=http://127.0.0.1:8079 UPSTASH_REDIS_TOKEN=local-placeholder \
  QSTASH_CURRENT_SIGNING_KEY=local-build-only-current QSTASH_NEXT_SIGNING_KEY=local-build-only-next \
  npm run build
```

## Swift

In the disposable mobile/SOder folder copy [Info.plist.example](../../mobile/SOder/Info.plist.example) to SOder/Info.plist only if absent. The placeholder is enough for isolated unit tests. For a simulator integration run, use only the local stack's public anonymous key. Never put privileged keys into a client. Confirm `xcodebuild -list -project SOder.xcodeproj` shows the SOder scheme. Choose a fresh simulator and export its UDID as SIM_ID.

```sh
xcodebuild -project SOder.xcodeproj -scheme SOder -destination "id=$SIM_ID" \
  -derivedDataPath "$sandbox/DerivedData" -skipPackageUpdates \
  -onlyUsePackageVersionsFromResolvedFile -only-testing:SOderTests test
xcrun xcresulttool get test-results summary --path "$sandbox"/DerivedData/Logs/Test/*.xcresult
```

Confirm the count and branch context, checkout and printing suites. A simulator pass leaves physical print recovery, signed deployment and kitchen reconnect checks open.

## Database

Use [release checks](08_supabase_release_pipeline.md) and the [workflow](../../.github/workflows/release-and-migrate.yml) on isolated stacks. Use separate fresh databases for canonical bootstrap, migration replay and previous release upgrade. Record the exact prior ledger. Use the last evidenced release only as a rehearsal until A2 confirms the actual starting point. Never run baseline SQL against a live environment.

After migration replay, before any smoke seed, run the [pilot fixture](../../infra/test_data/pilot_branch_fixture.sql) with psql against the disposable loopback database. It creates A and B in one organization and C in another, different prices, a scoped manager, inactive member, employee and two guest sessions. It rolls back on completion. Pass a trusted local SQL file via `-v pilot_assertions=path/to/checks.sql` to inspect inside the transaction. The fixture is for database assertions only. Authenticated HTTP and device tests need separate disposable sign-ins in B2.

Run the public smoke separately with actual local stack credentials and the public smoke seed. Keep database keys out of logs. Verify restaurant data, menu and same-party session reuse. The deeper two-round acceptance test remains B5. Stop only stacks created for this run.

From the disposable repository root, set LOCAL_DB to the loopback URL printed by the isolated stack. Use psql with startup files disabled. Run this before seeding each database.

```sh
psql -X "$LOCAL_DB" -v ON_ERROR_STOP=1 \
  -v pilot_assertions=infra/test_data/pilot_order_check.sql \
  -f infra/test_data/pilot_branch_fixture.sql
```

Expect a single ¥1,000 order after the append, a second untouched session and a final ROLLBACK. A failed assertion exits psql and disconnects, discarding all fixture writes. Never include a file that commits. The [order check](../../infra/test_data/pilot_order_check.sql) uses a transaction-local service claim. It tests the write path only. B2 must exercise unprivileged identities separately.

## Local evidence · 2026-12-17

Candidate based on `c9f42ae` plus A3 changes. No remote database, deployment or physical device was used for these checks.

- Web passed 131 tests in 32 suites, type checking, lint and production build. The booking test had aged past its requested date. The payroll mock omitted approval and sales queries. These fixes affect tests only. A build without queue signing placeholders failed during page collection. Supplying Redis variables during tests disabled the fallback under test. Keep those variables scoped to the build. Sentry instrumentation warnings remain.
- Xcode 26.5 ran 48 tests with zero failures on an iPad Pro 11-inch (M5) simulator running iOS 26.5. The simulator was removed after verification.
- Supabase CLI 2.95.2 rejected the function schedule keys before startup. The intended UTC timings are now documented as external jobs. Confirm actual schedules and successful runs in A2 and B1.
- PostgreSQL 17.10 with stand-ins for Supabase Auth and Storage reproduced a missing current order partition on fresh bootstrap. After the fix the rollback check passed on bootstrap, 28 migrations from empty and an upgrade from the four migrations at `7093b74` through the remaining 24. The fresh bootstrap now initializes both parent tables for this month and three more. The candidate migration chain already includes the partition rollout, so this bootstrap correction needs no new rollout SQL. Verify future coverage and child grants separately in B1 and B2.
- Local Supabase passed all three paths with CLI 2.95.2, Docker 20.10.10 and Supabase Postgres 17.6.1.106. Each passed the partition health check through month +3 and order assertion, then returned zero restaurants after rollback. The separate Next.js public smoke passed menu retrieval, session creation and same-party reuse with three guests. Rate limiting was in memory. No signed-device or deployed environment result is implied.

### Repeat the Supabase checks

1. Use two disposable project IDs. For this run the blank project used database port 54322. The replay project used database port 55422 and API port 55421. Use an empty temporary Docker config with the local Docker socket if the desktop credential helper stalls on public images. Keep local service credentials in a private temporary directory.
2. In the blank workdir with an empty migrations directory, run `supabase db start`. From the candidate root run `SUPABASE_DB_URL="$LOCAL_DB" ./infra/scripts/apply_supabase_baseline.sh` and the rollback check above.
3. For the upgrade rehearsal populate the blank workdir migrations directory with the original four SQL files from `git archive 7093b74 supabase/migrations`. The initial migration has since changed. Run `supabase db reset --local --no-seed --yes` in that disposable workdir, add only the later candidate SQL files, then run `supabase migration up --local`. Confirm 24 applied and repeat the rollback check. A2 must confirm the actual deployed ledger before A3 closes.
4. In the replay copy run `supabase start -x studio,imgproxy,mailpit,logflare,vector,realtime,edge-runtime,supavisor,postgres-meta` and `supabase db reset --local --no-seed --yes`. Change LOCAL_DB to this project's database, repeat the rollback check, then follow the workflow seed and smoke steps. Use the local API URL and port 3145 for both Next.js and APP_BASE_URL if 3000 is occupied.
5. Stop the smoke server and run `supabase stop --no-backup` in each disposable workdir. Discard the temporary copies and local credentials.
