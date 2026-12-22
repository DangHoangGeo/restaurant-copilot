import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { invalidateCustomerPublicCache } from "@/lib/server/customer-cache";

export interface BranchWorkspaceSize {
  id?: string;
  size_key: string;
  name_en: string;
  name_ja: string | null;
  name_vi: string | null;
  price: number;
  position: number;
}

export interface BranchWorkspaceTopping {
  id?: string;
  name_en: string;
  name_ja: string | null;
  name_vi: string | null;
  price: number;
  position: number;
}

export interface BranchWorkspaceItem {
  id: string;
  category_id: string;
  organization_menu_item_id: string | null;
  source: "organization" | "branch";
  name_en: string;
  name_ja: string | null;
  name_vi: string | null;
  description_en: string | null;
  description_ja: string | null;
  description_vi: string | null;
  price: number;
  tags: string[];
  prep_station: "food" | "drink" | "other";
  image_url: string | null;
  available: boolean;
  weekday_visibility: number[];
  stock_level: number | null;
  position: number;
  sizes: BranchWorkspaceSize[];
  toppings: BranchWorkspaceTopping[];
  /** The shared dish's prices; null for a dish the branch made itself. */
  company_price: { price: number; sizes: Record<string, number> } | null;
}

export interface BranchWorkspaceCategory {
  id: string;
  organization_menu_category_id: string | null;
  source: "organization" | "branch";
  name_en: string;
  name_ja: string | null;
  name_vi: string | null;
  position: number;
  menu_items: BranchWorkspaceItem[];
}

export interface BranchMenuWorkspaceSummary {
  totalCategories: number;
  totalItems: number;
  inheritedCategories: number;
  inheritedItems: number;
  localCategories: number;
  localItems: number;
}

export interface BranchMenuWorkspaceData {
  categories: BranchWorkspaceCategory[];
  summary: BranchMenuWorkspaceSummary;
}

export interface DeleteInheritedBranchMenuItemCopiesResult {
  affectedRestaurantIds: string[];
  deletedItems: number;
  hiddenItems: number;
}

export interface DeleteInheritedBranchMenuCategoryCopiesResult
  extends DeleteInheritedBranchMenuItemCopiesResult {
  deletedCategories: number;
  detachedCategories: number;
}

function defaultWeekdayVisibility() {
  return [1, 2, 3, 4, 5, 6, 7];
}

function requiredLocalizedText(
  primary: string | null | undefined,
  fallback: string | null | undefined,
) {
  const trimmedPrimary = primary?.trim();
  if (trimmedPrimary) return trimmedPrimary;

  const trimmedFallback = fallback?.trim();
  return trimmedFallback || "";
}

function normalizeOptionKey(value: string | null | undefined) {
  return value?.trim().toLowerCase() ?? "";
}

function isMissingInheritanceColumnError(
  error: { message?: string } | null | undefined,
) {
  const message = error?.message ?? "";
  return (
    message.includes("organization_menu_category_id") ||
    message.includes("organization_menu_item_id")
  );
}

async function menuInheritanceColumnsAvailable(): Promise<boolean> {
  const [categoryCheck, itemCheck] = await Promise.all([
    supabaseAdmin
      .from("categories")
      .select("organization_menu_category_id")
      .limit(1),
    supabaseAdmin
      .from("menu_items")
      .select("organization_menu_item_id")
      .limit(1),
  ]);

  return (
    !isMissingInheritanceColumnError(categoryCheck.error) &&
    !isMissingInheritanceColumnError(itemCheck.error)
  );
}

function uniqueStrings(values: Array<string | null | undefined>): string[] {
  return Array.from(
    new Set(values.filter((value): value is string => Boolean(value))),
  );
}

function isForeignKeyConstraintError(
  error: { code?: string; message?: string } | null | undefined,
): boolean {
  const message = error?.message?.toLowerCase() ?? "";
  return error?.code === "23503" || message.includes("foreign key");
}

async function invalidateCustomerPublicCaches(
  restaurantIds: string[],
): Promise<void> {
  for (const restaurantId of uniqueStrings(restaurantIds)) {
    try {
      await invalidateCustomerPublicCache(restaurantId);
    } catch (error) {
      console.error(
        "Failed to invalidate customer public cache for inherited menu sync:",
        {
          restaurantId,
          error,
        },
      );
    }
  }
}

