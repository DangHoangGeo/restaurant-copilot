-- Enroll and approve platform authenticators before enabling pilot traffic.
BEGIN;
SET LOCAL lock_timeout = '3s';
ALTER TABLE public.platform_admins ADD COLUMN mfa_factor_id uuid;
CREATE OR REPLACE FUNCTION public.is_platform_admin(check_user_id uuid DEFAULT auth.uid())
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- Require the live session and the independently approved authenticator.
  RETURN EXISTS (
    SELECT FROM public.platform_admins p
    JOIN auth.sessions s ON s.user_id = p.user_id AND s.factor_id = p.mfa_factor_id
    JOIN auth.mfa_factors f ON f.id = s.factor_id AND f.user_id = s.user_id
    WHERE p.user_id = check_user_id AND p.user_id = auth.uid() AND p.is_active
      AND auth.jwt()->>'aal' = 'aal2' AND s.aal = 'aal2'
      AND s.id = NULLIF(auth.jwt()->>'session_id','')::uuid
      AND (s.not_after IS NULL OR s.not_after > now())
      AND f.factor_type = 'totp' AND f.status = 'verified'
  );
END;
$function$;
CREATE OR REPLACE FUNCTION public.get_platform_admin_permissions(check_user_id uuid DEFAULT auth.uid())
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  admin_permissions JSONB;
BEGIN
  IF NOT public.is_internal_operator() THEN
    RAISE EXCEPTION 'Not authorized to inspect another platform admin''s permissions';
  END IF;

  SELECT permissions INTO admin_permissions
  FROM platform_admins
  WHERE user_id = check_user_id
  AND is_active = true;

  RETURN COALESCE(admin_permissions, '{}'::jsonb);
END;
$function$;
CREATE OR REPLACE FUNCTION public.log_platform_action(p_action text, p_resource_type text, p_resource_id uuid DEFAULT NULL::uuid, p_restaurant_id uuid DEFAULT NULL::uuid, p_changes jsonb DEFAULT NULL::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_admin_id UUID;
  v_log_id UUID;
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Verified platform session required';
  END IF;
  -- Get the platform admin ID for current user
  SELECT id INTO v_admin_id
  FROM platform_admins
  WHERE user_id = auth.uid()
  AND is_active = true;

  IF v_admin_id IS NULL THEN
    RAISE EXCEPTION 'Not a platform admin';
  END IF;

  -- Insert audit log
  INSERT INTO platform_audit_logs (
    admin_id,
    action,
    resource_type,
    resource_id,
    restaurant_id,
    changes
  ) VALUES (
    v_admin_id,
    p_action,
    p_resource_type,
    p_resource_id,
    p_restaurant_id,
    p_changes
  )
  RETURNING id INTO v_log_id;

  RETURN v_log_id;
END;
$function$;
-- Only a branch ID and a refresh marker cross Realtime. Ticket details
-- remain behind the normal authenticated order and item policies.
CREATE TABLE public.order_refresh_signals (
  restaurant_id uuid PRIMARY KEY,
  changed_at timestamptz NOT NULL
);
ALTER TABLE public.order_refresh_signals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.order_refresh_signals FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.order_refresh_signals TO authenticated;

CREATE OR REPLACE FUNCTION public.has_live_auth_session()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT FROM auth.sessions s
    WHERE s.id = NULLIF(auth.jwt()->>'session_id','')::uuid
      AND s.user_id = auth.uid()
      AND (s.not_after IS NULL OR s.not_after > now())
  );
$$;
REVOKE ALL ON FUNCTION public.has_live_auth_session() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_live_auth_session() TO authenticated;

-- A signed-out access token may still be within its JWT lifetime.
CREATE POLICY live_order_session ON public.orders AS RESTRICTIVE TO authenticated
  USING ((SELECT public.has_live_auth_session()))
  WITH CHECK ((SELECT public.has_live_auth_session()));
CREATE POLICY live_item_session ON public.order_items AS RESTRICTIVE TO authenticated
  USING ((SELECT public.has_live_auth_session()))
  WITH CHECK ((SELECT public.has_live_auth_session()));

CREATE POLICY branch_order_signals ON public.order_refresh_signals FOR SELECT TO authenticated
USING ((SELECT public.has_live_auth_session()) AND (
  restaurant_id = public.get_user_restaurant_id()
  OR public.organization_member_has_branch_operations_access(restaurant_id)
));

CREATE OR REPLACE FUNCTION public.signal_order_refresh()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.order_refresh_signals AS signal (restaurant_id, changed_at)
  VALUES (CASE WHEN TG_OP='DELETE' THEN OLD.restaurant_id ELSE NEW.restaurant_id END, transaction_timestamp())
  ON CONFLICT (restaurant_id) DO UPDATE SET changed_at=EXCLUDED.changed_at
  WHERE signal.changed_at IS DISTINCT FROM EXCLUDED.changed_at;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.signal_order_refresh() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER signal_order_refresh AFTER INSERT OR UPDATE OR DELETE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.signal_order_refresh();
CREATE TRIGGER signal_item_refresh AFTER INSERT OR UPDATE OR DELETE ON public.order_items
  FOR EACH ROW EXECUTE FUNCTION public.signal_order_refresh();

ALTER PUBLICATION supabase_realtime ADD TABLE public.order_refresh_signals;
DROP POLICY IF EXISTS "Users can upload to own restaurant folder" ON storage.objects;
DROP POLICY IF EXISTS "Users can update own restaurant files" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete own restaurant files" ON storage.objects;
-- Public media is readable by URL. Only operational branch managers or
-- the organization's full founder can change the corresponding assets.
CREATE OR REPLACE FUNCTION public.can_manage_restaurant_media(object_name text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT public.has_live_auth_session() AND (
    public.is_org_founder(public.storage_object_organization_id(object_name))
    OR public.organization_member_has_branch_operations_access(public.storage_object_restaurant_id(object_name))
    OR public.user_has_restaurant_role(public.storage_object_restaurant_id(object_name), ARRAY['owner','manager'])
  );
$$;
REVOKE ALL ON FUNCTION public.can_manage_restaurant_media(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_restaurant_media(text) TO authenticated;

CREATE POLICY "Users can upload to own restaurant folder"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'restaurant-uploads' AND public.can_manage_restaurant_media(name));

CREATE POLICY "Users can update own restaurant files"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'restaurant-uploads' AND public.can_manage_restaurant_media(name))
  WITH CHECK (bucket_id = 'restaurant-uploads' AND public.can_manage_restaurant_media(name));

CREATE POLICY "Users can delete own restaurant files"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'restaurant-uploads' AND public.can_manage_restaurant_media(name));
COMMIT;
