# CoOrder Redesign Requirements Proposal

## Purpose

This proposal defines the requirements for redesigning CoOrder in a separate AI application.

The redesign should create a fresh, consistent product experience for:

- the public CoOrder website
- customer-facing restaurant pages and ordering
- founder management under `/{locale}/control/*`
- branch operations under `/{locale}/branch/*` and `/{locale}/branch/{branchId}/*`

The redesign must not copy the current mixed interface style. Treat the existing product as a source of workflows, routes, actors, data boundaries, and business rules only. The new design should introduce a coherent design system that can support public marketing, guest ordering, owner control, and branch execution without making every surface look the same.

## Product Mission

CoOrder helps restaurant founders operate one or more restaurants from a phone with less stress and more control.

The product must help restaurant teams:

- set up a company and first branch quickly
- manage multiple branches without losing scope
- keep menus accurate and branch-resolved
- accept customer orders safely
- manage people, attendance, salary, costs, purchases, and reports
- understand business numbers without accounting ambiguity
- use AI only where the owner can review the result

The growth strategy is owner operating system first, consumer ordering network later. Public discovery and customer ordering should be strong, but the management product must remain the foundation.

## Non-Negotiable Product Rules

1. Customer ordering must remain stable and branch-scoped.
2. `restaurant` means branch-level operating unit.
3. Organization sits above branches and owns founder control.
4. Menus must resolve at branch level before customers order.
5. Founder work belongs in `/{locale}/control/*`.
6. Branch execution belongs in `/{locale}/branch/*`.
7. Organization members and employees are different actor models.
8. Permissions, attendance, finance, reporting, and billing must be explicit and auditable.
9. Language preference is separate from country, currency, tax, and business rules.
10. All owner, branch, and customer UI must support English, Japanese, and Vietnamese.

## Target Audiences

### Founder

The founder owns the organization and needs a phone-first command center for company setup, branch comparison, menu foundation, people, payroll preparation, finance review, reports, settings, and billing visibility.

The founder should never wonder whether they are editing company-level data or a local branch.

### Founder Finance Partner or Accountant

Finance users need clear access to revenue, expenses, purchases, payroll preparation, month close, snapshots, and exports. They need trustworthy time windows and permission-aware views.

### Branch General Manager

Branch managers need daily branch operations: orders, tables, menu execution, employees, attendance, purchases, local expenses, local finance, and local reports.

### Staff and Employees

Employees are branch-level labor actors. They need scheduling, attendance, and local execution flows. They must not be collapsed into organization members.

### Customer

Customers need a fast, clear restaurant page, menu browsing, table/session flow, cart, checkout, order history, booking, and simple recovery from errors.

### Platform Admin

Platform admins need approval, subscription, tenant health, logs, support, and operational oversight. This proposal focuses on public, customer, founder, and branch surfaces, but the redesign system should leave room for platform admin.

## Scope

### Included

- Public CoOrder website
- Public restaurant/company pages
- Customer ordering pages
- Customer booking and order history
- Founder control routes
- Branch operation routes
- Shared navigation, design tokens, localization patterns, forms, tables, dialogs, empty states, loading states, error states, and mobile behavior
- Requirements for AI-assisted owner workflows

### Excluded

- A visual refresh that only rearranges current sections
- A redesign that copies current mixed styling
- Database schema redesign
- Backend implementation details beyond API and data requirements
- Marketplace or network-wide consumer ordering beyond the public restaurant/discovery foundation
- Claims that the customer AI assistant is production-ready unless backed by real reviewed behavior

## Application Structure

### Root Public Web

Route family:

- `/{locale}`
- `/{locale}/discover`
- `/{locale}/login`
- `/{locale}/signup`
- `/{locale}/signup/pending-approval`
- `/{locale}/pending-approval`
- `/{locale}/terms`
- `/{locale}/privacy`

Purpose:

- explain CoOrder to restaurant founders
- route founders into signup and login
- support public discovery where available
- show legal and trust information
- clearly handle pending approval after signup

Required public web pages:

- Landing page
- Product overview
- Pricing or plan selection entry
- Signup
- Login
- Pending approval
- Public restaurant discovery
- Terms
- Privacy
- 404