async function loadSharedMenuForSync(organizationId: string) {
  const { data, error } = await supabaseAdmin
    .from("organization_menu_categories")
    .select(
      `
      id,
      name_en,
      name_ja,
      name_vi,
      is_active,
      position,
      organization_menu_items(
        id,
        category_id,
        name_en,
        name_ja,
        name_vi,
        description_en,
        description_ja,
        description_vi,
        price,
        tags,
        prep_station,
        image_url,
        available,
        weekday_visibility,
        stock_level,
        position,
        organization_menu_item_sizes(
          id,
          size_key,
          name_en,
          name_ja,
          name_vi,
          price,
          position
        ),
        organization_menu_item_toppings(
          id,
          name_en,
          name_ja,
          name_vi,
          price,
          position
        )
      )
    `,
    )
    .eq("organization_id", organizationId)
    .eq("is_active", true)
    .order("position", { ascending: true })
    .order("position", {
      foreignTable: "organization_menu_items",
      ascending: true,
    });

  if (error || !data) {
    throw new Error(
      error?.message ?? "Failed to load organization shared menu",
    );
  }

  return data.map((category) => ({
    id: category.id,
    name_en: category.name_en,
    name_ja: category.name_ja,
    name_vi: category.name_vi,
    position: category.position,
    items: (category.organization_menu_items ?? []).map((item) => ({
      id: item.id,
      category_id: item.category_id,
      name_en: item.name_en,
      name_ja: item.name_ja,
      name_vi: item.name_vi,
      description_en: item.description_en,
      description_ja: item.description_ja,
      description_vi: item.description_vi,
      price: Number(item.price ?? 0),
      tags: item.tags ?? [],
      prep_station: (item.prep_station ?? "food") as "food" | "drink" | "other",
      image_url: item.image_url,
      available: item.available,
      weekday_visibility: item.weekday_visibility ?? defaultWeekdayVisibility(),
      stock_level: item.stock_level ?? null,
      position: item.position,
      sizes: (item.organization_menu_item_sizes ?? []).map((size) => ({
        size_key: size.size_key,
        name_en: size.name_en,
        name_ja: size.name_ja,
        name_vi: size.name_vi,
        price: Number(size.price ?? 0),
        position: size.position,
      })),
      toppings: (item.organization_menu_item_toppings ?? []).map((topping) => ({
        name_en: topping.name_en,
        name_ja: topping.name_ja,
        name_vi: topping.name_vi,
        price: Number(topping.price ?? 0),
        position: topping.position,
      })),
    })),
  }));
}

async function syncInheritedMenuItemOptions(params: {
  restaurantId: string;
  menuItemId: string;
  sizes: Array<{
    size_key: string;
    name_en: string;
    name_ja: string | null;
    name_vi: string | null;
    price: number;
    position: number;
  }>;
  toppings: Array<{
    name_en: string;
    name_ja: string | null;
    name_vi: string | null;
    price: number;
    position: number;
  }>;
  /** The branch set its own prices: refresh options but keep their prices. */
  keepBranchPrices?: boolean;
}) {
  const { restaurantId, menuItemId, sizes, toppings } = params;
  const keepBranchPrices = params.keepBranchPrices === true;

  const [
    { data: existingSizes, error: existingSizesError },
    { data: existingToppings, error: existingToppingsError },
  ] = await Promise.all([
    supabaseAdmin
      .from("menu_item_sizes")
      .select("id, size_key")
      .eq("restaurant_id", restaurantId)
      .eq("menu_item_id", menuItemId),
    supabaseAdmin
      .from("toppings")
      .select("id, name_en")
      .eq("restaurant_id", restaurantId)
      .eq("menu_item_id", menuItemId),
  ]);

  if (existingSizesError) {
    throw new Error(existingSizesError.message);
  }

  if (existingToppingsError) {
    throw new Error(existingToppingsError.message);
  }

  const existingSizeByKey = new Map(
    (existingSizes ?? []).map((size) => [size.size_key, size.id]),
  );
  const desiredSizeKeys = new Set(sizes.map((size) => size.size_key));

  for (const [index, size] of sizes.entries()) {
    const payload = {
      restaurant_id: restaurantId,
      menu_item_id: menuItemId,
      size_key: size.size_key,
      name_en: requiredLocalizedText(size.name_en, size.size_key),
      name_ja: requiredLocalizedText(size.name_ja, size.name_en),
      name_vi: requiredLocalizedText(size.name_vi, size.name_en),
      price: size.price,
      position: size.position ?? index,
    };
    const existingSizeId = existingSizeByKey.get(size.size_key);
    const { price: _sharedSizePrice, ...payloadKeepingPrice } = payload;

    const { error } = existingSizeId
      ? await supabaseAdmin
          .from("menu_item_sizes")
          .update(keepBranchPrices ? payloadKeepingPrice : payload)
          .eq("restaurant_id", restaurantId)
          .eq("menu_item_id", menuItemId)
          .eq("id", existingSizeId)
      : await supabaseAdmin.from("menu_item_sizes").insert(payload);

    if (error) {
      throw new Error(error.message);
    }
  }

  const staleSizeIds = (existingSizes ?? [])
    .filter((size) => !desiredSizeKeys.has(size.size_key))
    .map((size) => size.id);

  if (staleSizeIds.length > 0) {
    const { data: referencedSizes, error: referencedSizesError } =
      await supabaseAdmin
        .from("order_items")
        .select("menu_item_size_id")
        .eq("restaurant_id", restaurantId)
        .in("menu_item_size_id", staleSizeIds);

    if (referencedSizesError) {
      throw new Error(referencedSizesError.message);
    }

    const referencedSizeIds = new Set(
      (referencedSizes ?? [])
        .map((row) => row.menu_item_size_id)
        .filter((id): id is string => Boolean(id)),
    );
    const deletableSizeIds = staleSizeIds.filter(
      (id) => !referencedSizeIds.has(id),
    );

    if (deletableSizeIds.length > 0) {
      const { error } = await supabaseAdmin
        .from("menu_item_sizes")
        .delete()
        .eq("restaurant_id", restaurantId)
        .eq("menu_item_id", menuItemId)
        .in("id", deletableSizeIds);

      if (error) {
        throw new Error(error.message);
      }
    }
  }

  const existingToppingByName = new Map(
    (existingToppings ?? []).map((topping) => [
      normalizeOptionKey(topping.name_en),
      topping.id,
    ]),
  );
  const desiredToppingKeys = new Set(
    toppings.map((topping) => normalizeOptionKey(topping.name_en)),
  );

  for (const [index, topping] of toppings.entries()) {
    const payload = {
      restaurant_id: restaurantId,
      menu_item_id: menuItemId,
      name_en: requiredLocalizedText(topping.name_en, "Topping"),
      name_ja: requiredLocalizedText(topping.name_ja, topping.name_en),
      name_vi: requiredLocalizedText(topping.name_vi, topping.name_en),
      price: topping.price,
      position: topping.position ?? index,
    };
    const existingToppingId = existingToppingByName.get(
      normalizeOptionKey(topping.name_en),
    );
    const { price: _sharedToppingPrice, ...toppingKeepingPrice } = payload;

    const { error } = existingToppingId
      ? await supabaseAdmin
          .from("toppings")
          .update(keepBranchPrices ? toppingKeepingPrice : payload)
          .eq("restaurant_id", restaurantId)
          .eq("menu_item_id", menuItemId)
          .eq("id", existingToppingId)
      : await supabaseAdmin.from("toppings").insert(payload);

    if (error) {
      throw new Error(error.message);
    }
  }

  const staleToppingIds = (existingToppings ?? [])
    .filter(
      (topping) => !desiredToppingKeys.has(normalizeOptionKey(topping.name_en)),
    )
    .map((topping) => topping.id);

  if (staleToppingIds.length > 0) {
    const { error } = await supabaseAdmin
      .from("toppings")
      .delete()
      .eq("restaurant_id", restaurantId)
      .eq("menu_item_id", menuItemId)
      .in("id", staleToppingIds);

    if (error) {
      throw new Error(error.message);
    }
  }
}

