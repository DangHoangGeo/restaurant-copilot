## 2025-05-15 - [Improving Accessibility for Icon-Only Buttons]
**Learning:** Icon-only buttons are common throughout the application (header, tables, card actions) but often lack accessible names, making them unusable for screen reader users despite having visual titles. Existing translation keys like `common.edit`, `common.delete`, and `common.refresh` can be reused for `aria-label` to provide immediate accessibility wins without new strings.
**Action:** Always check icon-only buttons for `aria-label` or `sr-only` text and reuse existing i18n keys for them to ensure accessibility across all languages.

## 2025-05-23 - [Character Counters for Textareas]
**Learning:** Adding visible character counters to limited-length textareas (like special instructions) provides essential feedback for users. Linking them via `aria-describedby` and using `aria-live="polite"` ensures that screen reader users are also informed of the current count without intrusive interruptions.
**Action:** When implementing textareas with `maxLength`, always include a visible counter with appropriate ARIA attributes for accessibility.
