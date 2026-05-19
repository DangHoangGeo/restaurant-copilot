## 2025-05-15 - [Improving Accessibility for Icon-Only Buttons]
**Learning:** Icon-only buttons are common throughout the application (header, tables, card actions) but often lack accessible names, making them unusable for screen reader users despite having visual titles. Existing translation keys like `common.edit`, `common.delete`, and `common.refresh` can be reused for `aria-label` to provide immediate accessibility wins without new strings.
**Action:** Always check icon-only buttons for `aria-label` or `sr-only` text and reuse existing i18n keys for them to ensure accessibility across all languages.

## 2025-05-16 - [Focus Management for Clear/Reset Actions]
**Learning:** When users click a "Clear" button in a search bar or filter, they often intend to immediately start a new search. If focus is not returned to the input, keyboard users have to tab through multiple elements to get back to the search field, breaking their flow.
**Action:** Always use a ref to return focus to the relevant input field after a 'Clear' or 'Reset' action to maintain high Micro-UX quality and keyboard accessibility.