function priceKey(value: unknown): string {
  return Number(value ?? 0).toFixed(2);
}

/**
 * Records whether an inherited branch dish now has prices of its own. The
 * branch's base, size and topping prices are compared with the shared dish;
 * any difference marks the dish so later shared-menu syncs keep the branch's
 * prices. Matching every shared price again clears the mark. Returns the new
 * state, or null for a dish the branch created itself.
 */
export async function refreshBranchPriceOverride(params: {
  restaurantId: string;
  menuItemId: string;
}): Promise<boolean | null> {
  const { restaurantId, menuItemId } = params;
  const { data: item, error: itemError } = await supabaseAdmin
    .from("menu_items")
    .select(
      "id, price, organization_menu_item_id, menu_item_sizes(size_key, price), toppings(name_en, price)",
    )
    .eq("id", menuItemId)
    .eq("restaurant_id", restaurantId)
    .maybeSingle();

  if (itemError) throw new Error(itemError.message);
  if (!item?.organization_menu_item_id) return null;

  const { data: shared, error: sharedError } = await supabaseAdmin
    .from("organization_menu_items")
    .select(
      "price, organization_menu_item_sizes(size_key, price), organization_menu_item_toppings(name_en, price)",
    )
    .eq("id", item.organization_menu_item_id)
    .maybeSingle();

  if (sharedError) throw new Error(sharedError.message);
  if (!shared) return null;

  const sharedSizePrice = new Map(
    (shared.organization_menu_item_sizes ?? []).map((size) => [
      size.size_key,
      priceKey(size.price),
    ]),
  );
  const sharedToppingPrice = new Map(
    (shared.organization_menu_item_toppings ?? []).map((topping) => [
      normalizeOptionKey(topping.name_en),
      priceKey(topping.price),
    ]),
  );

  const overridden =
    priceKey(item.price) !== priceKey(shared.price) ||
    (item.menu_item_sizes ?? []).some((size) => {
      const sharedPrice = sharedSizePrice.get(size.size_key);
      return sharedPrice !== undefined && sharedPrice !== priceKey(size.price);
    }) ||
    (item.toppings ?? []).some((topping) => {
      const sharedPrice = sharedToppingPrice.get(
        normalizeOptionKey(topping.name_en),
      );
      return sharedPrice !== undefined && sharedPrice !== priceKey(topping.price);
    });

  const { error: updateError } = await supabaseAdmin
    .from("menu_items")
    .update({ price_overridden: overridden })
    .eq("id", menuItemId)
    .eq("restaurant_id", restaurantId);

  if (updateError) throw new Error(updateError.message);
  return overridden;
}

