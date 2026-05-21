## 2025-05-15 - [Improving Accessibility for Icon-Only Buttons]
**Learning:** Icon-only buttons are common throughout the application (header, tables, card actions) but often lack accessible names, making them unusable for screen reader users despite having visual titles. Existing translation keys like `common.edit`, `common.delete`, and `common.refresh` can be reused for `aria-label` to provide immediate accessibility wins without new strings.
**Action:** Always check icon-only buttons for `aria-label` or `sr-only` text and reuse existing i18n keys for them to ensure accessibility across all languages.

## 2026-05-21 - Search & Filter Accessibility
**Learning:** Adding focus management (refocusing input after clear) and explicit selection states (`aria-pressed`) significantly improves the UX for both keyboard and screen reader users in dense menu interfaces.
**Action:** Always implement `useRef` for search inputs to manage focus after resets and use `aria-pressed` for toggle-like filter buttons.
