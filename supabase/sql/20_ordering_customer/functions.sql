-- 20_ordering_customer/functions.sql
-- Canonical baseline generated from the verified local Supabase state.

\echo '20_ordering_customer/functions.sql'

CREATE OR REPLACE FUNCTION public.get_active_orders_with_details(p_restaurant_id uuid)
 RETURNS SETOF orders
 LANGUAGE plpgsql
AS $function$
BEGIN
    -- Return all orders that are not completed, canceled, or draft
    -- The client will handle the relationship data fetching for order items
    RETURN QUERY
    SELECT *
    FROM orders
    WHERE orders.restaurant_id = p_restaurant_id
      AND orders.status NOT IN ('completed', 'canceled', 'draft')
    ORDER BY orders.created_at DESC;
END;
$function$;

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

CREATE OR REPLACE FUNCTION public.submit_customer_order_round(p_restaurant_id uuid, p_session_id uuid, p_submission_id uuid, p_items jsonb, p_source text)
 RETURNS TABLE(order_id uuid, total_amount numeric, updated_at timestamp with time zone, submission_id uuid, replayed boolean, line_count integer, item_quantity integer)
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
  v_payload_hash text;
  v_previous RECORD;
  v_line_count integer := 0;
  v_item_quantity integer := 0;
BEGIN
  IF NOT public.can_access_restaurant_context(p_restaurant_id) THEN
    RAISE EXCEPTION 'Not authorized for restaurant %', p_restaurant_id;
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'order_items must be a non-empty JSON array';
  END IF;

  IF p_submission_id IS NULL THEN
    RAISE EXCEPTION 'submission_id is required';
  END IF;

  IF p_source IS NULL OR p_source NOT IN ('guest', 'guest_legacy') THEN
    RAISE EXCEPTION 'unknown submission source';
  END IF;

  -- One deliberate send hashes the same whatever the line or topping order.
  SELECT md5(jsonb_agg(lines.line ORDER BY lines.line::text)::text)
  INTO v_payload_hash
  FROM (
    SELECT jsonb_build_object(
      'menu_item_id', (e.value ->> 'menu_item_id')::uuid,
      'menu_item_size_id', NULLIF(e.value ->> 'menu_item_size_id', '')::uuid,
      'quantity', (e.value ->> 'quantity')::integer,
      'notes', NULLIF(e.value ->> 'notes', ''),
      'topping_ids', (
        SELECT COALESCE(jsonb_agg(t.value::uuid ORDER BY t.value::uuid), '[]'::jsonb)
        FROM jsonb_array_elements_text(COALESCE(e.value -> 'topping_ids', '[]'::jsonb)) AS t(value)
      )
    ) AS line
    FROM jsonb_array_elements(p_items) AS e(value)
  ) AS lines;

  SELECT o.id, o.created_at, o.total_amount, o.status
  INTO v_order
  FROM orders AS o
  WHERE o.restaurant_id = p_restaurant_id
    AND o.session_id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'order_session_not_found' USING ERRCODE = 'CO404';
  END IF;

  -- The order lock serialises sends for this table. A retry of a send that
  -- already committed waits here, then returns the recorded result and
  -- writes nothing, even after the bill is closed.
  SELECT s.id, s.restaurant_id, s.session_id, s.order_id, s.payload_hash,
         s.line_count, s.item_quantity, s.total_after, s.created_at
  INTO v_previous
  FROM order_submissions AS s
  WHERE s.id = p_submission_id;

  IF FOUND THEN
    IF v_previous.restaurant_id <> p_restaurant_id
       OR v_previous.session_id <> p_session_id
       OR v_previous.payload_hash <> v_payload_hash THEN
      RAISE EXCEPTION 'submission_changed'
        USING ERRCODE = 'CO422',
              HINT = 'This send was already received with different contents';
    END IF;

    order_id := v_previous.order_id;
    total_amount := v_previous.total_after;
    updated_at := v_previous.created_at;
    submission_id := v_previous.id;
    replayed := true;
    line_count := v_previous.line_count;
    item_quantity := v_previous.item_quantity;
    RETURN NEXT;
    RETURN;
  END IF;

  IF v_order.status NOT IN ('new', 'serving') THEN
    RAISE EXCEPTION 'order_session_closed' USING ERRCODE = 'CO410';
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
      updated_at,
      submission_id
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
      v_updated_at,
      p_submission_id
    );
    v_line_count := v_line_count + 1;
    v_item_quantity := v_item_quantity + (v_line ->> 'quantity')::integer;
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

  INSERT INTO order_submissions (
    id, restaurant_id, session_id, order_id, order_created_at, payload_hash,
    line_count, item_quantity, total_after, source, created_at
  ) VALUES (
    p_submission_id, p_restaurant_id, p_session_id, v_order.id, v_order.created_at, v_payload_hash,
    v_line_count, v_item_quantity, v_new_total, p_source, v_updated_at
  );

  order_id := v_order.id;
  total_amount := v_new_total;
  updated_at := v_updated_at;
  submission_id := p_submission_id;
  replayed := false;
  line_count := v_line_count;
  item_quantity := v_item_quantity;
  RETURN NEXT;