export async function deleteInheritedBranchMenuItemCopies(params: {
  organizationId: string;
  organizationMenuItemId: string;
}): Promise<DeleteInheritedBranchMenuItemCopiesResult> {
  const { organizationId, organizationMenuItemId } = params;
  const { data: linkedRestaurants, error: linkedRestaurantsError } =
    await supabaseAdmin
      .from("organization_restaurants")
      .select("restaurant_id")
      .eq("organization_id", organizationId);

  if (linkedRestaurantsError) {
    throw new Error(linkedRestaurantsError.message);
  }

  const restaurantIds = uniqueStrings(
    (linkedRestaurants ?? []).map((link) => link.restaurant_id as string),
  );

  if (restaurantIds.length === 0) {
    return { affectedRestaurantIds: [], deletedItems: 0, hiddenItems: 0 };
  }

  const { data: inheritedItems, error: inheritedItemsError } =
    await supabaseAdmin
      .from("menu_items")
      .select("id, restaurant_id")
      .eq("organization_menu_item_id", organizationMenuItemId)
      .in("restaurant_id", restaurantIds);

  if (inheritedItemsError) {
    throw new Error(inheritedItemsError.message);
  }

  return hideAndDeleteBranchMenuItems(
    (inheritedItems ?? []).map((item) => ({
      id: item.id as string,
      restaurantId: item.restaurant_id as string,
    })),
  );
}

export async function deleteInheritedBranchMenuCategoryCopies(params: {
  organizationId: string;
  organizationMenuCategoryId: string;
}): Promise<DeleteInheritedBranchMenuCategoryCopiesResult> {
  const { organizationId, organizationMenuCategoryId } = params;
  const { data: linkedRestaurants, error: linkedRestaurantsError } =
    await supabaseAdmin
      .from("organization_restaurants")
      .select("restaurant_id")
      .eq("organization_id", organizationId);

  if (linkedRestaurantsError) {
    throw new Error(linkedRestaurantsError.message);
  }

  const restaurantIds = uniqueStrings(
    (linkedRestaurants ?? []).map((link) => link.restaurant_id as string),
  );

  if (restaurantIds.length === 0) {
    return {
      affectedRestaurantIds: [],
      deletedItems: 0,
      hiddenItems: 0,
      deletedCategories: 0,
      detachedCategories: 0,
    };
  }

  const { data: sharedItems, error: sharedItemsError } = await supabaseAdmin
    .from("organization_menu_items")
    .select("id")
    .eq("organization_id", organizationId)
    .eq("category_id", organizationMenuCategoryId);

  if (sharedItemsError) {
    throw new Error(sharedItemsError.message);
  }

  let itemCleanup: DeleteInheritedBranchMenuItemCopiesResult = {
    affectedRestaurantIds: [],
    deletedItems: 0,
    hiddenItems: 0,
  };
  const sharedItemIds = uniqueStrings(
    (sharedItems ?? []).map((item) => item.id as string),
  );

  if (sharedItemIds.length > 0) {
    const { data: inheritedItems, error: inheritedItemsError } =
      await supabaseAdmin
        .from("menu_items")
        .select("id, restaurant_id")
        .in("restaurant_id", restaurantIds)
        .in("organization_menu_item_id", sharedItemIds);

    if (inheritedItemsError) {
      throw new Error(inheritedItemsError.message);
    }

    itemCleanup = await hideAndDeleteBranchMenuItems(
      (inheritedItems ?? []).map((item) => ({
        id: item.id as string,
        restaurantId: item.restaurant_id as string,
      })),
    );
  }

  const { data: branchCategories, error: branchCategoriesError } =
    await supabaseAdmin
      .from("categories")
      .select("id, restaurant_id")
      .eq("organization_menu_category_id", organizationMenuCategoryId)
      .in("restaurant_id", restaurantIds);

  if (branchCategoriesError) {
    throw new Error(branchCategoriesError.message);
  }

  const categoryRows = (branchCategories ?? []).map((category) => ({
    id: category.id as string,
    restaurantId: category.restaurant_id as string,
  }));
  const categoryIds = uniqueStrings(
    categoryRows.map((category) => category.id),
  );
  const affectedCategoryRestaurantIds = uniqueStrings(
    categoryRows.map((category) => category.restaurantId),
  );

  if (categoryIds.length === 0) {
    return {
      ...itemCleanup,
      deletedCategories: 0,
      detachedCategories: 0,
    };
  }

  let shouldInvalidateCategories = false;
  let deletedCategories = 0;
  let detachedCategories = 0;

  try {
    const { data: remainingItems, error: remainingItemsError } =
      await supabaseAdmin
        .from("menu_items")
        .select("id, category_id")
        .in("restaurant_id", affectedCategoryRestaurantIds)
        .in("category_id", categoryIds);

    if (remainingItemsError) {
      throw new Error(remainingItemsError.message);
    }

    const categoryIdsWithItems = new Set(
      (remainingItems ?? []).map((item) => item.category_id as string),
    );
    const deletableCategoryIds = categoryIds.filter(
      (categoryId) => !categoryIdsWithItems.has(categoryId),
    );
    const detachableCategoryIds = categoryIds.filter((categoryId) =>
      categoryIdsWithItems.has(categoryId),
    );

    if (detachableCategoryIds.length > 0) {
      const { error } = await supabaseAdmin
        .from("categories")
        .update({ organization_menu_category_id: null })
        .in("restaurant_id", affectedCategoryRestaurantIds)
        .in("id", detachableCategoryIds);

      if (error) {
        throw new Error(error.message);
      }

      shouldInvalidateCategories = true;
      detachedCategories = detachableCategoryIds.length;
    }

    if (deletableCategoryIds.length > 0) {
      const { error } = await supabaseAdmin
        .from("categories")
        .delete()
        .in("restaurant_id", affectedCategoryRestaurantIds)
        .in("id", deletableCategoryIds);

      if (error) {
        throw new Error(error.message);
      }

      shouldInvalidateCategories = true;
      deletedCategories = deletableCategoryIds.length;
    }
  } finally {
    if (shouldInvalidateCategories) {
      await invalidateCustomerPublicCaches(affectedCategoryRestaurantIds);
    }
  }

  return {
    affectedRestaurantIds: uniqueStrings([
      ...itemCleanup.affectedRestaurantIds,
      ...affectedCategoryRestaurantIds,
    ]),
    deletedItems: itemCleanup.deletedItems,
    hiddenItems: itemCleanup.hiddenItems,
    deletedCategories,
    detachedCategories,
  };
}

