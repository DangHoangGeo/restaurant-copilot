# CoOrder UI/UX handoff

Copy the prompt below into the next coding session from the repository root.

---

Finish verifying **UX4: owner and staff can start without help**, and fix what you find. UX4 is built. Do not start UX5 until these checks pass.

## Start here

1. Read the UX4 result and the UX2 and UX3 review in `docs/foundation/18_pilot_experience_review.md`, then `AGENTS.md`, `DESIGN.md` and the B3 report. Inspect the working tree; UX4 may still be uncommitted on top of `9de3321`.
2. Check free disk space first. Keep at least 10 GB free for the local stack, two web builds and a simulator. The last run stopped because the disk filled and Docker went down.
3. Use the disposable local stack. Set `B3_PROJECT` to its project ID and start the app for B3 with `NEXT_PRIVATE_CAPTCHA_SECRET` set to Google's published test secret, as the B3 report describes. Never bypass a CAPTCHA in a browser.

## Prove it

- B3 and B5 runners on a production build of the final tree.
- Setup in the browser through Finish on a fresh signup, on a phone width in Vietnamese. Time it against 15 minutes with prepared material and record assistance, approval wait and menu preparation separately. Check a member without permission.
- Control, branch and profile pages in both themes and all three languages after the shared font and message changes, including dialogs.
- Live staff queue: a grouped move, a stale line and a closed ticket.
- iPad: sign out offline, sign in as staff with one branch, and VoiceOver on sign-in.

Save sanitized evidence, update the review and board, and leave a concrete next action. Do not deploy, push or approve pilot gates.

## Known and open

The iPad always adds 10% tax at checkout because the branch list function returns no rate. The iPad has no second-factor step. The recovery page address must be on the hosted redirect allow list. B6 pass evidence needs the test iPad.
