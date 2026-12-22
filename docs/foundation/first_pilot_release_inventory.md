# A2 · First pilot release inventory

**17 December 2026 · HOLD.** The last evidenced web and database deployments differ. No web, database and iOS combination is proven safe to restore. Do not promote the local branch to learn which migrations are missing.

## Observations

| Surface | Latest evidence available | What remains unknown |
| --- | --- | --- |
| Source | Remote main `8689c5c`, staging `91598e6`. Local main `8e9e569` is four commits ahead, including A1. No changes to migrations, functions, workflows or iOS in those four commits. | A1 has no deployment evidence. |
| Production web | GitHub's Vercel deployment [4526173027](https://api.github.com/repos/DangHoangGeo/restaurant-copilot/deployments/4526173027/statuses) succeeded on 29 April at `d2f82f8`. Four later Vercel production records failed, including [8689c5c](https://api.github.com/repos/DangHoangGeo/restaurant-copilot/deployments/4571820253/statuses). | Current domain assignment and build. The accessible Vercel team had no matching repository. A project named web belonged to another repository. |
| Production database and functions | Last successful main push deployment found in [run 24865725180](https://github.com/DangHoangGeo/restaurant-copilot/actions/runs/24865725180), 24 April, `7093b74`. Thirteen later production jobs failed through [d2f82f8](https://github.com/DangHoangGeo/restaurant-copilot/actions/runs/25120515969). [Main tip run](https://github.com/DangHoangGeo/restaurant-copilot/actions/runs/25326642599) failed web, bootstrap and migration checks. Smoke and production deployment were skipped. | Actual project mapping, applied versions, function revisions and schedules. Job results do not establish where a failed rollout stopped. Historical step detail was unavailable for the tip failures. |
| Staging | [Tip run](https://github.com/DangHoangGeo/restaurant-copilot/actions/runs/24791110649) failed web tests and skipped SQL. Staging still calls the older run_changed_migrations.sh. No successful staging push appeared in the queried history. | Isolated staging project, served web build, migration ledger and installed functions. |
| iOS | [Project settings](../../mobile/SOder/SOder.xcodeproj/project.pbxproj) declare SOder 1.0 (1). No matching local SOder archive found in the standard Xcode archive location. | Signed distribution source, installed version, validity window, backend and last known compatible client. |
| Local setup | Web and iOS local configuration resolve to the same Supabase host. Neither is confirmed loopback. No Supabase CLI or management token in the active shell. | Target environment. Use a disposable checkout with explicit local configuration for A3. Do not run seeds, resets or order trials against these defaults. |

## What to compare before any deployment

- The last successful Supabase push had migration head `20260422030000`. The last successful Vercel revision contained 15 additional SQL files through `20260429000100`. Remote main adds nine more through `20260504153000`. These 24 files are a **comparison set**, not a list of unapplied migrations. Review actual versions and schema effects against each environment.
- The initial migration also changed after the successful push. Its added category column has a [forward migration](../../supabase/migrations/20260426113000_shared_menu_category_active.sql). Verify the column and default on upgrade as well as bootstrap. Never replay the initial foundation over live data.
- Confirm deployed revisions for create-monthly-partitions, purge-expired-booking-pii, daily-usage-snapshot and trial-notifications. The first two appeared after the last evidenced success. Check actual table partitioning before assuming scheduled maintenance applies.
- Main and staging are 109 and five commits ahead of their common ancestor respectively. Review the [release contract](08_supabase_release_pipeline.md) against the [main workflow](../../.github/workflows/release-and-migrate.yml) and staging's older workflow. Validate a compatible upgrade in isolation before a separately authorized release. Pushing documentation can also trigger deployments.

## Evidence needed to close A2

Record safe reference labels and dates here. Keep account details, URLs containing credentials, logs and actual project identifiers in restricted records.

- [ ] Hosting owner confirms which deployment serves each domain and the previous rollback candidate.
- [ ] Database owner confirms separate environment mappings, ledger comparison, function versions and scheduler health, including any partial or manual releases.
- [ ] Mobile lead verifies the actual iPad build and its environment against the candidate.
- [ ] Pilot lead names an alert owner, backup and authorized intake pause operator. Record the exact control privately or flag a missing control for B9.
- [ ] Engineering identifies a compatible previous web, database and mobile combination or a tested forward recovery path. Rehearse it in B9.

Use metadata only. No deployment, customer record access or production writes are needed to perform this inventory.