async function hideAndDeleteBranchMenuItems(
  itemRows: Array<{ id: string; restaurantId: string }>,
): Promise<DeleteInheritedBranchMenuItemCopiesResult> {
  const itemIds = uniqueStrings(itemRows.map((item) => item.id));
  const affectedRestaurantIds = uniqueStrings(
    itemRows.map((item) => item.restaurantId),
  );

  if (itemIds.length === 0 || affectedRestaurantIds.length === 0) {
    return { affectedRestaurantIds: [], deletedItems: 0, hiddenItems: 0 };
  }

  let shouldInvalidate = false;
  let deletedItems = 0;
  let hiddenItems = itemIds.length;

  try {
    const { error: hideError } = await supabaseAdmin
      .from("menu_items")
      .update({ available: false, updated_at: new Date().toISOString() })
      .in("restaurant_id", affectedRestaurantIds)
      .in("id", itemIds);

    if (hideError) {
      throw new Error(hideError.message);
    }

    shouldInvalidate = true;

    const { data: referencedItems, error: referencedItemsError } =
      await supabaseAdmin
        .from("order_items")
        .select("menu_item_id")
        .in("restaurant_id", affectedRestaurantIds)
        .in("menu_item_id", itemIds);

    if (referencedItemsError) {
      throw new Error(referencedItemsError.message);
    }

    const referencedItemIds = new Set(
      (referencedItems ?? [])
        .map((item) => item.menu_item_id as string | null)
        .filter((id): id is string => Boolean(id)),
    );
    const deletableItemIds = itemIds.filter(
      (itemId) => !referencedItemIds.has(itemId),
    );

    hiddenItems = itemIds.length - deletableItemIds.length;

    if (deletableItemIds.length > 0) {
      const { error: deleteError } = await supabaseAdmin
        .from("menu_items")
        .delete()
        .in("restaurant_id", affectedRestaurantIds)
        .in("id", deletableItemIds);

      if (deleteError) {
        if (!isForeignKeyConstraintError(deleteError)) {
          throw new Error(deleteError.message);
        }

        hiddenItems = itemIds.length;
      } else {
        deletedItems = deletableItemIds.length;
      }
    }
  } finally {
    if (shouldInvalidate) {
      await invalidateCustomerPublicCaches(affectedRestaurantIds);
    }
  }

  return {
    affectedRestaurantIds,
    deletedItems,
    hiddenItems,
  };
}

async function getLegacyBranchMenuWorkspace(
  restaurantId: string,
): Promise<BranchMenuWorkspaceData> {
  const { data: categories, error } = await supabaseAdmin
    .from("categories")
    .select(
      `
      id,
      name_en,
      name_ja,
      name_vi,
      position,
      menu_items(
        id,
        category_id,
        name_en,
        name_ja,
        name_vi,
        description_en,
        description_ja,
        description_vi,
        price,
        tags,
        prep_station,
        image_url,
        available,
        weekday_visibility,
        stock_level,
        position,
        menu_item_sizes(
          id,
          size_key,
          name_en,
          name_ja,
          name_vi,
          price,
          position
        ),
        toppings(
          id,
          name_en,
          name_ja,
          name_vi,
          price,
          position
        )
      )
    `,
    )
    .eq("restaurant_id", restaurantId)
    .order("position", { ascending: true })
    .order("position", { foreignTable: "menu_items", ascending: true })
    .order("position", {
      foreignTable: "menu_items.menu_item_sizes",
      ascending: true,
    })
    .order("position", {
      foreignTable: "menu_items.toppings",
      ascending: true,
    });

  if (error || !categories) {
    throw new Error(
      error?.message ?? "Failed to load legacy branch menu workspace",
    );
  }

  const mappedCategories = categories.map((category) => ({
    id: category.id,
    organization_menu_category_id: null,
    source: "branch" as const,
    name_en: category.name_en,
    name_ja: category.name_ja,
    name_vi: category.name_vi,
    position: category.position,
    menu_items: (category.menu_items ?? []).map((item) => ({
      id: item.id,
      category_id: item.category_id,
      organization_menu_item_id: null,
      source: "branch" as const,
      name_en: item.name_en,
      name_ja: item.name_ja,
      name_vi: item.name_vi,
      description_en: item.description_en,
      description_ja: item.description_ja,
      description_vi: item.description_vi,
      price: Number(item.price ?? 0),
      tags: item.tags ?? [],
      prep_station: (item.prep_station ?? "food") as "food" | "drink" | "other",
      image_url: item.image_url,
      available: item.available,
      weekday_visibility: item.weekday_visibility ?? defaultWeekdayVisibility(),
      stock_level: item.stock_level ?? null,
      position: item.position,
      company_price: null,
      sizes: (item.menu_item_sizes ?? []).map((size) => ({
        id: size.id,
        size_key: size.size_key,
        name_en: size.name_en,
        name_ja: size.name_ja,
        name_vi: size.name_vi,
        price: Number(size.price ?? 0),
        position: size.position,
      })),
      toppings: (item.toppings ?? []).map((topping) => ({
        id: topping.id,
        name_en: topping.name_en,
        name_ja: topping.name_ja,
        name_vi: topping.name_vi,
        price: Number(topping.price ?? 0),
        position: topping.position ?? 0,
      })),
    })),
  })) satisfies BranchWorkspaceCategory[];

  const totalItems = mappedCategories.reduce(
    (sum, category) => sum + category.menu_items.length,
    0,
  );

  return {
    categories: mappedCategories,
    summary: {
      totalCategories: mappedCategories.length,
      totalItems,
      inheritedCategories: 0,
      inheritedItems: 0,
      localCategories: mappedCategories.length,
      localItems: totalItems,
    },
  };
}

