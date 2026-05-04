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
import { DELETE, PUT } from "./route";
import { getUserFromRequest } from "@/lib/server/getUserFromRequest";
import { resolveRestaurantSettingsAccess } from "@/lib/server/restaurant-settings-access";
import { invalidateCustomerPublicCache } from "@/lib/server/customer-cache";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

const mockedGetUserFromRequest = jest.mocked(getUserFromRequest);
const mockedResolveRestaurantSettingsAccess = jest.mocked(
  resolveRestaurantSettingsAccess,
);
const mockedInvalidateCustomerPublicCache = jest.mocked(
  invalidateCustomerPublicCache,
);
const mockedSupabaseAdmin = jest.mocked(supabaseAdmin);

interface FindQuery {
  select: jest.MockedFunction<() => FindQuery>;
  eq: jest.MockedFunction<() => FindQuery>;
  maybeSingle: jest.Mock;
}

interface UpdateQuery {
  update: jest.MockedFunction<() => UpdateQuery>;
  eq: jest.MockedFunction<() => UpdateQuery>;
  select: jest.MockedFunction<() => UpdateQuery>;
  single: jest.Mock;
}

interface DeleteQuery {
  delete: jest.MockedFunction<() => DeleteQuery>;
  eq: jest.MockedFunction<() => DeleteQuery>;
}

function buildFindQuery(row: unknown) {
  const query = {} as FindQuery;
  query.select = jest.fn(() => query);
  query.eq = jest.fn(() => query);
  query.maybeSingle = jest
    .fn()
    .mockResolvedValue({ data: row, error: null });

  return query;
}

function buildUpdateQuery(row: unknown) {
  const query = {} as UpdateQuery;
  query.update = jest.fn(() => query);
  query.eq = jest.fn(() => query);
  query.select = jest.fn(() => query);
  query.single = jest.fn().mockResolvedValue({ data: row, error: null });

  return query;
}

function buildDeleteQuery() {
  const query = {} as DeleteQuery;
  query.delete = jest.fn(() => query);
  query.eq = jest.fn(() => query);

  return query;
}

describe("/api/v1/restaurant/gallery/[id]", () => {
  const baseRestaurantId = "55555555-5555-4555-8555-555555555555";
  const targetRestaurantId = "66666666-6666-4666-8666-666666666666";
  const imageId = "77777777-7777-4777-8777-777777777777";
  const user = {
    userId: "user-1",
    email: "owner@example.com",
    restaurantId: baseRestaurantId,
    subdomain: "branch-one",
    role: "owner",
    restaurantSettings: null,
    organization: null,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockedGetUserFromRequest.mockResolvedValue(user);
    mockedResolveRestaurantSettingsAccess.mockResolvedValue(true);
  });

  it("updates only the image branch after target-branch authorization", async () => {
    const findQuery = buildFindQuery({
      id: imageId,
      restaurant_id: targetRestaurantId,
    });
    const updateQuery = buildUpdateQuery({
      id: imageId,
      restaurant_id: targetRestaurantId,
      sort_order: 8,
      is_hero: true,
    });
    mockedSupabaseAdmin.from
      .mockReturnValueOnce(findQuery as never)
      .mockReturnValueOnce(updateQuery as never);

    const request = new NextRequest(
      `https://example.com/api/v1/restaurant/gallery/${imageId}`,
      {
        method: "PUT",
        headers: {
          "content-type": "application/json",
          host: "example.com",
          origin: "https://example.com",
        },
        body: JSON.stringify({
          display_order: 8,
          is_hero: true,
        }),
      },
    );

    const response = await PUT(request, {
      params: Promise.resolve({ id: imageId }),
    });

    expect(response.status).toBe(200);
    expect(mockedResolveRestaurantSettingsAccess).toHaveBeenCalledWith(
      user,
      targetRestaurantId,
    );
    expect(updateQuery.update).toHaveBeenCalledWith(
      expect.objectContaining({
        sort_order: 8,
        is_hero: true,
        updated_at: expect.any(String),
      }),
    );
    expect(updateQuery.eq).toHaveBeenCalledWith("id", imageId);
    expect(updateQuery.eq).toHaveBeenCalledWith(
      "restaurant_id",
      targetRestaurantId,
    );
    expect(mockedInvalidateCustomerPublicCache).toHaveBeenCalledWith(
      targetRestaurantId,
    );
  });

  it("does not delete another branch image when settings access is denied", async () => {
    const findQuery = buildFindQuery({
      id: imageId,
      restaurant_id: targetRestaurantId,
    });
    mockedSupabaseAdmin.from.mockReturnValueOnce(findQuery as never);
    mockedResolveRestaurantSettingsAccess.mockResolvedValue(false);

    const request = new NextRequest(
      `https://example.com/api/v1/restaurant/gallery/${imageId}`,
      {
        method: "DELETE",
        headers: {
          host: "example.com",
          origin: "https://example.com",
        },
      },
    );

    const response = await DELETE(request, {
      params: Promise.resolve({ id: imageId }),
    });

    expect(response.status).toBe(403);
    expect(mockedResolveRestaurantSettingsAccess).toHaveBeenCalledWith(
      user,
      targetRestaurantId,
    );
    expect(mockedSupabaseAdmin.from).toHaveBeenCalledTimes(1);
    expect(mockedInvalidateCustomerPublicCache).not.toHaveBeenCalled();
  });

  it("deletes through a branch-scoped filter when access is allowed", async () => {
    const findQuery = buildFindQuery({
      id: imageId,
      restaurant_id: targetRestaurantId,
    });
    const deleteQuery = buildDeleteQuery();
    mockedSupabaseAdmin.from
      .mockReturnValueOnce(findQuery as never)
      .mockReturnValueOnce(deleteQuery as never);

    const request = new NextRequest(
      `https://example.com/api/v1/restaurant/gallery/${imageId}`,
      {
        method: "DELETE",
        headers: {
          host: "example.com",
          origin: "https://example.com",
        },
      },
    );

    const response = await DELETE(request, {
      params: Promise.resolve({ id: imageId }),
    });

    expect(response.status).toBe(200);
    expect(deleteQuery.eq).toHaveBeenCalledWith("id", imageId);
    expect(deleteQuery.eq).toHaveBeenCalledWith(
      "restaurant_id",
      targetRestaurantId,
    );
    expect(mockedInvalidateCustomerPublicCache).toHaveBeenCalledWith(
      targetRestaurantId,
    );
  });
});
