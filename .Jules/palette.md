## 2025-05-15 - [Improving Accessibility for Icon-Only Buttons]
**Learning:** Icon-only buttons are common throughout the application (header, tables, card actions) but often lack accessible names, making them unusable for screen reader users despite having visual titles. Existing translation keys like `common.edit`, `common.delete`, and `common.refresh` can be reused for `aria-label` to provide immediate accessibility wins without new strings.
**Action:** Always check icon-only buttons for `aria-label` or `sr-only` text and reuse existing i18n keys for them to ensure accessibility across all languages.

## 2025-05-16 - [Improving Semantic Structure and Real-time Feedback in Forms]
**Learning:** For multi-line inputs like 'Special Requests', using a semantic `<label>` paired with `aria-describedby` for a character counter provides a much more robust experience for assistive technologies. It ensures the field's purpose and its constraints (like character limits) are announced together.
**Action:** Implement real-time feedback (like character counters) using `aria-live="polite"` and ensure they are programmatically linked to their associated inputs.
