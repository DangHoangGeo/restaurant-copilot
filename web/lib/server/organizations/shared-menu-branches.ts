import { supabaseAdmin } from "@/lib/supabaseAdmin";

export interface SharedDishAtBranch {
  branchId: string;
  menuItemId: string;
  available: boolean;
  price: number;
  sizes: Array<{ size_key: string; name_en: string; price: number; position: number }>;
}

export interface SharedMenuBranches {
  branches: Array<{ id: string; name: string }>;
  /** Branch copies by shared dish ID. A missing branch does not have the dish. */
  dishes: Record<string, SharedDishAtBranch[]>;
}

/**
 * What each branch really sells of the shared menu. Availability and own prices
 * belong to the branch, so the shared dish alone cannot answer this. Returns
 * null when it could not be read, which is not the same as "sold nowhere".
 */
export async function listSharedMenuBranches(
  restaurantIds: string[],
): Promise<SharedMenuBranches | null> {
  if (restaurantIds.length === 0) return { branches: [], dishes: {} };

  const [names, ...copies] = await Promise.all([
    supabaseAdmin
      .from("restaurants")
      .select("id, name")
      .in("id", restaurantIds)
      .order("name", { ascending: true }),
    // One read per branch keeps each below the API's 1,000-row reply limit.
    ...restaurantIds.map((restaurantId) =>
      supabaseAdmin
        .from("menu_items")
        .select(
          "id, restaurant_id, organization_menu_item_id, available, price, menu_item_sizes(size_key, name_en, price, position)",
        )
        .eq("restaurant_id", restaurantId)
        .not("organization_menu_item_id", "is", null),
    ),
  ]);

  const failed = names.error ?? copies.find((copy) => copy.error)?.error;
  if (failed) {
    console.error("Failed to read shared dishes at branches:", failed.message);
    return null;
  }

  const dishes: Record<string, SharedDishAtBranch[]> = {};
  for (const copy of copies) {
    for (const item of copy.data ?? []) {
      const sharedId = item.organization_menu_item_id as string;
      (dishes[sharedId] ??= []).push({
        branchId: item.restaurant_id,
        menuItemId: item.id,
        available: item.available === true,
        price: Number(item.price ?? 0),
        sizes: (item.menu_item_sizes ?? [])
          .map((size) => ({
            size_key: size.size_key,
            name_en: size.name_en,
            price: Number(size.price ?? 0),
            position: size.position ?? 0,
          }))
          .sort((left, right) => left.position - right.position),
      });
    }
  }

  return { branches: names.data ?? [], dishes };
}
