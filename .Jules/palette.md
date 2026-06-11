## 2025-05-15 - [Improving Accessibility for Icon-Only Buttons]
**Learning:** Icon-only buttons are common throughout the application (header, tables, card actions) but often lack accessible names, making them unusable for screen reader users despite having visual titles. Existing translation keys like `common.edit`, `common.delete`, and `common.refresh` can be reused for `aria-label` to provide immediate accessibility wins without new strings.
**Action:** Always check icon-only buttons for `aria-label` or `sr-only` text and reuse existing i18n keys for them to ensure accessibility across all languages.

## 2026-06-11 - [Enhancing Accordion Accessibility (FAQ Section)]
**Learning:** For interactive components like accordions (FAQs), visual state (open/closed) must be explicitly communicated to screen readers via `aria-expanded` and `aria-controls`. Content panels should use `role="region"` and `aria-labelledby` to provide landmarks and clear associations.
**Action:** Always implement the full WAI-ARIA accordion pattern for collapsible sections to ensure they are fully navigable and understandable for assistive technology users.
