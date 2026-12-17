/** @jest-environment node */
import { NextRequest, NextResponse } from "next/server";
import { grantGuestAccess, requireGuestAccess } from "../guest-access";

const original = process.env.CUSTOMER_SESSION_CODE_SECRET;

beforeEach(() => {
  process.env.CUSTOMER_SESSION_CODE_SECRET = "isolated-test-key";
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
  if (original === undefined) delete process.env.CUSTOMER_SESSION_CODE_SECRET;
  else process.env.CUSTOMER_SESSION_CODE_SECRET = original;
});

function proof() {
  const res = grantGuestAccess(NextResponse.json({}), "a", "first");
  const cookie = res.cookies.get("coorder_guest");
  expect(cookie).toMatchObject({ httpOnly: true, path: "/api/v1/customer", sameSite: "lax" });
  return cookie!.value;
}

function request(value: string) {
  return new NextRequest("https://example.invalid/api/v1/customer/orders/history", {
    headers: { cookie: "coorder_guest=" + value },
  });
}

test("only the current branch and party can use a valid proof", () => {
  const req = request(proof());
  expect(requireGuestAccess(req, "a", "first")).toBeNull();
  expect(requireGuestAccess(req, "b", "first")?.status).toBe(403);
  expect(requireGuestAccess(req, "a", "second")?.status).toBe(403);
});

test("missing, modified and expired proofs are denied", () => {
  const value = proof();
  expect(requireGuestAccess(request(""), "a", "first")?.status).toBe(403);
  expect(requireGuestAccess(request("9999999999" + value.slice(10)), "a", "first")?.status).toBe(403);
  jest.advanceTimersByTime(12 * 60 * 60 * 1000);
  expect(requireGuestAccess(request(value), "a", "first")?.status).toBe(403);
});
