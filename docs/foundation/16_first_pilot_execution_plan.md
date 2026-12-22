# First CoOrder pilot · One restaurant in Japan

**For AI agents:** open the [execution board](17_first_pilot_agent_board.md) for current status, dependencies, implementation instructions and handoff. This runbook defines what the team must demonstrate. Start with live ordering on hold until C5 is signed for a specific site, release and window.

**Decision after the pilot:** Can the owner run a complete service from a phone with the staff they already have, and would they pay to keep using it? Answer with seven consecutive reconciled services, a comparison with the existing workflow and the owner's decision.

Use the [pilot strategy](14_vietnamese_owners_japan_pilot.md) for market assumptions and the [engineering standard](15_product_and_engineering_standard.md) for implementation. This is the execution order for the first restaurant. The schedule is a forecast. Safety checks determine when to advance.

## Start here

| When | Founder / pilot lead | Engineering lead |
| --- | --- | --- |
| First 90 minutes | Choose a working name for the site, name the leads and shortlist five Vietnamese-speaking owners within visiting distance. Arrange a quiet observation with permission. | Start A1 immediately. Check which build is live and who can access its logs. Keep pilot signups closed pending review. Record release environments in A2. |
| Days 1–2 | Observe the current order-to-till flow. Identify one willing partner and a fallback candidate. Set scope, support hours and terms with the partner. | Complete A1–A3. Reproduce local builds and continue with recovery and access checks using synthetic data. |
| Days 3–7 | Prepare a small representative menu, table map, Japanese guest copy, equipment inventory and baseline timings. | Complete B1–B9 on an isolated candidate. Fix failed checks individually. Add a regression test and rerun affected scenarios after each change. |
| Week 2 | Rehearse offline with the team, then complete C1–C5. Give the owner the phone and observe silently. | Release only a verified candidate with intake closed. Witness rehearsal, prove the stop control and arrange live support. |
| Weeks 3–4 | Run a limited first service, review each close and expand gradually. Hold the continuation meeting within 48 hours of the seventh qualifying service. | Monitor, identify exceptions and support recovery. Keep routine operations in restaurant hands. |

### Who can decide

Name a primary and backup for each role in a restricted contact sheet. One person may cover multiple roles if they can actually perform both jobs during a rush.

- **Pilot lead** owns interviews, scope, schedule, Vietnamese support, feedback and the continuation offer.
- **Engineering lead** owns security review, web, database and iOS release evidence, alerts, disabling intake and recovery. Assign a tester for each platform.
- **Restaurant owner** approves the guest menu, till process, pilot window and data handling. Can stop at any time.
- **Shift lead** owns the floor, announces the active order channel and coordinates with one kitchen lead and one cashier. The cashier alone enters the sale into the till. The kitchen lead decides which tickets have already been prepared.

Anyone can call a pause. The owner or designated shift lead and engineering lead must both agree to open or reopen. Silence means stay on the usual service process.

### Working record

Use the [Markdown board](17_first_pilot_agent_board.md) for task status and sanitized evidence references. Use the private Markdown templates at the end of this guide for each site and service. A task is **Verified** only with an assignee, a passing result and an evidence reference. For failures record the next action and retest date. Optional equipment can be excluded only by demonstrating it stays disabled and testing the remaining workflow.

For every check record the ID, date and time in Japan, tester, site alias, environment, web revision, database migration, iOS build, inputs, expected and actual observations, safe evidence reference and decision. Reopen affected checks when the build, settings, network or devices change. Keep personal contacts, logs, credentials, QR images, staff data, receipts and real operating figures out of Git. Use opaque references in shared notes.

## A. Establish a safe starting point

| ID | Task | Lead | Pass evidence |
| --- | --- | --- | --- |
| A1 | Contain sensitive logging | Engineering | Deployed revision and log destinations reviewed. Access restricted where needed. Raw bodies removed from candidate error paths. Synthetic failures prove secrets and private notes absent from every output. Document any exposure response privately. Recheck the installed fix before site signup. |
| A2 | Map the release | Engineering | Record actual production and staging targets, deployed revisions, migration ledgers, function versions, mobile distribution, alert owner and last recoverable build. Confirm isolation before running tests. |
| A3 | Reproduce the build | Engineering | A clean checkout builds web and Swift with documented public client configuration. Tests, type checks, lint and local database checks pass. Record installed tool versions and test results. |
| A4 | Select a partner and agree terms | Pilot lead | One owner agrees to the service window, participants, menu, devices, till authority, privacy arrangements, fallback, cost, end date and export or exit process. Baseline recorded. |

