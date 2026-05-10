## 2025-05-15 - [Improving Accessibility for Icon-Only Buttons]
**Learning:** Icon-only buttons are common throughout the application (header, tables, card actions) but often lack accessible names, making them unusable for screen reader users despite having visual titles. Existing translation keys like `common.edit`, `common.delete`, and `common.refresh` can be reused for `aria-label` to provide immediate accessibility wins without new strings.
**Action:** Always check icon-only buttons for `aria-label` or `sr-only` text and reuse existing i18n keys for them to ensure accessibility across all languages.

## 2025-05-15 - [Improving Accessibility for Search and Filters]
**Learning:** In highly interactive menus, clearing a search or switching filters often causes focus to be lost or reset to the top of the page. By managing focus with `useRef` and communicating active states with `aria-pressed`, the interface becomes much more predictable for keyboard and screen reader users.
**Action:** Use `useRef` to return focus to inputs after clearing them, and always use `aria-pressed` for toggleable filter buttons.
