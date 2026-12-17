/** @jest-environment node */
import { NextRequest } from "next/server";
import {
  __resetRateLimitMemoryStore,
  RATE_LIMIT_CONFIGS,
  rateLimit,
  rateLimitByKey,
} from "../rateLimit";

const mockWarn = jest.fn();

jest.mock("@/lib/logger", () => ({
  logger: {
    warn: (...args: unknown[]) => mockWarn(...args),
    error: jest.fn(),
    info: jest.fn(),
  },
}));

const sharedWifi = () =>
  new NextRequest("https://example.com/api/test", {
    method: "POST",
    headers: { origin: "https://example.com", "x-forwarded-for": "198.51.100.77" },
  });

beforeEach(() => {
  __resetRateLimitMemoryStore();
  mockWarn.mockReset();
});

describe("shared restaurant network", () => {
  it("lets 40 tables open sessions from one address within a minute", async () => {
    for (let table = 0; table < 40; table += 1) {
      expect(
        await rateLimit(sharedWifi(), RATE_LIMIT_CONFIGS.GUEST_ADDRESS, "session-create"),
      ).toBeNull();
      expect(
        await rateLimitByKey(`branch-1:table-${table}`, RATE_LIMIT_CONFIGS.GUEST_PARTY, "table"),
      ).toBeNull();
    }
  });

  it("still caps a single address", async () => {
    const { max } = RATE_LIMIT_CONFIGS.GUEST_ADDRESS;
    for (let i = 0; i < max; i += 1) {
      expect(
        await rateLimit(sharedWifi(), RATE_LIMIT_CONFIGS.GUEST_ADDRESS, "session-create"),
      ).toBeNull();
    }
    expect(
      (await rateLimit(sharedWifi(), RATE_LIMIT_CONFIGS.GUEST_ADDRESS, "session-create"))?.status,
    ).toBe(429);
  });

  it("limits one party without affecting the next table", async () => {
    const { max } = RATE_LIMIT_CONFIGS.GUEST_PARTY;
    for (let i = 0; i < max; i += 1) {
      expect(await rateLimitByKey("branch-1:table-1", RATE_LIMIT_CONFIGS.GUEST_PARTY, "table")).toBeNull();
    }
    expect(
      (await rateLimitByKey("branch-1:table-1", RATE_LIMIT_CONFIGS.GUEST_PARTY, "table"))?.status,
    ).toBe(429);
    expect(await rateLimitByKey("branch-1:table-2", RATE_LIMIT_CONFIGS.GUEST_PARTY, "table")).toBeNull();
  });

  it("lets a shift of 30 staff sign in from one address", async () => {
    for (let person = 0; person < 30; person += 1) {
      expect(
        await rateLimit(sharedWifi(), RATE_LIMIT_CONFIGS.AUTH_ADDRESS, "auth-login"),
      ).toBeNull();
      expect(
        await rateLimitByKey(`staff-${person}@example.invalid`, RATE_LIMIT_CONFIGS.AUTH, "account"),
      ).toBeNull();
    }
  });

  it("limits repeated attempts on one account and never logs the address it was given", async () => {
    const email = "owner@example.invalid";
    for (let i = 0; i < RATE_LIMIT_CONFIGS.AUTH.max; i += 1) {
      expect(await rateLimitByKey(email, RATE_LIMIT_CONFIGS.AUTH, "account")).toBeNull();
    }
    expect((await rateLimitByKey(email, RATE_LIMIT_CONFIGS.AUTH, "account"))?.status).toBe(429);
    expect(JSON.stringify(mockWarn.mock.calls)).not.toContain(email);
    expect(JSON.stringify(mockWarn.mock.calls)).toMatch(/key:[0-9a-f]{32}/);
  });

  it("keeps the same subject separate across endpoints", async () => {
    for (let i = 0; i < RATE_LIMIT_CONFIGS.AUTH.max; i += 1) {
      await rateLimitByKey("same", RATE_LIMIT_CONFIGS.AUTH, "first");
    }
    expect(await rateLimitByKey("same", RATE_LIMIT_CONFIGS.AUTH, "second")).toBeNull();
  });
});
