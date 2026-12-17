# B3 · Signup, approval and onboarding

**Open, 2026-12-18.** Local rehearsal on disposable stacks only. Retry and resume behavior passes. Vietnamese onboarding copy, shared Wi-Fi limits and middleware locale routing remain open. No hosted service was changed.

## What changed

| Area | Finding | Change |
| --- | --- | --- |
| Approval | Each approval call rewrote every branch subscription from "now". A retry or repeat restarted the trial. With `trial_days: 0` it issued a second paid receipt for a new period. A failure after the organization update left it approved with unverified branches. Re-verifying any branch cleared suspensions on every sibling. An approved organization could be rejected. | [Approval](../../web/lib/server/platform/organization-approvals.ts) now completes only what is missing: create subscriptions where none exist, move the organization to approved once, then verify unverified branches. Retrying finishes an interrupted approval. Existing subscriptions, receipts and suspensions are untouched. Repeats return "already approved" and are audited as `approve_organization_repeat`. Rejecting an approved organization returns 409; suspend branches instead. |
| Onboarding | `onboarding_completed_at` was written before the branch, gallery and menu steps. Any later failure redirected the founder away from setup with incomplete data. A repeated submit after completion deleted and recreated gallery and signature items. | The [onboarding API](../../web/app/api/v1/owner/organization/onboarding/route.ts) marks completion last. A submit after completion returns `alreadyCompleted` without writes. The [page](../../web/app/%5Blocale%5D/(control)/control/onboarding/page.tsx) sends completed founders to the overview in every locale. |
| Rate limiting | When the shared Upstash store was unreachable the limiter threw. Sign-in, signup, guest session creation and guest ordering all returned 500 for the whole outage. | The [limiter](../../web/lib/server/rateLimit.ts) falls back to the per-instance limit and logs the outage at most once a minute per instance. |

## Local evidence

Candidate: `466e378` plus the B3 changes. Supabase CLI 2.95.2, Postgres 17.6.1.106, Node 22.22.2. Next.js ran from a disposable copy with no `.env`, loopback Supabase, Google's published reCAPTCHA test secret and an unreachable placeholder Redis.

| Check | Observed |
| --- | --- |
| [Signup runner](../../infra/scripts/run_pilot_signup.mjs) | Vietnamese signup created one auth user, profile, branch, organization, founder membership and link, and no subscription. Repeating the same submission returned 409 with no new rows. Pending login returned 403 with no session cookie. Pending onboarding was refused. |
| Approval | An operator with an audited, approved TOTP factor approved through the platform API. A failure injected at the organization step returned 500 and left it pending with one trial. The retry approved it. A repeat returned "already approved". One trial existed throughout, its start time unchanged, with zero receipts. One `restaurant_approved` email was queued, only once the branch was verified. A late rejection returned 409. Audit: `approve_organization`, `approve_organization_repeat`. |
| Onboarding | After approval, login led to `/vi/control/onboarding`. A failure injected at the branch step returned 500 and left onboarding open. After logout and login the founder returned to onboarding, saved data was restored, and the resubmit succeeded. A further submit returned `alreadyCompleted`. One shared category existed. Counts were unchanged by every retry. |
| Unit tests | 9 approval cases, including interruption, repeat, a new branch beside a suspended paid one, concurrency and rejection. 3 onboarding route cases and 2 limiter outage cases. The approval cases fail against the previous implementation. Web passed 158 tests in 39 suites, TypeScript, lint and a production build. |
| Store outage | With the production build and unreachable Redis, sign-in requests were served normally and one outage log row was written. Guest session creation, same-party reuse and another party's denial behaved as before. |
| Shared address | From one address, the 21st guest session creation within a minute returned 429, as did the 11th sign-in attempt within 15 minutes. A different leading `X-Forwarded-For` value was counted separately. |

## Open before closing B3

- **Vietnamese onboarding.** On a 375 px phone view the setup screen was almost entirely English: heading, steps, labels, buttons and toasts. Only navigation was translated. The hero card text was unreadable, cream on a light card. The login page side panel was also English. Localize the onboarding copy in all three languages and fix the contrast. Then repeat the phone check in Vietnamese and Japanese.
- **Middleware locale.** `middleware.ts` derives the locale from `req.nextUrl.locale`, which the App Router leaves empty, so it always uses `en`. Every locale-specific rule for `/control`, `/branch`, `/platform`, sign-in pages and legacy redirects is skipped for `/vi` and `/ja`. A completed founder was redirected on `/en/control/onboarding` but not on `/vi` or `/ja`. Pages still enforce sign-in, and the onboarding page now enforces completion itself. Fixing the derivation activates about 40 rules for Vietnamese and Japanese traffic, so it needs its own change and checks.
- **Shared Wi-Fi.** Limits apply per client address and endpoint. Guest session creation, joining and ordering allow 20 requests a minute each. Sign-in allows 10 attempts every 15 minutes. One restaurant network can exceed these at a rush or shift start. Decide limits keyed by guest party or account with a higher address ceiling. Then rehearse a full dining room from one address.
- **Client address.** The limiter keys on the first `X-Forwarded-For` value. It is safe only if the host replaces client-supplied values. Confirm this for the serving host under A2.
- **Approval email.** Branch verification queues a `restaurant_approved` row, but no sender for `email_notifications` exists in this repository. Founders currently learn of approval only by signing in again. Confirm the delivery path or show status on the pending page.
- **Signup interruption.** Registration compensates explicitly for handled failures, but a process crash between steps can leave an auth user without an organization. A retry then fails as an existing email or subdomain. Provide an operator repair path or make creation atomic.
- **Smoke coverage.** The [public smoke](../../infra/scripts/run_customer_public_smoke.mjs) sends no `Origin`, so it passes only against `next dev`, where CSRF checks are off. CI never exercises CSRF on guest paths.
- **Privacy.** A failed sign-in logs the submitted email in metadata. Review under A1.
- Verify across real instances and the configured shared store in the intended environment. Repeat the phone check on the candidate build.

## Reproduce in isolation

Follow the [B2 sandbox setup](first_pilot_access.md#reproduce-in-isolation) with project ID `coorder-b3-local`, API port 55461 and database port 55462. Realtime is not needed. Start Next.js from the disposable copy on `localhost:3147` with loopback Supabase values, `NEXT_PRIVATE_DEVELOPMENT=true`, a random `JWT_SECRET` and Google's published reCAPTCHA test secret. Use a production build to inspect the phone view. The development server's script evaluation is blocked by the content security policy, so pages do not hydrate. A production build also needs placeholder Upstash and QStash values. A placeholder Redis address exercises the outage fallback.

```sh
API_URL=http://127.0.0.1:55461 ANON_KEY=<local anon key> node infra/scripts/run_pilot_signup.mjs
```

The runner commits synthetic rows and requires an empty stack. Reset with `supabase db reset --local --no-seed --yes` between runs and stop with `supabase stop --no-backup`.
