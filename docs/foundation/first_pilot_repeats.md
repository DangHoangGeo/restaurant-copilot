# B5 · Safe retries and intentional repeat rounds

**Open: local work complete, 2026-12-18.** Local rehearsal on a disposable stack only. Each deliberate guest send now has a stable identity. A retry after a lost answer, a double tap or six identical requests at once lands exactly once, and a deliberate second round of the same dish lands as a new round. Changed contents under an existing identity are refused with nothing written. A bill closes only if it covers every item on the order, so a send racing the close is either on the bill or refused visibly. Closing B5 needs the hosted checks below. No hosted service was changed.

## Before the change

Measured on the B4 build against a real local database with the runbook fixture: a ¥900 bowl with a ¥100 topping, tax 0.

| Case | Observed |
| --- | --- |
| Lost answer, then the same send twice at once | 3 bowls, 3 kitchen lines, ¥3,000 due. Expected 1 bowl and ¥1,000. |
| Staff close prepared before a late send | Close accepted with ¥3,000 paid while ¥4,000 of items were on the order: one bowl unbilled. |
| Send after close | 400 `Invalid or expired session`, shown to the guest as a generic failure. |

The phone sent no identity for a send. The route's request ID was new for every request, and [`append_items_to_order_session`](../../supabase/sql/20_ordering_customer/functions.sql) inserted new lines on every call. Row locking serialised the writes but could not tell a retry from a second round. The iPad closes a bill with a plain update by order ID (`OrderManager.completeCheckout`) carrying its own total, so nothing compared that total with the items.

## What changed

| Area | Change |
| --- | --- |
| Send identity | The [phone](../../web/components/features/customer/layout/CustomerLayout.tsx) creates one submission ID (UUID v4, also on plain-HTTP origins) when the guest taps send. The ID is kept through retries and an unconfirmed result, and replaced only after the server settles it: accepted, or reported as already received with other contents. A new seating starts with no open send. |
| One result per send | [`submit_customer_order_round`](../../supabase/sql/20_ordering_customer/functions.sql) takes the order lock, then looks up the submission. A known ID with the same contents returns its recorded result and writes nothing, even after the bill closed. A known ID with other contents, or from another seating, is refused (`CO422`). A closed seating is refused (`CO410`). Otherwise it validates and writes as before and records the send in `order_submissions` in the same transaction: seating, order, contents hash, line and quantity counts, the total after the send and the source. Every line stores its `order_items.submission_id`, so rounds can be told apart on one table order. The contents hash ignores line and topping order. |
| Order API | The [route](../../web/app/api/v1/customer/orders/create/route.ts) accepts `submissionId`, still requires the guest proof and party limit on every retry, and lets the database decide whether the seating is open so that a late retry gets its true answer. The response adds `submissionId` and `replayed`. Refusals map to 409 `SESSION_CLOSED` and 409 `SUBMISSION_CHANGED`. A missing seating stays 400, and an unreadable body now returns 400 instead of an unexpected-failure log. |
| Follow-up jobs | Job IDs derive from the submission ID, and [dispatch](../../web/lib/server/jobs.ts) passes them to QStash as deduplication IDs. A retry dispatches again, which covers a first attempt whose dispatch failed, and the queue drops duplicates. Both jobs are also safe to repeat. A failed dispatch never turns an accepted send into a failure. |
| Unknown outcomes | A network error, 5xx, 408 or unreadable answer is unknown. The phone retries the same ID after 0.8 s and 2 s. If it is still unknown, the cart stays and the guest is told that sending again is safe. If the guest changes the cart first and the earlier send did land, the server refuses the changed contents and the phone says the earlier order was received, to check Order History and send only what is missing. Messages are in English, Japanese and Vietnamese. |
| Older clients | A request without `submissionId` gets a server-made ID, is recorded as `guest_legacy` and logged once as a warning, so old cached pages keep working and stay visible. `append_items_to_order_session` remains for web builds released before B5 and now delegates to the new function, so there is one ordering implementation. |
| Close guard | A trigger on `orders` refuses a change to `completed` unless the closing total, less tax plus discount, equals the item total within 0.01 (`CO412`). A stale bill fails, the iPad already reports a failed checkout, and the staff reloads and closes again. Repeating the same close on a completed order is not a new transition. |
| Grants | Only the server role can execute the two ordering functions. The migration revokes the `anon` and `authenticated` grants that Supabase's defaults had left on `append_items_to_order_session` (a B4 open item). `order_submissions` has RLS on and is server-only. |

