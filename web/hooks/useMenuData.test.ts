import { menuFetchCacheMode, requestFreshMenuData } from "./useMenuData";

describe("menu fetch cache mode", () => {
  it("uses the browser cache normally", () => {
    expect(menuFetchCacheMode(0)).toBe("default");
  });

  it("skips the browser copy for a short window after a refusal", () => {
    const now = 1_000_000_000;
    requestFreshMenuData(now);
    expect(menuFetchCacheMode(now + 1)).toBe("reload");
    expect(menuFetchCacheMode(now + 14_999)).toBe("reload");
    expect(menuFetchCacheMode(now + 15_000)).toBe("default");
  });
});
