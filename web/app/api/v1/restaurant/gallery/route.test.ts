/** @jest-environment node */

jest.mock("@/lib/server/getUserFromRequest", () => ({
  getUserFromRequest: jest.fn(),
}));

jest.mock("@/lib/server/restaurant-settings-access", () => ({
  resolveRestaurantSettingsAccess: jest.fn(),
}));

jest.mock("@/lib/server/customer-cache", () => ({
  invalidateCustomerPublicCache: jest.fn(),
}));

jest.mock("@/lib/server/rateLimit", () => ({
  RATE_LIMIT_CONFIGS: {
    MUTATION: { max: 20, window: "60s" },
  },
  protectEndpoint: jest.fn().mockResolvedValue(null),
}));

jest.mock("@/lib/supabaseAdmin", () => ({
  supabaseAdmin: {
    from: jest.fn(),
  },
}));

import { NextRequest } from "next/server";
import { POST } from "./route";
import { getUserFromRequest } from "@/lib/server/getUserFromRequest";
import { resolveRestaurantSettingsAccess } from "@/lib/server/restaurant-settings-access";
import { invalidateCustomerPublicCache } from "@/lib/server/customer-cache";
import { protectEndpoint, RATE_LIMIT_CONFIGS } from "@/lib/server/rateLimit";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

const mockedGetUserFromRequest = jest.mocked(getUserFromRequest);
const mockedResolveRestaurantSettingsAccess = jest.mocked(
  resolveRestaurantSettingsAccess,
);
const mockedInvalidateCustomerPublicCache = jest.mocked(
  invalidateCustomerPublicCache,
);
const mockedProtectEndpoint = jest.mocked(protectEndpoint);
const mockedSupabaseAdmin = jest.mocked(supabaseAdmin);

describe("POST /api/v1/restaurant/gallery", () => {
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
    mockedProtectEndpoint.mockResolvedValue(null);
  });

  it("uses the authenticated branch, protects the mutation, and invalidates public cache", async () => {
    const single = jest.fn().mockResolvedValue({
      data: {
        id: "gallery-1",
        restaurant_id: restaurantId,
        image_url: "https://cdn.example.com/gallery.png",
        alt_text: "Dining room",
        sort_order: 3,
        is_hero: false,
      },
      error: null,
    });
    const select = jest.fn().mockReturnValue({ single });
    const insert = jest.fn().mockReturnValue({ select });
    mockedSupabaseAdmin.from.mockReturnValue({ insert } as never);

    const request = new NextRequest(
      "https://example.com/api/v1/restaurant/gallery",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          host: "example.com",
          origin: "https://example.com",
        },
        body: JSON.stringify({
          restaurant_id: "66666666-6666-4666-8666-666666666666",
          image_url: "https://cdn.example.com/gallery.png",
          alt_text: "Dining room",
          sort_order: 3,
        }),
      },
    );

    const response = await POST(request);
    const payload = await response.json();

    expect(response.status).toBe(201);
    expect(mockedProtectEndpoint).toHaveBeenCalledWith(
      request,
      RATE_LIMIT_CONFIGS.MUTATION,
      "restaurant-gallery",
    );
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({
        restaurant_id: restaurantId,
        image_url: "https://cdn.example.com/gallery.png",
        alt_text: "Dining room",
        sort_order: 3,
      }),
    );
    expect(insert).not.toHaveBeenCalledWith(
      expect.objectContaining({
        restaurant_id: "66666666-6666-4666-8666-666666666666",
      }),
    );
    expect(mockedInvalidateCustomerPublicCache).toHaveBeenCalledWith(
      restaurantId,
    );
    expect(payload.image).toEqual(
      expect.objectContaining({
        restaurant_id: restaurantId,
      }),
    );
  });

  it("blocks callers without restaurant settings permission", async () => {
    mockedResolveRestaurantSettingsAccess.mockResolvedValue(false);

    const request = new NextRequest(
      "https://example.com/api/v1/restaurant/gallery",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          host: "example.com",
          origin: "https://example.com",
        },
        body: JSON.stringify({
          image_url: "https://cdn.example.com/gallery.png",
          alt_text: "Dining room",
        }),
      },
    );

    const response = await POST(request);

    expect(response.status).toBe(403);
    expect(mockedSupabaseAdmin.from).not.toHaveBeenCalled();
    expect(mockedInvalidateCustomerPublicCache).not.toHaveBeenCalled();
  });
});
