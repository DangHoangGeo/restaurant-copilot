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
