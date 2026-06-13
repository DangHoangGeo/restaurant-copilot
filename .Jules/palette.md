## 2025-05-15 - [Improving Accessibility for Icon-Only Buttons]
**Learning:** Icon-only buttons are common throughout the application (header, tables, card actions) but often lack accessible names, making them unusable for screen reader users despite having visual titles. Existing translation keys like `common.edit`, `common.delete`, and `common.refresh` can be reused for `aria-label` to provide immediate accessibility wins without new strings.
**Action:** Always check icon-only buttons for `aria-label` or `sr-only` text and reuse existing i18n keys for them to ensure accessibility across all languages.

## 2026-06-13 - [I18n Pattern for Character Counters]
**Learning:** The `customer.menu.characters_remaining` translation key in this app follows a `{count}/200 characters` format. Despite the "remaining" naming convention, it is intended to display the current count against the limit, rather than the subtraction result.
**Action:** When implementing character counters, prefer passing the current length to this key instead of calculating the remaining balance manually to remain consistent with existing translations.
