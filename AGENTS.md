# CoOrder agent guide

## Vision

Any owner with a phone should be able to set up a restaurant, run a shift, delegate work and explain the day's money. Then they can put the phone away and focus on guests and staff.

Start with Vietnamese-speaking owners in Japan. Support Vietnamese, Japanese and English across owner, staff and guest workflows. Each person chooses their language. Business country, currency, timezone, tax rules and permissions stay independent of that choice.

**What can the owner finish more easily, and how will they know it worked?** Favor fewer decisions, fewer interruptions and safe recovery. Protect guest orders, privacy, branch isolation and financial accuracy first. If a task conflicts with these foundations, stop and explain the conflict.

## Before implementation

For first-pilot work, resume from the [agent execution board](docs/foundation/17_first_pilot_agent_board.md). Use the [restaurant runbook](docs/foundation/16_first_pilot_execution_plan.md) for acceptance criteria. Update the board with verified results and the next action. Leave live approvals to the named operators.

1. Classify the work as founder control, branch operations, public customer, platform approval or subscription, shared domain foundation, or mobile app.
2. Read the [foundation index](docs/foundation/README.md), [owner plan](docs/foundation/00_owner_business_operations_plan.md), [domain boundaries](docs/foundation/01_organization_branch_menu_foundation.md), [execution plan](docs/foundation/02_ai_agent_execution_plan.md) and [product and engineering standard](docs/foundation/15_product_and_engineering_standard.md).
3. Follow the index's required topic guides. Read [DESIGN.md](DESIGN.md) before any UI or UX work. Use the [Japan pilot plan](docs/foundation/14_vietnamese_owners_japan_pilot.md) for first-market decisions. Verify current behavior against the code before relying on a dated review.
4. Inspect the working tree and trace the relevant workflow from caller through authorization to stored data. Preserve unrelated work.
5. Before editing code, send a short summary confirming the reading and architecture review. Name the actor, goal, constraints, what must stay stable, likely files and why they belong there, database/API/UI impact and planned verification.

## Keep ownership clear

| Surface | Responsibility |
| --- | --- |
| Root domain | Marketing, authentication, pending approval and platform administration |
| `/{locale}/control/*` | Organization ownership, branch setup, people, finance and reporting |
| `/{locale}/branch/*` and `/{locale}/branch/{branchId}/*` | Daily execution at one authorized restaurant |
| Public restaurant | Branch website, resolved menu and guest ordering |

- An organization owns one or more branches. Each `restaurant` is an operating branch. Keep the active scope visible, label transitions into branch operations and never silently apply a write to every branch.
- Organization members hold control permissions. Employees have schedules, attendance and branch duties. Keep these models separate.
- Protect customer ordering. Resolve inherited menus at the branch. Check translations, descriptions, sizes, toppings, images, category state, visibility, availability and pricing together. Preserve accepted tickets when the menu changes.
- Keep permissions, attendance, finance, reporting and billing explicit and auditable. Distinguish revenue, expenses, purchases, shared costs and payroll. Label the source, period, currency and live or closed status in reports and exports. Preserve closed monthly snapshots.

## Design for a busy shift

- Complete the workflow from list and detail through create, edit and confirmation. Handle empty, loading, denied, error and interrupted states. Preserve safe progress and show the next action.
- Use safe defaults and defer optional setup. Keep the warm dark glass control style. Prefer compact tables for operational data and reserve cards for focused summaries, previews and empty states. Remove decorative statistics and unnecessary navigation.
- Use a focused modal or page for meaningful edits with explicit save and cancel. Label destructive, approval, visibility, publish, payment and scope changes. Show affected branches before committing.
- Use employee tables with branch filters, role, status, hours history, access rights and salary close actions. Protect personal details.
- Let users crop images visually. Optimize files silently.
- Localize all product copy. Keep frequent actions reachable with one hand, preserve keyboard focus and provide accessible names. Show confirmed state and a safe way to check uncertain results.

## Build for safe changes

- Prefer the smallest complete change. Reuse existing patterns, use fully typed TypeScript without implicit `any`, keep handlers thin and isolate side effects. Give each business rule one authoritative implementation.
- In `web/`, use `app/` for pages and handlers, `components/` for UI, `lib/server/` for services, `shared/` for types and schemas, and `messages/` for translations. In `mobile/SOder/SOder/`, use the existing `views/`, `services/`, `models/` and `localization/`.
- Prefer `web/app/api/v1/owner/organization/*` and permission-gated services. When touching `api/v1/restaurant/*` or owner endpoints relying on `users.restaurant_id`, migrate or harden them. Organization permissions take precedence.
- Validate inputs and authorize the actor, action and resource server-side. Never trust a submitted branch ID. Enforce equivalent access for Swift, database policies, realtime, storage, jobs and exports.
- Keep secrets out of source. Allowlist diagnostic fields. Never log raw request bodies, credentials, session codes or private employee data. AI drafts require review and the same permissions as manual changes.
- Make failures explicit for setup, invites, approvals and money. Persist one result per deliberate submission and reconcile after reconnect. Distinguish accepted, displayed, acknowledged, printed and paid. Never repeat a payment or ticket blindly.
- Reuse request data and scope caches to authorized access. Prefer indexed filters and snapshots for reporting. Justify new polling, expensive joins or infrastructure with measurements.
- Keep `supabase/sql/` canonical. Pair live schema changes with a forward migration in `supabase/migrations/` or explain why rollout SQL is unnecessary. Preserve older client compatibility.

## Before delivery

- Run targeted tests and lint. Cover success and meaningful failure for risky changes. Add regression tests for permissions, branch scope, orders, money and attendance. Include denied access, replay and concurrent updates where relevant.
- Inspect changed web UI in the running browser at the user's active locale and viewport, then on a narrow phone. Check Vietnamese and Japanese text. Verify native changes on the relevant simulator or device.
- Check customer ordering when shared paths change. For migrations test fresh setup and upgrade. For risky releases name the signal to watch, when to stop and how to recover without losing accepted orders.
- Update affected foundation docs when behavior, ownership, routes, permissions, rollout or readiness changes. Review the final diff. Report what changed, checks run, unverified areas and why, rollout notes and remaining risks.
