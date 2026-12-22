-- Include via pilot_assertions inside the rollback-only pilot fixture.
-- This validates writes through both partitioned parents, not guest authorization.
SET LOCAL request.jwt.claim.role = 'service_role';
DO $check$
DECLARE
  ticket public.orders%ROWTYPE;
  payload jsonb;
  amount numeric;
BEGIN
  IF (public.get_order_partition_health(CURRENT_DATE, 3)->>'healthy') IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'Missing order coverage through month +3';
  END IF;

  SELECT o.* INTO STRICT ticket FROM public.orders o
  JOIN public.tables t ON t.id = o.table_id WHERE t.name = 'T1';

  SELECT jsonb_build_array(jsonb_build_object(
    'menu_item_id', m.id, 'quantity', 1, 'topping_ids', jsonb_build_array(t.id)
  )) INTO STRICT payload FROM public.menu_items m
  JOIN public.toppings t ON t.menu_item_id = m.id
  WHERE m.restaurant_id = ticket.restaurant_id;

  SELECT total_amount INTO STRICT amount
  FROM public.append_items_to_order_session(ticket.restaurant_id, ticket.session_id, payload);

  IF amount IS DISTINCT FROM 1000 OR
     (SELECT count(*) FROM public.order_items WHERE order_id = ticket.id) <> 1 OR
     (SELECT count(*) FROM public.orders WHERE total_amount = 0) <> 1 THEN
    RAISE EXCEPTION 'Expected one JPY 1000 append and one untouched session';
  END IF;
END
$check$;