A1–A3 and partner discovery can proceed in parallel. Use synthetic data until the relevant privacy and access controls pass. A1 has priority over new features.

### What the repository already tells us

- [Registration](../../web/app/api/v1/auth/register/route.ts) includes the serialized signup body in error metadata. [Order submission](../../web/app/api/v1/customer/orders/create/route.ts) logs a rejected body on validation failure. Review [logger destinations](../../web/lib/logger.ts), exports and crash reporting. This is evidence of risky code. Production exposure is unknown. If suspected, involve the incident owner, preserve restricted evidence and follow the response process before reopening.
- The [release workflow](../../.github/workflows/release-and-migrate.yml) can apply migrations and deploy functions on pushes to staging and main, including documentation pushes. Compare [branch history](branch_review_20261217.md) with deployed versions. Follow the [release guide](08_supabase_release_pipeline.md). Never use a push as a diagnostic or reset a shared database.
- In a disposable checkout pointed exclusively at local services, use the web lockfile and run `npm ci`, `npm run test:ci`, `npx tsc --noEmit`, `npm run lint` and `npm run build` from `web/`. Reproduce blank bootstrap, migration replay and [public smoke](../../infra/scripts/run_customer_public_smoke.mjs) separately. Verify upgrade from the previously deployed schema in isolation. The smoke test ends at session reuse.
- Open the [Swift project](../../mobile/SOder/SOder.xcodeproj) from a clean checkout. Document how to supply the ignored Info.plist without privileged credentials. Run [branch context](../../mobile/SOder/SOderTests/SupabaseBranchContextTests.swift), [checkout](../../mobile/SOder/SOderTests/CheckoutCalculationTests.swift) and [printing](../../mobile/SOder/SOderTests/AutoPrintingTests.swift) tests. During C1 confirm the signed build installs on the pilot iPad and remains usable through the planned dates.

### Partner brief and scope

Ask in Vietnamese, “Anh/chị có thể cho em xem từ lúc khách gọi món đến khi chốt ca hôm qua không? Khâu nào khiến anh/chị phải bỏ dở việc đang làm?” Observe one comparable service where feasible. Record table count, successful orders, corrections, calls for help, busiest five minutes, minutes to change a menu item and minutes to close. Ask permission before recording. Record declined interviews and hardware barriers. Aim for five conversations. One willing, qualified partner is enough to proceed.

**Default agreement to review with the owner**

- One dine-in branch. One table and one party for the first live session. Guests may order through staff at any time. Keep other tables on their regular process. No takeaway, delivery or cross-branch rollout.
- Owner phone in Vietnamese, guest phones in Japanese and Vietnamese, English fallback, one kitchen iPad and optional tested printer. Begin with 8–12 approved items covering a size, topping, drink and sold-out case. Agree how to handle requests outside the selection. Use staff for ingredient questions.
- The existing till controls payments, receipt issuance, refunds and final collection records. CoOrder handles QR ordering, kitchen work and a matching service record. Confirm how to finish the CoOrder session without charging again or generating a second production ticket. If the till automatically sends a second kitchen instruction and that cannot be isolated, stay in rehearsal.
- Leave payroll, attendance rollouts, final accounting, automated billing, AI publishing, new devices and broad redesign outside the trial. Keep access to unrelated sensitive features restricted.
- Record pilot fee or waiver, setup and hardware costs, support channel and hours, maximum acceptable downtime and data loss, who may access which data, retention and deletion dates, exit export, trial end and who disables access. Agree a specific monthly JPY continuation price before the final review. No automatic conversion.

## B. Prove the system in isolation

Use the same release candidate for all checks. Start B1 and B2 after A2–A3. Continue B3–B8 on the isolated setup, then run B9 on the combined build. Require all A and B checks before configuring a real site. Separate the deeper pilot suite from the fast CI smoke test.

