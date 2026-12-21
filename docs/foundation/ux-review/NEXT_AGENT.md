# CoOrder UI/UX handoff

Copy the prompt below into the next coding session from the repository root.

---

Continue CoOrder’s UI/UX refactor. **Implement UX3, the staff order queue, through verification, starting with branch web.** Use your own design judgment. Do not use a redesign skill. Work in the existing product. Pair any native change with B6 as a separate, reviewable change.

Our first customers are Vietnamese-speaking restaurant owners in Japan. During a rush, staff must see every outstanding ticket for their branch, know what is new, and recover after a dropped connection without guessing. Keep Vietnamese, Japanese and English first-class. Locale never changes branch, currency, price, tax, permissions or seating.

## Start here

1. Inspect the working tree and recent commits. Preserve unrelated work. If the UX2 guest ordering changes are still uncommitted, leave them alone and ask before building on them. Follow `AGENTS.md`, `DESIGN.md` and the required foundation reading. Read `docs/foundation/17_first_pilot_agent_board.md`, the UX1 and UX2 evidence and the UX3 acceptance criteria in `docs/foundation/18_pilot_experience_review.md`, and the B5 and B6 rows. This is branch operations work.
2. Capture a baseline of branch web Orders with synthetic branches A and B in one company and C in another, 12 open tickets, a long modifier and a note. Use the guest pages from UX2 to create real tickets through the local order path.
3. Trace the branch dispatch page, `orders-client-content.tsx` and `OrdersFilters` through the branch-scoped reads and status writes. Verify where the server authorizes the staff member and branch. Give the short pre-edit summary required by AGENTS.md.

## Deliver

- Keep the active date, station and filter count visible when filters are collapsed. Show every outstanding order across the agreed service cutoff. Distinguish no matches, no tickets and unavailable data. Preserve the detail and creation paths. Add no new order writer.
- Show what is new since the last successful read. Freshness comes from a successful branch-scoped reconciliation, not a timer or subscription alone. Ignore late responses and clear the previous scope on branch switch.
- Keep accepted, displayed, acknowledged, printed and paid separate. Never show success before a durable result. On a partial group update, fetch the authoritative lines and show what still needs work.
- Keep the warm dark control style with compact tables. Long modifiers and notes wrap without hiding the last row or the state.

## Prove it

Check Vietnamese, Japanese and English at 375 × 812, 768 and 1440. Simulate a dropped connection, a missed add and a cancellation, a reload, two observers and a branch switch. Check a rush of 12 tickets. Confirm guest notes and toppings from UX2 reach the staff view unchanged.

Repeat B5 against the local order path and reconcile exact orders and kitchen lines. Check the unrelated branch stays isolated. Run targeted tests, lint, type checking and a production build. Review the diff. Save sanitized before/after evidence, update the review and board, and leave a concrete next action. Report changes, test counts, gaps and rollback steps. Do not deploy, push or approve pilot gates. If UX3 web is already complete, inspect its evidence and identify the next open slice before editing.
