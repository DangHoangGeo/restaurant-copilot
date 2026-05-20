## 2025-05-15 - [Improving Accessibility for Icon-Only Buttons]
**Learning:** Icon-only buttons are common throughout the application (header, tables, card actions) but often lack accessible names, making them unusable for screen reader users despite having visual titles. Existing translation keys like `common.edit`, `common.delete`, and `common.refresh` can be reused for `aria-label` to provide immediate accessibility wins without new strings.
**Action:** Always check icon-only buttons for `aria-label` or `sr-only` text and reuse existing i18n keys for them to ensure accessibility across all languages.

## 2025-05-23 - [Contextual Accessibility for Cart Actions]
**Learning:** Generic action labels like "Increase quantity" or "Edit Item" are ambiguous in lists like a shopping cart. Providing contextual labels by interpolating the item name (e.g., "Increase quantity for Cheeseburger") significantly improves the experience for screen reader users. Additionally, marking decorative icons with `aria-hidden="true"` and using `aria-busy` for loading states provides necessary semantic clarity.
**Action:** When implementing quantity controls or edit buttons in list contexts, always include the item name in the `aria-label`. Use `aria-busy` on buttons that trigger async operations.