Schema: [`20261218070000_one_result_per_guest_send`](../../supabase/migrations/20261218070000_one_result_per_guest_send.sql), with the same definitions in `supabase/sql/`.

## Local evidence

Candidate: `dbe9b40` plus the B5 changes. Supabase CLI 2.95.2, Postgres 17, Node 22.22.2. Production build from a disposable copy with no `.env`, loopback Supabase, random secrets and an unreachable placeholder Redis. One server skipped background jobs; a second pointed QStash at an unreachable local address to force a failed dispatch without contacting any outside service.

| Check | Observed |
| --- | --- |
| Upgrade and fresh setup | The migration applied on top of 35 migrations to a database holding earlier orders, whose lines keep `submission_id` empty. On a blank stack the canonical bootstrap applied cleanly. Function bodies, grants, columns, constraints, indexes, trigger, RLS and comments for the B5 objects matched the migrated database line for line (32 lines). Anonymous callers get 401 `permission denied` for the new function. |
| [Repeat runner](../../infra/scripts/run_pilot_repeats.mjs) | 12 checks with exact before/after counts of kitchen lines, quantities, total, recorded sends, distinct rounds and status. Passed 12 of 12 in five runs, each from a fresh reset. An earlier run stopped at its first call while PostgREST reloaded its schema after the reset, failing closed. The runner now waits until the new function is in the schema cache. |
| Reopen the seating | Scanning the same table again returned the same seating: 0 lines before and after. |
| Lost answer | Send committed, answer dropped, then the same send twice at once: both replayed. 0 → 1 line, 1 bowl, ¥1,000, 1 recorded send. |
| Connection cut | Cut 3 ms into the request: never landed; of two retries one wrote and one replayed. Cut at 90% of the measured send time (≈340 ms): already committed; both retries replayed. Every run: 0 → 1 line, ¥1,000. |
| Same request in parallel | 6 identical requests at once: 1 accepted, 5 replayed. 0 → 1 line, ¥1,000. |
| Second round | The same bowl under a new ID: 1 → 2 lines, ¥2,000, 2 sends, 2 distinct submission references in send order. |
| Changed intent | Quantity 2 under round 1's ID: 409 `SUBMISSION_CHANGED`. Round 1's ID from another seating: 409. Round 1's ID without the guest proof: 403. Both seatings unchanged: 2 lines, ¥2,000 and 0 lines. |
| Older client | Two requests without IDs: 0 → 2 lines, ¥2,000, both recorded as `guest_legacy`. |
| Failed dispatch | With the queue unreachable, the send returned 200 once (0 → 1 line), its retry was replayed (still 1), and the server logged two failed dispatches as warnings. |
| Discount and close | ¥100 discount, ¥1,900 recorded at the test till with ¥2,000 of items. The same confirmation sent twice: both 200, 1 transition to `completed` in the audit log, total ¥1,900, discount ¥100, still 2 lines. |
| After close | A retry of round 2 was replayed with its original result. A new send got 409 `SESSION_CLOSED`. Nothing written. |
| Send against close | 8 races per run, close delays spread from 0 to 2× the measured send time. 3 to 5 per run had the late bowl land first: the stale ¥1,000 close was refused (`CO412`), the order stayed open with 2 lines and the reloaded ¥2,000 close succeeded. The rest closed first: the send got 409 `SESSION_CLOSED`. 0 completed orders whose bill misses an item. |
| B4 regression | The [menu runner](../../infra/scripts/run_pilot_menu.mjs) passed 9 of 9 against the B5 build. Its guest sends carry no ID, so this also exercised the older-client path. Its after-close check now expects 409 `SESSION_CLOSED`. |
| Phone view | Production build at 375 px from a QR link. Vietnamese: first answer dropped after commit; the phone retried with the same ID, went to Order History and showed one phở with egg at ¥1,000 (database: 1 send, 1 line). With the cart open, staff closed the bill; send showed «Đơn của bàn này đã đóng» at the top, the cart stayed, nothing written. Japanese, new seating: every attempt failed; 3 attempts all carried one ID, then «ご注文を確認できませんでした» with the cart kept; sending again with the network back used the same ID and history showed ¥1,000. English, desktop: the first send landed with its answer lost, the guest added a second bowl and sent; «Your earlier order was received» appeared, the cart stayed, and the database held only the sends that landed (¥1,000 then ¥900, total ¥1,900). |
| Unit tests | Route: submission ID and source, replay with the same job IDs, older client, invalid ID, unreadable body, `CO404`/`CO410`/`CO422` mapping without jobs, unavailable dishes, failed dispatch still accepted. Phone helper: outcome classification, retry stops at a definite answer, unknown after the last retry, UUID v4 with and without `randomUUID`. Web passed 256 tests in 47 suites, TypeScript, lint and a production build. |

