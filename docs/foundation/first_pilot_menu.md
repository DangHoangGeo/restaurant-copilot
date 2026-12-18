# B4 · Menu, QR and seating

**Open: local work complete, 2026-12-18.** Local rehearsal on a disposable stack only. Each branch's price, translation, weekday, size and topping reaches checkout. A dish sold out during an open cart is refused by name; the guest keeps the rest of the cart, and earlier tickets and branch B are unchanged. A closed seating gives the next party no history or access. Simultaneous scans open one seating. Closing B4 needs the hosted checks below. No hosted service was changed.

## What changed

| Area | Finding | Change |
| --- | --- | --- |
| Weekday | The guest menu filtered weekday dishes by the phone's clock. Checkout used the database clock (UTC). In Japan the two disagreed every night from 00:00 to 09:00: a dish shown could be refused, and one hidden could be ordered. | One rule, the branch's own timezone (`restaurants.timezone`, default Asia/Tokyo): [checkout](../../supabase/sql/20_ordering_customer/functions.sql) and the [guest menu](../../web/components/features/customer/menu/SmartMenu.tsx) use [the branch clock](../../web/lib/utils/branch-clock.ts). The menu rechecks the day every minute. |
| Sold out mid-cart | Checkout stopped at the first unorderable line and returned a generic 500. The phone showed raw English and the guest could not tell which dish failed. | `append_items_to_order_session` checks every line before writing. If any dish is unavailable, hidden today, outside the branch, or its size or toppings no longer match, nothing is written. The function reports all refused dishes (SQLSTATE `CO409`), and the [order API](../../web/app/api/v1/customer/orders/create/route.ts) returns 409 `ITEMS_UNAVAILABLE` with their IDs. The [phone](../../web/components/features/customer/layout/CustomerLayout.tsx) removes only those lines, keeps the cart open and names the dishes in the guest's language. Nothing is resent automatically. Any other failure keeps the cart and tells the guest to check Order History before sending again. |
| Sold-out display | The guest card treated `stock_level <= 0` as sold out, while checkout ignores stock. `stock_level` defaults to 0 and no order consumes it, so any dish saved without a count looked sold out to guests although the kitchen accepted it. | The [card](../../web/components/features/customer/menu/CompactFoodCard.tsx) follows `available`, the switch owners use to sell out, as checkout does. `stock_level` stays an inventory figure for the owner dashboard. |
| Guest notices | Notices sat at z-50 in the bottom corner, under the guest cart (z-9999). On a phone every guest notice was hidden, including the existing send failures. | The [notice layer](../../web/components/ui/toaster.tsx) sits above floating bars, at the top of the screen on phones and bottom right on larger screens, and is announced politely to screen readers. |
| Branch prices | Branches own their prices, but every shared-menu sync wrote the shared price onto each inherited dish and its sizes and toppings, silently undoing a branch's price. | `menu_items.price_overridden` marks an inherited dish whose base, size or topping prices the branch set. After each branch edit, [one helper](../../web/lib/server/organizations/menu-inheritance.ts) compares the branch prices with the shared dish and sets or clears the mark. The [sync](../../web/lib/server/organizations/menu-inheritance.ts) then keeps those prices and still refreshes names, descriptions, photos and options. The migration marks existing branch prices that already differ. |
| Simultaneous scans | Opening a seating checked for an active order and then inserted. `orders` is partitioned by `created_at`, so no unique index could stop a second insert. Eight phones scanning one empty table opened two active seatings, splitting one table across two tickets. | [`open_customer_table_session`](../../supabase/sql/20_ordering_customer/functions.sql) serialises opening per table with a transaction lock and returns the open seating if one exists. The [session service](../../web/lib/server/customer-session.ts) uses it. Only the server role can call it. |

Schema: [`20261218040000_guest_checkout_unavailable_items`](../../supabase/migrations/20261218040000_guest_checkout_unavailable_items.sql), [`20261218050000_branch_price_override`](../../supabase/migrations/20261218050000_branch_price_override.sql) and [`20261218060000_one_customer_seating_per_table`](../../supabase/migrations/20261218060000_one_customer_seating_per_table.sql), with the same definitions in `supabase/sql/`.

## Local evidence

Candidate: `9824ac2` plus the B4 changes. Supabase CLI 2.95.2, Postgres 17, Node 22.22.2. Production build from a disposable copy with no `.env`, loopback Supabase, random secrets, an unreachable placeholder Redis and placeholder QStash signing keys (background jobs skipped).