Create two test organizations with sibling branches A and B and unrelated branch C. Use a founder, A-only manager, revoked member, employee and two unrelated guest parties. Use separate private browser sessions. Give the same dish different prices in A and B. Run the cases below with synthetic data, never by disrupting a live shift.

| ID | Task | Lead | Pass evidence |
| --- | --- | --- | --- |
| B1 | Restore and check future orders | Engineering | Restore into isolation. Compare row counts, permissions, latest receipts and totals. Record restoration time and maximum missing interval against agreed limits. Check both orders and items for the current plus three future months where partitioned, scheduled job evidence, alert and month-boundary inserts. |
| B2 | Prove access and revocation | Engineering | Allowed work succeeds. A-only, revoked and guest identities cannot see or change other data across web, legacy routes, direct Swift access, events, storage or exports. Test branch switching and stale sessions. Privileged access uses MFA. |
| B3 | Rehearse signup and recovery | Engineering | Synthetic signup, pending approval, authorized approval, trial, first branch and Vietnamese control onboarding work. Retry interrupted approval and resume after logout without duplicate membership or billing. Verify request limits across instances and legitimate shared Wi-Fi use. |
| B4 | Verify menu and table boundaries | Engineering | Correct branch, table, Japanese translation, weekday, price, size and topping reach checkout. Sell out during an open cart. Revalidate, preserve unrelated items and prior tickets, isolate B. Close A's session and seat another party with no prior history or access. |
| B5 | Prove one result per send | Engineering | Perform the two-round exercise below, including lost responses, concurrent retry, rejected edits, stale clients and simultaneous close. Match durable line items, downstream events and totals. |
| B6 | Recover the kitchen | Mobile tester | Suspend and reconnect the iPad, then restart it. Include a missed addition, cancellation and a second observer. All authorized devices converge on the right outstanding work. No old branch data or repeated preparation. |
| B7 | Verify the ticket channel | Shift lead | With printing enabled, test paper-out, power interruption and restart, Japanese and Vietnamese text, one designated printer and a labelled reprint. Otherwise prove automatic printing stays off on every device after restart. Demonstrate board and numbered-slip fallback. |
| B8 | Match the till and close | Cashier | Verify exact yen including configured rounding, discount, void, unpaid balance, later refund, duplicate close attempt and service after midnight. One settlement, one audit trail and correct next seating. Independently match the worked example. |
| B9 | Prove stop and recovery | Engineering | Test local intake pause with an already-open cart, a fresh QR and a different branch. Prove no new pilot writes after pause, accepted tickets remain visible and other locations work. Simulate an outage, alert, paper fallback within two minutes and compatible rollback. Reconcile before reopening. |

### Two rounds that look the same

Use a synthetic final guest price of ¥900 plus a ¥100 topping. The expected total per bowl is ¥1,000. This fixture assumes no further charges.

1. Start a table session. Reopening the same authorized session creates no food ticket. Send one bowl and simulate losing the response after the database commits. Repeat the same logical send twice concurrently. Expect one bowl, one kitchen instruction and ¥1,000 due.
2. Send the same bowl intentionally as a second round in the same session. Expect two bowls, two distinct accepted submissions and ¥2,000 due. A changed payload under the first submission identity must fail without side effects.
3. Apply an approved ¥100 discount. Record ¥1,900 at the test till. Finalize exactly once even if confirmation is retried. On a separate run, race a send and close. Either the addition is included before close or it fails visibly. A late unbilled item fails the test.
4. Match each round using a stable submission reference or a verified equivalent. A shared table order ID alone cannot distinguish rounds. Trace [guest UI](../../web/components/features/customer/layout/CustomerLayout.tsx), [append route](../../web/app/api/v1/customer/orders/create/route.ts), [session service](../../web/lib/server/customer-session.ts) and [database function](../../supabase/sql/20_ordering_customer/functions.sql). Verify [other order writers](../../web/app/api/v1/customer/orders/route.ts) if reachable. Row locking and a per-request timer ID alone do not demonstrate safe retries.

### Load, alerts and releases

