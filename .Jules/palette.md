## 2025-05-15 - [Improving Accessibility for Icon-Only Buttons]
**Learning:** Icon-only buttons are common throughout the application (header, tables, card actions) but often lack accessible names, making them unusable for screen reader users despite having visual titles. Existing translation keys like `common.edit`, `common.delete`, and `common.refresh` can be reused for `aria-label` to provide immediate accessibility wins without new strings.
**Action:** Always check icon-only buttons for `aria-label` or `sr-only` text and reuse existing i18n keys for them to ensure accessibility across all languages.

## 2025-05-22 - [Enhancing Smart Menu Interactions]
**Learning:** For interactive menus with filters and search, accessibility can be significantly improved by: 1. Using `aria-pressed` on filter buttons to indicate active state. 2. Implementing focus management to return focus to the search input after clearing it, preventing keyboard focus loss. 3. Explicitly hiding decorative icons within buttons using `aria-hidden="true"` to reduce screen reader noise.
**Action:** Always implement focus restoration when clearing search inputs and use `aria-pressed` for toggleable filter UI elements.
