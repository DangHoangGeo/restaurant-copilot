# CoOrder UI/UX handoff

Copy the prompt below into the next coding session from the repository root.

---

Continue CoOrder’s UI/UX refactor. **Implement UX3 native, the staff order queue on the iPad, together with B6, through verification.** Use your own design judgment. Do not use a redesign skill. Work in the existing product. Keep it a separate, reviewable change from the web work.

Our first customers are Vietnamese-speaking restaurant owners in Japan. During a rush, staff must see every outstanding ticket for their branch, know what is new, and recover after a dropped connection without guessing. Keep Vietnamese, Japanese and English first-class. Locale never changes branch, currency, price, tax, permissions or seating.

## Start here

1. Inspect the working tree and recent commits. UX3 branch web should be committed on top of `ad1396b`; if it is still uncommitted, stop and ask. Follow `AGENTS.md`, `DESIGN.md` and the required foundation reading. Read the UX3 web result in `docs/foundation/18_pilot_experience_review.md`, the B6 row and instructions in `docs/foundation/17_first_pilot_agent_board.md`, and the B5 report. This is mobile app work.
2. Trace `OrdersView`, `KitchenBoardView`, `KitchenItemsListView`, `KitchenBoardComponents` and `OrderManager` from fetch and subscription through the status writes. Note how the iPad learns a ticket was added, cancelled or closed while it was suspended. Give the short pre-edit summary required by AGENTS.md.
3. Use the same disposable local stack as B5 (synthetic A/B in one company, C in another) and send real rounds through the guest pages.

## Deliver

- Freshness from a successful branch-scoped read, not a subscription or timer alone. Ignore late responses and clear the previous branch on switch. Show the time of the last confirmed read and what changed since.
- Match the web queue’s rules: every open ticket regardless of date, notes and toppings intact, and no success before a confirming read. Disclose every table a group action touches. Before writing a status, read and skip lines that another screen already moved, because the item-status route takes no expected state. On a partial update show what still needs work.
- Keep accepted, displayed, acknowledged, printed and paid separate. B7 owns printer recovery; B8 owns checkout and till reconciliation. Preserve grouping and current print routing.

## Prove it

On the intended iPad (or the closest simulator, saying which): suspension and resume, a missed add and a cancellation, restart, the iPad and branch web watching the same ticket, branch switch, and a rush of 12 tickets with a long modifier. Measure B6 delivery timing. Check Vietnamese, Japanese and English, both orientations and Dynamic Type. Run simulator tests and the B5 runner, save sanitized evidence, update the review and board, and leave a concrete next action. Do not deploy, push or approve pilot gates.

Open web follow-ups to decide or file: the service cutoff (A4), inherited company menus in the staff create dialog, an expected-state check and removal of `ordered` on the item-status route, and the 404 for staff without organization membership on `/branch/{id}/orders`.
