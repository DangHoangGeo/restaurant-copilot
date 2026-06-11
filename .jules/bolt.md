# Bolt's Journal - Performance Optimization Learnings

## 2025-05-15 - [Menu Rendering Performance]
**Learning:** In scenarios with large menu sets and frequent cart updates, O(N*M) lookups for item quantities within the render loop create noticeable lag. Using `useMemo` to pre-calculate a quantity map reduces this to O(N+M). Additionally, `CompactFoodCard` re-renders on every parent state change because of unstable callback references (inline arrow functions).
**Action:** Always pre-calculate maps for lookups in large list renders and ensure child components are memoized with stable callback references.
