import { buildAuthorizationService } from "./authorization/service";
import type { AuthUser } from "./getUserFromRequest";
import { resolveOrgContext } from "./organizations/service";
import type { OrgContext } from "./organizations/types";

interface RestaurantSettingsAccessParams {
  user: Pick<AuthUser, "role" | "restaurantId">;
  orgContext: OrgContext | null;
  targetRestaurantId?: string | null;
}

export function canAccessRestaurantSettings(
  params: RestaurantSettingsAccessParams,
): boolean {
  const { user, orgContext } = params;
  const restaurantId = params.targetRestaurantId ?? user.restaurantId;

  if (!restaurantId) {
    return false;
  }

  if (orgContext) {
    const authz = buildAuthorizationService(orgContext);
    return Boolean(
      authz?.can("restaurant_settings") &&
        authz.canAccessRestaurant(restaurantId),
    );
  }

  return (
    user.restaurantId === restaurantId &&
    (user.role === "owner" || user.role === "manager")
  );
}

export async function resolveRestaurantSettingsAccess(
  user: Pick<AuthUser, "role" | "restaurantId">,
  targetRestaurantId?: string | null,
): Promise<boolean> {
  const orgContext = await resolveOrgContext();
  return canAccessRestaurantSettings({ user, orgContext, targetRestaurantId });
}
