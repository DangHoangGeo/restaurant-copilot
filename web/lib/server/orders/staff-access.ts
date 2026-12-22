import type { NextRequest } from "next/server";
import {
  getUserFromRequest,
  type AuthUser,
} from "@/lib/server/getUserFromRequest";
import { hasPermission } from "@/lib/server/rolePermissions";
import {
  protectEndpoint,
  rateLimitByKey,
  RATE_LIMIT_CONFIGS,
} from "@/lib/server/rateLimit";

export type StaffOrderActor = AuthUser & { restaurantId: string };
export type StaffOrderAccess =
  | { actor: StaffOrderActor; denied?: never }
  | { actor?: never; denied: "unauthorized" | "forbidden" }
  | { actor?: never; denied: Response };

/**
 * One gate for every staff order endpoint: same-site origin for writes, an
 * address ceiling, a signed-in actor with an active branch, the order
 * permission, then that person's own allowance.
 */
export async function requireStaffOrderAccess(
  req: NextRequest,
  resource: "orders" | "order_items",
  operation: "SELECT" | "INSERT" | "UPDATE",
  endpoint: string,
): Promise<StaffOrderAccess> {
  const refused = await protectEndpoint(
    req,
    RATE_LIMIT_CONFIGS.STAFF_ADDRESS,
    endpoint,
  );
  if (refused) return { denied: refused };

  const user = await getUserFromRequest();
  if (!user?.restaurantId) return { denied: "unauthorized" };
  if (!hasPermission(user, resource, operation)) return { denied: "forbidden" };

  const limited = await rateLimitByKey(
    user.userId,
    RATE_LIMIT_CONFIGS.STAFF_ACTOR,
    endpoint,
  );
  if (limited) return { denied: limited };
  return { actor: user as StaffOrderActor };
}
