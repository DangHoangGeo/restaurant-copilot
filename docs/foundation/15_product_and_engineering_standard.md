# CoOrder product and engineering standard

**An owner with a phone can open a restaurant, delegate a shift, correct a mistake and explain the day's money. Then they can put the phone away.**

Use this document when deciding what to build, reviewing a change or deciding whether to release it. It sets expectations for future work. It makes no claim about today's production readiness. The [pilot plan](14_vietnamese_owners_japan_pilot.md) owns short-term targets. [DESIGN.md](../../DESIGN.md) owns visual treatment. The domain guides in the [foundation index](README.md) own implementation details.

## 1. Decide what deserves to exist

Start with a moment in a restaurant. Who is holding the phone, what interrupted them, what must they know, and how will they know they can walk away? Watch the task once if possible. Write down the current time, handoffs, mistakes and workarounds. Include people who struggle with the first attempt.

When goals compete, protect guest orders, personal data, branch boundaries and financial truth first. Preserve the ability to finish service next. Then reduce effort and improve speed. Defer an enhancement if its failure would stop an unrelated essential task.

- Remove a decision when there is a safe, reversible default. Ask when the choice affects another person, customer visibility, access or money. Reveal advanced settings only when needed.
- Help a single-location owner immediately. Resolve the only authorized location automatically and keep its name visible. Introduce a location selector when there is a real choice. Never silently default a write to all branches.
- Design for Vietnamese-speaking owners in Japan first. Support Japanese guests, mixed-language teams and English throughout. Each person chooses their language independently. Cuisine, nationality, permissions and accounting rules cannot be inferred from language.
- Measure success by completed work and fewer interruptions. More time in the app can signal a problem.

## 2. Design an entire working day

| Moment | What the phone must make possible | Evidence to collect |
| --- | --- | --- |
| First setup | Save the minimum business details, add one sellable item, preview a guest order, verify its destination and deliberately go live. Mark test orders and isolate them from live sales and production printers. | First unassisted rehearsal, active minutes, time waiting for approval and help requests measured separately |
| Before opening | See the current branch, service status, unavailable items and devices requiring attention. Confirm someone can receive orders. | Owner can identify a disconnected kitchen before opening |
| Lunch rush | Make an item unavailable, delegate a task or resolve a missed ticket in place. Show who needs to act next. | Time until guest availability changes and staff see the correct ticket |
| Between shifts | Hand over unresolved work without sharing passwords. Restrict what the next operator can see. | Incoming operator can resume without repeating completed work |
| End of day | Compare expected and counted amounts, explain differences, record corrections and share a suitable export. | Owner can trace a variance to source records and distinguish daily review from month close |
| Away from the restaurant | Review exceptions across authorized locations, delegate and confirm resolution. | Fewer calls to ask whether something was done |

Setup must survive a phone call, approval delay, expired session or closed tab. Show what was saved and the next unfinished step. Never make optional branding, AI, a printer purchase or entry of the complete staff roster a prerequisite for a safe rehearsal. If physical equipment or independent approval is required, show who must do what and how the owner can resume on the phone.

### Interaction contract

