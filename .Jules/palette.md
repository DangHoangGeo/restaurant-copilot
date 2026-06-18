## 2025-05-15 - [Improving Accessibility for Icon-Only Buttons]
**Learning:** Icon-only buttons are common throughout the application (header, tables, card actions) but often lack accessible names, making them unusable for screen reader users despite having visual titles. Existing translation keys like `common.edit`, `common.delete`, and `common.refresh` can be reused for `aria-label` to provide immediate accessibility wins without new strings.
**Action:** Always check icon-only buttons for `aria-label` or `sr-only` text and reuse existing i18n keys for them to ensure accessibility across all languages.

## 2026-06-18 - [Purchasing Module UX Hardening]
**Learning:** Destructive actions in administrative interfaces (like deleting expenses or archiving suppliers) benefit significantly from a lightweight confirmation step to prevent accidental data loss. Additionally, micro-UX accessibility such as explicit label-input associations in quick-entry forms ensures a better experience for screen reader users without adding visual clutter.
**Action:** Always include `window.confirm` for destructive actions and ensure all form labels use `htmlFor` associated with input `id`s.
