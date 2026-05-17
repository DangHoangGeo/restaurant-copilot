## 2025-05-15 - [Improving Accessibility for Icon-Only Buttons]
**Learning:** Icon-only buttons are common throughout the application (header, tables, card actions) but often lack accessible names, making them unusable for screen reader users despite having visual titles. Existing translation keys like `common.edit`, `common.delete`, and `common.refresh` can be reused for `aria-label` to provide immediate accessibility wins without new strings.
**Action:** Always check icon-only buttons for `aria-label` or `sr-only` text and reuse existing i18n keys for them to ensure accessibility across all languages.

## 2026-05-17 - [Improving Filter Accessibility with aria-pressed]
**Learning:** Filter buttons and category tabs often use visual cues (like background color) to indicate selection, but lack semantic indicators for assistive technologies. Using `aria-pressed` on these buttons provides a clear signal to screen reader users about the current state of the UI.
**Action:** Always apply `aria-pressed` to buttons that act as toggles or filters (e.g., category navigation, smart tabs) using the existing boolean state (e.g., `isActive`).