1. Start with the active scope, current state and next useful action. Keep normal operation quiet. Interrupt only when someone can act. Group repeated alerts and clear them when resolved.
2. Use compact operational tables with meaningful first columns. At narrow widths keep identity, critical status and action visible. Put secondary fields in a focused detail view. Preserve filters, scroll and selection on return.
3. Give meaningful edits a focused form. Keep intent through validation failures. Show affected branches and consequences before publication, permission changes, payment or close. Use undo only when the effect really can be reversed. Never imply that cancelling a screen retracts a kitchen ticket.
4. Specify initial, empty, loading, stale, offline, denied, conflict, unknown outcome and completed states as applicable. Distinguish an unavailable total from zero. Pair errors with a safe next step. Never show success solely because a button was tapped.
5. Make the normal path possible with one hand. Target 44 by 44 CSS pixels on touch web and 44 points on iOS for frequent controls. Check reach, keyboard overlap, safe areas, text enlargement, visible focus, screen reader names and non-color cues. Use [WCAG 2.2 AA](https://www.w3.org/TR/WCAG22/) as the web review target. Inspect the actual viewport and locale, then repeat the critical task on a narrow phone with Vietnamese diacritics and Japanese line breaks.
6. Write for the person doing the work. For an uncertain order, say “Đang kiểm tra đơn. Vui lòng chưa gửi lại.” Show a status check and a staff fallback. Reserve “Bếp đã nhận đơn” for evidence the kitchen actually acknowledged it.

## 3. Keep authority understandable

Keep a modular application with explicit domain ownership. Add a separate service only when independent failure containment, ownership or measured load justifies its operational cost. Record the simpler alternative, what failed, the owner and how to reverse the decision.

| Decision | Authority | Invariant |
| --- | --- | --- |
| Who can act | Identity, organization membership, branch grants and the relevant employee or guest session | A route, selected branch or hidden control never grants access |
| What can be sold | Branch-resolved menu and availability | Inheritance is resolved before sale. A later menu edit cannot reprice a prior ticket |
| What was ordered | Transactional order and item records | One deliberate submission has one durable result. A second deliberate round can be identical |
| Who has seen it | Kitchen acknowledgement and device delivery records | Accepted, displayed, acknowledged, printed and paid are separate facts |
| Who worked | Attendance events, amendments and approvals | A planned shift is distinct from verified time and salary payment |
| What money means | Payment, refund, expense and close records | Show currency, business period, source, freshness and live or closed status. Never silently rewrite a closed snapshot |
| What the company owes CoOrder | Subscription and billing records | A guest payment and a platform subscription have separate permissions and histories |

Founder control belongs under control, daily execution under branch and guest ordering under the resolved restaurant. Label any transition into branch operations. Keep organization members distinct from employees. In the web app, validate transport data at the route, authorize and coordinate in domain services, and enforce shared transactional invariants in PostgreSQL. Direct Swift access must satisfy the same rules through database policies and functions. Cover every writer, including jobs and legacy clients.

Store instants consistently. Resolve business dates from the branch timezone and explicit cutoff. Use exact monetary representations and documented rounding. In Japan, rehearse a JPY sale after midnight, a month boundary and a later refund. Changing the owner's language must leave the numbers unchanged.

## 4. Make every important action safe to repeat

For a sensitive change, describe the actor, authorized scope, precondition, durable result, downstream effects and correction path. Keep this description in the change review unless it changes a shared contract.

- Resolve scope from verified identity and relationships. Recheck current rights and state at the write boundary. Reject stale revisions with enough information to review the change. Never overwrite another operator's work silently.
- For retryable writes, persist an operation identifier and result atomically with the business change. Bind it to authorized scope and intent. Reauthorize replay, reject changed payloads and specify the retry window. An uncertain client checks the original operation before starting another.
- Commit the essential record first. When delivery matters across crashes, persist delivery intent in the same transaction. Consumers handle duplicates, bounded retries and visible failures. Keep analytics, AI and promotional work off the order acceptance path.
- Treat realtime as a signal. On reconnect reconcile against authoritative records, including cancellations and changes missed while asleep. Ignore late events from an old branch. Allow offline drafts only when privacy and conflict handling are defined. Never queue an invisible payment or claim an offline order was received.
- Distinguish reversible edits, compensating actions and irreversible disclosures. A reprint needs a reason and visible marking. Uncertain physical delivery calls for human verification.

### Worked example — the last bowl at lunch

The owner hides a sold-out dish in Shinjuku while a guest has it in a cart. Show the branch and guest impact. Commit the availability change against the correct revision. Refresh guest listings and validate the cart again at submission. Define the winner by the committed transaction order. Preserve earlier accepted tickets. If the dish became unavailable first, explain it in the guest's language and keep the remaining cart. A sibling branch keeps selling. If the owner loses connectivity, show the last verified state and reconcile before retrying. Test both transaction orders, a stale iPad and a manager restricted to a different location.

## 5. Protect people by default

Use [OWASP ASVS](https://owasp.org/www-project-application-security-verification-standard/) to select verifiable controls for the affected surface. For each new data flow identify who may read it, why it is needed, where copies go, how long they live and who can remove them.

- Deny by default. Check object, action and field access across APIs, database policies, realtime, files, background jobs, caches and exports. Scope cached data by all relevant authorization dimensions or keep it private. Clear private state on logout, revocation and branch change.
- Use individual identities, MFA for privileged access, time-limited audited support access and recovery procedures suitable for a lost phone. Shared devices must lock and switch operators without exposing the prior operator's records.
- Validate input and bound work. Protect cookie-authenticated mutations against cross-site requests. Apply abuse controls appropriate to shared restaurant networks. Keep privileged credentials server-side and separate across environments.
- Allowlist diagnostic fields. Never log raw request bodies, passwords, tokens, guest session codes, payroll details or free-form notes. Apply the same rule to crash reports, screenshots and AI requests. Keep protected audit history separate from debug logs. Record actor, scope, action, outcome, time and safe references.
- AI may propose drafts within current permissions. Show source, uncertainty and changes before approval. Apply accepted changes through normal validation and authorization. Preserve manual completion when generation fails. Never invent allergen claims or delegate access grants, payment or close to a model.

## 6. Operate for the shift that is happening now

Measure service from the user's perspective following [service level objective guidance](https://sre.google/sre-book/service-level-objectives/). Define the event, denominator, window, target, data source and response owner before using a metric as a release gate.

| Signal | How to interpret it | Response |
| --- | --- | --- |
| Accepted submissions with kitchen visibility within target / all accepted submissions requiring kitchen delivery | Count missing acknowledgements of visibility as misses after the deadline. Track human acknowledgement separately | Alert the shift lead, reconcile the ticket and inspect device sync |
| Successful valid submissions / all valid attempts grouped by intent | Include timeouts and service failures. Track sold-out rejections separately. Device evidence or synthetic checks must cover requests never seen by the server | Check availability, offer a staffed fallback and avoid duplicate entry |
| Unexplained till difference by branch and service day | Show absolute differences per location. Opposite discrepancies cannot cancel across branches | Preserve evidence and resolve before close |
| Unassisted task completion and elapsed time | Include abandoned attempts and support interventions. Report small samples as counts | Observe the failed step before adding more UI |

Review by branch and busy period. Quiet hours can mask a failed lunch. At low volume inspect individual misses. A suspected disclosure, lost accepted order or unexplained duplicate financial effect stops rollout even when averages look healthy.

For every critical dependency identify detection, fallback, recovery owner and a rehearsal. If printing fails, use the kitchen board. If digital acceptance is uncertain, pause the affected intake, check in-flight tickets, use numbered paper slips and reconcile before reopening. Set tolerable data loss and restoration time with operators. Prove recovery by restoring into isolation and checking permissions, orders and totals. Keep dated evidence with the release record.

## 7. Improve quickly without breaking older clients

Prefer the smallest complete workflow that can be observed and reversed. Use the highest applicable review level below. Extend existing tests and guides before adding another framework.

| Change | Minimum evidence |
| --- | --- |
| Copy, presentation or navigation | Actual page at active locale and viewport, narrow phone, language and accessibility checks, main task still completes |
| Workflow or shared component | Above where relevant, plus happy path, meaningful failure, interruption and recovery, affected callers and guest ordering regression where shared |
| Permission, money, attendance, order, private data or schema | Above where relevant, plus denied and cross-branch cases, concurrent or replay cases where applicable, audit verification, prior-client compatibility and a staged rollback or forward repair rehearsal |

Use a repeatable fixture with two sibling branches, a second organization, a restricted manager, a revoked member, an employee and separate guest sessions. Compare authorized reads and writes with denied ones. Check side effects as well as response codes.

For schema work update the canonical SQL and forward migration together. Test fresh bootstrap and upgrade. Expand first, deploy compatible writers and readers, verify backfill and remove obsolete fields only after older consumers are accounted for. Keep the last supported installed iOS version in the compatibility check. Never roll back by deleting accepted orders.

Release risky changes to one authorized branch outside busy hours. Name the observer, stop condition, fallback and expiry for temporary flags. Compare before and after. Record incidents as a regression test or recovery exercise. Retire unused flags and legacy paths once caller evidence supports removal.

### A short review record

Use these prompts in the existing task or pull request. One sentence per applicable prompt is enough for routine work.

1. **Job** — Who can finish what on a phone, and which step disappeared?
2. **Trust** — Which branch, permission, data and durable record govern the result?
3. **Interruption** — What happens on stale state, lost response or a second operator?
4. **Evidence** — Which device, locale, tests and failure cases were checked? What remains unverified?
5. **Release** — Who watches which signal, when do we stop and how do we recover?
6. **Learning** — When will we check whether owners need less help?

Document durable ownership changes in the affected foundation guide. For temporary exceptions record risk, compensating control, owner and expiry. Escalate conflicts with foundation rules before implementation. Never treat an exception as permission to bypass isolation or compromise order integrity.
