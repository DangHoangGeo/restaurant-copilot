import { unstable_cache } from "next/cache";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export interface PublicPlatformStats {
  restaurantCount: number;
  ordersLast24Hours: number;
}

// The home page must open even when the database does not answer.
const READ_LIMIT_MS = 1500;
const CACHE_SECONDS = 300;

async function readPlatformStats(): Promise<PublicPlatformStats> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const signal = AbortSignal.timeout(READ_LIMIT_MS);

  const [restaurants, orders] = await Promise.all([
    supabaseAdmin
      .from("restaurants")
      .select("id", { count: "exact", head: true })
      .eq("is_active", true)
      .eq("is_verified", true)
      .is("suspended_at", null)
      .abortSignal(signal),
    supabaseAdmin
      .from("orders")
      .select("id, restaurants!inner(id)", { count: "exact", head: true })
      .gte("created_at", since)
      .neq("status", "canceled")
      .eq("restaurants.is_active", true)
      .eq("restaurants.is_verified", true)
      .is("restaurants.suspended_at", null)
      .abortSignal(signal),
  ]);

  // Throwing keeps a failed read out of the cache.
  if (restaurants.error || orders.error) {
    throw new Error("platform counts unavailable");
  }
  if (restaurants.count === null || orders.count === null) {
    throw new Error("platform counts missing");
  }

  return {
    restaurantCount: restaurants.count,
    ordersLast24Hours: orders.count,
  };
}

const cachedPlatformStats = unstable_cache(
  readPlatformStats,
  ["public-platform-stats"],
  { revalidate: CACHE_SECONDS },
);

/** Returns null when the counts are unknown, so the page never shows a false zero. */
export async function getPublicPlatformStats(): Promise<PublicPlatformStats | null> {
  try {
    return await cachedPlatformStats();
  } catch (error) {
    // Not the project logger: it writes to the database that just failed.
    console.warn(
      "Home page counts not shown:",
      error instanceof Error ? error.message : "unknown",
    );
    return null;
  }
}
