-- B5: one result per deliberate guest send.
-- Each guest send carries a submission id. A retry with the same id and
-- contents returns the recorded result and adds nothing; the same id with
-- other contents is refused. A bill may close only when it covers every item.
-- Release before the web build that sends submission ids. The previous build
-- keeps working through append_items_to_order_session.

ALTER TABLE public.order_items ADD COLUMN IF NOT EXISTS submission_id uuid;

COMMENT ON COLUMN public.order_items.submission_id IS 'The guest send that created this line. Lines from one send share it; see order_submissions.';

CREATE INDEX IF NOT EXISTS idx_order_items_submission ON public.order_items USING btree (submission_id) WHERE (submission_id IS NOT NULL);

CREATE TABLE IF NOT EXISTS public.order_submissions (
    id uuid NOT NULL,
    restaurant_id uuid NOT NULL,
    session_id uuid NOT NULL,
    order_id uuid NOT NULL,
    order_created_at timestamp with time zone NOT NULL,
    payload_hash text NOT NULL,
    line_count integer NOT NULL,
    item_quantity integer NOT NULL,
    total_after numeric(12,2) NOT NULL,
    source text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT order_submissions_pkey PRIMARY KEY (id),
    CONSTRAINT order_submissions_line_count_check CHECK ((line_count > 0)),
    CONSTRAINT order_submissions_item_quantity_check CHECK ((item_quantity > 0)),
    CONSTRAINT order_submissions_source_check CHECK ((source = ANY (ARRAY['guest'::text, 'guest_legacy'::text]))),
    CONSTRAINT order_submissions_order_id_fkey FOREIGN KEY (order_id, order_created_at) REFERENCES public.orders(id, created_at) ON DELETE CASCADE,
    CONSTRAINT order_submissions_restaurant_id_fkey FOREIGN KEY (restaurant_id) REFERENCES public.restaurants(id) ON DELETE CASCADE
);

COMMENT ON TABLE public.order_submissions IS 'One row per accepted guest send. A retry with the same id and contents returns this result instead of adding items.';

CREATE INDEX IF NOT EXISTS idx_order_submissions_order ON public.order_submissions USING btree (order_id);

ALTER TABLE public.order_submissions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.order_submissions FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.order_submissions TO service_role;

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

REVOKE ALL ON FUNCTION public.submit_customer_order_round(uuid, uuid, uuid, jsonb, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_customer_order_round(uuid, uuid, uuid, jsonb, text) TO service_role;

REVOKE ALL ON FUNCTION public.append_items_to_order_session(uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.append_items_to_order_session(uuid, uuid, jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.guard_order_close_matches_items() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_orders_close_matches_items ON public.orders;
CREATE TRIGGER trg_orders_close_matches_items BEFORE UPDATE OF status ON public.orders FOR EACH ROW WHEN (((new.status = 'completed'::text) AND (old.status IS DISTINCT FROM 'completed'::text))) EXECUTE FUNCTION public.guard_order_close_matches_items();
