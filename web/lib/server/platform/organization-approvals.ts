import { PRICING_CONFIG } from '@/config/pricing';
import {
  loadBillingPlan,
  upsertTenantSubscription,
  type BillingCycle,
} from '@/lib/server/billing/subscriptions';
import { supabaseAdmin } from '@/lib/supabaseAdmin';

export interface PendingOrganizationApprovalSummary {
  id: string;
  name: string;
  public_subdomain: string;
  requested_plan: string | null;
  requested_billing_cycle: BillingCycle | null;
  created_at: string;
  founder_email: string | null;
  founder_name: string | null;
  branch_count: number;
  primary_branch_name: string | null;
  primary_branch_subdomain: string | null;
}

type ApprovalRestaurant = {
  id: string;
  name: string;
  subdomain: string;
};

async function resolveOrganizationRestaurants(
  organizationId: string
): Promise<ApprovalRestaurant[]> {
  const { data: links } = await supabaseAdmin
    .from('organization_restaurants')
    .select('restaurant_id')
    .eq('organization_id', organizationId);

  let restaurantIds = (links ?? []).map((row) => row.restaurant_id);

  if (restaurantIds.length === 0) {
    const { data: organization } = await supabaseAdmin
      .from('owner_organizations')
      .select('created_by')
      .eq('id', organizationId)
      .maybeSingle();

    if (organization?.created_by) {
      const { data: founderUser } = await supabaseAdmin
        .from('users')
        .select('restaurant_id')
        .eq('id', organization.created_by)
        .maybeSingle();

      if (founderUser?.restaurant_id) {
        restaurantIds = [founderUser.restaurant_id];
        await supabaseAdmin
          .from('organization_restaurants')
          .insert({
            organization_id: organizationId,
            restaurant_id: founderUser.restaurant_id,
            added_by: organization.created_by,
          });
      }
    }
  }

  if (restaurantIds.length === 0) {
    return [];
  }

  const { data: restaurants } = await supabaseAdmin
    .from('restaurants')
    .select('id, name, subdomain')
    .in('id', restaurantIds);

  return (restaurants ?? []) as ApprovalRestaurant[];
}

export async function listPendingOrganizationApprovals(): Promise<PendingOrganizationApprovalSummary[]> {
  const { data: organizations, error } = await supabaseAdmin
    .from('owner_organizations')
    .select('id, name, public_subdomain, requested_plan, requested_billing_cycle, created_at, created_by')
    .eq('approval_status', 'pending')
    .order('created_at', { ascending: true });

  if (error || !organizations) {
    console.error('Failed to list pending organization approvals:', error);
    return [];
  }

  const creatorIds = organizations.map((organization) => organization.created_by).filter(Boolean);
  const organizationIds = organizations.map((organization) => organization.id);

  const [{ data: founders }, { data: links }] = await Promise.all([
    creatorIds.length > 0
      ? supabaseAdmin
          .from('users')
          .select('id, email, name, restaurant_id')
          .in('id', creatorIds)
      : Promise.resolve({ data: [] }),
    supabaseAdmin
      .from('organization_restaurants')
      .select('organization_id, restaurant_id')
      .in('organization_id', organizationIds),
  ]);

  const founderMap = new Map((founders ?? []).map((founder) => [founder.id, founder]));
  const linkedRestaurantIds = (links ?? []).map((link) => link.restaurant_id);
  const fallbackRestaurantIds = (founders ?? [])
    .map((founder) => founder.restaurant_id)
    .filter(Boolean) as string[];
  const uniqueRestaurantIds = Array.from(new Set([...linkedRestaurantIds, ...fallbackRestaurantIds]));

  const { data: restaurants } = uniqueRestaurantIds.length > 0
    ? await supabaseAdmin
        .from('restaurants')
        .select('id, name, subdomain')
        .in('id', uniqueRestaurantIds)
    : { data: [] };

  const restaurantMap = new Map((restaurants ?? []).map((restaurant) => [restaurant.id, restaurant]));
  const linksByOrganization = new Map<string, string[]>();

  for (const link of links ?? []) {
    const current = linksByOrganization.get(link.organization_id) ?? [];
    current.push(link.restaurant_id);
    linksByOrganization.set(link.organization_id, current);
  }

  return organizations.map((organization) => {
    const founder = founderMap.get(organization.created_by);
    const linkedIds = linksByOrganization.get(organization.id) ?? [];
    const effectiveRestaurantIds =
      linkedIds.length > 0
        ? linkedIds
        : founder?.restaurant_id
          ? [founder.restaurant_id]
          : [];
    const primaryRestaurant = effectiveRestaurantIds.length > 0
      ? restaurantMap.get(effectiveRestaurantIds[0]) ?? null
      : null;

    return {
      id: organization.id,
      name: organization.name,
      public_subdomain: organization.public_subdomain,
      requested_plan: organization.requested_plan ?? 'starter',
      requested_billing_cycle: organization.requested_billing_cycle ?? 'monthly',
      created_at: organization.created_at,
      founder_email: founder?.email ?? null,
      founder_name: founder?.name ?? null,
      branch_count: effectiveRestaurantIds.length,
      primary_branch_name: primaryRestaurant?.name ?? null,
      primary_branch_subdomain: primaryRestaurant?.subdomain ?? null,
    };
  });
}