## Open before closing B5

- **Hosted check.** Repeat the runner and phone views on the candidate build with the configured Upstash store, a real QStash queue (confirm duplicate job IDs are dropped) and real instances, as an authorized operator.
- **Rollout order.** Apply the migration before the web release. Older web servers keep working through the wrapper; the close guard applies to every client at once. Watch `orders-create-api` 409, 500 and `Guest send without a submission ID` counts, and iPad checkout failures, after release. If the close guard blocks legitimate checkouts, drop the trigger with a forward migration; accepted lines and recorded sends are untouched. Remove the wrapper once no pre-B5 web build serves guests.
- **iPad close.** Verified with the same PostgREST update the iPad issues, as signed-in staff, not on the device. A refused stale bill shows the generic checkout failure. B8 owns the clearer message, reload, zero-row updates, discount approval and money changes after close.
- **Staff writers.** iPad item adds, the owner order route and the legacy staff route write orders without submission identity, and staff `create_order` still opens a new ticket on an occupied table. Decide under B6 and B8.
- **Reload during an unknown send.** Since UX2 the cart and open submission ID persist in the tab's session storage for that seating (12 hours). After a reload the cart flags the unconfirmed send and asks the guest to check Order History first; a resend reuses the same ID and is replayed. Another tab or device starts empty.
- **Downstream tickets.** Kitchen lines are counted as `order_items` rows. Display, acknowledgement and printing are B6 and B7.

## Reproduce in isolation

Follow the [B2 sandbox setup](first_pilot_access.md#reproduce-in-isolation) with project ID `coorder-b5-local`, API port 55481 and database port 55482. Realtime and storage are not needed. Build Next.js from the disposable copy with loopback Supabase values, `NEXT_PRIVATE_DEVELOPMENT=true`, random `JWT_SECRET` and `CUSTOMER_SESSION_CODE_SECRET`, and placeholder Upstash and QStash signing values. Start it on `127.0.0.1:3149`, and a second instance on `127.0.0.1:3150` with `QSTASH_TOKEN` set to any local value, `QSTASH_URL=http://127.0.0.1:9`, no `QSTASH_REGION` and `NEXT_PUBLIC_APP_URL=http://127.0.0.1:3150`. For the phone view start it on `localhost:3149` and give a table a synthetic `qr_code`.

```sh
API_URL=http://127.0.0.1:55481 ANON_KEY=<local anon key> node infra/scripts/run_pilot_repeats.mjs
```

The runner commits synthetic rows and requires an empty stack. Reset with `supabase db reset --local --no-seed --yes` between runs and stop with `supabase stop --no-backup`.
