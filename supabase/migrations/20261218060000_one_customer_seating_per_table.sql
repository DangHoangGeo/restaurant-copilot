-- One active guest seating per table.
--
-- The B4 rehearsal opened two active seatings on one table from eight
-- simultaneous QR scans: the web checked for an active order, then inserted,
-- and orders is partitioned by created_at, so no unique index could stop the
-- second insert. Guests then split across two tickets for one table.
--
-- open_customer_table_session serialises opening per table with a
-- transaction advisory lock and returns the existing seating when there is
-- one. Staff create_order is unchanged.
--
-- Older web servers keep their previous behaviour until they are replaced;
-- the function is additive. No backfill: existing duplicate seatings, if any,
-- are closed by staff as before.

CREATE OR REPLACE FUNCTION public.open_customer_table_session(p_restaurant_id uuid, p_table_id uuid, p_guest_count integer)
 RETURNS TABLE(session_id uuid, created_new boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_session_id uuid;
BEGIN
  IF NOT public.can_access_restaurant_context(p_restaurant_id) THEN
    RAISE EXCEPTION 'Not authorized for restaurant %', p_restaurant_id;
  END IF;

  IF p_guest_count IS NULL OR p_guest_count <= 0 THEN
    RAISE EXCEPTION 'guest_count must be positive';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM tables WHERE id = p_table_id AND restaurant_id = p_restaurant_id
  ) THEN
    RAISE EXCEPTION 'table does not belong to restaurant';
  END IF;

  -- orders is partitioned by created_at, so no unique index can say "one
  -- active seating per table". Phones scanning the same table at once queue
  -- here; the first opens the seating and the rest find it.
  PERFORM pg_advisory_xact_lock(hashtextextended('customer-table-seating:' || p_table_id::text, 0));

  SELECT o.session_id
  INTO v_session_id
  FROM orders o
  WHERE o.restaurant_id = p_restaurant_id
    AND o.table_id = p_table_id
    AND o.status IN ('new', 'serving')
  ORDER BY o.created_at DESC
  LIMIT 1;

  IF FOUND THEN
    session_id := v_session_id;
    created_new := false;
    RETURN NEXT;
    RETURN;
  END IF;

  v_session_id := gen_random_uuid();
  INSERT INTO orders (restaurant_id, table_id, session_id, status, total_amount, guest_count)
  VALUES (p_restaurant_id, p_table_id, v_session_id, 'new', 0, p_guest_count);

  session_id := v_session_id;
  created_new := true;
  RETURN NEXT;
END;
$function$;

REVOKE ALL ON FUNCTION public.open_customer_table_session(uuid, uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.open_customer_table_session(uuid, uuid, integer) TO service_role;
