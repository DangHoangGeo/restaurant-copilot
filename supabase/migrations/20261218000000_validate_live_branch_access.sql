BEGIN;
-- A legacy profile can outlive a membership or employee assignment. Never
-- restore authority from a cached token or a branch outside the current scope.
CREATE OR REPLACE FUNCTION public.current_direct_restaurant_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT u.restaurant_id
  FROM public.users u
  WHERE u.id = auth.uid() AND u.restaurant_id IS NOT NULL
    AND CASE
      WHEN EXISTS (
        SELECT FROM public.organization_members m
        JOIN public.organization_restaurants r ON r.organization_id=m.organization_id
        WHERE m.user_id=u.id AND r.restaurant_id=u.restaurant_id
      ) THEN public.organization_member_has_branch_operations_access(u.restaurant_id)
      WHEN EXISTS (
        SELECT FROM public.employees e WHERE e.user_id=u.id AND e.restaurant_id=u.restaurant_id
      ) THEN EXISTS (
        SELECT FROM public.employees e WHERE e.user_id=u.id AND e.restaurant_id=u.restaurant_id AND e.is_active
      )
      ELSE true
    END;
$function$;

CREATE OR REPLACE FUNCTION public.user_has_restaurant_role(p_restaurant_id uuid, p_roles text[])
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT FROM public.users u WHERE u.id=auth.uid()
      AND u.restaurant_id=p_restaurant_id AND u.role=ANY(p_roles)
      AND u.restaurant_id=public.current_direct_restaurant_id()
  );
$function$;

CREATE OR REPLACE FUNCTION public.get_authenticated_restaurant_override_id()
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  request_headers jsonb;
  requested_restaurant_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NULL;
  END IF;

  request_headers := COALESCE(
    NULLIF(current_setting('request.headers', true), ''),
    '{}'
  )::jsonb;

  BEGIN
    requested_restaurant_id := NULLIF(
      request_headers ->> 'x-soder-active-restaurant-id',
      ''
    )::uuid;
  EXCEPTION
    WHEN invalid_text_representation THEN
      RETURN NULL;
  END;

  IF requested_restaurant_id IS NULL THEN
    RETURN NULL;
  END IF;

  IF requested_restaurant_id = public.current_direct_restaurant_id()
     OR public.organization_member_has_branch_operations_access(requested_restaurant_id) THEN
    RETURN requested_restaurant_id;
  END IF;
  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_user_restaurant_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT CASE WHEN NULLIF(
    NULLIF(current_setting('request.headers', true), '')::jsonb ->> 'x-soder-active-restaurant-id', ''
  ) IS NOT NULL THEN public.get_authenticated_restaurant_override_id()
  ELSE public.current_direct_restaurant_id() END;
$function$;

COMMENT ON FUNCTION public.get_user_restaurant_id() IS 'Resolve current branch from live access. Invalid explicit overrides fail closed.';

