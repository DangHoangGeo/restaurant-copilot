# First pilot · AI agent execution board

**Start here when asked to work toward the first pilot.** Read [AGENTS.md](../../AGENTS.md) first. The [restaurant runbook](16_first_pilot_execution_plan.md) defines the pass criteria and live procedure. This file owns work order, technical instructions, status and handoff. Keep both in Markdown.

**Current state:** A1 awaits deployed exposure review. A2 awaits environment evidence. A3 has a [local baseline](first_pilot_local_baseline.md). Live service is on hold.

**Start B6 local work** ([B5 report](first_pilot_repeats.md), [B4 report](first_pilot_menu.md) and [B3 report](first_pilot_signup.md) await hosted checks) while B2 awaits [installed-device and environment checks](first_pilot_access.md) and A1–A3 and [B1 recovery evidence](first_pilot_recovery.md) are collected. A4 requires a partner and pilot lead.

**Design handoff · 2026-12-21.** UX1 owner web passed [local checks](18_pilot_experience_review.md) at `82bbe1e`. UX2 guest ordering passed [local checks](18_pilot_experience_review.md#ux2-local-result--21-december-2026) and is committed as `0f6d861` on `ux2-guest-ordering`. B4 passed 9/9 and B5 12/12 on that build. Guest sends reconciled exactly through a lost reply, reload, double tap and three rounds. [UX2.1](18_pilot_experience_review.md#ux21-refinement--21-december-2026), uncommitted on top, brings seating, history and invite onto the same paper and fixes the history status refresh, which never ran; two guests at one table reconciled at ¥2,720. Next: review and commit UX2.1, then time the menu cache bypass and check phones and a screen reader on staging. The next design run is UX3 with B6, following the [handoff prompt](ux-review/NEXT_AGENT.md). Pilot gates are unchanged.

## How to run a session

A request such as “Execute the next first-pilot task” means take the first unfinished, unblocked unit below through implementation, verification and handoff. If given several tasks, repeat in order. A planning request leaves application code unchanged.

1. Check the branch, working tree, latest handoff and linked evidence. Respect any in-progress work. Follow the required foundation reading and working summary in AGENTS.md. State the current ID, user outcome and what must remain stable.
2. Read the matching runbook row. Trace the actual caller, data, permissions and failure path. Verify existing behavior before assuming a fix is needed. If it already passes, preserve the proof and avoid unnecessary refactoring.
3. Work on one complete behavior at a time. For a large row, use the numbered steps as separate changes. Keep the parent open until all its conditions pass. Avoid unrelated redesigns, dependency changes or wholesale branch merges.
4. Run the smallest relevant test first, then the affected integration and regression paths. Verify failures leave no unintended rows, messages, receipts or permissions. Follow the [engineering standard](15_product_and_engineering_standard.md) for web, native, SQL and release checks.
5. Update this board with the result, evidence and exact next action. If an external check is missing, continue with the next independent local unit. Surface security or integrity risks promptly. Never manufacture a passing result from code inspection.
6. Keep the scope of the user's authorization. This board alone does not authorize deployment, production writes, access to private records, customer contact, spending or starting service. A push to `main` or `staging` can deploy database and function changes. Keep routine work local or on an authorized development branch.

## Working queue

**State meanings.** Open means work remains. Active means a session has claimed it. Waiting means a named person, device or external result is required. Blocked means a specific failure prevents progress. Verified means the runbook's full pass criteria have dated evidence for the relevant candidate. Record the assignee when work starts. Evidence may be a relative test path plus revision and result, or a safe reference to a restricted record. Leave personal data, tokens, logs, QR images and actual takings outside Git.

Dependencies below control **when to verify** a row. Prepare tests and fixes earlier against disposable fixtures. For example, an unavailable production restore report leaves B1 waiting but need not stop B2–B8 local work. Reopen evidence invalidated by changes to the release, scope, device, network or configuration.

| ID | Deliverable | Needs | State | Assignee / proof |
| --- | --- | --- | --- | --- |
| A1 | Safe failure logging and exposure review | Security owner review | Waiting | Codex local checks, 2026-12-17. [Regression tests](../../web/lib/logging-privacy.test.ts) |
| A2 | Release inventory and environment boundaries | Hosting, database and device evidence | Waiting | Codex, [A2 inventory](first_pilot_release_inventory.md), 2026-12-17 |
| A3 | Reproducible web, database and Swift baseline | Isolated targets confirmed | Waiting | Codex, [local checks](first_pilot_local_baseline.md), 2026-12-17. Confirm deployed starting ledger with A2 |
| A4 | Site agreement and observed baseline | Owner and pilot lead | Open | — |
| B1 | Restore evidence and future order coverage | A2, A3, agreed recovery limits | Waiting | Codex, [local restore and coverage](first_pilot_recovery.md), 2026-12-17. Awaiting limits, hosted restore, scheduler and alert proof |
| B2 | Tenant and role isolation | A3, three-branch fixture | Waiting | Claude, [local B2 checks](first_pilot_access.md), 2026-12-18. Crash cause isolated locally. Signed iPad, environment MFA recovery and candidate image check pending |
| B3 | Signup through approved onboarding | A1, B2 | Open | Claude, [local B3 rehearsal](first_pilot_signup.md), 2026-12-18. Local work complete: retries, locale routing, shared-network limits and translated phone onboarding pass. Hosted check, approval email and signup crash repair open |
| B4 | Menu, QR and seating lifecycle | B2 | Open | Claude, [local B4 rehearsal](first_pilot_menu.md), 2026-12-18. Local work complete: branch prices, branch-clock weekday, sell-out by name with the rest of the cart kept, visible phone notices, turnover and one seating per table pass. Hosted check, staff ticket rule and legacy grant open |
| B5 | Safe retries and intentional repeat rounds | B4 | Open | Claude, [local B5 rehearsal](first_pilot_repeats.md), 2026-12-18. Local work complete: lost answers, cut connections, parallel retries, second rounds, changed contents, older clients, failed dispatch, retried close and send/close races pass with exact counts. Hosted check, iPad close message and staff writers open |
| B6 | Kitchen recovery and delivery timing | B5, test iPad | Open | — |
| B7 | One active preparation channel | B6, selected hardware mode | Open | — |
| B8 | One checkout and matching close | B5, agreed till process | Open | — |
| B9 | Pause, alert, fallback and recovery rehearsal | B1–B8 on one candidate | Open | — |
| C1 | Approved site release and equipment | A1–A4 and B1–B9 | Open | — |
| C2 | Owner completes setup on phone | C1, owner observation | Open | — |
| C3 | Physical QR and menu sign-off | C2, owner approval | Open | — |
| C4 | Rehearsal led by restaurant staff | C3, shift team | Open | — |
| C5 | Joint first-service decision | C4, owner and engineering | Open | — |

**Gate rule:** A and B verified allows site preparation only. C5 must record the actual decision for one window. A refusal or missing approval leaves intake closed. The team repeats the preflight for every service. D and E below belong to the live team.

## Engineering instructions

### A1 · Make diagnostics safe

1. Trace [registration](../../web/app/api/v1/auth/register/route.ts), [order validation](../../web/app/api/v1/customer/orders/create/route.ts), [shared logging](../../web/lib/logger.ts) and [client logging](../../web/lib/client-logger.ts). The reviewed revision forwards a serialized registration body and a rejected order body. The shared logger has a database writer, development console and console fallback. Check all three.
2. In isolated tests, trigger registration failure after parsing, invalid cart input and a failed log write. Use distinct fake password, CAPTCHA, session, note and contact markers. Assert no marker reaches any serialized output, nested error or console argument. Also assert a usable event name, safe correlation reference and correct public result.
3. Remove raw body capture at source. Restrict metadata and error detail at the output boundary. Preserve redacted audit context, successful signup and order behavior. Inspect [existing order route tests](../../web/app/api/v1/customer/orders/create/route.test.ts) and add coverage for the changed boundaries. Run the focused suites and the web suite.
4. Separate local remediation from deployed exposure review. Give the security owner a sanitized description and request the affected build range, destinations, containment decision and verification reference. Never open privileged logs just to complete this board. Keep A1 waiting if that evidence is unavailable.

### A2–A3 · Establish the baseline

- **A2.** Compare the [workflow](../../.github/workflows/release-and-migrate.yml), [release contract](08_supabase_release_pipeline.md), [known divergent branches](branch_review_20261217.md) and current Git history. Record what actually serves web, database, functions and iOS separately. Verify the intended target without printing environment values. Document the previous compatible release and who can pause intake. Record unknowns explicitly.
- **A3 web.** Use a disposable checkout and local-only configuration. Run the commands in runbook A. Verify the actual [package scripts](../../web/package.json) and record tool versions. Report pre-existing failures separately. Do not fix a failing build by suppressing type or lint checks.
- **A3 database.** Reproduce the workflow's isolated bootstrap, migration replay, upgrade rehearsal and [public smoke](../../infra/scripts/run_customer_public_smoke.mjs). Keep the existing [seed](../../infra/test_data/customer_public_smoke_seed.sql) deterministic. Build an additional isolated pilot fixture for two organizations, branches A/B/C, role identities and two guest parties. Document how to initialize and dispose of only this fixture. Keep deeper order tests separate from the fast public smoke.
- **A3 iOS.** Inspect [SOder.xcodeproj](../../mobile/SOder/SOder.xcodeproj) and [SupabaseManager](../../mobile/SOder/SOder/services/SupabaseManager.swift). Check how a clean checkout supplies public environment configuration. Discover the scheme and installed simulator before building. Verify tests actually execute. Record signed-device verification separately from simulator results.
- **A4.** Prepare the partner brief from runbook A for the pilot lead. Ask only for decisions that affect implementation, including service cutoff, printer mode, till behavior, recovery limits and supported devices. Do not invent owners, dates or agreement.

### B1–B3 · Recover data and prove access

- **B1.** Compare [canonical ordering SQL](../../supabase/sql/20_ordering_customer), [rollout history](../../supabase/migrations) and [maintenance function](../../supabase/functions/create-monthly-partitions/index.ts). Verify coverage for both tables, month transitions in JST, repeat maintenance and alerts on missing coverage in isolation. A local reset proves nothing about backup restoration. Obtain a dated restore report with elapsed time, lost interval and integrity checks before closing B1.
- **B2.** Use [role scenarios](11_role_branch_access_scenarios_20260427.md), [authorization](../../web/lib/server/authorization/service.ts), [active branch](../../web/lib/server/organizations/active-branch.ts), [legacy access](../../web/lib/server/organizations/legacy-access.ts) and [Swift branch tests](../../mobile/SOder/SOderTests/SupabaseBranchContextTests.swift). Build paired allow/deny tests for founder A+B versus C, manager A versus B, employee versus owner data, revoked member and unrelated guests. Recheck after branch switch and sign-out. Test with low-privilege identities through API and direct data paths. A privileged fixture setup client cannot stand in for them.
- **B3.** Follow registration through [platform approval](../../web/app/api/v1/platform/organizations/%5Bid%5D/approval/route.ts), [organization onboarding](../../web/app/api/v1/owner/organization/onboarding/route.ts), [starter branch](../../web/app/api/v1/owner/organization/onboarding/starter-branch/route.ts) and the actual Vietnamese phone view. Interrupt and resume each transition. Count memberships, branches, trial records and notifications after retry. Check [rate limiting](../../web/lib/server/rateLimit.ts) against the configured shared provider and its fallback using synthetic requests in isolation.

### B4–B5 · Protect the guest's order

1. **B4 menu.** Start with [branch menu resolution](../../web/lib/server/organizations/branch-menu.ts), [inheritance](../../web/lib/server/organizations/menu-inheritance.ts), [guest entry](../../web/lib/server/customer-entry.ts) and [cart](../../web/components/features/customer/CartContext.tsx). Verify scoped prices, translated options and availability at display and submission. Race the last bowl against the owner marking it unavailable. Preserve the remaining cart and leave the sibling branch unchanged.
2. **B4 sessions.** Trace [session routes](../../web/app/api/v1/customer/session), [session service](../../web/lib/server/customer-session.ts), [guest history](../../web/app/api/v1/customer/orders/history/route.ts) and table turnover. Verify authorized re-entry, two parties, expired sessions and simultaneous scans. Validate access to the correct table and party for reads and writes. Verify a new seating cannot inherit the previous party's order.
3. **B5 reproduce.** Run the runbook's two-round exercise against a real isolated database. Trace [CustomerLayout](../../web/components/features/customer/layout/CustomerLayout.tsx) through the append handler to [append_items_to_order_session](../../supabase/sql/20_ordering_customer/functions.sql). Record persisted items, totals, [jobs](../../web/lib/server/jobs.ts) and downstream tickets separately. Verify other active writers. Mocked RPC tests cannot prove atomicity.
4. **B5 close gaps.** Preserve a stable identity for each deliberate send across lost responses. Bind it to authorized scope and payload, reauthorize retries, reject changed intent and make the result durable with the items. Keep intentional repeats valid. Handle older clients and unknown outcomes explicitly. Test the same request in parallel, a later fresh round, a concurrent close and a failed downstream dispatch. Require an exact before/after count for each case.

### B6–B8 · Carry the order through the restaurant

- **B6.** Trace [OrderManager](../../mobile/SOder/SOder/services/OrderManager.swift) through [Orders](../../mobile/SOder/SOder/views/orders/OrdersView.swift) and [Kitchen](../../mobile/SOder/SOder/views/kitchen/KitchenBoardView.swift). Compare fetch and subscription behavior across launch, missed events, foreground, restart and branch switch. Reconcile authoritative outstanding work and disregard late events from the previous scope. Record commit-to-display time separately from staff acknowledgement. Verify on the intended device.
- **B7.** Inspect the active auto-print call path, [PrinterManager](../../mobile/SOder/SOder/services/PrinterManager.swift), [queue](../../mobile/SOder/SOder/services/printer/PrintQueueManager.swift) and [tests](../../mobile/SOder/SOderTests/AutoPrintingTests.swift). Prove which jobs actually use the queue. Test duplicate events, restarts and uncertain delivery. If board-only, verify print remains disabled after a restart on every receiving device. Record physical output evidence or the tested exclusion.
- **B8.** Trace [CheckoutView](../../mobile/SOder/SOder/views/orders/CheckoutView.swift) and `OrderManager.completeCheckout`. At the reviewed revision the client issues an update by order ID then changes local state. Verify database enforcement and the result for a denied, stale or zero-row update. Never show a successful checkout without a confirmed durable transition. Verify totals and supported adjustments against [checkout tests](../../mobile/SOder/SOderTests/CheckoutCalculationTests.swift) and an independent till calculation. Race two operators and a late order, then check the closed session, next seating, owner phone and daily totals. Preserve closed snapshots. Keep actual payment at the till.

### B9 · Assemble one release candidate

1. Record candidate web revision, migration head, function revision, iOS build, hardware mode and environment alias. Rerun affected tests on the integrated candidate including the prior supported client. Link a dated result for each B check. If a change invalidates earlier evidence, rerun that check.
2. Trace the actual pause mechanism across session creation, active carts, submission and any alternate guest writers. If missing, implement and test a branch-scoped, permission-gated and auditable control before live use. Preserve service of already accepted orders. Require clear guest and operator messages in all three languages. Never assume hiding a QR stops an open cart.
3. Run the rush and failure drills in runbook B. Record the denominator, displayed-within-five-seconds count, missed alert time, actual fallback time, prior-version recovery and final reconciliation. Capture failures separately from normal traffic. Leave B9 open if operators cannot detect missing work independently.
4. Return a short release recommendation with outstanding evidence. A release requires separate authorization. After an authorized rollout, compare installed versions with the candidate and verify the site with intake closed.

## Human checkpoints and agent support

- **C1–C5.** Prepare the equipment list, physical QR map, exact pause and resume instructions for the verified build and the rehearsal script in runbook C. An agent can help test, localize and summarize. Only actual operators can confirm the on-site results and approve service.
- **D.** Use runbook D for each attempt. Keep live records in the restaurant's restricted Markdown notes. If asked to investigate, preserve observations, reproduce with synthetic inputs, deliver the narrow fix and rerun the failed scenario. Never replay live orders.
- **E.** Compute results from supplied, sanitized records using the runbook definitions. Missing evidence stays unknown. Show counts, missed timings, unexplained differences and the most recent streak. Present continue, repeat or stop with the evidence. Record the owner's actual decision separately.

## Session handoff

Update the relevant queue row and replace the latest handoff below after each implementation session. Keep durable regression tests and decision records in their normal homes. Include failed commands and reasons, never raw error payloads.

| Field | Latest handoff |
| --- | --- |
| Scope | 2026-12-18, Claude. A1 `8e9e569`, A2 `c9f42ae`, A3 `6d75b4e`, B1 `f9d231c`, B2 `040fa97` and `b94ea83`, `466e378`, B3 `7a2e5d4`, `b2143da`, `9824ac2`, B4 `dbe9b40`, and B5 send identity and close guard. Local only. |
| Current evidence | [B5 report](first_pilot_repeats.md): before the change a lost answer plus two retries gave 3 bowls and ¥3,000, and a stale close left ¥1,000 unbilled. After it the repeat runner passed 12 of 12 checks in five fresh runs with exact counts: one bowl per send, ¥2,000 for two rounds, changed contents refused, one close for a retried ¥1,900 confirmation, and 0 unbilled items across 40 send/close races. Phone views in Vietnamese and Japanese and desktop English showed the closed, unconfirmed and earlier-order notices with the cart kept. Canonical SQL matched the migration. [B4 report](first_pilot_menu.md): the menu runner passed 9 of 9 checks in five fresh runs on a production build, including a raced last bowl, branch-clock weekday, B isolation, turnover and simultaneous scans (2 seatings before the fix, 1 after). Phone views in Japanese and Vietnamese kept the cart and named the refused dish. 232 web tests, TypeScript, lint and production build passed. [B3 report](first_pilot_signup.md): signup, interrupted approval and onboarding retries passed with exact counts; locale routing, limiter outage, shared-network limits and phone onboarding fixed. 223 web tests, TypeScript, lint and production build passed. [B2 report](first_pilot_access.md). 143 web and 50 simulator tests passed at `b94ea83`. 33 migrations and the canonical bootstrap reached identical policy roles. Factor checks, policy grant check, access assertions and platform MFA against local Auth passed. |
| Changes and checks | Signal 11 reproduced and traced to the `supautils` permission hints in Supabase Postgres 17.6.1.106. 85 member policies now target signed-in users only. Factor binding requires an audited database procedure and revokes sessions on replacement or removal. |
| Upgrade boundary | A3 rehearsed from `7093b74`. Confirm deployed ledger with A2 and repeat the upgrade on the final candidate. |
| A1 external evidence | Security owner to confirm deployed build range and exposure in logs table, consoles, exports and crash sinks, restrict access and record containment decision privately. Return a sanitized reference. Recheck the installed fix before pilot signup. |
| Open decisions | Site, shift window, hardware, acceptable recovery limits, on-call contacts and commercial terms. |
| A2 evidence | [Release inventory](first_pilot_release_inventory.md). Web and Supabase success records differ. Local web and Swift share an unverified remote host. Obtain current environment, device, alert and fallback evidence before closing A2. |
| Next executable action | B6 local work: trace iPad fetch and subscription recovery against the B5 sandbox setup; B6 needs a test iPad for its pass evidence. B5, B4 and B3: hosted checks by an operator; apply the B4 and B5 migrations before the web release. B2: Check the installed iPad, candidate Realtime delivery and recovery, operator MFA through the audited procedure, and the candidate image's crash behavior. Follow the [release prerequisites](08_supabase_release_pipeline.md#b2-rollout-prerequisites). Preserve [B1 requirements](first_pilot_recovery.md). |
| Live decision | HOLD. No delivery, site rehearsal or owner approval recorded. |