END;
$function$;

-- Kept for web builds released before submission identity: every call is a
-- new send. Remove once no such build is serving guests.
CREATE OR REPLACE FUNCTION public.append_items_to_order_session(p_restaurant_id uuid, p_session_id uuid, p_items jsonb)
 RETURNS TABLE(order_id uuid, total_amount numeric, updated_at timestamp with time zone)
 LANGUAGE sql
 SET search_path TO 'public'
AS $function$
  SELECT r.order_id, r.total_amount, r.updated_at
  FROM public.submit_customer_order_round(p_restaurant_id, p_session_id, gen_random_uuid(), p_items, 'guest_legacy') AS r;
$function$;

-- A bill may close only when it covers every item still on the order. A
-- checkout prepared before a late send is refused, so the staff reloads it.
CREATE OR REPLACE FUNCTION public.guard_order_close_matches_items()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_items_total numeric;
  v_billed_subtotal numeric;
BEGIN
  SELECT COALESCE(SUM(oi.price_at_order * oi.quantity), 0)
  INTO v_items_total
  FROM order_items AS oi
  WHERE oi.order_id = NEW.id
    AND oi.status <> 'canceled';

  v_billed_subtotal := COALESCE(NEW.total_amount, 0) - COALESCE(NEW.tax_amount, 0) + COALESCE(NEW.discount_amount, 0);

  IF abs(v_billed_subtotal - v_items_total) > 0.01 THEN
    RAISE EXCEPTION 'order_bill_stale'
      USING ERRCODE = 'CO412',
            DETAIL = json_build_object('billed_subtotal', round(v_billed_subtotal, 2), 'items_total', round(v_items_total, 2))::text,
            HINT = 'Items changed after the bill was prepared. Reload the order and check out again.';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_item_counts_for_categories(p_category_ids uuid[])
 RETURNS TABLE(category_id uuid, item_count bigint)
 LANGUAGE sql
AS $function$
    SELECT
        mi.category_id,
        COUNT(mi.id) as item_count
    FROM
        menu_items mi
    WHERE
        mi.category_id = ANY(p_category_ids)
    GROUP BY
        mi.category_id;
$function$;

