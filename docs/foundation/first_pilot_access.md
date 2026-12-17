# B2 · Branch access and revocation

**Partial local evidence, 2026-12-18.** Candidate `f9d231c` plus B2 working changes. Keep service on hold. Use only disposable stacks with synthetic accounts. Never run the fixtures against a linked project.

## What changed

A revoked user with a retained owner profile and a stale restaurant claim could resolve the old branch. The [forward migration](../../supabase/migrations/20261218000000_validate_live_branch_access.sql) and canonical SQL now validate the current organization assignment and shop scope, or the current employee assignment for branch staff. A supplied invalid Swift header yields no effective branch. A stale web cookie falls back only within current scope. A profile lookup failure cannot grant a role from token metadata. Failed permission reads cannot silently grant defaults.

The Swift client now requires a successful branch list RPC. It restores only a saved ID in that list and ignores switches outside the list. Branch operations are limited to operational founders, scoped general managers and eligible legacy staff. Finance and accounting remain organization workflows. Profile edits are limited to name and photo. The two-factor secret is unavailable to ordinary clients.

## Results

| Check | Observed |
| --- | --- |
| [Low-privilege SQL](../../infra/test_data/pilot_access_check.sql) | Authenticated founder saw A+B and could not select C. A-only manager could update service orders and see one branch's storage metadata. An obsolete C assignment was filtered. After deactivation the same session could neither update orders nor see storage objects. |
| Employee and guest | Staff could read A and update their own name, could not read owner organization data or promote themselves and lost order access after deactivation. Anonymous party one saw only its own order and could not update party two. Denied writes left guest counts unchanged. |
| [Signed-in HTTP](../../infra/scripts/run_pilot_access.mjs) | Real local Auth sessions, Next.js and PostgREST. Populated A, B and C. Founder switched to B, could access settings and export, and could not switch to C. Manager could use A settings, could not switch to B or export. Staff could not access settings or export. Manager's existing cookie and access token lost access after revocation. A branch cookie alone gave 401. |
| Regression | 30 migrations replayed. Canonical bootstrap passed, with the final scope policy applied via the forward migration on the bootstrap stack. B1 partition assertions and public menu and session smoke passed. Web passed 135 tests in 33 suites, type checking and lint. Xcode simulator passed 49 tests, including saved branch removal. |

During the first guest assertion a disposable Supabase Postgres 17.6 process exited with signal 11 and recovered. The platform-admin SELECT policies for orders and items now target authenticated callers only. Subsequent guest checks passed on both stacks and three consecutive repeats on the bootstrap stack. Root cause remains unknown. Recheck against the candidate server version and inspect restricted database diagnostics before service.

## Reproduce

1. Follow [A3](first_pilot_local_baseline.md) in a clean copy. Use only the local Docker socket on an isolated host. Use project ID `coorder-b2-local`, API port 55431 and database port 55432. Confirm both ports and Next.js port 3146 are free. Local Supabase may publish ports on all interfaces. Restrict network access. Run the A3 migration replay with the B2 candidate.
2. Before seeding, run the following command from the repository root. Repeat on the separate canonical bootstrap stack with its own loopback URL. The fixture owner sets up rows and changes assignments. Assertions switch to authenticated and anon roles and the transaction rolls back.

```sh
psql -X "$LOCAL_DB" -v ON_ERROR_STOP=1 \
  -v pilot_assertions=infra/test_data/pilot_access_check.sql \
  -f infra/test_data/pilot_branch_fixture.sql
```

3. Start Next.js in the migration copy using the A3 local smoke environment, local API URL and port 3146. Use Node 22 with psql in PATH. Supply only the local API_URL and ANON_KEY from the private CLI status output to the following command. The script requires empty Auth and restaurant tables. It creates disposable password logins, uses normal sign-in and exercises the clients with their own sessions. It commits fixtures for HTTP visibility.

```sh
node infra/scripts/run_pilot_access.mjs
```

4. Run the existing public smoke with its separate seed. Stop Next.js and remove only these stacks with `supabase stop --no-backup` in their respective workdirs. Discard temporary environment files. Never publish test passwords, cookies, tokens or dumps.

## Before closing B2

- **Events.** The replayed local `supabase_realtime` publication had zero tables. No event delivery was proven. Confirm intended publication and partition routing in isolation. Require positive A delivery, no B or C delivery to the A-only subscriber and no delivery after revocation, switch or sign-out. Validate old channels are removed on the installed iPad.
- **Storage.** The restaurant uploads bucket is public. The SQL check covers object metadata visibility. Verify upload, replacement, deletion and object URLs separately. Keep private records out of public media. Check organization paths as well as branch paths.
- **Authentication.** Verify privileged MFA enforcement, recovery, sign-out, token refresh and session invalidation on the actual candidate. A hidden MFA seed and a request without an auth cookie do not prove these. Test guest session switching over HTTP and signed-device order writes separately.
- **Rollout.** Verify A2 and A3, back up and rehearse the migration before deploying clients. Review retained legacy profiles without any membership or employee history, dual-role accounts and hard-deleted memberships. The compatibility path still honors a legacy profile with no corresponding assignment history. An organization assignment takes precedence when both models exist. Preserve revocation history and reconcile ambiguous accounts explicitly. Verify older clients use named profile columns and the branch RPC before rollout. If a check fails, keep intake paused and repair forward without reopening stale claims.
