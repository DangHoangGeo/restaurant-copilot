# Supabase Release Pipeline

## Goal

Keep Supabase releases safe enough that future teams and AI agents can ship schema changes without guessing which SQL belongs to a blank bootstrap and which SQL belongs to a live rollout.

## Environment Model

- local feature work
  - disposable local Supabase stack
  - validate both canonical bootstrap and migration replay
- `staging` branch
  - deploys to the staging Supabase project
  - used to verify migrations against a shared environment before production
- `main` branch
  - deploys to the production Supabase project
  - should only receive schema changes that already passed local validation and staging rollout

## Canonical Rule

- `supabase/bootstrap.sql`
  - blank-project truth
  - used for resets, local validation, and canonical review
- `supabase/migrations/*`
  - live rollout history
  - used for staging and production deployment

Do not deploy `supabase/bootstrap.sql` directly to a long-lived staging or production database.

## GitHub Actions Contract

Every database PR or merge that targets `staging` or `main` must prove four things:

1. web tests still pass
2. the canonical bootstrap still succeeds on a blank local Supabase stack
3. the forward-only migration path still succeeds on a blank local Supabase stack
4. the app can still execute a minimal public end-to-end smoke flow against that migrated stack

The smoke flow should stay intentionally small and stable:

- public restaurant homepage data
- public branch menu resolution
- customer session creation

Do not turn the infra pipeline into a large UI regression suite.

## Deployment Contract

Pushes to long-lived release branches should deploy automatically:

- push to `staging`
  - apply `supabase/migrations/*` to the staging database
  - deploy all Edge Functions to the staging project
- push to `main`
  - apply `supabase/migrations/*` to the production database
  - deploy all Edge Functions to the production project

Use GitHub environments named `staging` and `production` so approvals, protections, and secrets can differ without changing workflow code.

## Required GitHub Environment Secrets

Both `staging` and `production` environments should define:

- `SUPABASE_DB_URL`
  - direct Postgres connection string for `supabase db push`
  - Postgres connection string for `supabase db push`
  - direct Postgres is preferred when the runner can reach it
  - Supabase Session pooler on port `5432` is acceptable for IPv4-only runners
  - do not use the transaction pooler on port `6543` for schema migrations
  - the project ref embedded in this URL must match `SUPABASE_PROJECT_ID`
- `SUPABASE_PROJECT_ID`
  - Supabase project ref used for Edge Function deploys
- `SUPABASE_ACCESS_TOKEN`

## Migration Rules For Future Work

When a schema or RLS behavior changes:

1. update the final state in `supabase/sql/*`
2. add one forward-only migration in `supabase/migrations/*`
3. keep the migration focused on one concern
4. never edit an already-applied migration in place
5. keep destructive cleanup for a later migration after compatibility has been proven

The current initial rollout file is:

- `supabase/migrations/20260422000000_initial_foundation.sql`

It was rendered from the canonical baseline with:

- `infra/scripts/render_initial_supabase_migration.py`

Treat it as the first immutable release artifact once staging or production has applied it.

## Release Safety Rules

- never run ad-hoc dashboard SQL against staging or production without back-porting it into version control
- never merge a database change that only updates `supabase/migrations/*` but not `supabase/sql/*`
- never merge a database change that only updates the canonical baseline when a live environment must be upgraded in place
- never let Edge Function deploys run ahead of schema changes they depend on
- prefer staging verification before production release even when both deploy automatically

## End-To-End Test Rule

The CI smoke flow exists to verify the service contract, not every page.

Keep it:

- seed-driven
- local-stack only
- public-path first
- deterministic
- fast enough to run on every PR to release branches

If the smoke test becomes slow or flaky, simplify it instead of deleting it.

## A3 scheduler check

Supabase CLI 2.95.2 rejects a function's `schedule` key in the project TOML before database startup. The TOML comments preserve intended UTC times only. Neither deploying the functions nor parsing their config proves a scheduler exists.

| Function | Intended UTC schedule | Verify before pilot |
| --- | --- | --- |
| purge-expired-booking-pii | Daily at 18:00 | Authenticated invocation, last success and expiry behavior on synthetic bookings |
| create-monthly-partitions | 15th of each month at 03:00 with `?monthsAhead=4` | Authenticated invocation, last success and attached partitions through month +3 for both tables |

Check each environment for an existing authorized scheduler before provisioning one. Avoid duplicate jobs. Preserve internal authentication and never put credentials in TOML or evidence. Verify missed-run alerts in B1. No live schedule was changed by the local config correction.

Follow the [B1 rollout sequence](first_pilot_recovery.md#rollout-and-monitoring) before enabling the independent daily coverage check. Older function versions ignore the check parameter and perform maintenance.

## B2 rollout prerequisites

The [B2 continuation](first_pilot_access.md) changes both authentication and delivery. Verify these on an isolated clone before scheduling a release.

1. Confirm Supabase Auth supports TOTP enrollment and verification, the database has Auth session and factor records with compatible columns, and the migration role can manage the existing `supabase_realtime` publication. Check for any existing raw ticket publications independently. This migration adds only `order_refresh_signals`.
2. Identify each active platform administrator, independently verify their TOTP enrollment and establish an audited recovery operator. Protect the factor mapping and never copy seeds or OTPs into release records. **Every administrator starts blocked by the new database policy until their verified factor is approved.** Arrange the approval window and trusted database access before applying the migration. Do not depend on the existing platform UI to bootstrap itself.
3. Apply the forward migrations through `20261218030000` during a quiet window. Bind each approved factor with `public.approve_platform_admin_factor(user_id, factor_id, operator, verification_reference)` from trusted database access. Direct updates to `mfa_factor_id` are refused. The procedure checks ownership and verified TOTP status and records each change in `platform_admin_factor_events`. Use a ticket or record ID as the reference, never personal data, seeds or OTPs. A password, an unapproved factor and a previously signed-out session must all fail. For recovery, verify identity independently, then approve the replacement factor with the same procedure. This revokes all of the user's sessions. Pass NULL to remove approval. Do not weaken the gate for recovery.
4. On the candidate database image, run the [policy grant check](../../infra/test_data/policy_function_grants_check.sql) and the [signal 11 reproduction](first_pilot_access.md#crash-root-cause-and-factor-approval--2026-12-18) on an isolated clone. If the image still crashes, do not use dashboard role impersonation until the image or its `supautils.hint_roles` setting is corrected with the provider. After the policy migration, anonymous reads of member, finance and platform tables return no rows instead of 401 errors. Confirm that no client relied on that error.
5. Release the compatible web and Swift clients before pilot service. Configure a strong server-only JWT_SECRET for encrypted pending challenges. End existing guest service first. Old guest links alone no longer authorize reads or writes. Verify new party creation, same-browser reload, passcode join and add-on ordering. Check approved admin login and logout, role revocation, signal delivery and manual reconciliation. If any check fails, keep intake paused and repair forward.
