/** @jest-environment node */

jest.mock("@/lib/server/getUserFromRequest", () => ({
  getUserFromRequest: jest.fn(),
}));

jest.mock("@/lib/server/restaurant-settings-access", () => ({
  resolveRestaurantSettingsAccess: jest.fn(),
}));

jest.mock("@/lib/server/rateLimit", () => ({
  RATE_LIMIT_CONFIGS: {
    UPLOAD: { max: 5, window: "60s" },
  },
  protectEndpoint: jest.fn().mockResolvedValue(null),
}));

jest.mock("@/lib/logger", () => ({
  logger: {
    error: jest.fn(),
  },
}));

jest.mock("@/lib/supabaseAdmin", () => ({
  supabaseAdmin: {
    storage: {
      from: jest.fn(),
    },
  },
}));

import { NextRequest } from "next/server";
import { POST } from "./route";
import { getUserFromRequest } from "@/lib/server/getUserFromRequest";
import { resolveRestaurantSettingsAccess } from "@/lib/server/restaurant-settings-access";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

const mockedGetUserFromRequest = jest.mocked(getUserFromRequest);
const mockedResolveRestaurantSettingsAccess = jest.mocked(
  resolveRestaurantSettingsAccess,
);
const mockedStorageFrom = jest.mocked(supabaseAdmin.storage.from);

function buildOwnerPhotoRequest(params: {
  bytes: Uint8Array;
  fileName: string;
  clientType: string;
}) {
  const formData = new FormData();
  formData.append(
    "photo",
    new File([params.bytes], params.fileName, { type: params.clientType }),
  );

  return new NextRequest("https://example.com/api/v1/upload/owner-photo", {
    method: "POST",
    headers: {
      host: "example.com",
      origin: "https://example.com",
    },
    body: formData,
  });
}

describe("POST /api/v1/upload/owner-photo", () => {
  const restaurantId = "55555555-5555-4555-8555-555555555555";

  beforeEach(() => {
    jest.clearAllMocks();
    mockedGetUserFromRequest.mockResolvedValue({
      userId: "user-1",
      email: "owner@example.com",
      restaurantId,
      subdomain: "branch-one",
      role: "owner",
      restaurantSettings: null,
      organization: null,
    });
    mockedResolveRestaurantSettingsAccess.mockResolvedValue(true);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("rejects spoofed image uploads before storage is touched", async () => {
    const request = buildOwnerPhotoRequest({
      bytes: new TextEncoder().encode("plain text"),
      fileName: "owner.jpg",
      clientType: "image/jpeg",
    });

    const response = await POST(request);

    expect(response.status).toBe(400);
    expect(mockedStorageFrom).not.toHaveBeenCalled();
  });

  it("stores owner photos with detected content type", async () => {
    jest.spyOn(Date, "now").mockReturnValue(12345);
    const upload = jest.fn().mockResolvedValue({ error: null });
    const getPublicUrl = jest.fn().mockReturnValue({
      data: { publicUrl: "https://cdn.example.com/owner-photo-12345.jpg" },
    });
    mockedStorageFrom.mockReturnValue({ upload, getPublicUrl } as never);

    const request = buildOwnerPhotoRequest({
      bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xdb]),
      fileName: "owner.png",
      clientType: "image/png",
    });

    const response = await POST(request);
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(upload).toHaveBeenCalledWith(
      `restaurants/${restaurantId}/owner/owner-photo-12345.jpg`,
      expect.any(Uint8Array),
      {
        cacheControl: "3600",
        contentType: "image/jpeg",
        upsert: false,
      },
    );
    expect(payload).toEqual({
      url: "https://cdn.example.com/owner-photo-12345.jpg",
      path: `restaurants/${restaurantId}/owner/owner-photo-12345.jpg`,
      fileName: "owner-photo-12345.jpg",
    });
  });
});
