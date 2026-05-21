## 2026-05-21 - Memoizing Cart Context and O(1) Lookups
**Learning:** In highly interactive components like a restaurant menu, the cart context is a frequent source of re-renders. Every time a user adds an item or views a section, the cart is accessed. Using a list-based lookup (`find` or `filter`) for quantities in every card can lead to O(N*M) complexity (N items, M cart items).
**Action:** Use a memoized `Map` for O(1) item quantity lookups and wrap the entire context value in `useMemo` to prevent cascading re-renders across the entire menu when any cart update occurs.
