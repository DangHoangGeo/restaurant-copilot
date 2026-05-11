## 2025-05-15 - [Improving Accessibility for Icon-Only Buttons]
**Learning:** Icon-only buttons are common throughout the application (header, tables, card actions) but often lack accessible names, making them unusable for screen reader users despite having visual titles. Existing translation keys like `common.edit`, `common.delete`, and `common.refresh` can be reused for `aria-label` to provide immediate accessibility wins without new strings.
**Action:** Always check icon-only buttons for `aria-label` or `sr-only` text and reuse existing i18n keys for them to ensure accessibility across all languages.

## 2025-05-20 - [Focus Management and Filter Accessibility]
**Learning:** For search and filter interfaces, clearing a search term should ideally return focus to the input field to allow immediate re-entry. Additionally, filter tabs/buttons should use `aria-pressed` to communicate their active state to screen readers, and decorative icons within these controls should be hidden using `aria-hidden="true"`.
**Action:** Implement focus restoration after "Clear" actions and use `aria-pressed` for all toggleable filter states.
