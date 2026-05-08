## 2025-05-15 - [Improving Accessibility for Icon-Only Buttons]
**Learning:** Icon-only buttons are common throughout the application (header, tables, card actions) but often lack accessible names, making them unusable for screen reader users despite having visual titles. Existing translation keys like `common.edit`, `common.delete`, and `common.refresh` can be reused for `aria-label` to provide immediate accessibility wins without new strings.
**Action:** Always check icon-only buttons for `aria-label` or `sr-only` text and reuse existing i18n keys for them to ensure accessibility across all languages.

## 2026-05-08 - [Focus Management and Filter States]
**Learning:** To maintain high Micro-UX quality, focus must be returned to the relevant input field after a user performs a 'Clear' or 'Reset' action. Additionally, filter tabs and toggle buttons should communicate their active state using the `aria-pressed` attribute to ensure accessibility for screen reader users.
**Action:** Implement focus management via `useRef` for search/filter clear actions and always use `aria-pressed` for interactive elements that represent a persistent active state.