| Check | Observed |
| --- | --- |
| Upgrade | All 35 migrations applied in order to a fresh stack, including the three above. `price_overridden` is `boolean NOT NULL DEFAULT false`. The canonical function, column and comment match the migrations exactly. `open_customer_table_session` is executable by `service_role` only. |
| [Menu runner](../../infra/scripts/run_pilot_menu.mjs) | Uses the [pilot fixture](../../infra/test_data/pilot_branch_fixture.sql): branches A and B in one company, C in another. Passed all 9 checks in five runs, each from a fresh reset. One other run stopped at its first owner call because the REST API was still restarting after the reset, failing closed; the runner now waits for it. |
| Shared menu and price | A real shared-menu sync gave A and B their own copies and C none. B set 1300, then the shared price changed to 1050: A followed with 1050, B kept 1300 and took the new description. Setting B back to the shared price cleared the mark. |
| Display to checkout | A's guest menu showed 1050 and B's 1300, with the Japanese name, description, size (大盛り 1200) and topping (チャーシュー 150). An A ticket for a large ramen with chashu and two pho stored 1350 + 2 × 900 = 3150 on A's table. |
| Branch isolation | B's dish in A's cart: 409 naming that dish, nothing written. A's party writing to B: 403. |
| Weekday | With the dish visible only on today's date in Kiritimati (UTC+14), an order was accepted when A's timezone was Kiritimati and refused by name when it was Pago Pago (UTC−11), which is always a different day. |
| Last bowl | 8 rounds racing a guest send of ramen and pho against the owner marking ramen unavailable, offsets 0 to 400 ms: in every run 3 were accepted whole and 5 refused by name with nothing written. After each refusal the pho alone was sent. The guest menu then showed ramen sold out. Every earlier A ticket and all of B's tickets were unchanged, and B's ramen stayed available. |
| Turnover | After A's seating closed, its session reported expired and further orders returned 400. A new party scanning the same table got a new, empty seating. Each party got 403 reading or writing the other's seating, and joining the closed seating with its own code returned 400. |
| Simultaneous scans | Before the fix, 8 phones on one empty table opened 2 active seatings. After it, every run opened exactly 1: one phone got the seating and 7 got 403 until they join with its code. |
| Phone view | Production build at 375 px, `/ja/menu` and `/vi/menu` from a QR link. Ramen and pho in the cart, ramen sold out by the owner, then send: the cart stayed open with pho only, the total dropped from 2,100 to 900 yen, and the notice at the top read, in Vietnamese, that Mì ramen shoyu was removed and nothing was sent. The Japanese notice text matched. No order rows were written by either refused send; the remaining pho sent normally. Before the card fix, pho (stock 0, available) showed 在庫切れ and could not be added. |
| Unit tests | Order route: 409 with only valid IDs. Cart split: every variant of a refused dish removed, the rest kept, names localized. Branch clock: Tokyo, Ho Chi Minh, UTC, Sunday as 7, unknown zones. Card: available with stock 0 is orderable, switched off is sold out. Web passed 232 tests in 46 suites, TypeScript, lint and a production build. |

## Open before closing B4

- **Hosted check.** Repeat the runner and the phone views on the candidate build with the configured Upstash store and real instances, as an authorized operator.
- **Rollout order.** Apply the three migrations before the web release: new web code calls `open_customer_table_session` and reads `price_overridden`. Older web servers keep working against the migrated database. Watch guest session creation and `orders-create-api` 409 and 500 rates after release; roll the web back if creation fails, which leaves accepted tickets untouched.
- **Staff tickets.** Staff `create_order` still always opens a new ticket, even on a table with an open guest seating. B5 left staff writers unchanged; decide under B6 and B8.
- **Close path.** The runner closes a seating by setting the order to `completed`. Since [B5](first_pilot_repeats.md) the database refuses a close whose bill misses an item, and a send after close returns 409 `SESSION_CLOSED`. The staff checkout path is exercised under B8.
- **Option edits.** The branch editor deletes and recreates sizes and toppings on every save, so an open cart holding that dish is refused at send (now by name) and the guest re-adds it.
- **Legacy grants.** Closed by the [B5 migration](first_pilot_repeats.md): only the server role can execute `append_items_to_order_session`.
- **Smaller items.** Guest history returns `unit_price` from the current menu; screens use the stored `total`, which is correct. The menu calls `session/check` once without `restaurantId` and gets 400. The notice close button has no accessible name. The home page's "today's hours" still uses the phone clock.

## Reproduce in isolation

Follow the [B2 sandbox setup](first_pilot_access.md#reproduce-in-isolation) with project ID `coorder-b4-local`, API port 55471 and database port 55472. Realtime and storage are not needed. Build Next.js from the disposable copy with loopback Supabase values, `NEXT_PRIVATE_DEVELOPMENT=true`, random `JWT_SECRET` and `CUSTOMER_SESSION_CODE_SECRET`, and placeholder Upstash and QStash values. Start it on `127.0.0.1:3148` for the runner. For the phone view start it on `localhost:3148`, because the middleware forwards branch hosts such as `pilot-a.localhost` to `localhost`, and give a table a synthetic `qr_code`.

```sh
API_URL=http://127.0.0.1:55471 ANON_KEY=<local anon key> node infra/scripts/run_pilot_menu.mjs
```

The runner commits synthetic rows and requires an empty stack. Reset with `supabase db reset --local --no-seed --yes` between runs and stop with `supabase stop --no-backup`.