Reproduce the observed rush in staging using the actual combination of devices. For a minimum timing sample run at least 20 accepted sends, including simultaneous tables, with the candidate build. At least 19 of 20 must appear on the kitchen screen within five seconds, and every one must be accounted for. For larger samples require at least 95%. Record acceptance, screen visibility and human acknowledgement separately. Force a delivery delay in a separate drill. An independent observer or monitor must detect a missing ticket by 30 seconds even if the iPad is offline. If a person is the monitor, limit volume to what they can observe.

Require an authorized, tested way to pause pilot intake at the server. Covering a QR alone leaves open carts. During a complete outage use the floor procedure immediately and treat queued or uncertain sends as unresolved until reconciled. Verify [partition maintenance](../../supabase/functions/create-monthly-partitions/index.ts) and [printer recovery](../../mobile/SOder/SOder/services/printer/PrintQueueManager.swift) in their actual environments. Release compatible database changes before dependent clients, verify the previous supported client and rehearse rollback without deleting tickets.

## C. Rehearse at the restaurant

Work through C1–C5 in order. Use a protected rehearsal environment on the site network. Keep guest intake closed and test tickets out of production totals and kitchen queues. Reserve a proposed 90-minute quiet window plus setup time. After authorized deployment, verify the installed release against B9, recheck A1, then provision the approved owner and branch. Confirm real menu and physical QR destinations in preview without sending test food orders to production. Freeze the approved build and configuration for the service.

| ID | Task | Lead | Pass evidence |
| --- | --- | --- | --- |
| C1 | Prepare the site | Pilot lead | Approved release identified. Confirm the installed build, power, chargers, Wi-Fi and cellular fallback, device lock, printer mode, fresh paper, numbered slips, till settings and contact tree. Write down the exact pause and resume steps. |
| C2 | Observe phone setup | Owner | Owner signs in, resumes after a call, reviews the branch, enters an item, previews Japanese, changes availability and finds today's orders. Time active work and count prompts. Record approval wait and menu preparation separately. |
| C3 | Verify every QR and item | Shift lead | Map each enabled physical QR to branch and table on two guest phones. Check menu names, options, prices, tax display, printer destination and guest copy against owner approval. Cover unused cards. Old links and previous sessions cannot place unauthorized orders. |
| C4 | Run a full dress rehearsal | Shift lead | Staff execute the script below, including a stop and accounting for every slip, without the engineer operating the devices. Record times and corrective actions. Rerun failed steps. |
| C5 | Authorize the first service | Owner | Owner or delegate and engineering sign the current release, scope, fallback, time window, support coverage and unresolved low-risk issues. Record a fresh preflight before every later service. |

**Rehearsal script.** Spend 15 minutes on the phone setup with prepared content, 20 on QR and guest flow, 20 on kitchen and till, 15 on interruption and fallback, and 20 on close and debrief. Give roles to different people where possible. One plays a Japanese-speaking guest, another joins the same party, a third uses the next seating. Place an initial order, add a round, change availability, confirm preparation and finish using the till. Repeat with a deliberately disconnected test device. Ask the shift lead to teach the procedure back. The 15-minute setup target measures friction. Any inability to complete an essential step safely blocks opening regardless of time.

**Write the decision before exposing the QR.** Record site alias, table, approved menu, active channel, date, service window in JST, build IDs, pause operator, backup, outage contact, owner sign-off, engineering sign-off and decision. If any mandatory evidence is missing, use normal service. No unresolved privacy, authorization, money, routing, acceptance or recovery failure can be waived.

## D. First live service

| Time | Action |
| --- | --- |
| 60 minutes before | Verify the signed build, site, intake state, network, kitchen device, printer mode and till. Confirm no stale guest session or pending test job. Place slips, pen and instructions by the till. |
| 15 minutes before | Call the backup contact, check the alert path and announce the one active kitchen channel for the pilot table. Review C5. Keep the rest of the floor on the usual process. |
| First seating | Offer staff service or QR. Check that the guest sees the correct location, table and price. Observe without handling the guest's phone. Record how many parties were offered QR, chose it and needed help. |
| Every send | Observer matches the send to the durable result, screen and kitchen acknowledgement. Record visibility time. Kitchen acts on one instruction only. Check any uncertain outcome before another send. |
| Payment | Cashier reads back items, records the sale once in the till and matches its reference to all rounds. Record completion in CoOrder using the rehearsed path. Check the old session no longer works. |
| Immediately after | Pause intake for the pilot scope. Account for all work, confirm the next party cannot see previous details and reconcile. Hold a ten-minute review before scheduling a wider service. |

