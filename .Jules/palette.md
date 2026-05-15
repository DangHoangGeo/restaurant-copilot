## 2025-05-15 - [Improving Accessibility for Icon-Only Buttons]
**Learning:** Icon-only buttons are common throughout the application (header, tables, card actions) but often lack accessible names, making them unusable for screen reader users despite having visual titles. Existing translation keys like `common.edit`, `common.delete`, and `common.refresh` can be reused for `aria-label` to provide immediate accessibility wins without new strings.
**Action:** Always check icon-only buttons for `aria-label` or `sr-only` text and reuse existing i18n keys for them to ensure accessibility across all languages.

## 2025-05-16 - [Contextual Accessibility Labels for Quantity Controls]
**Learning:** In cart interfaces with multiple items, generic "Increase quantity" or "Decrease quantity" aria-labels on buttons lead to a confusing experience for screen reader users as they encounter multiple identical buttons. Interpolating the localized item name into these labels (e.g., "Decrease quantity: [Item Name]") provides essential context and makes the cart navigation much more intuitive.
**Action:** When implementing quantity controls or similar repeated actions in lists, always interpolate the item's name into the `aria-label` to ensure unique and descriptive accessible names.
