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

function buildUploadRequest(params: {
  bytes: Uint8Array;
  fileName: string;
  clientType: string;
  mediaType: string;
}) {
  const formData = new FormData();
  formData.append(
    "file",
    new File([params.bytes], params.fileName, { type: params.clientType }),
  );
  formData.append("type", params.mediaType);

  return new NextRequest("https://example.com/api/v1/upload/media", {
    method: "POST",
    headers: {
      host: "example.com",
      origin: "https://example.com",
    },
    body: formData,
  });
}

describe("POST /api/v1/upload/media", () => {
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

  it("rejects files whose bytes do not match a safe image type", async () => {
    const request = buildUploadRequest({
      bytes: new TextEncoder().encode("not really an image"),
      fileName: "gallery.png",
      clientType: "image/png",
      mediaType: "gallery",
    });

    const response = await POST(request);

    expect(response.status).toBe(400);
    expect(mockedStorageFrom).not.toHaveBeenCalled();
  });

  it("uploads with detected MIME type and safe extension", async () => {
    jest.spyOn(Date, "now").mockReturnValue(12345);
    const upload = jest.fn().mockResolvedValue({
      data: {
        path: `restaurants/${restaurantId}/onboarding/gallery_12345.png`,
      },
      error: null,
    });
    const getPublicUrl = jest.fn().mockReturnValue({
      data: { publicUrl: "https://cdn.example.com/gallery_12345.png" },
    });
    mockedStorageFrom.mockReturnValue({ upload, getPublicUrl } as never);

    const request = buildUploadRequest({
      bytes: new Uint8Array([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      ]),
      fileName: "gallery.txt",
      clientType: "text/plain",
      mediaType: "gallery",
    });

    const response = await POST(request);
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(upload).toHaveBeenCalledWith(
      `restaurants/${restaurantId}/onboarding/gallery_12345.png`,
      expect.any(Uint8Array),
      {
        contentType: "image/png",
        upsert: true,
      },
    );
    expect(payload).toEqual({
      url: "https://cdn.example.com/gallery_12345.png",
      path: `restaurants/${restaurantId}/onboarding/gallery_12345.png`,
    });
  });
});
