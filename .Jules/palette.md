## 2025-05-15 - [Improving Accessibility for Icon-Only Buttons]
**Learning:** Icon-only buttons are common throughout the application (header, tables, card actions) but often lack accessible names, making them unusable for screen reader users despite having visual titles. Existing translation keys like `common.edit`, `common.delete`, and `common.refresh` can be reused for `aria-label` to provide immediate accessibility wins without new strings.
**Action:** Always check icon-only buttons for `aria-label` or `sr-only` text and reuse existing i18n keys for them to ensure accessibility across all languages.

## 2024-05-22 - [Real-time Character Counter for Limited Inputs]
**Learning:** For inputs with a `maxLength`, users often feel "stuck" when they hit the limit without warning. Providing a visible counter linked via `aria-describedby` and updated with `aria-live="polite"` offers both visual and assistive technology feedback, preventing frustration.
**Action:** Always implement a character counter for textareas or inputs with `maxLength` constraints to provide immediate feedback on remaining space.
