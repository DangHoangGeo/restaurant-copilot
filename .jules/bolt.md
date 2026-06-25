## 2026-06-25 - Optimized Cart Quantity Lookups in SmartMenu
**Learning:** Found an O(N * M) complexity bottleneck in the menu rendering loop where each menu item triggered a full cart scan to determine its quantity.
**Action:** Use a memoized hash map (Record<string, number>) to store cart quantities, enabling O(1) lookups during the render loop. This significantly improves performance as the number of menu items or cart items grows.
