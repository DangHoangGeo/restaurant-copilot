## 2025-05-15 - [Improving Accessibility for Icon-Only Buttons]
**Learning:** Icon-only buttons are common throughout the application (header, tables, card actions) but often lack accessible names, making them unusable for screen reader users despite having visual titles. Existing translation keys like `common.edit`, `common.delete`, and `common.refresh` can be reused for `aria-label` to provide immediate accessibility wins without new strings.
**Action:** Always check icon-only buttons for `aria-label` or `sr-only` text and reuse existing i18n keys for them to ensure accessibility across all languages.

## 2024-06-02 - [Granular ARIA Live Regions for Password Feedback]
**Learning:** Applying `aria-live="polite"` to a large container in a form can cause excessive and confusing announcements for screen reader users as they type. It is better to use targeted live regions for specific status updates (like strength or match status) and `sr-only` labels for static but important information (like requirement met/not met states).
**Action:** Use scoped `aria-live` regions and `sr-only` text for real-time feedback in complex interactive components to avoid auditory overload.
