# CoOrder pilot strategy for Vietnamese restaurant owners in Japan

Decision proposal · 17 December 2026 · Shared domain foundation, founder control, branch operations, public ordering and iOS

For the first restaurant, use the [agent board](17_first_pilot_agent_board.md) to execute engineering work and the [restaurant runbook](16_first_pilot_execution_plan.md) to rehearse, open and review each service.

Use this plan for the first ten restaurants alongside the [growth roadmap](13_growth_roadmap_owner_os_to_consumer_network.md). The milestones below are proposed acceptance criteria. No live environment, customer demand or recovery capability has been verified by this review.

## The first promise

An owner can prepare a menu in Vietnamese, check what a Japanese guest will see, trust that the kitchen received each order and reconcile the evening's sales in yen from a phone.

Start with Vietnamese-speaking owners in Japan running one or two dine-in locations within travelling distance of the team. Cuisine is unrestricted. Prefer a first partner with an iPad, a compatible printer, an existing till and an owner willing to run a supervised shift. Record who declines because of hardware or workflow requirements. This sample will bias our platform decisions.

### Learn before expanding

1. Interview five owners in Vietnamese. Ask them to show yesterday's menu change, a missed or disputed order and their actual closing routine. Record minutes spent, errors, devices, languages used by each role and the current monthly cost. Ask permission before recording anything. Use synthetic examples for development.
2. Pick one restaurant. Offer assisted setup from its existing menu, a Japanese guest preview, a QR sheet, a staff rehearsal and Vietnamese support during agreed hours. Agree on fallback, data export and an end date. Keep the existing till authoritative for payment during the pilot. Never count a submitted order as money collected.
3. Rehearse with staff, then serve one table group during a quiet period. Assign one person to enter each sale into the till. Match ticket references at close. Expand to a full shift only after reconciling every ticket. Avoid duplicate kitchen instructions during shadow testing.
4. After seven services, compare time, errors and support burden with the baseline. Ask for a paid continuation at a stated monthly yen price. Track accepted offers and reasons for refusal. Test a per-location subscription and quote setup or hardware separately. Set pricing from willingness to pay and actual support cost.
5. Recruit two independent owners through introductions with permission. At ten locations, review paid retention, support minutes per branch per week and contribution per branch after hosting, onboarding, support and hardware costs. Pause acquisition if each new site needs custom code or routine developer help.

### Language and country are different settings

- Offer Vietnamese setup and support. Let staff and guests choose Vietnamese, Japanese or English independently. Keep the current locale on errors and recovery screens. Never infer country, permissions or identity from language.
- Use Japan business settings for JPY amounts, Asia/Tokyo reporting and a branch-defined service-day cutoff. Store timestamps as instants. Test a Friday shift ending at 02:00 Saturday, month end and refunds after close. Label the service date and accounting period explicitly.
- Rehearse one real menu change. An owner marks a size sold out for branch A, previews the Japanese QR page and confirms branch B is unchanged. Show missing translations before publication. Require human review of generated names, ingredients and allergy information. Never guess missing safety information.
- Provide a Japanese export the owner's accountant can check and a Vietnamese explanation of discrepancies. Confirm receipt, tax, employment and privacy requirements with qualified local advisers before claiming compliance or replacing existing records.

## What the repository shows

| Evidence | Decision |
| --- | --- |
| [Release workflow](../../.github/workflows/release-and-migrate.yml) runs Jest, database checks and a [public smoke test](../../infra/scripts/run_customer_public_smoke.mjs) that checks session reuse. | Extend the existing test through item submission, kitchen visibility and close. A reused table session can contain several legitimate orders. |
| [Customer layout](../../web/components/features/customer/layout/CustomerLayout.tsx) posts to [orders/create](../../web/app/api/v1/customer/orders/create/route.ts). Its schema accepts restaurantId, sessionId and items. The [session service](../../web/lib/server/customer-session.ts) calls append_items_to_order_session. No per-submission key appears in that request contract. | First reproduce a lost response in isolation. Test the actual append path separately from [orders POST](../../web/app/api/v1/customer/orders/route.ts), which calls create_order. This is a risk to test, not a confirmed production incident. |
| [OrderManager](../../mobile/SOder/SOder/services/OrderManager.swift) reconnects via subscription setup. [Xcode](../../mobile/SOder/SOder.xcodeproj/project.pbxproj) references SOder/Info.plist, ignored by Git. | Demonstrate recovery of missed changes and a clean checkout build. Supply a tracked template or generated configuration with public client settings only. |
| [Partition migration](../../supabase/migrations/20260430130000_partition_orders_and_order_items_by_month.sql) creates a finite window. A [maintenance function](../../supabase/functions/create-monthly-partitions/index.ts) exists. | Verify deployed schema, scheduler, last success and actual coverage for both tables. Function source alone cannot establish continuity. |

## Delivery order and go/no-go decisions

| Stage | Responsible role | Evidence required to advance |
| --- | --- | --- |
| Recovery, days 1–2 | Engineering lead | Identify deployed commits, environments, migration history and owners of alerts. Verify backup restore in isolation, current plus next three months of partitions if partitioned, and clean web and iOS builds. |
| Safety, week 1 | Backend and mobile engineers | Run the three-branch test below on staging. Demonstrate safe retries, recovery after disconnect and permission revocation. Record build IDs, results and rollback steps. |
| Rehearsal, week 2 | Founder and shift lead | Vietnamese-speaking owner completes setup with a prepared menu, target 15 minutes excluding approval wait. Time approval and menu preparation separately. Staff demonstrate printer failure and paper fallback. |
| One site, weeks 3–4 | Founder with engineering cover | Seven consecutive reconciled services, zero unexplained yen difference, lost or duplicated accepted tickets or cross-branch disclosures. Last three services require no developer intervention. |
| Three sites, then ten | Product lead | Repeat independently with the same build and configuration model. Require two paid continuations out of the first three before scaling sales. Review four-week retention and support cost before the next cohort. |

