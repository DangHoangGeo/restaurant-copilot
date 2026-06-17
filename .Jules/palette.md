## 2025-05-15 - [Improving Accessibility for Icon-Only Buttons]
**Learning:** Icon-only buttons are common throughout the application (header, tables, card actions) but often lack accessible names, making them unusable for screen reader users despite having visual titles. Existing translation keys like `common.edit`, `common.delete`, and `common.refresh` can be reused for `aria-label` to provide immediate accessibility wins without new strings.
**Action:** Always check icon-only buttons for `aria-label` or `sr-only` text and reuse existing i18n keys for them to ensure accessibility across all languages.

## 2025-05-16 - [Preventing Accidental Data Loss with Deletion Confirmations]
**Learning:** Destructive actions like deleting gallery images or menu variants in administrative interfaces often lack confirmation, leading to accidental data loss. Using a standardized `confirm_delete` key in `common.json` across all locales allows for consistent, accessible, and safe deletion flows.
**Action:** Always wrap deletion callbacks in a `window.confirm` (or custom modal) and ensure icon-only buttons have descriptive `aria-label` attributes using shared i18n keys.
