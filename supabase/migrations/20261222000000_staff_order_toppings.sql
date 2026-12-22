-- Staff orders charge only the toppings that were chosen.
--
-- create_order added the price of every topping on a dish when none was
-- chosen, so a plain bowl entered by staff was billed with all its extras.
-- An unknown topping was stored but not charged. It now sums the chosen
-- toppings only and refuses one the dish does not offer, as the guest send
-- already does.
--
-- Additive: same signature and grants. No backfill: accepted tickets keep the
-- price they were accepted at. Review staff-entered lines with an empty
-- topping_ids and a price above the dish or size price before closing them.

CREATE OR REPLACE FUNCTION public.create_order(p_restaurant_id uuid, p_table_id uuid, p_guest_count integer, p_items jsonb)
 RETURNS TABLE(order_id uuid, total_amount numeric, created_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_order_id uuid := gen_random_uuid();
  v_session_id uuid := gen_random_uuid();
  v_created_at timestamptz := now();
  v_item jsonb;
  v_menu_item_id uuid;
  v_menu_item_size_id uuid;
  v_quantity integer;
  v_notes text;
  v_topping_ids uuid[];
  v_base_price numeric(12,2);
  v_toppings_total numeric(12,2);
  v_topping_count integer;
  v_unit_price numeric(12,2);
  v_order_total numeric(12,2) := 0;
BEGIN
  IF NOT public.can_access_restaurant_context(p_restaurant_id) THEN
    RAISE EXCEPTION 'Not authorized for restaurant %', p_restaurant_id;
  END IF;

  IF p_guest_count IS NULL OR p_guest_count <= 0 THEN
    RAISE EXCEPTION 'guest_count must be positive';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'order_items must be a non-empty JSON array';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM tables
    WHERE id = p_table_id
      AND restaurant_id = p_restaurant_id
  ) THEN
    RAISE EXCEPTION 'table does not belong to restaurant';
  END IF;

  INSERT INTO orders (
    id,
    restaurant_id,
    table_id,
    session_id,
    guest_count,
    status,
    total_amount,
    created_at,
    updated_at
  ) VALUES (
    v_order_id,
    p_restaurant_id,
    p_table_id,
    v_session_id,
    p_guest_count,
    'new',
    0,
    v_created_at,
    v_created_at
  );

  FOR v_item IN
    SELECT value
    FROM jsonb_array_elements(p_items)
  LOOP
    v_menu_item_id := (v_item ->> 'menu_item_id')::uuid;
    v_menu_item_size_id := NULLIF(v_item ->> 'menu_item_size_id', '')::uuid;
    v_quantity := COALESCE((v_item ->> 'quantity')::integer, 0);
    v_notes := NULLIF(v_item ->> 'notes', '');

    SELECT COALESCE(array_agg(value::uuid), ARRAY[]::uuid[])
    INTO v_topping_ids
    FROM jsonb_array_elements_text(COALESCE(v_item -> 'topping_ids', '[]'::jsonb));

    IF v_quantity <= 0 THEN
      RAISE EXCEPTION 'quantity must be positive for all items';
    END IF;

    SELECT mi.price
    INTO v_base_price
    FROM menu_items mi
    WHERE mi.id = v_menu_item_id
      AND mi.restaurant_id = p_restaurant_id
      AND mi.available = true;

    IF v_base_price IS NULL THEN
      RAISE EXCEPTION 'menu item % is unavailable or does not belong to restaurant %', v_menu_item_id, p_restaurant_id;
    END IF;

    IF v_menu_item_size_id IS NOT NULL THEN
      SELECT mis.price
      INTO v_base_price
      FROM menu_item_sizes mis
      WHERE mis.id = v_menu_item_size_id
        AND mis.menu_item_id = v_menu_item_id
        AND mis.restaurant_id = p_restaurant_id;

      IF v_base_price IS NULL THEN
        RAISE EXCEPTION 'menu item size % is invalid for menu item %', v_menu_item_size_id, v_menu_item_id;
      END IF;
    END IF;

    -- Charge only the chosen toppings, and refuse one this dish does not offer.
    SELECT COALESCE(SUM(t.price), 0), COUNT(*)
    INTO v_toppings_total, v_topping_count
    FROM toppings t
    WHERE t.restaurant_id = p_restaurant_id
      AND t.menu_item_id = v_menu_item_id
      AND t.id = ANY (v_topping_ids);

    IF v_topping_count <> cardinality(v_topping_ids) THEN
      RAISE EXCEPTION 'a chosen topping is invalid for menu item %', v_menu_item_id;
    END IF;

    v_unit_price := COALESCE(v_base_price, 0) + COALESCE(v_toppings_total, 0);
    v_order_total := v_order_total + (v_unit_price * v_quantity);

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
      v_order_id,
      v_created_at,
      v_menu_item_id,
      v_menu_item_size_id,
      v_quantity,
      v_notes,
      'new',
      COALESCE(v_topping_ids, ARRAY[]::uuid[]),
      v_unit_price,
      v_created_at,
      v_created_at
    );
  END LOOP;

  UPDATE orders
  SET total_amount = v_order_total,
      updated_at = now()
  WHERE id = v_order_id;

  RETURN QUERY
  SELECT v_order_id, v_order_total, v_created_at;
END;
$function$;
