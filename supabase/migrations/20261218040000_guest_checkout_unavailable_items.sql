-- Guest checkout: report unorderable dishes and use the branch clock.
--
-- append_items_to_order_session now checks every line before writing. Lines
-- whose dish is unavailable, hidden today, outside the branch, or whose size
-- or toppings no longer match are reported together as SQLSTATE CO409 with
-- the dish IDs as a JSON array in DETAIL, and nothing is written. The web
-- route returns them so the guest keeps the rest of the cart.
--
-- Weekday visibility is evaluated in restaurants.timezone instead of the
-- database clock (UTC), matching the guest menu. Previously Japanese branches
-- disagreed with the menu between 00:00 and 09:00 local time.
--
-- Older web servers still work: they treat CO409 as a failed send, as they
-- treated the previous exception. No backfill.

CREATE OR REPLACE FUNCTION public.append_items_to_order_session(p_restaurant_id uuid, p_session_id uuid, p_items jsonb)
 RETURNS TABLE(order_id uuid, total_amount numeric, updated_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_order RECORD;
  v_item jsonb;
  v_menu_item_id uuid;
  v_menu_item_size_id uuid;
  v_quantity integer;
  v_topping_ids uuid[];
  v_base_price numeric(12,2);
  v_toppings_total numeric(12,2);
  v_topping_count integer;
  v_new_total numeric(12,2) := 0;
  v_timezone text;
  v_today_weekday integer;
  v_unavailable uuid[] := ARRAY[]::uuid[];
  v_lines jsonb := '[]'::jsonb;
  v_line jsonb;
  v_updated_at timestamptz := now();
BEGIN
  IF NOT public.can_access_restaurant_context(p_restaurant_id) THEN
    RAISE EXCEPTION 'Not authorized for restaurant %', p_restaurant_id;
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'order_items must be a non-empty JSON array';
  END IF;

  SELECT o.id, o.created_at, o.total_amount, o.status
  INTO v_order
  FROM orders AS o
  WHERE o.restaurant_id = p_restaurant_id
    AND o.session_id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order session not found';
  END IF;

  IF v_order.status NOT IN ('new', 'serving') THEN
    RAISE EXCEPTION 'Order session is not active';
  END IF;

  -- Weekday visibility follows the branch's own clock, as the guest menu does.
  SELECT r.timezone INTO v_timezone FROM restaurants r WHERE r.id = p_restaurant_id;
  BEGIN
    v_today_weekday := EXTRACT(ISODOW FROM now() AT TIME ZONE COALESCE(NULLIF(v_timezone, ''), 'Asia/Tokyo'))::integer;
  EXCEPTION WHEN invalid_parameter_value THEN
    v_today_weekday := EXTRACT(ISODOW FROM now() AT TIME ZONE 'Asia/Tokyo')::integer;
  END;

  -- Check every line before writing any. A line whose dish, size or topping
  -- cannot be ordered right now is reported by dish, so the guest can drop
  -- only those lines and keep the rest of the cart.
  FOR v_item IN
    SELECT value
    FROM jsonb_array_elements(p_items)
  LOOP
    v_menu_item_id := (v_item ->> 'menu_item_id')::uuid;
    v_menu_item_size_id := NULLIF(v_item ->> 'menu_item_size_id', '')::uuid;
    v_quantity := COALESCE((v_item ->> 'quantity')::integer, 0);

    IF v_menu_item_id IS NULL THEN
      RAISE EXCEPTION 'menu_item_id is required for all items';
    END IF;

    IF v_quantity <= 0 THEN
      RAISE EXCEPTION 'quantity must be positive for all items';
    END IF;

    SELECT COALESCE(array_agg(value::uuid), ARRAY[]::uuid[])
    INTO v_topping_ids
    FROM jsonb_array_elements_text(COALESCE(v_item -> 'topping_ids', '[]'::jsonb));

    SELECT mi.price
    INTO v_base_price
    FROM menu_items mi
    WHERE mi.id = v_menu_item_id
      AND mi.restaurant_id = p_restaurant_id
      AND mi.available = true
      AND v_today_weekday = ANY (mi.weekday_visibility);

    IF v_base_price IS NOT NULL AND v_menu_item_size_id IS NOT NULL THEN
      SELECT mis.price
      INTO v_base_price
      FROM menu_item_sizes mis
      WHERE mis.id = v_menu_item_size_id
        AND mis.menu_item_id = v_menu_item_id
        AND mis.restaurant_id = p_restaurant_id;
    END IF;

    v_toppings_total := 0;
    IF v_base_price IS NOT NULL AND cardinality(v_topping_ids) > 0 THEN
      SELECT COALESCE(SUM(t.price), 0), COUNT(*)
      INTO v_toppings_total, v_topping_count
      FROM toppings t
      WHERE t.restaurant_id = p_restaurant_id
        AND t.menu_item_id = v_menu_item_id
        AND t.id = ANY (v_topping_ids);

      IF v_topping_count <> cardinality(v_topping_ids) THEN
        v_base_price := NULL;
      END IF;
    END IF;

    IF v_base_price IS NULL THEN
      IF NOT v_menu_item_id = ANY (v_unavailable) THEN
        v_unavailable := v_unavailable || v_menu_item_id;
      END IF;
      CONTINUE;
    END IF;

    v_lines := v_lines || jsonb_build_object(
      'menu_item_id', v_menu_item_id,
      'menu_item_size_id', v_menu_item_size_id,
      'quantity', v_quantity,
      'notes', NULLIF(v_item ->> 'notes', ''),
      'topping_ids', to_jsonb(v_topping_ids),
      'unit_price', COALESCE(v_base_price, 0) + COALESCE(v_toppings_total, 0)
    );
  END LOOP;

  IF cardinality(v_unavailable) > 0 THEN
    RAISE EXCEPTION 'menu_items_unavailable'
      USING ERRCODE = 'CO409',
            DETAIL = array_to_json(v_unavailable)::text,
            HINT = 'Remove these dishes and send the rest again';
  END IF;

  FOR v_line IN
    SELECT value
    FROM jsonb_array_elements(v_lines)
  LOOP
    SELECT COALESCE(array_agg(value::uuid), ARRAY[]::uuid[])
    INTO v_topping_ids
    FROM jsonb_array_elements_text(v_line -> 'topping_ids');

    INSERT INTO order_items (
      id,
      restaurant_id,
      order_id,
      order_created_at,
      menu_item_id,
      menu_item_size_id,
      quantity,
      notes,
      status,
      topping_ids,
      price_at_order,
      created_at,
      updated_at
    ) VALUES (
      gen_random_uuid(),
      p_restaurant_id,
      v_order.id,
      v_order.created_at,
      (v_line ->> 'menu_item_id')::uuid,
      NULLIF(v_line ->> 'menu_item_size_id', '')::uuid,
      (v_line ->> 'quantity')::integer,
      v_line ->> 'notes',
      'new',
      v_topping_ids,
      (v_line ->> 'unit_price')::numeric(12,2),
      v_updated_at,
      v_updated_at
    );
  END LOOP;

  SELECT COALESCE(SUM(oi.price_at_order * oi.quantity), 0)
  INTO v_new_total
  FROM order_items oi
  WHERE oi.order_id = v_order.id
    AND oi.status != 'canceled';

  UPDATE orders AS o
  SET total_amount = v_new_total,
      status = 'serving',
      updated_at = v_updated_at
  WHERE o.id = v_order.id;

  order_id := v_order.id;
  total_amount := v_new_total;
  updated_at := v_updated_at;
  RETURN NEXT;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.append_items_to_order_session(uuid, uuid, jsonb) TO service_role;
