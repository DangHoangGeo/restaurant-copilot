# CoOrder UI/UX handoff

Copy the prompt below into the next coding session from the repository root.

---

Continue CoOrder’s UI/UX refactor. **Implement UX4: owner and staff can start without help, through verification.** Use your own design judgment. Do not use a redesign skill. Work in the existing product. Keep web auth, the shared root-layout change and onboarding as separate, reviewable changes.

Our first customers are Vietnamese-speaking restaurant owners in Japan. An owner who has never seen CoOrder must be able to sign up, wait for approval knowing what happens next, and set up a branch without AI and without help. A staff member must be able to sign in on the iPad and reach their branch. Keep Vietnamese, Japanese and English first-class. Locale never changes branch, currency, price, tax, permissions or seating.

## Start here

1. Inspect the working tree and recent commits. UX3 native with B6 should be committed on top of `44a30d3`; if it is still uncommitted, stop and ask. Follow `AGENTS.md`, `DESIGN.md` and the required foundation reading. Read the UX4 section and the UX3 native result in `docs/foundation/18_pilot_experience_review.md`, the B3 report and the board in `docs/foundation/17_first_pilot_agent_board.md`. This touches web auth, a shared web layout, control onboarding and Swift auth.
2. Trace web sign-in, signup, pending approval and onboarding from the page through the handlers to stored data, and Swift sign-in through branch selection. Note where approval state, locale and the document `lang` come from. Give the short pre-edit summary required by AGENTS.md.
3. Use the disposable local stack (synthetic A/B in one company, C in another). The login page needs a reCAPTCHA key locally. Sign in through the B2 runner or a local helper. Never bypass a CAPTCHA in a browser.

## Deliver

- Web and Swift auth: a clear entry identity, safe areas, readable pending state and full localization. Keep approval state truthful. While delivery is unverified, let a pending owner check their status by signing in again. Preserve password, MFA and branch selection behavior.
- Root language and zoom, as a separate shared change: the document `lang` must match the route locale (/vi and /ja reported `en`), pinch zoom must work, and operational typography must stay scoped. Repeat public, auth, control and branch checks after it.
- Onboarding: a manual path that never requires `applyAiDraft` or AI suggestions, manual category entry, and a reviewed branch-name fallback for the required `hero_title_en`. Keep safe existing values. Preserve tax, currency, hours, contact, category and preview. Never auto-publish generated copy. Show which progress is saved and which is not.

## Prove it

Run the B3 cases once each: completion, back, call interruption, expired login, no AI, failed generation, failed branch load, denied actor and retry. Check Vietnamese, Japanese and English at 375 and 1440 px, both themes, 200% zoom, keyboard and focus, and the iPad and iPhone simulators with Dynamic Type. Time a first setup with prepared material against the 15-minute target, and record assistance, approval wait and menu preparation separately. Run web tests, TypeScript, lint, production build, the simulator tests and the B3 and B5 runners. Save sanitized evidence, update the review and board, and leave a concrete next action. Do not deploy, push or approve pilot gates.

Still open from UX3: the item-status route should take an expected state and reject `ordered`; B6 pass evidence needs the test iPad. Both are recorded on the board.