Public web requirements:

- The first screen must communicate CoOrder as a restaurant operations and ordering product.
- The landing page should show product workflows and restaurant context, not generic feature cards.
- Founder signup should capture subscription intent, organization details, and first branch basics.
- Pending approval should explain status and next steps without sending the founder to branch operations.
- Public discovery should show real restaurant identity, signature dishes, operating status, location, and order or view actions.
- Legal pages must be readable and accessible.

### Public Restaurant and Customer Pages

Route family:

- branch-scoped customer restaurant presence
- `/{locale}/menu`
- `/{locale}/booking`
- `/{locale}/history`

The exact public URL may depend on subdomain, organization identifier, branch code, QR parameters, table id, session id, and passcode.

Purpose:

- help guests understand the restaurant
- browse branch-resolved menu
- start or join a table session
- order items with sizes, toppings, notes, and quantities
- view cart and checkout
- track or review order history
- book a table where enabled

Customer page requirements:

- Always show the active restaurant or branch identity.
- Customer ordering must use branch-resolved menu data.
- Menu items must support localized names, localized descriptions, images, categories, sizes, toppings, availability, prices, and recommendation tags.
- Unavailable or hidden items must not be orderable.
- The cart must make table/session state clear.
- Checkout must show item totals, modifiers, discounts, tax, and final total with currency.
- Booking must provide validation, confirmation, and recoverable errors.
- Order history must show order status, item status, timestamps, session information, and QR/passcode recovery where relevant.
- Empty states must explain whether the issue is no menu, closed restaurant, missing table/session, unavailable item, or network failure.
- Loading states must match the page structure.
- Customer pages must be fast on mobile and easy to use with one hand.

Public restaurant page requirements:

- The restaurant page should present the branch or company brand through food, gallery, signature dishes, opening hours, contact, address, owner story, reviews, and primary order or booking actions.
- Restaurant logos are supporting identity. Food and venue imagery should carry the page.
- If a company has multiple branches, branch choice must be explicit.
- The page must never imply that an order is organization-wide; customers order from one branch.

### Founder Control

Route family:

- `/{locale}/control/onboarding`
- `/{locale}/control/overview`
- `/{locale}/control/restaurants`
- `/{locale}/control/restaurants/{branchId}`
- `/{locale}/control/menu`
- `/{locale}/control/people`
- `/{locale}/control/finance`
- `/{locale}/control/homepage`
- `/{locale}/control/settings`
- `/{locale}/control/profile`

Purpose:

- organization-scoped owner control
- company setup
- branch setup and comparison
- owner-level members and permissions
- organization shared menu foundation
- public homepage management
- cross-branch finance and reporting
- billing and company settings

Founder control requirements:

- Founder control must feel like the owner can run the business from a phone.
- Navigation must map to owner jobs: home, branches, menu, people and salary, finance, public page, company settings, profile.
- Mobile navigation must keep the next action thumb-reachable.
- Desktop navigation may use a persistent sidebar if it improves scan speed.
- Every page must make organization scope clear.
- Branch drill-downs inside founder control must show branch identity and only link to branch operations with clear labels.
- Avoid vague dashboards. Every section must help the owner act.
- Prefer operational tables for branches, employees, salary, attendance, finance rows, purchases, expenses, suppliers, reports, categories, and menu items.
- Cards are acceptable for KPI strips, focused summaries, previews, modals, and empty states.
- Important edits must use full forms in modals, drawers, or dedicated pages with explicit save and cancel.
- Avoid inline editing for meaningful business changes.
- Destructive, payment, approval, publishing, visibility, close, export, and scope-changing actions must have explicit labels.

Founder onboarding requirements:

- Approved founders land in `control/onboarding`, not a branch dashboard.
- Onboarding should collect company basics, first branch basics, timezone, currency, tax defaults, brand basics, public page basics, opening hours, and initial shared menu categories.
- AI may draft multilingual copy and setup suggestions.
- AI output must wait for founder review before saving or publishing.
- The user should be able to skip non-critical polish and finish required setup quickly.