CREATE OR REPLACE FUNCTION public.get_accessible_branches_for_current_user()
 RETURNS TABLE(
   id uuid,
   name text,
   subdomain text,
   branch_code text,
   timezone text,
   currency text,
   address text,
   phone text,
   email text,
   website text,
   payment_methods text[],
   tax_rate numeric,
   company_public_subdomain text,
   created_at timestamp with time zone,
   updated_at timestamp with time zone
 )
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH org_access AS (
    SELECT
      r.id,
      r.name,
      r.subdomain,
      r.branch_code,
      r.timezone,
      r.currency,
      r.address,
      r.phone,
      r.email,
      r.website,
      r.payment_methods,
      NULL::numeric AS tax_rate,
      oo.public_subdomain AS company_public_subdomain,
      r.created_at,
      r.updated_at
    FROM   organization_members om
    JOIN   organization_restaurants orr ON orr.organization_id = om.organization_id
    JOIN   restaurants r ON r.id = orr.restaurant_id
    LEFT JOIN owner_organizations oo ON oo.id = orr.organization_id
    WHERE  om.user_id   = auth.uid()
    AND    om.is_active = true
    AND    om.role IN ('founder_full_control', 'founder_operations', 'branch_general_manager')
    AND (
      om.shop_scope = 'all_shops'
      OR EXISTS (
        SELECT 1
        FROM   organization_member_shop_scopes s
        WHERE  s.member_id     = om.id
        AND    s.restaurant_id = r.id
      )
    )
  ),
  direct_access AS (
    SELECT
      r.id,
      r.name,
      r.subdomain,
      r.branch_code,
      r.timezone,
      r.currency,
      r.address,
      r.phone,
      r.email,
      r.website,
      r.payment_methods,
      NULL::numeric AS tax_rate,
      oo.public_subdomain AS company_public_subdomain,
      r.created_at,
      r.updated_at
    FROM   restaurants r
    LEFT JOIN organization_restaurants orr ON orr.restaurant_id = r.id
    LEFT JOIN owner_organizations oo ON oo.id = orr.organization_id
    WHERE r.id = public.current_direct_restaurant_id()
  ),
  all_access AS (
    SELECT * FROM org_access
    UNION ALL
    SELECT * FROM direct_access
  ),
  deduplicated_access AS (
    SELECT DISTINCT ON (id)
      id,
      name,
      subdomain,
      branch_code,
      timezone,
      currency,
      address,
      phone,
      email,
      website,
      payment_methods,
      tax_rate,
      company_public_subdomain,
      created_at,
      updated_at
    FROM all_access
    ORDER BY id, company_public_subdomain NULLS LAST
  )
  SELECT
    deduplicated_access.id,
    deduplicated_access.name,
    deduplicated_access.subdomain,
    deduplicated_access.branch_code,
    deduplicated_access.timezone,
    deduplicated_access.currency,
    deduplicated_access.address,
    deduplicated_access.phone,
    deduplicated_access.email,
    deduplicated_access.website,
    deduplicated_access.payment_methods,
    deduplicated_access.tax_rate,
    deduplicated_access.company_public_subdomain,
    deduplicated_access.created_at,
    deduplicated_access.updated_at
  FROM deduplicated_access
  ORDER BY lower(COALESCE(deduplicated_access.name, deduplicated_access.subdomain)), deduplicated_access.id;
$function$;

COMMENT ON FUNCTION public.get_accessible_branches_for_current_user() IS 'Return the branch records the authenticated user can operate directly or through organization membership';

REVOKE ALL ON FUNCTION public.current_direct_restaurant_id() FROM PUBLIC, anon, authenticated;
ALTER POLICY "Org members can view restaurants in their organization" ON public.organization_restaurants
  USING (public.is_org_member_for_restaurant(restaurant_id));

-- Profile edits must never assign a role or move a user to another branch.
REVOKE UPDATE ON public.users FROM PUBLIC, anon, authenticated;
GRANT UPDATE (name, photo_url) ON public.users TO authenticated;
ALTER POLICY orders_platform_admin_read ON public.orders TO authenticated;
ALTER POLICY order_items_platform_admin_read ON public.order_items TO authenticated;
-- MFA seeds are used only by trusted authentication handlers.
REVOKE SELECT ON public.users FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, restaurant_id, email, name, role, two_factor_enabled, created_at, photo_url)
  ON public.users TO authenticated;
-- Even a stale scope row must refer to a current branch of this organization.
CREATE POLICY valid_shop_scope_link ON public.organization_member_shop_scopes
  AS RESTRICTIVE FOR SELECT TO authenticated USING (
    EXISTS (
      SELECT FROM public.organization_restaurants r
      WHERE r.organization_id = organization_member_shop_scopes.organization_id
        AND r.restaurant_id = organization_member_shop_scopes.restaurant_id
    )
  );
COMMIT;
