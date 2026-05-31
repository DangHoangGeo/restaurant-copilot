## 2025-05-15 - [Improving Accessibility for Icon-Only Buttons]
**Learning:** Icon-only buttons are common throughout the application (header, tables, card actions) but often lack accessible names, making them unusable for screen reader users despite having visual titles. Existing translation keys like `common.edit`, `common.delete`, and `common.refresh` can be reused for `aria-label` to provide immediate accessibility wins without new strings.
**Action:** Always check icon-only buttons for `aria-label` or `sr-only` text and reuse existing i18n keys for them to ensure accessibility across all languages.

## 2026-05-31 - [Enhancing Search and Filter Accessibility]
**Learning:** Search inputs often lack explicit labels and 'Clear' buttons frequently steal focus without returning it, breaking keyboard navigation. Additionally, toggle-style filters (like categories) need `aria-pressed` to communicate their active state to assistive technologies, as visual cues (colors) are insufficient.
**Action:** Always associate search inputs with labels via `id`/`htmlFor`, use `useRef` to return focus after clear actions, and use `aria-pressed` for stateful filter buttons.
