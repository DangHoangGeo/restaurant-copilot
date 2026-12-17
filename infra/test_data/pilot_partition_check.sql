-- Within pilot_branch_fixture.sql. All data and DDL roll back.
\ir pilot_order_check.sql
SET LOCAL timezone = 'Asia/Tokyo';
DO $test$
DECLARE
  missing date := (date_trunc('month', now() AT TIME ZONE 'UTC') + interval '4 months')::date;
  boundary timestamptz := missing::timestamp AT TIME ZONE 'Asia/Tokyo';
  ticket public.orders%ROWTYPE;
  moment timestamptz;
  item uuid;
  result jsonb;
BEGIN
  IF (public.get_order_partition_health(missing,0)->>'healthy') IS DISTINCT FROM 'false' THEN
    RAISE EXCEPTION 'Expected a clean four-month installation';
  END IF;

  -- Simulate an orphan with the expected name. Maintenance must fail closed.
  BEGIN
    EXECUTE format('CREATE TABLE public.%I (id uuid)', 'order_items_' || to_char(missing,'YYYY_MM'));
    PERFORM public.create_monthly_order_partitions(missing,0);
    RAISE EXCEPTION 'Orphan was accepted';
  EXCEPTION WHEN SQLSTATE '55000' THEN
    NULL;
  END;

  result := public.create_monthly_order_partitions(missing,0);
  IF jsonb_array_length(result->'created_partitions') <> 2 OR
     jsonb_array_length(public.create_monthly_order_partitions(missing,0)->'created_partitions') <> 0 THEN
    RAISE EXCEPTION 'Maintenance did not repair exactly once';
  END IF;

  IF EXISTS (
    SELECT FROM pg_inherits i JOIN pg_class c ON c.oid = i.inhrelid
    WHERE i.inhparent IN ('public.orders'::regclass,'public.order_items'::regclass)
      AND (NOT c.relrowsecurity OR has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE')
        OR has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE'))
  ) THEN RAISE EXCEPTION 'Unsafe direct child access'; END IF;

  SELECT * INTO STRICT ticket FROM public.orders WHERE total_amount = 1000;
  SELECT menu_item_id INTO STRICT item FROM public.order_items WHERE order_id = ticket.id;
  -- Tokyo business midnight and UTC storage rollover nine hours later.
  FOREACH moment IN ARRAY ARRAY[boundary - interval '1 microsecond', boundary,
      boundary + interval '9 hours' - interval '1 microsecond', boundary + interval '9 hours'] LOOP
    INSERT INTO public.orders (restaurant_id,table_id,session_id,created_at,total_amount)
    VALUES (ticket.restaurant_id,ticket.table_id,gen_random_uuid(),moment,900) RETURNING * INTO ticket;
    INSERT INTO public.order_items (restaurant_id,order_id,order_created_at,menu_item_id,quantity,price_at_order,created_at)
    VALUES (ticket.restaurant_id,ticket.id,moment,item,1,900,moment);
    IF NOT EXISTS (SELECT FROM public.orders o JOIN public.order_items i
      ON i.order_id=o.id AND i.order_created_at=o.created_at
      WHERE o.id=ticket.id AND o.tableoid=to_regclass('public.orders_'||to_char(moment AT TIME ZONE 'UTC','YYYY_MM'))
      AND i.tableoid=to_regclass('public.order_items_'||to_char(moment AT TIME ZONE 'UTC','YYYY_MM'))) THEN
      RAISE EXCEPTION 'Incorrect partition routing';
    END IF;
  END LOOP;
END
$test$;
