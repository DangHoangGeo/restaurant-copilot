## 2025-05-15 - [Improving Accessibility for Icon-Only Buttons]
**Learning:** Icon-only buttons are common throughout the application (header, tables, card actions) but often lack accessible names, making them unusable for screen reader users despite having visual titles. Existing translation keys like `common.edit`, `common.delete`, and `common.refresh` can be reused for `aria-label` to provide immediate accessibility wins without new strings.
**Action:** Always check icon-only buttons for `aria-label` or `sr-only` text and reuse existing i18n keys for them to ensure accessibility across all languages.

## 2025-05-16 - [Contextualizing Quantity Controls and Semantic Form Labeling]
**Learning:** Quantity control buttons (Minus/Plus) in modals benefit from item-specific context in their `aria-label` (e.g., "Decrease quantity - [Item Name]") to prevent ambiguity when multiple items are on screen or in complex order flows. Additionally, replacing generic `<p>` tags with semantic `<label>` elements for form section headers ensures correct field association for screen readers.
**Action:** Always include item context in repetitive control labels and prioritize semantic `<label>` elements with `htmlFor` over decorative text for form field descriptions.