export async function syncOrganizationSharedMenuToBranches(params: {
  organizationId: string;
  restaurantIds?: string[];
}): Promise<void> {
  const { organizationId, restaurantIds } = params;

  if (!(await menuInheritanceColumnsAvailable())) {
    return;
  }

  const sharedCategories = await loadSharedMenuForSync(organizationId);

  const restaurantQuery = supabaseAdmin
    .from("organization_restaurants")
    .select("restaurant_id")
    .eq("organization_id", organizationId);

  if (restaurantIds && restaurantIds.length > 0) {
    restaurantQuery.in("restaurant_id", restaurantIds);
  }

  const { data: linkedRestaurants, error: linkedRestaurantsError } =
    await restaurantQuery;

  if (linkedRestaurantsError) {
    throw new Error(linkedRestaurantsError.message);
  }

  const linkedRestaurantIds = uniqueStrings(
    (linkedRestaurants ?? []).map((link) => link.restaurant_id as string),
  );

  if (linkedRestaurantIds.length === 0) {
    return;
  }

  try {
    for (const restaurantId of linkedRestaurantIds) {
      const { data: existingCategories, error: existingCategoriesError } =
        await supabaseAdmin
          .from("categories")
          .select("id, organization_menu_category_id, position")
          .eq("restaurant_id", restaurantId);

      if (existingCategoriesError) {
        throw new Error(existingCategoriesError.message);
      }

      const categoryIdByOrgId = new Map<string, string>();
      const usedCategoryPositions = new Set<number>();
      let nextCategoryPosition = 0;
      for (const category of existingCategories ?? []) {
        const position = Number(category.position ?? 0);
        usedCategoryPositions.add(position);
        nextCategoryPosition = Math.max(nextCategoryPosition, position + 1);
        if (category.organization_menu_category_id) {
          categoryIdByOrgId.set(
            category.organization_menu_category_id,
            category.id,
          );
        }
      }

      const claimNextCategoryPosition = () => {
        while (usedCategoryPositions.has(nextCategoryPosition)) {
          nextCategoryPosition += 1;
        }
        const position = nextCategoryPosition;
        usedCategoryPositions.add(position);
        nextCategoryPosition += 1;
        return position;
      };

      for (const sharedCategory of sharedCategories) {
        const existingCategoryId = categoryIdByOrgId.get(sharedCategory.id);
        if (existingCategoryId) {
          const { error } = await supabaseAdmin
            .from("categories")
            .update({
              name_en: sharedCategory.name_en,
              name_ja: requiredLocalizedText(
                sharedCategory.name_ja,
                sharedCategory.name_en,
              ),
              name_vi: requiredLocalizedText(
                sharedCategory.name_vi,
                sharedCategory.name_en,
              ),
            })
            .eq("id", existingCategoryId)
            .eq("restaurant_id", restaurantId);

          if (error) {
            throw new Error(error.message);
          }
        } else {
          const { data, error } = await supabaseAdmin
            .from("categories")
            .insert({
              restaurant_id: restaurantId,
              organization_menu_category_id: sharedCategory.id,
              name_en: sharedCategory.name_en,
              name_ja: requiredLocalizedText(
                sharedCategory.name_ja,
                sharedCategory.name_en,
              ),
              name_vi: requiredLocalizedText(
                sharedCategory.name_vi,
                sharedCategory.name_en,
              ),
              position: claimNextCategoryPosition(),
            })
            .select("id")
            .single();

          if (error || !data) {
            throw new Error(
              error?.message ?? "Failed to create inherited category",
            );
          }

          categoryIdByOrgId.set(sharedCategory.id, data.id);
        }
      }

      const { data: existingItems, error: existingItemsError } =
        await supabaseAdmin
          .from("menu_items")
          .select(
            "id, organization_menu_item_id, available, weekday_visibility, stock_level, price, price_overridden",
          )
          .eq("restaurant_id", restaurantId);

      if (existingItemsError) {
        throw new Error(existingItemsError.message);
      }

      const itemIdByOrgId = new Map<
        string,
        {
          id: string;
          available: boolean | null;
          weekday_visibility: number[] | null;
          stock_level: number | null;
          price: number;
          price_overridden: boolean;
        }
      >();
      for (const item of existingItems ?? []) {
        if (item.organization_menu_item_id) {
          itemIdByOrgId.set(item.organization_menu_item_id, {
            id: item.id,
            available: item.available ?? null,
            weekday_visibility: item.weekday_visibility ?? null,
            stock_level: item.stock_level ?? null,
            price: Number(item.price),
            price_overridden: item.price_overridden === true,
          });
        }
      }

      for (const sharedCategory of sharedCategories) {
        const branchCategoryId = categoryIdByOrgId.get(sharedCategory.id);
        if (!branchCategoryId) continue;

        for (const sharedItem of sharedCategory.items) {
          const existingItem = itemIdByOrgId.get(sharedItem.id);
          const payload = {
            category_id: branchCategoryId,
            name_en: sharedItem.name_en,
            name_ja: requiredLocalizedText(
              sharedItem.name_ja,
              sharedItem.name_en,
            ),
            name_vi: requiredLocalizedText(
              sharedItem.name_vi,
              sharedItem.name_en,
            ),
            description_en: sharedItem.description_en,
            description_ja: sharedItem.description_ja,
            description_vi: sharedItem.description_vi,
            // A branch that set its own price keeps it (branches own prices).
            price: existingItem?.price_overridden
              ? existingItem.price
              : sharedItem.price,
            tags: sharedItem.tags ?? [],
            prep_station: sharedItem.prep_station ?? "food",
            image_url: sharedItem.image_url,
            available: existingItem?.available ?? sharedItem.available,
            weekday_visibility:
              existingItem?.weekday_visibility ??
              sharedItem.weekday_visibility ??
              defaultWeekdayVisibility(),
            stock_level:
              existingItem?.stock_level ?? sharedItem.stock_level ?? null,
            position: sharedItem.position,
          };

          if (existingItem) {
            const { error } = await supabaseAdmin
              .from("menu_items")
              .update(payload)
              .eq("id", existingItem.id)
              .eq("restaurant_id", restaurantId);

            if (error) {
              throw new Error(error.message);
            }

            await syncInheritedMenuItemOptions({
              restaurantId,
              menuItemId: existingItem.id,
              sizes: sharedItem.sizes,
              toppings: sharedItem.toppings,
              keepBranchPrices: existingItem.price_overridden,
            });
          } else {
            const { data, error } = await supabaseAdmin
              .from("menu_items")
              .insert({
                restaurant_id: restaurantId,
                organization_menu_item_id: sharedItem.id,
                ...payload,
              })
              .select("id")
              .single();

            if (error || !data) {
              throw new Error(
                error?.message ?? "Failed to create inherited item",
              );
            }

            itemIdByOrgId.set(sharedItem.id, {
              id: data.id,
              available: payload.available,
              weekday_visibility: payload.weekday_visibility,
              stock_level: payload.stock_level,
              price: payload.price,
              price_overridden: false,
            });

            await syncInheritedMenuItemOptions({
              restaurantId,
              menuItemId: data.id,
              sizes: sharedItem.sizes,
              toppings: sharedItem.toppings,
            });
          }
        }
      }

      const sharedCategoryIds = new Set(
        sharedCategories.map((category) => category.id),
      );
      const sharedItemIds = new Set(
        sharedCategories.flatMap((category) =>
          category.items.map((item) => item.id),
        ),
      );

      const staleItemIds = (existingItems ?? [])
        .filter(
          (item) =>
            item.organization_menu_item_id &&
            !sharedItemIds.has(item.organization_menu_item_id),
        )
        .map((item) => item.id);

      if (staleItemIds.length > 0) {
        await hideAndDeleteBranchMenuItems(
          staleItemIds.map((itemId) => ({
            id: itemId as string,
            restaurantId,
          })),
        );
      }

      const staleCategoryIds = (existingCategories ?? [])
        .filter(
          (category) =>
            category.organization_menu_category_id &&
            !sharedCategoryIds.has(category.organization_menu_category_id),
        )
        .map((category) => category.id);

      if (staleCategoryIds.length > 0) {
        const { data: remainingItems, error: remainingItemsError } =
          await supabaseAdmin
            .from("menu_items")
            .select("id, category_id")
            .eq("restaurant_id", restaurantId)
            .in("category_id", staleCategoryIds);

        if (remainingItemsError) {
          throw new Error(remainingItemsError.message);
        }

        const categoryIdsWithItems = new Set(
          (remainingItems ?? []).map((item) => item.category_id as string),
        );

        const deletableCategoryIds = staleCategoryIds.filter(
          (categoryId) => !categoryIdsWithItems.has(categoryId),
        );
        const detachableCategoryIds = staleCategoryIds.filter((categoryId) =>
          categoryIdsWithItems.has(categoryId),
        );

        if (detachableCategoryIds.length > 0) {
          const { error } = await supabaseAdmin
            .from("categories")
            .update({ organization_menu_category_id: null })
            .eq("restaurant_id", restaurantId)
            .in("id", detachableCategoryIds);

          if (error) {
            throw new Error(error.message);
          }
        }

        if (deletableCategoryIds.length > 0) {
          const { error } = await supabaseAdmin
            .from("categories")
            .delete()
            .eq("restaurant_id", restaurantId)
            .in("id", deletableCategoryIds);

          if (error) {
            throw new Error(error.message);
          }
        }
      }
    }
  } finally {
    await invalidateCustomerPublicCaches(linkedRestaurantIds);
  }
}