### Incident card

**Call a stop** for a suspected disclosure, wrong table or branch, price mismatch, unknown or repeated order, missing ticket at 30 seconds, unsafe network state, unexplained charge or loss of the designated observer. A printer-only failure may continue on the verified board if the lead can account for every job and disable delayed printing.

1. Shift lead announces the switch. Stop offering QR, cover the cards and have the assigned operator pause intake. Tell guests not to resend. If the server is unreachable, station someone at each affected table and monitor late arrivals.
2. Within two minutes, move **new work** to numbered paper slips and the normal till. For uncertain work, compare the guest request, board, printed tickets and kitchen's account. Mark each as already prepared, pending, cancelled or unresolved. Only the lead releases a verified missing instruction. Never bulk-replay slips.
3. Engineering records time, build and safe references, isolates affected access and restores the last safe behavior. Escalate suspected disclosure immediately to the assigned incident owner. Avoid copying live bodies or screenshots to chat. Preserve restricted evidence.
4. Reconcile late arrivals and slips line by line. Retest the failed scenario in isolation, then confirm the live site state. Resume only with both approvals. Staying on paper for the rest of the shift is acceptable.

Guest wording in Japanese — 「ご注文を確認しています。再送せず、少々お待ちください。追加のご注文はスタッフが伺います。」

Team wording in Vietnamese — “Tạm dừng nhận đơn QR. Đơn mới ghi phiếu có số. Đơn chưa rõ thì hỏi bếp và trưởng ca trước khi làm lại.”

## E. Close and decide

### Reconcile by party and service day

Use the owner's agreed cutoff in Asia/Tokyo. For each pilot party record a local alias, submitted rounds, accepted items after voids, paper-only additions, approved discounts, other charges, refund references, amount outstanding and matched till references. Use the same tax basis and rounding on both sides. Separate non-pilot tables and test work.

- Expected net collection = final billable item amounts including paper-only items counted once, plus charges, less discounts, unpaid balances and refunds for amounts previously collected. Do not deduct a void or refund twice. Attach an earlier-service refund to its source and identify the adjustment on the current service day.
- Actual net collection = matched till tenders less matched till refunds. Compare each party independently. Sum the **absolute** yen differences across parties. A ¥100 overage cannot offset a ¥100 shortage.
- Cashier and shift lead check items and slip counts as well as money. Equal totals can hide a missed item. Preserve the original discrepancy, explanation, correction, reviewer and time. An unresolved item blocks sign-off. Keep daily reconciliation separate from final monthly close.

### Seven consecutive qualifying services

| Service | Maximum scope | Learning question |
| --- | --- | --- |
| 1 | One party, one table, quiet period | Can the guest order and staff close it with one kitchen instruction per round? |
| 2–3 | Add a few tables only after a clean close and renewed approval | Can a second party, repeat round and turnover be handled without confusion? |
| 4 | One normal service within the rehearsed capacity | Can the team manage a busy interval and handover? |
| 5–7 | Repeat the agreed normal service, engineer available but hands off | Can the owner and staff resolve daily work independently? |

A service is one pre-agreed operating window with real guests and at least one accepted pilot submission. Record every attempt. A no-traffic window provides no qualifying evidence. A failed service breaks the streak. Retain the record, correct the cause, rehearse again and start a new streak. If the last three require engineering intervention, continue until the latest seven passes include three independent closes. Monitoring alone is not intervention. Never withhold support to protect the count.

**Count a pass** only after verifying every accepted round, zero lost or duplicated accepted work, no privacy or branch incident, no unaccounted slip, zero unexplained yen difference, fully resolved exceptions and a signed close. A safety stop makes that service a failed attempt even after recovery. Record all accepted sends including missing observations in the denominator. Investigate each miss. Hold expansion below 95% visible within five seconds, missing visibility evidence or any failed alert. Use the total on-time sends divided by total accepted sends across the latest seven qualifying services. Report counts with the percentage.