Founder overview requirements:

- Show today revenue, this month revenue, this month costs, and month-close coverage.
- This month costs must include branch purchasing, branch expenses, and shared company expenses.
- Show menu movement from completed orders and real order items.
- Show payroll preparation: approved payroll, projected month-end payroll, cash remaining to prepare, missing salary-rate warnings, and branch payroll breakdown.
- Show branch performance in a comparison table with revenue, costs, gross profit, open/staff counts, and close status.
- Every number must have branch scope, time window, and accounting meaning.

Founder branches requirements:

- Branch list must be a scannable table or dense list.
- Branch rows should show branch name/code, revenue, costs, gross profit, open orders, staff count, setup status, month-close status, and clear action.
- Branch detail tabs should focus on overview, finance, team, and setup.
- Branch setup should include address, contact, opening hours, table setup, menu inheritance state, public page status, and operational readiness.

Founder menu requirements:

- `control/menu` is the organization shared menu foundation.
- Categories and items should be tables or dense lists with localized names, active/hidden state, category, price, and clear edit actions.
- Menu item creation should be a guided workflow with item name, descriptions, ingredients, toppings, sizes, image, category, base price, availability, and branch inheritance impact.
- AI may improve and translate menu content across English, Japanese, and Vietnamese, but must wait for owner review.
- Image handling should provide visual crop and preview controls. Technical file-size or output-quality text should remain hidden unless diagnostics are requested.
- Visibility actions must be clear, such as selling/hidden and hide/show.

Founder people requirements:

- Organization members and employees must be separate.
- Organization members need role, scope, invite status, branch access, and permission actions.
- Employees need branch filters, role/status, protected personal detail handling, working hours, schedules, attendance approval, salary preparation, and payment status.
- Salary payment should be per employee/month and auditable.
- Do not collapse employees into organization members.

Founder finance requirements:

- Distinguish revenue, expenses, purchases, shared company expenses, payroll preparation, month close, exports, live data, and closed data.
- Organization roll-up should prefer closed branch data when presenting final accounting views.
- Live data may be shown for operations, but must be labeled as live or incomplete.
- Exports must be permission-gated and auditable.

Founder public page management requirements:

- Founders should manage company and branch public presentation from control without losing branch scope.
- The flow should include gallery, signature dishes, owner story, contact, hours, location, brand preview, and publish status.
- Preview should show mobile and desktop customer views.

Founder settings requirements:

- Company profile, billing, country, timezone, currency, tax defaults, role pay rates, public domain/subdomain, and business preferences belong here.
- Language preference must not be treated as country, currency, or tax logic.

### Branch Operations

Route family:

- `/{locale}/branch`
- `/{locale}/branch/{branchId}`
- `/{locale}/branch/{branchId}/orders`
- `/{locale}/branch/{branchId}/tables`
- `/{locale}/branch/{branchId}/menu`
- `/{locale}/branch/{branchId}/employees`
- `/{locale}/branch/{branchId}/employees/scanner`
- `/{locale}/branch/{branchId}/purchasing`
- `/{locale}/branch/{branchId}/finance`
- `/{locale}/branch/{branchId}/reports`
- `/{locale}/branch/{branchId}/bookings`
- `/{locale}/branch/{branchId}/promotions`
- `/{locale}/branch/{branchId}/profile`
- `/{locale}/branch/{branchId}/onboarding`

Purpose:

- branch-scoped daily execution
- orders, tables, local menu, employees, attendance, purchasing, expenses, finance inputs, reports, bookings, and promotions

Branch operations requirements:

- Every branch page must show active branch identity.
- Branch context must be resolved and validated server-side.
- Do not trust branch identity from request body alone.
- Daily branch operations should prioritize speed, state clarity, and low cognitive load.
- Staff should see only what their role permits.
- Branch operations may link back to founder control only when the action is company-level and clearly labeled.

Branch home requirements:

- Show the branch's operational day: open orders, table status, staffing status, key alerts, today's sales, and shortcuts to orders, tables, employees, menu, purchasing, and finance.
- Avoid organization-wide metrics here unless explicitly labeled as comparison context.

Orders requirements:

- Show order queues by state.
- Support item-level status where needed.
- Make table/session, customer note, item modifiers, and timing visible.
- Status changes must be explicit and recoverable where possible.

Tables requirements:

- Show table list, QR code status, active sessions, guest count, and session recovery.
- QR generation and table setup should be clear for staff and managers.

Branch menu requirements:

- Branch menus are operational menus.
- Show inherited organization items and branch overrides explicitly.
- Local availability, prices, and hidden state must be safe for customer ordering.
- Branch overrides must be auditable.

Employees and attendance requirements:

- Show staff directory, schedule, daily attendance, approval inbox, scanner entry, QR/manual fallback, performance context, and salary preparation where permitted.
- Scanner route should be optimized for kiosk/tablet use.
- Attendance approval must show date, branch, employee, hours, exceptions, and approval action.

Purchasing and expenses requirements:

- Show suppliers, purchase orders, branch expenses, statuses, totals, dates, and export or close relationship.
- Add/edit flows must be full forms with validation.

Branch finance requirements:

- Show branch revenue, expenses, purchases, payroll preparation, month close, snapshots, and export readiness.
- Month close must be an explicit workflow, not a passive chart.

Branch reports requirements:

- Show local sales, item movement, category performance, staff-related context where permitted, and time filters.
- Report numbers must be scoped to the branch and time range.

## Design System Requirements

The redesign must create a new system, not inherit the current mixed styling.

Required design system outputs:

- design principles
- color tokens
- typography scale
- spacing scale
- radius scale
- elevation and surface rules
- icon rules
- data table patterns
- form patterns
- dialog/drawer patterns
- mobile navigation patterns
- desktop navigation patterns
- loading skeleton patterns
- empty state patterns
- inline error patterns
- toast/notification patterns
- chart and metric patterns
- accessibility rules
- localization rules

Surface-specific feeling:

- Public web: confident, restaurant-specific, trustworthy, visual, conversion-focused.
- Public restaurant/customer: food-first, fast, clear, branch-branded, checkout-safe.
- Founder control: calm, dense, phone-first, operational, explicit, organization-scoped.
- Branch operations: fast, practical, branch-scoped, state-heavy, easy for staff during service.
- Platform admin: dense, controlled, audit-focused.

General visual requirements:

- Avoid generic SaaS layouts.
- Avoid generic AI gradients or vague "assistant" styling.
- Avoid decorative dashboards that do not help the user act.
- Avoid nested cards and excessive rounded containers.
- Use images where they help public or customer pages.
- Use tables or compact lists for operational data.
- Keep touch targets at least 44px on mobile.
- Prevent text clipping, horizontal overflow, and inaccessible contrast.

## Localization Requirements

Supported locales:

- English
- Japanese
- Vietnamese

Requirements:

- UI text must come from localization files or an equivalent localization system.
- The active locale leads the visible experience.
- Menu, category, topping, size, restaurant, and public-page content must support multilingual values.
- Numbers, currencies, dates, and times must format by locale while respecting business timezone and currency.
- Do not use flag emoji as language selectors.
- Do not hardcode English into product screens.

## AI-Assisted Workflow Requirements

AI may support:

- onboarding drafts
- restaurant descriptions
- owner story drafts
- menu names and descriptions
- translations
- category suggestions
- image alt text suggestions
- operational summaries

AI must not:

- silently publish customer-facing content
- silently change permissions
- silently change finance, payroll, billing, or month-close records
- claim customer assistant behavior is production-ready without a real reviewed backend workflow

Every AI-assisted save should include:

- generated draft
- owner review
- editable fields
- clear accept, revise, and cancel actions
- audit trail where business data changes

## Data and API Requirements

Preferred API surfaces:

- org-aware founder APIs under `web/app/api/v1/owner/organization/*`
- shared server services under `web/lib/server/*`
- customer APIs under `web/app/api/v1/customer/*`
- public discovery APIs under `web/app/api/v1/public/*`

Transitional surfaces:

- `web/app/api/v1/restaurant/*`
- legacy `web/app/api/v1/owner/*` endpoints that rely on `users.restaurant_id`

