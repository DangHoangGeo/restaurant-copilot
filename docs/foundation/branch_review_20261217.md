# Branch review • 17 December 2026

Baseline is main at `8689c5c`. This is a dated triage record. Recheck against current main before reusing work. No topic branch was merged, deleted or tested.

## First follow-up before accepting live signups

The [registration handler](../../web/app/api/v1/auth/register/route.ts) parses a password from the request and includes the serialized body in error metadata. The [logger](../../web/lib/logger.ts) forwards metadata. Treat this as a potential credential exposure. The deployed revision, affected requests, log destinations and retention are unknown. Do not paste production records into tickets or AI tools.

Have the security owner verify deployment and restrict affected log access, preserve necessary evidence under controlled access, assess exposure and follow incident procedures where warranted. Replace raw metadata with approved fields and test failure paths using synthetic values at every sink. Commit `efc4035` identifies the relevant removal. Review it separately from its other changes.

## What is worth recovering

| Priority | Reference | Recommendation |
| --- | --- | --- |
| Next | `6ff7379`, `5fc3d15`, `3a5f88f`, `3055bf2` | Consolidate organization, invite, profile and review request protection into one coverage review. Check existing middleware, cookie and mobile auth, shared-IP limits and deny tests before adopting wrappers. |
| Next | `85cbbb7` | Recover the cart test cases for size, topping identity, quantity changes, clearing and removal. Add repeat submissions and price changes. Benchmark before taking the optimization. |
| Next | `5f1bba8`, `2f447c8` | Review item note labels, decorative icons and destructive action confirmations in the current shared controls. Check focus return, translations and cancellation. Exclude generated logs and unrelated lockfiles. |
| During mobile reliability work | Cached ref `origin/codex/add-print-queue-and-retry-manager` | Retain the failed-job visibility idea. Its closure-based retry example needs durable identity and recovery across restart before relying on it. This ref was absent from live heads. |
| During people work | `c0883ee` | Compare employee self-service, leave and attendance scenarios with May staff management changes. Preserve distinct employee and organization permissions. Avoid importing a parallel schema. |
| During iOS review | `08fa715`, local `febcac9` | Check remaining localization and yen tender interactions on device. Main already has quick amounts and iOS UI changes. Reuse only demonstrated gaps. |
| Leave aside | `ff367c8`, `84323e9` | The security plan exists on main. The old menu branch uses historical migration paths. Check current behavior directly if a missing order-note requirement resurfaces. |
| Reconcile separately | staging at `91598e6` | Main has 109 unique commits and staging has five by ancestry. Three staging commits have equivalent patches on main. Inspect the remaining merge history and deployed migration ledger before the next release. Never infer deployed schema from a branch name. |

## Scope and limits

Compared fetched refs with the live remote head list and Git ancestry. Of 102 live heads, 97 were outside main's ancestry. These included 71 Palette branches, 10 Bolt branches and 16 others. Three local branches were outside main, two sharing tips with live heads. Sixteen additional cached remote refs were absent from the live list. No pruning was performed.

Reviewed changed paths by family and selected diffs, including overlapping menu, cart, permission and logging changes. Counts reflect history, not unique features. Squashes and later rewrites require checking present behavior. This was not a line-by-line audit of all branches. For each candidate first demonstrate the gap on current main, extract a small regression case and review only the relevant change against the [development standard](15_product_and_engineering_standard.md).