export interface OrganizationApprovalResult {
  success: boolean;
  error?: string;
  /** Set when the caller asked for a transition the current state forbids. */
  conflict?: boolean;
  restaurantIds?: string[];
  /** True when the organization moved to approved during this call. */
  organizationApproved?: boolean;
  verifiedRestaurantIds?: string[];
  createdSubscriptionRestaurantIds?: string[];
}

type ApprovalStatus = 'pending' | 'approved' | 'rejected';

/**
 * Completes organization approval. Safe to retry and to call again later:
 * each step only fills in what is missing, so an interrupted call is finished
 * by repeating it. Existing subscriptions and receipts are never rewritten,
 * the organization moves to approved once, and already verified branches
 * keep their suspension state.
 */
export async function approveOrganizationLifecycle(
  organizationId: string,
  adminId: string,
  options: {
    notes: string | null;
    planId?: string;
    billingCycle?: BillingCycle;
    trialDays?: number;
  }
): Promise<OrganizationApprovalResult> {
  const { data: organization, error: organizationLoadError } = await supabaseAdmin
    .from('owner_organizations')
    .select('id, approval_status, requested_plan, requested_billing_cycle')
    .eq('id', organizationId)
    .maybeSingle();

  if (organizationLoadError) {
    console.error('Failed to load organization for approval:', organizationLoadError);
    return { success: false, error: 'Failed to load organization' };
  }
  if (!organization) {
    return { success: false, error: 'Organization not found' };
  }

  const restaurants = await resolveOrganizationRestaurants(organizationId);
  if (restaurants.length === 0) {
    return { success: false, error: 'Organization has no linked restaurants to approve' };
  }
  const restaurantIds = restaurants.map((restaurant) => restaurant.id);

  const planId = options.planId ?? organization.requested_plan ?? 'starter';
  const billingCycle = options.billingCycle ?? organization.requested_billing_cycle ?? 'monthly';
  const trialDays = options.trialDays ?? PRICING_CONFIG.trialDays;
  const nowIso = new Date().toISOString();

  // 1. Create the first subscription only where none exists.
  const { data: existingSubscriptions, error: subscriptionLoadError } = await supabaseAdmin
    .from('tenant_subscriptions')
    .select('restaurant_id')
    .in('restaurant_id', restaurantIds);

  if (subscriptionLoadError) {
    console.error('Failed to load subscriptions during org approval:', subscriptionLoadError);
    return { success: false, error: 'Subscription check failed; retry approval' };
  }

  const subscribed = new Set((existingSubscriptions ?? []).map((row) => row.restaurant_id));
  const missing = restaurantIds.filter((restaurantId) => !subscribed.has(restaurantId));
  const createdSubscriptionRestaurantIds: string[] = [];

  if (missing.length > 0) {
    const plan = await loadBillingPlan(planId);
    if (!plan) {
      return { success: false, error: 'Requested subscription plan is missing' };
    }
    for (const restaurantId of missing) {
      const subscription = await upsertTenantSubscription({
        restaurantId,
        plan,
        billingCycle,
        status: trialDays > 0 ? 'trial' : 'active',
        trialDays,
        notes:
          options.notes ??
          (trialDays > 0
            ? `Approved organization trial (${trialDays} days)`
            : 'Approved organization paid subscription'),
      });
      if (!subscription) {
        return { success: false, error: 'Trial subscription setup failed; retry approval' };
      }
      createdSubscriptionRestaurantIds.push(restaurantId);
    }
  }

  // 2. Move the organization to approved exactly once.
  let organizationApproved = false;
  if ((organization.approval_status as ApprovalStatus) !== 'approved') {
    const { data: approvedRows, error: organizationError } = await supabaseAdmin
      .from('owner_organizations')
      .update({
        approval_status: 'approved',
        approved_at: nowIso,
        approved_by: adminId,
        approval_notes: options.notes,
        requested_plan: planId,
        requested_billing_cycle: billingCycle,
        updated_at: nowIso,
      })
      .eq('id', organizationId)
      .neq('approval_status', 'approved')
      .select('id');

    if (organizationError) {
      console.error('Failed to approve organization:', organizationError);
      return { success: false, error: 'Failed to approve organization; retry approval' };
    }
    organizationApproved = (approvedRows ?? []).length > 0;
  }

  // 3. Verify branches last. Verification is what lets the founder sign in and
  //    queues the approval email, so it follows the organization decision.
  //    Only unverified branches change, keeping suspensions and the email once.
  const { data: verifiedRows, error: restaurantError } = await supabaseAdmin
    .from('restaurants')
    .update({
      is_verified: true,
      is_active: true,
      suspended_at: null,
      suspended_by: null,
      suspend_reason: null,
      suspend_notes: null,
      verified_at: nowIso,
      verified_by: adminId,
      verification_notes: options.notes,
    })
    .in('id', restaurantIds)
    .eq('is_verified', false)
    .select('id');

  if (restaurantError) {
    console.error('Failed to verify linked restaurants during org approval:', restaurantError);
    return { success: false, error: 'Restaurant verification failed; retry approval' };
  }

  return {
    success: true,
    restaurantIds,
    organizationApproved,
    verifiedRestaurantIds: (verifiedRows ?? []).map((row) => row.id as string),
    createdSubscriptionRestaurantIds,
  };
}

