## 2025-05-15 - [Improving Accessibility for Icon-Only Buttons]
**Learning:** Icon-only buttons are common throughout the application (header, tables, card actions) but often lack accessible names, making them unusable for screen reader users despite having visual titles. Existing translation keys like `common.edit`, `common.delete`, and `common.refresh` can be reused for `aria-label` to provide immediate accessibility wins without new strings.
**Action:** Always check icon-only buttons for `aria-label` or `sr-only` text and reuse existing i18n keys for them to ensure accessibility across all languages.

## 2025-05-22 - [Contextual Accessibility for Repeated Controls]
**Learning:** In lists or cards where similar actions (like quantity adjustments) are repeated, generic `aria-label`s like "Increase quantity" are insufficient for screen reader users. Appending the item name (e.g., "Increase quantity: [Item Name]") provides essential context. Additionally, marking decorative icons as `aria-hidden="true"` and using semantic `<label>` elements for form fields significantly improves the auditory clarity and structure of the UI.
**Action:** Always include item context in `aria-label`s for repeated actions and ensure form fields have associated `<label>` elements rather than just visual text.
