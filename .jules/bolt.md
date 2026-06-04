## 2025-06-04 - [Memoization of CompactFoodCard]
**Learning:** Wrapping frequently rendered list items in `React.memo` is essential in this codebase because the `SmartMenu` component is large and triggers many re-renders during search and filter operations.
**Action:** Always consider `React.memo` for components rendered in long lists or those with heavy parent components like `SmartMenu`.
