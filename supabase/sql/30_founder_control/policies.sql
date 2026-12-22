-- 30_founder_control/policies.sql
-- Canonical baseline generated from the verified local Supabase state.

\echo '30_founder_control/policies.sql'

CREATE POLICY "Org founders can add restaurants to their organization" ON public.organization_restaurants FOR INSERT TO authenticated WITH CHECK (public.is_org_founder(organization_id));

CREATE POLICY "Org founders can create pending invites" ON public.organization_pending_invites FOR INSERT TO authenticated WITH CHECK (public.is_org_founder(organization_id));

CREATE POLICY "Org founders can delete members" ON public.organization_members FOR DELETE TO authenticated USING (public.is_org_founder(organization_id));

CREATE POLICY "Org founders can insert members" ON public.organization_members FOR INSERT TO authenticated WITH CHECK (public.is_org_founder(organization_id));

CREATE POLICY "Org founders can manage permissions" ON public.organization_member_permissions TO authenticated USING (public.is_org_founder(organization_id)) WITH CHECK (public.is_org_founder(organization_id));

CREATE POLICY "Org founders can manage shop scopes" ON public.organization_member_shop_scopes TO authenticated USING (public.is_org_founder(organization_id)) WITH CHECK (public.is_org_founder(organization_id));

CREATE POLICY "Org founders can remove restaurants from their organization" ON public.organization_restaurants FOR DELETE TO authenticated USING (public.is_org_founder(organization_id));

CREATE POLICY "Org founders can revoke pending invites" ON public.organization_pending_invites FOR UPDATE TO authenticated USING (public.is_org_founder(organization_id)) WITH CHECK (public.is_org_founder(organization_id));

CREATE POLICY "Org founders can update members" ON public.organization_members FOR UPDATE TO authenticated USING (public.is_org_founder(organization_id)) WITH CHECK (public.is_org_founder(organization_id));

CREATE POLICY "Org founders can update their organization" ON public.owner_organizations FOR UPDATE TO authenticated USING (public.is_org_founder(id)) WITH CHECK (public.is_org_founder(id));

CREATE POLICY "Org members can view members of their organization" ON public.organization_members FOR SELECT TO authenticated USING (public.is_org_member(organization_id));

CREATE POLICY "Org members can view pending invites" ON public.organization_pending_invites FOR SELECT TO authenticated USING (public.is_org_member(organization_id));

CREATE POLICY "Org members can view permissions in their organization" ON public.organization_member_permissions FOR SELECT TO authenticated USING (public.is_org_member(organization_id));

CREATE POLICY "Org members can view restaurants in their organization" ON public.organization_restaurants FOR SELECT TO authenticated USING (public.is_org_member_for_restaurant(restaurant_id));

CREATE POLICY "Org members can view role pay rates in their organization" ON public.organization_role_pay_rates FOR SELECT TO authenticated USING (public.is_org_member(organization_id));

CREATE POLICY "Org members can view shop scopes in their organization" ON public.organization_member_shop_scopes FOR SELECT TO authenticated USING (public.is_org_member(organization_id));

CREATE POLICY "Org members can view their organization" ON public.owner_organizations FOR SELECT TO authenticated USING (public.is_org_member(id));

CREATE POLICY "Org founders can manage role pay rates" ON public.organization_role_pay_rates TO authenticated USING (public.is_org_founder(organization_id)) WITH CHECK (public.is_org_founder(organization_id));

ALTER TABLE public.organization_member_permissions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.organization_member_shop_scopes ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.organization_pending_invites ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.organization_restaurants ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.organization_role_pay_rates ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.owner_organizations ENABLE ROW LEVEL SECURITY;

-- Even a stale scope row must refer to a current branch of this organization.
CREATE POLICY valid_shop_scope_link ON public.organization_member_shop_scopes
  AS RESTRICTIVE FOR SELECT TO authenticated USING (
    EXISTS (
      SELECT FROM public.organization_restaurants r
      WHERE r.organization_id = organization_member_shop_scopes.organization_id
        AND r.restaurant_id = organization_member_shop_scopes.restaurant_id
    )
  );
