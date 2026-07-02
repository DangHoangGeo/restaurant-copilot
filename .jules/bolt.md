## 2025-05-22 - [Optimized Menu Quantity Lookups]
**Learning:** In the customer menu, calling `getQuantityByItemId` (O(N) lookup) for every item during render in a large menu leads to O(N*M) complexity, where N is cart size and M is menu size.
**Action:** Always pre-calculate an item quantity map (O(N+M)) and use O(1) lookups in render loops. Additionally, memoize frequently rendered components like `CompactFoodCard` to prevent expensive re-localizations and formatting on every cart update.