Dates are planning estimates. A failed safety check blocks expansion. One person can own several roles, but assign a named contact and backup before each live service.

## First engineering milestone

Create one disposable fixture with two organizations, branches A and B under one founder and C under another, a manager restricted to A, a revoked member, an employee and two guest sessions. Give A and B the same dish at different prices. Use this fixture across API, database and device tests.

1. **Authorize every path.** Resolve trusted branch context on the server. Treat incoming IDs as claims to verify against the active session, table, branch and permission. Test denied reads and writes across A/B and A/C, stale branch cookies, expired QR sessions, legacy endpoints and direct Swift database and realtime access. Verify no rows, events or totals leak. Keep employees distinct from organization members.
2. **Make one submission durable.** Generate a unique request ID per deliberate send and reuse it on retry. In one database transaction validate active session, branch menu, sizes, toppings, availability, quantity limits and prices. Persist a unique branch/session/request record, payload digest and result with the items. Same key and payload returns the prior receipt, changed payload conflicts, two deliberate identical rounds both succeed. Race concurrent retries and a simultaneous close. Maintain older clients during rollout and measure unkeyed traffic.
3. **Recover the kitchen.** Treat realtime as a notification. On reconnect, foreground or branch change, reconcile server state with buffered changes by stable ID and revision. Discard old branch state. Test two iPads, missed events, cancellation and out-of-order updates. Show last successful sync and outstanding tickets. Record kitchen acknowledgement separately from database acceptance.
4. **Recover printing.** Designate one automatic printer per station. Track ticket, revision, destination and attempt status durably. If delivery is uncertain, ask staff to check before a labelled reprint. Test paper-out, power loss after send and app restart. A printer failure must never recreate an order.
5. **Prove the numbers.** Compare accepted items, voids, discounts, refunds and recorded tenders with the till by service date. Separate unpaid balances, cash movements and sales. Retry close concurrently and verify one auditable result. Keep daily reconciliation distinct from closed monthly snapshots. Correct closed figures through traceable adjustments.

## Security and recovery during service

- Require MFA for privileged operators, individual staff access, least privilege and immediate offboarding. Verify row-level policies, function grants and storage access with real low-privilege test identities. Restrict elevated credentials to trusted servers. Audit actor, branch, action, time and outcome for permission, money and support changes.
- Separate local, staging and production credentials and data. Scan commits and builds for secrets. Redact session codes, tokens, employee details and order notes from telemetry. Inventory personal fields, purpose, access, retention and deletion before onboarding. Use synthetic staging data.
- Apply shared rate and payload limits to signup, invite, session and order paths. Test a dining room sharing one public IP. Ensure legitimate retries can recover their result. Keep diagnostic references opaque.
- Proposed pilot targets are 95% of accepted submissions visible in the kitchen within five seconds, an alert for any unseen after 30 seconds and a manual fallback within two minutes. Measure from database commit to device visibility. Track missing acknowledgements separately. Use a staged synthetic check when traffic is low. Review every missed ticket regardless of averages.
- Before live use, agree on acceptable data loss and recovery time with the owner. Time an isolated restore, verify order counts, totals and permissions, and document the gap to the latest receipt. Repeat quarterly and after material storage changes. Never promise zero data loss based on backups alone.
- **Incident procedure.** Shift lead pauses affected QR ordering, checks uncertain tickets, switches to numbered paper slips and the till, and tells staff which channel is active. Engineering isolates the branch or affected access, preserves evidence and rolls back the app or disables the feature. For suspected disclosure, revoke access and escalate for privacy assessment immediately. Reconcile each slip exactly once before reopening. Record cause, owner and a regression test.

## Keep changes small and reversible

Keep Next.js, Supabase and SwiftUI. Give each business rule one owner. Use thin web handlers, typed validation, shared web/lib/server services, and transactional SQL for invariants shared by web and mobile. Prefer organization APIs for founder actions. Inventory active legacy routes by caller and retire them only after usage disappears. Keep reporting and nonessential notifications off the order transaction.

- **Every change** names the affected actor, branch boundary, failure mode, test, rollout and rollback. Add a failing regression test before each production fix. Keep translations together. Record architectural decisions beside the relevant foundation document.
- **Every pull request** runs the existing checks plus type checking, lint and a production web build. Add a clean simulator build and targeted Swift tests for mobile or shared contract changes. Test migrations from both empty and prior release databases. Pin validated tool versions and review dependency updates weekly.
- **Every release** uses additive SQL in supabase/sql plus a forward migration, then compatible servers, then clients. Test the previous installed iOS version. Enable risky changes for a single branch with an expiry date and kill switch. Release outside service hours. Roll back application behavior without discarding committed orders. Remove old fields only after usage checks.
- **Every week** observe one owner task, rank friction by frequency and impact, ship one measurable improvement and compare with baseline. Track time from change to release, failed releases, recovery time and support minutes. Stop feature work when order integrity or isolation fails.
- **Expand on evidence.** Introduce Android when device exclusions repeatedly cost pilots. Add infrastructure when measured peak latency, contention or recovery limits demand it. Add another country only with a tested country configuration. Defer marketplace, autonomous financial actions and a broad redesign until restaurants renew and core support is repeatable.

## First review meeting

Bring the staging test report, restore timings, one reconciled sample shift, owner interview notes and a list of unresolved risks with owners. Decide whether to run a supervised service, repeat rehearsal or pause. Keep live readiness evidence dated and separate from this proposal.