type SharedPriceRow = {
  price: number | string | null;
  organization_menu_item_sizes: Array<{
    size_key: string;
    price: number | string | null;
  }> | null;
};

function companyPrice(
  shared: SharedPriceRow | SharedPriceRow[] | null,
): BranchWorkspaceItem["company_price"] {
  const row = Array.isArray(shared) ? shared[0] : shared;
  if (!row) return null;
  return {
    price: Number(row.price ?? 0),
    sizes: Object.fromEntries(
      (row.organization_menu_item_sizes ?? []).map((size) => [
        size.size_key,
        Number(size.price ?? 0),
      ]),
    ),
  };
}

export async function getBranchMenuWorkspace(
  restaurantId: string,
): Promise<BranchMenuWorkspaceData> {
  const { data: categories, error } = await supabaseAdmin
    .from("categories")
    .select(
      `
      id,
      organization_menu_category_id,
      name_en,
      name_ja,
      name_vi,
      position,
      menu_items(
        id,
        category_id,
        organization_menu_item_id,
        name_en,
        name_ja,
        name_vi,
        description_en,
        description_ja,
        description_vi,
        price,
        tags,
        prep_station,
        image_url,
        available,
        weekday_visibility,
        stock_level,
        position,
        organization_menu_items(
          price,
          organization_menu_item_sizes(size_key, price)
        ),
        menu_item_sizes(
          id,
          size_key,
          name_en,
          name_ja,
          name_vi,
          price,
          position
        ),
        toppings(
          id,
          name_en,
          name_ja,
          name_vi,
          price,
          position
        )
      )
    `,
    )
    .eq("restaurant_id", restaurantId)
    .order("position", { ascending: true })
    .order("position", { foreignTable: "menu_items", ascending: true })
    .order("position", {
      foreignTable: "menu_items.menu_item_sizes",
      ascending: true,
    })
    .order("position", {
      foreignTable: "menu_items.toppings",
      ascending: true,
    });

  if (isMissingInheritanceColumnError(error)) {
    return getLegacyBranchMenuWorkspace(restaurantId);
  }

  if (error || !categories) {
    throw new Error(error?.message ?? "Failed to load branch menu workspace");
  }

  const mappedCategories = categories.map((category) => ({
    id: category.id,
    organization_menu_category_id:
      category.organization_menu_category_id ?? null,
    source: category.organization_menu_category_id ? "organization" : "branch",
    name_en: category.name_en,
    name_ja: category.name_ja,
    name_vi: category.name_vi,
    position: category.position,
    menu_items: (category.menu_items ?? []).map((item) => ({
      id: item.id,
      category_id: item.category_id,
      organization_menu_item_id: item.organization_menu_item_id ?? null,
      source: item.organization_menu_item_id ? "organization" : "branch",
      name_en: item.name_en,
      name_ja: item.name_ja,
      name_vi: item.name_vi,
      description_en: item.description_en,
      description_ja: item.description_ja,
      description_vi: item.description_vi,
      price: Number(item.price ?? 0),
      tags: item.tags ?? [],
      prep_station: (item.prep_station ?? "food") as "food" | "drink" | "other",
      image_url: item.image_url,
      available: item.available,
      weekday_visibility: item.weekday_visibility ?? defaultWeekdayVisibility(),
      stock_level: item.stock_level ?? null,
      position: item.position,
      company_price: companyPrice(item.organization_menu_items),
      sizes: (item.menu_item_sizes ?? []).map((size) => ({
        id: size.id,
        size_key: size.size_key,
        name_en: size.name_en,
        name_ja: size.name_ja,
        name_vi: size.name_vi,
        price: Number(size.price ?? 0),
        position: size.position,
      })),
      toppings: (item.toppings ?? []).map((topping) => ({
        id: topping.id,
        name_en: topping.name_en,
        name_ja: topping.name_ja,
        name_vi: topping.name_vi,
        price: Number(topping.price ?? 0),
        position: topping.position ?? 0,
      })),
    })),
  })) satisfies BranchWorkspaceCategory[];

  const inheritedCategories = mappedCategories.filter(
    (category) => category.source === "organization",
  ).length;
  const inheritedItems = mappedCategories.reduce(
    (sum, category) =>
      sum +
      category.menu_items.filter((item) => item.source === "organization")
        .length,
    0,
  );
  const totalItems = mappedCategories.reduce(
    (sum, category) => sum + category.menu_items.length,
    0,
  );

  return {
    categories: mappedCategories,
    summary: {
      totalCategories: mappedCategories.length,
      totalItems,
      inheritedCategories,
      inheritedItems,
      localCategories: mappedCategories.length - inheritedCategories,
      localItems: totalItems - inheritedItems,
    },
  };
}