/**
 * Rejects a pending organization. Repeating a rejection changes nothing.
 * An approved organization may be operating; suspend its branches instead.
 */
export async function rejectOrganizationLifecycle(
  organizationId: string,
  reason: string | null
): Promise<OrganizationApprovalResult> {
  const { data: organization, error: organizationLoadError } = await supabaseAdmin
    .from('owner_organizations')
    .select('id, approval_status')
    .eq('id', organizationId)
    .maybeSingle();

  if (organizationLoadError) {
    console.error('Failed to load organization for rejection:', organizationLoadError);
    return { success: false, error: 'Failed to load organization' };
  }
  if (!organization) {
    return { success: false, error: 'Organization not found' };
  }
  if ((organization.approval_status as ApprovalStatus) === 'approved') {
    return {
      success: false,
      conflict: true,
      error: 'Organization is already approved; suspend its branches instead',
    };
  }

  const restaurants = await resolveOrganizationRestaurants(organizationId);
  const restaurantIds = restaurants.map((restaurant) => restaurant.id);
  if ((organization.approval_status as ApprovalStatus) === 'rejected') {
    return { success: true, restaurantIds };
  }

  const nowIso = new Date().toISOString();

  if (restaurantIds.length > 0) {
    const { error: restaurantError } = await supabaseAdmin
      .from('restaurants')
      .update({
        is_verified: false,
        verified_at: null,
        verified_by: null,
        verification_notes: reason,
      })
      .in('id', restaurantIds);

    if (restaurantError) {
      console.error('Failed to reset linked restaurants during org rejection:', restaurantError);
      return { success: false, error: 'Linked restaurants were not updated; retry rejection' };
    }
  }

  const { error: organizationError } = await supabaseAdmin
    .from('owner_organizations')
    .update({
      approval_status: 'rejected',
      approved_at: null,
      approved_by: null,
      approval_notes: reason,
      updated_at: nowIso,
    })
    .eq('id', organizationId)
    .eq('approval_status', 'pending');

  if (organizationError) {
    console.error('Failed to reject organization:', organizationError);
    return { success: false, error: 'Failed to reject organization' };
  }

  return { success: true, restaurantIds };
}
