## 2025-05-15 - [Improving Accessibility for Icon-Only Buttons]
**Learning:** Icon-only buttons are common throughout the application (header, tables, card actions) but often lack accessible names, making them unusable for screen reader users despite having visual titles. Existing translation keys like `common.edit`, `common.delete`, and `common.refresh` can be reused for `aria-label` to provide immediate accessibility wins without new strings.
**Action:** Always check icon-only buttons for `aria-label` or `sr-only` text and reuse existing i18n keys for them to ensure accessibility across all languages.

## 2025-05-16 - [Destructive Action Confirmation for Admin UI]
**Learning:** Admin interfaces often have powerful destructive actions like image deletion or record removal. While `window.confirm` is basic, it's a critical safety net that prevents catastrophic data loss from accidental clicks. Standardizing a `confirm_delete` key in `common.json` across all locales enables consistent, safe destructive flows application-wide.
**Action:** Implement a confirmation step for any destructive action (delete, archive, reset) and use the shared `confirm_delete` i18n key to maintain a consistent UX.