Requirements:

- Route handlers should remain thin.
- Business logic belongs in server services.
- Authorization should be centralized.
- Branch access should be validated server-side.
- Input should be validated at API boundaries.
- Sensitive actions should be auditable.
- Finance and attendance logic must remain explicit.

## Required States Per Workflow

Every redesigned workflow must define:

- default state
- loading state
- empty state
- validation error state
- permission denied state
- network/server error state
- dirty form or unsaved changes state
- success confirmation
- mobile state
- desktop state

Workflows that change business data must also define:

- create flow
- detail view
- edit flow
- cancel behavior
- destructive action confirmation
- permission behavior
- audit or history expectation where relevant

## Core Deliverables For The Separate AI Application

The separate AI application should produce:

1. Product map
   - actors
   - route families
   - scope boundaries
   - main workflows

2. Information architecture
   - public web navigation
   - customer page navigation
   - founder control navigation
   - branch operations navigation
   - mobile and desktop variants

3. Design system
   - tokens
   - reusable components
   - state patterns
   - accessibility rules
   - localization rules

4. Screen requirements
   - landing
   - discovery
   - restaurant public page
   - menu
   - cart and checkout
   - booking
   - order history
   - founder onboarding
   - founder overview
   - founder branches list and detail
   - founder menu
   - founder people and salary
   - founder finance
   - founder public page manager
   - founder settings
   - branch home
   - branch orders
   - branch tables
   - branch menu
   - branch employees and attendance
   - branch purchasing
   - branch finance
   - branch reports

5. Component specifications
   - navigation
   - table
   - filters
   - KPI strip
   - chart
   - menu item row/card
   - cart
   - checkout summary
   - branch selector
   - permission-aware action
   - modal/drawer
   - form field
   - image crop/preview
   - language switcher
   - loading skeleton
   - empty state
   - error state

6. Interaction specifications
   - route transitions
   - form submission
   - AI draft review
   - branch switching
   - visibility changes
   - month close
   - salary paid/unpaid actions
   - order status changes
   - table session handling

7. Implementation guidance
   - Next.js route mapping
   - component ownership
   - translation namespace plan
   - API dependency map
   - verification checklist

## Acceptance Criteria

The redesign proposal is acceptable when:

- customer ordering remains branch-scoped and stable
- founder control and branch operations are visually and behaviorally distinct
- organization scope and branch scope are always visible where needed
- public pages help restaurants look credible and drive ordering or booking
- owner pages help founders act from a phone
- operational lists use tables or dense lists rather than decorative cards
- important edits use complete forms with clear save/cancel behavior
- permissions, money, attendance, and billing actions are explicit
- every screen has loading, empty, error, and mobile behavior
- all product UI is localization-aware across English, Japanese, and Vietnamese
- AI suggestions require owner review before saving or publishing
- the design system can be implemented consistently across public, customer, control, and branch surfaces

## Handoff Prompt For The Separate AI Application

Use this prompt when starting the redesign in another AI application:

```text
Redesign CoOrder, a restaurant operating system and ordering product.

Do not copy the existing mixed interface style. Use the existing app only as source material for product workflows, actors, routes, data boundaries, permissions, and business rules.

Create a fresh, consistent design system and screen requirements for:
- the public CoOrder website
- public restaurant and customer ordering pages
- founder management under /{locale}/control/*
- branch operations under /{locale}/branch/* and /{locale}/branch/{branchId}/*

Preserve these rules:
- customer ordering is branch-scoped and must remain stable
- restaurant is the branch-level operating unit
- organization sits above branches
- founder control is organization-scoped
- branch operations are branch-scoped
- menus resolve at branch level before customers order
- organization members are not employees
- permissions, attendance, finance, reporting, billing, and AI publishing must be explicit and auditable
- English, Japanese, and Vietnamese must be supported

Design for phone-first restaurant operators. Public pages can be more visual, customer ordering must be fast and food-first, founder control must be calm and operational, and branch operations must be fast during service.

Produce the product map, information architecture, design system, screen-by-screen requirements, component specifications, interaction states, and implementation guidance needed for a production redesign.
```

