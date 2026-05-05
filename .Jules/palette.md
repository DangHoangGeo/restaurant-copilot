## 2025-05-15 - [Improving Accessibility for Icon-Only Buttons]
**Learning:** Icon-only buttons are common throughout the application (header, tables, card actions) but often lack accessible names, making them unusable for screen reader users despite having visual titles. Existing translation keys like `common.edit`, `common.delete`, and `common.refresh` can be reused for `aria-label` to provide immediate accessibility wins without new strings.
**Action:** Always check icon-only buttons for `aria-label` or `sr-only` text and reuse existing i18n keys for them to ensure accessibility across all languages.

## 2025-05-20 - [Focus Management and Toggled State Accessibility]
**Learning:** In highly interactive filter-based interfaces like the SmartMenu, users often lose their place when clearing search terms or switching categories. Returning focus to the search input after clearing ensures a seamless "refine and repeat" loop. Additionally, using `aria-pressed` on filter tabs provides crucial state feedback to screen reader users that visual highlighting alone does not convey.
**Action:** Implement focus redirection for 'Clear' actions and use `aria-pressed` for all toggleable filter/tab elements.
