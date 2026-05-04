/** @jest-environment node */

jest.mock("@/lib/supabase/server", () => ({
  createClient: jest.fn(),
}));

jest.mock("@/lib/server/auth/password-verifier", () => ({
  verifyUserPassword: jest.fn(),
}));

jest.mock("@/lib/server/rateLimit", () => ({
  RATE_LIMIT_CONFIGS: {
    AUTH: { max: 10, window: "15m" },
  },
  protectEndpoint: jest.fn().mockResolvedValue(null),
}));

import { NextRequest } from "next/server";
import { POST } from "./route";
import { createClient } from "@/lib/supabase/server";
import { verifyUserPassword } from "@/lib/server/auth/password-verifier";

const mockedCreateClient = jest.mocked(createClient);
const mockedVerifyUserPassword = jest.mocked(verifyUserPassword);

function passwordRequest(body: unknown): NextRequest {
  return new NextRequest("https://example.com/api/v1/user/password", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      host: "example.com",
      origin: "https://example.com",
    },
    body: JSON.stringify(body),
  });
}

describe("POST /api/v1/user/password", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("requires an authenticated request-bound Supabase session", async () => {
    mockedCreateClient.mockResolvedValue({
      auth: {
        getUser: jest
          .fn()
          .mockResolvedValue({ data: { user: null }, error: null }),
        updateUser: jest.fn(),
      },
    } as never);

    const response = await POST(
      passwordRequest({
        currentPassword: "OldPassword1",
        newPassword: "NewPassword1",
      }),
    );

    expect(response.status).toBe(401);
    expect(mockedVerifyUserPassword).not.toHaveBeenCalled();
  });

  it("does not update the password when the current password is wrong", async () => {
    const updateUser = jest.fn();
    mockedCreateClient.mockResolvedValue({
      auth: {
        getUser: jest.fn().mockResolvedValue({
          data: { user: { id: "user-1", email: "owner@example.com" } },
          error: null,
        }),
        updateUser,
      },
    } as never);
    mockedVerifyUserPassword.mockResolvedValue(false);

    const response = await POST(
      passwordRequest({
        currentPassword: "WrongPassword1",
        newPassword: "NewPassword1",
      }),
    );

    expect(response.status).toBe(400);
    expect(mockedVerifyUserPassword).toHaveBeenCalledWith({
      email: "owner@example.com",
      password: "WrongPassword1",
    });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("updates the password on the request-bound Supabase client", async () => {
    const updateUser = jest.fn().mockResolvedValue({ error: null });
    mockedCreateClient.mockResolvedValue({
      auth: {
        getUser: jest.fn().mockResolvedValue({
          data: { user: { id: "user-1", email: "owner@example.com" } },
          error: null,
        }),
        updateUser,
      },
    } as never);
    mockedVerifyUserPassword.mockResolvedValue(true);

    const response = await POST(
      passwordRequest({
        currentPassword: "OldPassword1",
        newPassword: "NewPassword1",
      }),
    );

    expect(response.status).toBe(200);
    expect(updateUser).toHaveBeenCalledWith({ password: "NewPassword1" });
  });
});
