# CoOrder UI/UX handoff

Copy the prompt below into the next coding session from the repository root.

---

UX1 to UX4 and **UX5 item 1** are built and pass local checks. UX4 and UX5 item 1 may still be uncommitted on top of `9de3321`. Do not start UX5 item 2 before B8 decides the till, or item 3 before the pilot has taught us something.

## Start here

1. Read the UX4 and UX5.1 results in `docs/foundation/18_pilot_experience_review.md`, then `AGENTS.md`, `DESIGN.md` and the agent board. Inspect the working tree before changing anything.
2. Use the disposable local stack and keep at least 10 GB free. Never use the hosted project in the developer's `.env` or `Info.plist`, and never bypass a CAPTCHA.
3. Without Redis each menu edit waits about 5 seconds locally. That wait is the missing cache, not the page.

## Next work, in order

1. **Tax on the iPad.** Checkout always adds 10% whatever the branch setting. Settle this before the iPad takes a payment.
2. **B8**, with the owner's till decision. UX5 item 2 follows it.
3. Checks that need people or devices: an owner in setup, an owner hiding a dish at one branch, VoiceOver, and the B6 pass on the test iPad.

## Decisions waiting for the owner

- May chefs and cashiers open web orders? The current rule refuses them.
- The recovery page address must be on the hosted redirect allow list.

Save sanitized evidence, update the review and board, and leave a concrete next action. Do not deploy, push or approve pilot gates.
