# B2 · Branch access and revocation

**Waiting for installed-device and environment evidence, 2026-12-18.** Initial B2 commit `040fa97`, follow-up `b94ea83` and the [crash and factor follow-up](#crash-root-cause-and-factor-approval--2026-12-18). Keep service on hold. Use only disposable stacks with synthetic accounts. Never run the fixtures against a linked project.

## What changed

A revoked user with a retained owner profile and a stale restaurant claim could resolve the old branch. The [initial forward migration](../../supabase/migrations/20261218000000_validate_live_branch_access.sql) and canonical SQL now validate the current organization assignment and shop scope, or the current employee assignment for branch staff. A supplied invalid Swift header yields no effective branch. A stale web cookie falls back only within current scope. A profile lookup failure cannot grant a role from token metadata. Failed permission reads cannot silently grant defaults.

The Swift client now requires a successful branch list RPC. It restores only a saved ID in that list and ignores switches outside the list. Branch operations are limited to operational founders, scoped general managers and eligible legacy staff. Finance and accounting remain organization workflows. Profile edits are limited to name and photo. The two-factor secret is unavailable to ordinary clients.

## Original B2 results at `040fa97`

| Check | Observed |
| --- | --- |
| [Low-privilege SQL](../../infra/test_data/pilot_access_check.sql) | Authenticated founder saw A+B and could not select C. A-only manager could update service orders and see one branch's storage metadata. An obsolete C assignment was filtered. After deactivation the same session could neither update orders nor see storage objects. |
| Employee and guest | Staff could read A and update their own name, could not read owner organization data or promote themselves and lost order access after deactivation. Anonymous party one saw only its own order and could not update party two. Denied writes left guest counts unchanged. |
| [Signed-in HTTP](../../infra/scripts/run_pilot_access.mjs) | Real local Auth sessions, Next.js and PostgREST. Populated A, B and C. Founder switched to B, could access settings and export, and could not switch to C. Manager could use A settings, could not switch to B or export. Staff could not access settings or export. Manager's existing cookie and access token lost access after revocation. A branch cookie alone gave 401. |
| Regression | 30 migrations replayed. Canonical bootstrap passed, with the final scope policy applied via the forward migration on the bootstrap stack. B1 partition assertions and public menu and session smoke passed. Web passed 135 tests in 33 suites, type checking and lint. Xcode simulator passed 49 tests, including saved branch removal. |

During the first guest assertion a disposable Supabase Postgres 17.6 process exited with signal 11 and recovered. The platform-admin SELECT policies for orders and items now target authenticated callers only. Subsequent guest checks passed on both stacks and three consecutive repeats on the bootstrap stack. The cause was later [reproduced and isolated](#crash-root-cause-and-factor-approval--2026-12-18).

## Follow-up results · 2026-12-18

The [follow-up migration](../../supabase/migrations/20261218010000_pilot_events_media_mfa.sql) pairs with the [release prerequisites](08_supabase_release_pipeline.md#b2-rollout-prerequisites). No hosted service was changed.

| Area | Local evidence |
| --- | --- |
| Events | Both listeners subscribed to partitioned orders and items but received zero changes on local wal2json, even with publication via the root. [Branch signals](../../supabase/sql/10_branch_core/order_signals.sql) now carry only a restaurant ID and a timestamp. A manager and staff subscriber received A updates and item changes, with B and C populated. A manager received nothing after revocation while staff continued. The founder switched channels from A to B. Staff sign-out stopped both delivery and direct order reads using the old token. |
| Cold start | An early update was missed just after joining on a fresh stack. The final run observed a signal within the first one-second probe after replication and subscriptions registered. The client fetches immediately, reconciles on each connection and ignores responses from a previous branch. A channel join alone is insufficient evidence of delivery. |
| Storage | A server-role employee could initially upload directly. With the fix, real Storage requests allowed manager upload, replacement and deletion for A. Staff upload, C upload and manager modification of sibling and organization files were denied. Original public bytes were checked after denied operations. Only public assets belong in this bucket. |
| Guests | A session ID alone used to retrieve a party's code. A host-only, HttpOnly proof now binds the browser to one party for up to 12 hours. Fresh creation and valid join issue it. Switching parties replaces it. Tests covered session details, same-party reload, attempted reuse by another party, mixed codes, foreign branch and a closed ticket. After expiry or a host change, rescan and join with the party code. |
| Platform | Local Auth denied a password-only administrator, denied an unapproved TOTP factor, accepted the approved factor, preserved authorization on refresh and removed it on approval removal or logout. The web challenge encrypts credentials and rechecks authority before setting session cookies. Handler tests mock CAPTCHA and provider responses. No external CAPTCHA or hosted recovery was exercised. |
| Regression | All 31 migrations replayed. The blank bootstrap and repeated rollback checks passed. 20 consecutive runs of the guest assertion completed without the earlier crash. All 20 runs passed again with the final live-session restrictions on the bootstrap stack. Local logical restore and comparison passed in 3.33 seconds before those last restrictions. Web passed 143 tests in 36 suites, TypeScript, lint, production build and public smoke. |
| Swift | 50 simulator tests passed without skips. The Swift SDK signed into local Auth, read and updated A, restored the guest count and received no B rows or write results. B's count was unchanged. Realtime switch and sign-out evidence came from the JS subscriber test. |

## Crash root cause and factor approval · 2026-12-18

| Area | Local evidence |
| --- | --- |
| Crash cause | Reproduced on demand with Supabase Postgres 17.6.1.106. The backend gets signal 11 when a privileged session (`postgres` or `supabase_admin`) switches to `anon`, `authenticated` or `service_role` and is then denied EXECUTE on a function. This happens with a direct call or inside an RLS policy. It also reproduced in an empty database using only the built-in `pg_read_file`. Clearing `supautils.hint_roles` turns the crash into an ordinary `permission denied`, as does removing the `supautils` session preload. The fault is in that image's permission-hint feature, not in project SQL. The same denied call through PostgREST (`authenticator` session) returned a clean 42501. The original guest crash ran as `postgres` with `SET ROLE anon` against an orders policy that called `is_platform_admin()`. |
| Reachable triggers | 85 policies on 37 tables were declared for PUBLIC but called helpers that `anon` cannot execute. Anonymous API reads of those tables failed with 401 "permission denied for function" instead of an RLS denial. The [policy migration](../../supabase/migrations/20261218030000_scope_member_policies_to_authenticated.sql) scopes them to `authenticated`. Signed-in behavior is unchanged. Anonymous reads now return empty results. The only anonymous policies that now apply are the intended ones: scoped public menu, category and gallery reads, anonymous feedback insert and employee self-reads, which require a user ID. The [grant check](../../infra/test_data/policy_function_grants_check.sql) fails on any reachable gap and passed after the change. |
| Factor binding | Previously any approved administrator could rebind any administrator's `mfa_factor_id`, including their own, through the platform UPDATE policy. The [factor migration](../../supabase/migrations/20261218020000_audited_platform_factor_approval.sql) refuses every direct change, including from the database owner. `approve_platform_admin_factor` is executable only from trusted database access. It requires an operator and an independent verification reference. It accepts only the user's own verified TOTP factor and refuses inactive administrators and unchanged approvals. Replacement or removal revokes all of the user's Auth sessions. Every change is written to the append-only `platform_admin_factor_events` table, which API roles cannot read. |
| Regression | All 33 migrations replayed from empty. The canonical bootstrap applied on a separate blank stack. Both paths had identical roles for all 180 policies and identical factor triggers and privileges. The [factor checks](../../infra/test_data/platform_factor_approval_check.sql), grant check and existing access assertions passed on both paths. The updated [platform boundary](../../infra/scripts/pilot_boundaries.mjs) passed against local Auth: raw binding was refused, approval was audited, refresh and logout behaved as before, and removal revoked the live session and its refresh token. Through PostgREST, anonymous reads of the retargeted tables returned 200 with no rows. The Next.js, Realtime, storage, guest HTTP and Swift runners were not repeated. |

Never call a denied function from a privileged session after `SET ROLE` on an affected image. Assert with `has_function_privilege` instead. A role switch made through Studio role impersonation or a Realtime authorization path could still crash the database if a new policy reintroduces a gap. Run the grant check on every candidate.

## Reproduce in isolation

1. Follow the [A3 sandbox setup](first_pilot_local_baseline.md). Use a clean copy with dependencies, a loopback Swift plist, no linked project and only local synthetic credentials. Use project ID `coorder-b2-local`, API port 55431, database port 55432 and Next.js port 3146. Use a restricted network because Docker may bind all interfaces. Keep TOTP enabled. Include Realtime by running `supabase start -x studio,imgproxy,mailpit,logflare,vector,edge-runtime,supavisor,postgres-meta` on a fresh stack.
2. Before seeding, run the [rollback assertions](../../infra/test_data/pilot_access_check.sql) with LOCAL_DB set to the disposable loopback URL. Repeat against the canonical bootstrap on a separate blank stack. Setup is privileged. Access checks switch to authenticated and anonymous roles.

```sh
psql -X "$LOCAL_DB" -v ON_ERROR_STOP=1 \
  -v pilot_assertions=infra/test_data/pilot_access_check.sql \
  -f infra/test_data/pilot_branch_fixture.sql
```

3. Start Next.js with local credentials, a random local JWT_SECRET and the A3 development flags. From the disposable root use Node 22, psql and the local Docker socket. Export only local API_URL and ANON_KEY to the test runner. Use a dedicated simulator UDID in SIM_ID. The [HTTP runner](../../infra/scripts/run_pilot_access.mjs) commits synthetic rows, so use an empty database each run. The [extended checks](../../infra/scripts/pilot_boundaries.mjs) require the local publication and TOTP support. Read the first delivery timing separately from role checks. The [Swift runner](../../infra/scripts/run_pilot_swift_access.sh) rotates the synthetic staff password and exercises the simulator-only SDK test. Keep all test logs private.

Run the factor and grant checks the same way. Both are read-only or roll back.

```sh
psql -X "$LOCAL_DB" -v ON_ERROR_STOP=1 -f infra/test_data/platform_factor_approval_check.sql
psql -X "$LOCAL_DB" -v ON_ERROR_STOP=1 -f infra/test_data/policy_function_grants_check.sql
```

```sh
node infra/scripts/run_pilot_access.mjs --boundaries
infra/scripts/run_pilot_swift_access.sh
```

4. Run the separate customer smoke seed and test. Stop the smoke server. Remove only the two disposable stacks with `supabase stop --no-backup` from each workdir. Delete the dedicated simulator and discard private results. Never upload local environments, cookies, OTPs or dumps.

## Before closing B2

- On a signed, installed iPad, verify first delivery, app background and resume, disconnect and reconnect, switching during an in-flight read, revocation and sign-out. Confirm old channels cannot display or print another branch's work. Check printer behavior with multiple items in one commit. A simulator and a JS subscription cannot sign off physical behavior.
- Confirm the candidate publication and Auth grants. Exercise operator enrollment, real CAPTCHA, MFA rejection, audited approval and recovery with a replacement factor through `approve_platform_admin_factor`, refresh and logout on the intended environment. Independently verify privileged operator coverage, including business owners, before live use. The new mandatory factor gate targets platform administrators.
- Confirm the candidate database image and its `supautils` settings. Rerun the [crash reproduction](#crash-root-cause-and-factor-approval--2026-12-18) on an isolated clone of that version. If it still crashes, obtain a fixed image or a provider-approved change to `supautils.hint_roles`. Restrict role impersonation by operators until then. Inspect restricted diagnostics for past signal 11 events. Exercise concurrent writes in B9 because updates for a branch share a single signal row. The signal is a refresh hint and does not prove that a ticket reached the kitchen.
- Confirm the A2 ledger and A3 upgrade. Review legacy accounts with no assignment history, dual roles and hard-deleted memberships. Reconcile ambiguous mappings explicitly. Only update clients after checking prior-client behavior and the [rollout sequence](08_supabase_release_pipeline.md#b2-rollout-prerequisites). Preserve the B1 restore requirement.