CREATE OR REPLACE FUNCTION public.get_restaurant_homepage_data(restaurant_subdomain text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  restaurant_data json;
  owners_data json;
  gallery_data json;
  signature_dishes_data json;
  result json;
BEGIN
  -- Get restaurant basic info
  SELECT to_json(r.*) INTO restaurant_data
  FROM restaurants r
  WHERE r.subdomain = restaurant_subdomain;
  
  IF restaurant_data IS NULL THEN
    RETURN json_build_object('error', 'Restaurant not found');
  END IF;
  
  -- Get owners (users with role='owner')
  SELECT json_agg(
    json_build_object(
      'id', u.id,
      'name', u.name,
      'email', u.email,
      'photo_url', u.photo_url
    )
  ) INTO owners_data
  FROM users u
  WHERE u.restaurant_id = (restaurant_data->>'id')::uuid
    AND u.role = 'owner';
  
  -- Get gallery images
  SELECT json_agg(
    json_build_object(
      'id', g.id,
      'image_url', g.image_url,
      'caption', g.caption,
      'alt_text', g.alt_text,
      'sort_order', g.sort_order,
      'is_hero', g.is_hero
    ) ORDER BY g.sort_order
  ) INTO gallery_data
  FROM restaurant_gallery_images g
  WHERE g.restaurant_id = (restaurant_data->>'id')::uuid;
  
  -- Get signature dishes
  SELECT json_agg(
    json_build_object(
      'id', m.id,
      'name_en', m.name_en,
      'name_ja', m.name_ja,
      'name_vi', m.name_vi,
      'description_en', m.description_en,
      'description_ja', m.description_ja,
      'description_vi', m.description_vi,
      'price', m.price,
      'image_url', m.image_url,
      'category_name_en', c.name_en,
      'category_name_ja', c.name_ja,
      'category_name_vi', c.name_vi
    ) ORDER BY m.position
  ) INTO signature_dishes_data
  FROM menu_items m
  JOIN categories c ON m.category_id = c.id
  WHERE m.restaurant_id = (restaurant_data->>'id')::uuid
    AND m.is_signature = true
    AND m.available = true;
  
  -- Build final result
  result := json_build_object(
    'restaurant', restaurant_data,
    'owners', COALESCE(owners_data, '[]'::json),
    'gallery', COALESCE(gallery_data, '[]'::json),
    'signature_dishes', COALESCE(signature_dishes_data, '[]'::json)
  );
  
  RETURN result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.update_table_status_on_order_change()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
    -- When a new order is created, mark table as occupied
    IF TG_OP = 'INSERT' THEN
        UPDATE tables 
        SET status = 'occupied', 
            updated_at = now()
        WHERE id = NEW.table_id;
        RETURN NEW;
    END IF;
    
    -- When an order is completed or canceled, check if table should be available
    IF TG_OP = 'UPDATE' THEN
        -- If order status changed to completed or canceled
        IF OLD.status != NEW.status AND NEW.status IN ('completed', 'canceled') THEN
            -- Check if there are any other active orders for this table
            IF NOT EXISTS (
                SELECT 1 FROM orders 
                WHERE table_id = NEW.table_id 
                AND status IN ('new', 'serving') 
                AND id != NEW.id
            ) THEN
                -- No other active orders, mark table as available
                UPDATE tables 
                SET status = 'available', 
                    updated_at = now()
                WHERE id = NEW.table_id;
            END IF;
        END IF;
        RETURN NEW;
    END IF;
    
    -- When an order is deleted, check if table should be available
    IF TG_OP = 'DELETE' THEN
        -- Only update if the deleted order was active
        IF OLD.status IN ('new', 'serving') THEN
            -- Check if there are any other active orders for this table
            IF NOT EXISTS (
                SELECT 1 FROM orders 
                WHERE table_id = OLD.table_id 
                AND status IN ('new', 'serving')
            ) THEN
                -- No other active orders, mark table as available
                UPDATE tables 
                SET status = 'available', 
                    updated_at = now()
                WHERE id = OLD.table_id;
            END IF;
        END IF;
        RETURN OLD;
    END IF;
    
    RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.update_order_status_on_item_change()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
    order_record RECORD;
    all_items_ready BOOLEAN;
    all_items_served BOOLEAN;
    has_preparing_items BOOLEAN;
    has_canceled_items BOOLEAN;
    order_id_to_check UUID;
BEGIN
    -- Get the order_id from the trigger
    IF TG_OP = 'DELETE' THEN
        order_id_to_check := OLD.order_id;
    ELSE
        order_id_to_check := NEW.order_id;
    END IF;
    
    -- Get current order status
    SELECT status INTO order_record FROM orders WHERE id = order_id_to_check;
    
    -- Check the status of all items in this order
    SELECT 
        NOT EXISTS(SELECT 1 FROM order_items WHERE order_id = order_id_to_check AND status NOT IN ('ready', 'served', 'canceled')) as all_ready,
        NOT EXISTS(SELECT 1 FROM order_items WHERE order_id = order_id_to_check AND status != 'served') as all_served,
        EXISTS(SELECT 1 FROM order_items WHERE order_id = order_id_to_check AND status = 'preparing') as has_preparing,
        EXISTS(SELECT 1 FROM order_items WHERE order_id = order_id_to_check AND status = 'canceled') as has_canceled
    INTO all_items_ready, all_items_served, has_preparing_items, has_canceled_items;
    
    -- Update order status based on item statuses
    IF has_preparing_items OR all_items_ready THEN
        -- Some items are preparing or ready, mark order as serving
        UPDATE orders 
        SET status = 'serving', 
            updated_at = now()
        WHERE id = order_id_to_check AND status = 'new';
    END IF;
    
    -- Check if all items are canceled (order should be canceled)
    IF NOT EXISTS(SELECT 1 FROM order_items WHERE order_id = order_id_to_check AND status != 'canceled') THEN
        UPDATE orders 
        SET status = 'canceled', 
            updated_at = now()
        WHERE id = order_id_to_check AND status NOT IN ('completed', 'canceled');
    END IF;
    
    -- Return appropriate record
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    ELSE
        RETURN NEW;
    END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.update_order_total_amount()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
    order_id_to_update UUID;
    new_total NUMERIC;
BEGIN
    -- Get the order_id from the trigger
    IF TG_OP = 'DELETE' THEN
        order_id_to_update := OLD.order_id;
    ELSE
        order_id_to_update := NEW.order_id;
    END IF;
    
    -- Calculate new total amount (excluding canceled items)
    SELECT COALESCE(SUM(price_at_order * quantity), 0)
    INTO new_total
    FROM order_items 
    WHERE order_id = order_id_to_update 
    AND status != 'canceled';
    
    -- Update the order total
    UPDATE orders 
    SET total_amount = new_total,
        updated_at = now()
    WHERE id = order_id_to_update;
    
    -- Return appropriate record
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    ELSE
        RETURN NEW;
    END IF;
END;
$function$;
