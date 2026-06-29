## 2025-05-15 - [Improving Accessibility for Icon-Only Buttons]
**Learning:** Icon-only buttons are common throughout the application (header, tables, card actions) but often lack accessible names, making them unusable for screen reader users despite having visual titles. Existing translation keys like `common.edit`, `common.delete`, and `common.refresh` can be reused for `aria-label` to provide immediate accessibility wins without new strings.
**Action:** Always check icon-only buttons for `aria-label` or `sr-only` text and reuse existing i18n keys for them to ensure accessibility across all languages.

## 2026-06-29 - [Enhancing FAQ Accessibility and Delight]
**Learning:** Standard accordion patterns should always include `aria-expanded`, `aria-controls`, and `role="region"` attributes for full screen-reader support. Incorporating `framer-motion` for smooth height transitions significantly improves the micro-UX by providing visual feedback that matches the component's state changes.
**Action:** Use `framer-motion` for accordion/collapsible animations and ensure full WAI-ARIA compliance for all interactive disclosure components.
