## 2025-05-15 - [Improving Accessibility for Icon-Only Buttons]
**Learning:** Icon-only buttons are common throughout the application (header, tables, card actions) but often lack accessible names, making them unusable for screen reader users despite having visual titles. Existing translation keys like `common.edit`, `common.delete`, and `common.refresh` can be reused for `aria-label` to provide immediate accessibility wins without new strings.
**Action:** Always check icon-only buttons for `aria-label` or `sr-only` text and reuse existing i18n keys for them to ensure accessibility across all languages.

## 2025-05-16 - [Focus Management in Search Clear Actions]
**Learning:** In highly interactive mobile-first interfaces like the SmartMenu, clearing a search input should not just reset the state but also return focus to the input field. This maintains the user's flow and prevents keyboard navigation from getting lost, providing a much smoother "micro-UX" experience.
**Action:** Always implement focus management (via refs) when adding "Clear" or "Reset" actions to search or filter inputs.
