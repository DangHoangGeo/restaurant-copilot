## 2025-05-15 - [Improving Accessibility for Icon-Only Buttons]
**Learning:** Icon-only buttons are common throughout the application (header, tables, card actions) but often lack accessible names, making them unusable for screen reader users despite having visual titles. Existing translation keys like `common.edit`, `common.delete`, and `common.refresh` can be reused for `aria-label` to provide immediate accessibility wins without new strings.
**Action:** Always check icon-only buttons for `aria-label` or `sr-only` text and reuse existing i18n keys for them to ensure accessibility across all languages.

## 2025-05-16 - [Semantic Feedback for Input Limits]
**Learning:** For inputs with character limits, providing a visual counter is helpful, but it must be semantically linked via `aria-describedby` and use `aria-live="polite"` to ensure screen reader users are aware of their progress without being interrupted. The `characters_remaining` i18n key in this app is used for a "{count}/200" format, where count is the current length.
**Action:** Always pair character counters with `aria-describedby` and `aria-live="polite"` to maintain high accessibility standards.