**Within 48 hours of service seven**, compare comparable shifts with the baseline. Record setup minutes, approval delay, menu and closing time, guest uptake, help requests, support minutes, operating cost and the owner's own words. Ask “Nếu tháng sau dùng tiếp với giá ___ yên mỗi tháng cho một quán, anh/chị có muốn tiếp tục không? Việc gì vẫn khiến anh/chị phải gọi hỗ trợ?”

- **Continue at this site** if safety, independence and timing targets hold, the owner identifies a concrete improvement and accepts the terms. Record the price, start date, support scope and next review. Consider a second site only after documenting the repeatable setup.
- **Repeat a limited trial** for a specific remaining problem. Agree one change, a named owner, retest and end date. Resolve any safety failure before resuming.
- **Stop** if the owner declines or safe operation is impractical. Disable QR intake, resolve open tickets, restore the normal service, export agreed records securely, remove test access, return hardware and confirm retention, deletion and billing status.

Keep the decision and its evidence separate from this plan. Publish only sanitized lessons and regression cases in the repository.

## Private Markdown templates

Copy these sections into restricted notes outside the repository. Keep site contacts in the agreed contact channel. Only send the agent sanitized results and reference labels. Use “unknown” for missing observations and zero only for a verified count.

### Site and release record · One per candidate

| Decision | Agreed value or private reference |
| --- | --- |
| Site alias, owner delegate, pilot lead, shift lead and backups | Pending |
| Trial period, hours, service cutoff and incident contacts | Pending |
| Baseline service, parties, rounds, help requests and corrections | Pending |
| Baseline menu change and close times in minutes | Pending |
| Table, languages, menu approval and normal kitchen channel | Pending |
| Till workflow, printer mode, signed build and hardware | Pending |
| Time to restore, tolerable loss and actual restore drill | Pending |
| Web revision, database migration, functions and iOS build | Pending |
| Exact pause and resume controls verified by operator | Pending |
| Setup minutes, approval delay, menu preparation and prompts | Pending |
| Data access, exit export, retention and deletion | Pending |
| Pilot costs, proposed monthly price and review date | Pending |

### Shift record · Copy before every attempt

- Site alias, release reference, window in JST, tables and active channel —
- Pause operator, backup and kitchen lead —
- Owner or delegate approval reference and time —
- Engineering approval reference and time —
- Opening decision — **HOLD** until both approvals and current evidence are present.

| Party alias | Round or slip | Accepted time | Visible time | Kitchen acknowledged | Resolution |
| --- | --- | --- | --- | --- | --- |
| | | | | | |

Use one row per deliberate round. Link a replacement slip to the original round. Mark paper-only work explicitly. If an observation is missing, investigate and retain the gap.

| Party alias | Till reference | Expected net ¥ | Actual net ¥ | Absolute gap ¥ | Unexplained ¥ after review | Correction or incident reference |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| | | | | | | |

- Parties offered QR / chose QR / needed help —
- Accepted sends / visible within five seconds / missing observations —
- Lost or duplicated work, disclosures, late tickets, unresolved slips, safety stops —
- Time to detect and switch to paper, if used —
- Close minutes, support minutes and engineering intervention —
- Cashier and shift lead sign-off, reference and time —
- Result — **Unverified** until reviewed. Enter pass, failed attempt or no traffic. Include the cause, action owner and next approved scope.

### Decision record · After the trial

| Measure | Baseline | Pilot observation |
| --- | --- | --- |
| Comparable parties, orders and help requests | | |
| Menu change and closing minutes | | |
| Lost or duplicate work and unresolved differences | | |
| Support minutes and interventions | | |

- Last seven qualifying service references in order, plus any excluded attempts and reasons —
- Accepted sends, on-time sends, weighted percentage and missing observations —
- Last three closes without intervention, verified by —
- Owner's concrete improvement, remaining difficulty and response to monthly offer —
- Decision, next responsible person, deadline and authorized scope —
- If ending, evidence of final reconciliation, export, access removal and closure of charges —
