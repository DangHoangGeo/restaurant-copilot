/** @jest-environment node */
const results: Array<{ count: number | null; error: unknown }> = [];

jest.mock("next/cache", () => ({
  unstable_cache: (read: () => Promise<unknown>) => read,
}));

jest.mock("@/lib/supabaseAdmin", () => ({
  supabaseAdmin: {
    from: () => {
      const query: Record<string, unknown> = {};
      for (const step of ["select", "eq", "neq", "gte", "is"]) {
        query[step] = () => query;
      }
      query.abortSignal = (signal: AbortSignal) => {
        const result = results.shift();
        if (result) return Promise.resolve(result);
        // No answer until the time limit ends the read.
        return new Promise((resolve) =>
          signal.addEventListener("abort", () =>
            resolve({ count: null, error: new Error("aborted") }),
          ),
        );
      };
      return query;
    },
  },
}));

import { getPublicPlatformStats } from "./public-platform-stats";

describe("home page counts", () => {
  beforeEach(() => {
    results.length = 0;
    jest.spyOn(console, "warn").mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it("returns both counts", async () => {
    results.push({ count: 3, error: null }, { count: 12, error: null });
    await expect(getPublicPlatformStats()).resolves.toEqual({
      restaurantCount: 3,
      ordersLast24Hours: 12,
    });
  });

  it("reports unknown instead of zero when one read fails", async () => {
    results.push({ count: 3, error: null }, { count: null, error: {} });
    await expect(getPublicPlatformStats()).resolves.toBeNull();
  });

  it("stops waiting when the database does not answer", async () => {
    const started = Date.now();
    await expect(getPublicPlatformStats()).resolves.toBeNull();
    expect(Date.now() - started).toBeLessThan(4000);
  });
});
