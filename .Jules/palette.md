## 2025-05-15 - [Improving Accessibility for Icon-Only Buttons]
**Learning:** Icon-only buttons are common throughout the application (header, tables, card actions) but often lack accessible names, making them unusable for screen reader users despite having visual titles. Existing translation keys like `common.edit`, `common.delete`, and `common.refresh` can be reused for `aria-label` to provide immediate accessibility wins without new strings.
**Action:** Always check icon-only buttons for `aria-label` or `sr-only` text and reuse existing i18n keys for them to ensure accessibility across all languages.

## 2025-05-15 - [Search Focus Management and Auditory Clutter Reduction]
**Learning:** Returning focus to a search input after a "Clear" action is a small but impactful micro-UX improvement that preserves navigation flow for keyboard users. Additionally, decorative icons in high-density interfaces like menus often create "auditory clutter" for screen readers; explicitly marking them with `aria-hidden="true"` significantly improves the signal-to-noise ratio.
**Action:** Use `useRef` to manage focus after resets/clears and audit all decorative icons in complex components for `aria-hidden`.
