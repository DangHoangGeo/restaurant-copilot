## 2025-05-15 - [Improving Accessibility for Icon-Only Buttons]
**Learning:** Icon-only buttons are common throughout the application (header, tables, card actions) but often lack accessible names, making them unusable for screen reader users despite having visual titles. Existing translation keys like `common.edit`, `common.delete`, and `common.refresh` can be reused for `aria-label` to provide immediate accessibility wins without new strings.
**Action:** Always check icon-only buttons for `aria-label` or `sr-only` text and reuse existing i18n keys for them to ensure accessibility across all languages.

## 2025-05-16 - [Enhancing Complex Component Accessibility]
**Learning:** For complex modals like `ItemDetailModal`, accessibility goes beyond just labels. Decorative icons within accessible buttons should be explicitly hidden with `aria-hidden="true"` to prevent redundant announcements. Character counters for text inputs should use `aria-live="polite"` to keep users informed without interruption. Additionally, `aria-busy` on action buttons provides essential feedback during asynchronous operations that might otherwise be invisible to screen reader users.
**Action:** Implement `aria-hidden` on decorative icons, `aria-live` on status indicators like character counters, and `aria-busy` on loading buttons as standard practice for interactive components.
