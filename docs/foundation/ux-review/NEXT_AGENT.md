# CoOrder UI/UX handoff

Copy the prompt below into the next coding session from the repository root.

---

Continue CoOrder’s UI/UX refactor. **Implement UX2, the guest ordering flow, through verification.** Use your own design judgment. Do not use a redesign skill. Work in the existing product. Leave UX3 and the native app for a separate run with B6.

Our first customers are Vietnamese-speaking restaurant owners in Japan. A guest should be able to scan a table QR, choose a language, order the right dish with confidence and return to the conversation. The owner should be able to focus on service. Keep Vietnamese, Japanese and English first-class. Locale never changes branch, currency, price, tax, permissions or seating.

## Start here

1. Inspect the working tree and recent commits. Preserve unrelated work. Follow `AGENTS.md`, `DESIGN.md` and the required foundation reading. Read `docs/foundation/17_first_pilot_agent_board.md` and the UX1 evidence and UX2 acceptance criteria in `docs/foundation/18_pilot_experience_review.md`. Use the runbook and the B4 menu and B5 repeat-order reports. This is public customer work. UX1 at `82bbe1e` covers the owner web shell and branch choice.
2. Open `docs/foundation/ux-review/menu.html` and `index.html` locally. Try the illustrated menu, modifiers, quantity, cart and language switch. Compare the actual guest page on a phone with the prototype. The prototype ends at cart review. Capture a baseline with synthetic branches A and B in one company and C in another.
3. Trace SmartMenu, CompactFoodCard, ItemDetailModal, FloatingCart and CustomerLayout through resolved menu, seating proof, order submission, retry and history. Verify where the server authorizes the party, recomputes prices and persists the ticket and kitchen lines. Give the short pre-edit summary required by AGENTS.md.

## Art direction

Make the menu feel like it belongs to a particular dining room. Start with the prototype’s Vietnamese print and Japanese woodcut idea. For the fictional Ueno fixture, try letting the steam from the phở become the skyline. Echo one detail in a small bowl mark or section divider. Let the illustration scroll away. Keep a compact restaurant, branch, table, language and cart header. Use warm paper, dark legible type, aligned yen amounts, quiet separators and one obvious thumb-reachable action. Respect safe areas, zoom and reduced motion.

Keep art optional and restaurant-specific. Give a menu with no photos or slow images equally careful typography and spacing. Never invent ingredients, allergens, dish photos, discounts or popularity. Keep operational labels off busy artwork. The owner’s lantern scene belongs to control. Avoid copying it into every restaurant.

## Deliver a complete flow

- Browse → dish → options → review → one deliberate send → status and history. Keep quantity, selected size, toppings, notes, branch, table when known and the full amount visible at review. Distinguish local “カートに追加” from “注文を送信”. Preserve choices, focus and scroll on return and language change.
- Preserve existing authorization, pricing, accepted tickets and retry identity. Never retry an uncertain send as a new order. Keep a visible route to check history after interruption or reload. Only report the stage the server confirmed.
- Use disposable local data and isolated configuration. Keep the first change scoped to guest presentation and translations. Isolate any discovered access or order-integrity issue in the pilot board. Do not change shared authorization, schema, APIs, native code or live environments as a shortcut.

## Prove it

Check all three languages at 375 × 812, a 320 px phone and desktop. Test long names, no photo, a real photo, failed image, keyboard and focus return, 200% zoom, sizes, toppings, notes, empty cart, sold-out changes, expired seating, wrong party and a lost response. Check one-handed use and that the final row clears the cart bar.

Repeat B4 and B5 against the real local order path. Verify Ueno’s ¥900 bowl plus egg totals ¥1,000 and Kanda’s base remains ¥1,100. Reconcile exact orders and kitchen lines for a retry after a lost reply and two intentional identical rounds. Check the unrelated branch and previous party remain isolated. Stop rollout on a wrong destination, missing or duplicate line, or unexplained yen difference. Preserve accepted records.

Run targeted regression tests, lint, type checking and a production build. Review the diff. Save sanitized before/after evidence, update the review and board with verified results and leave a concrete next action. Report changes, test counts, gaps and rollback steps. Do not deploy, push or approve pilot gates. If UX2 is already complete, inspect its evidence and identify the next open slice before editing.
