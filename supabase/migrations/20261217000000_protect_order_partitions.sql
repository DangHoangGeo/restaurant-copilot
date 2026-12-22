-- Apply before the next maintenance run. Abort on contention and retry off peak.
BEGIN;
SET LOCAL lock_timeout = '3s';
CREATE OR REPLACE FUNCTION public.create_monthly_order_partitions(p_start_date date DEFAULT CURRENT_DATE, p_months_ahead integer DEFAULT 3)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET timezone TO 'UTC'
AS $function$
DECLARE
  normalized_month date;
  month_start date;
  month_end date;
  month_offset integer;
  parent_name text;
  child_name text;
  parent_oid oid;
  child_oid oid;
  parent_partitioned boolean;
  child_attached boolean;
  created_partitions jsonb := '[]'::jsonb;
  health jsonb;
BEGIN
  IF NOT public.is_service_role() THEN
    RAISE EXCEPTION 'create_monthly_order_partitions requires service_role'
      USING ERRCODE = '42501';
  END IF;

  IF p_months_ahead < 0 OR p_months_ahead > 24 THEN
    RAISE EXCEPTION 'p_months_ahead must be between 0 and 24'
      USING ERRCODE = '22023';
  END IF;

  normalized_month := date_trunc('month', COALESCE(p_start_date, CURRENT_DATE))::date;

  FOREACH parent_name IN ARRAY ARRAY['orders'::text, 'order_items'::text]
  LOOP
    parent_oid := to_regclass(format('public.%I', parent_name));

    SELECT EXISTS (
      SELECT 1
      FROM pg_catalog.pg_partitioned_table pt
      WHERE pt.partrelid = parent_oid
    )
    INTO parent_partitioned;

    IF parent_oid IS NULL OR NOT parent_partitioned THEN
      RAISE EXCEPTION 'Partition maintenance cannot run because public.% is not a partitioned table. Roll out Phase 2.1 partitioning before enabling this job.', parent_name
        USING ERRCODE = '55000';
    END IF;

    FOR month_offset IN 0..p_months_ahead LOOP
      month_start := (normalized_month + make_interval(months => month_offset))::date;
      month_end := (month_start + INTERVAL '1 month')::date;
      child_name := parent_name || '_' || to_char(month_start, 'YYYY_MM');
      child_oid := to_regclass(format('public.%I', child_name));

      IF child_oid IS NOT NULL THEN
        SELECT EXISTS (
          SELECT 1
          FROM pg_catalog.pg_inherits i
          WHERE i.inhparent = parent_oid
            AND i.inhrelid = child_oid
        )
        INTO child_attached;

        IF NOT child_attached THEN
          RAISE EXCEPTION 'Partition maintenance found public.% but it is not attached to public.%', child_name, parent_name
            USING ERRCODE = '55000';
        END IF;
      ELSE
        EXECUTE format(
          'CREATE TABLE %I.%I PARTITION OF %I.%I FOR VALUES FROM (%L) TO (%L)',
          'public',
          child_name,
          'public',
          parent_name,
          month_start::text,
          month_end::text
        );

        -- Direct child access bypasses the parent's RLS policies.
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', child_name);
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', child_name);

        created_partitions := created_partitions || jsonb_build_object(
          'table', parent_name,
          'partition', child_name,
          'month_start', month_start,
          'month_end', month_end
        );
      END IF;
    END LOOP;
  END LOOP;

  health := public.get_order_partition_health(normalized_month, p_months_ahead);

  IF NOT COALESCE((health ->> 'healthy')::boolean, false) THEN
    RAISE EXCEPTION 'Partition maintenance completed but health check is not healthy: %', health::text
      USING ERRCODE = '55000';
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'created_partitions', created_partitions,
    'health', health
  );
END;
$function$;

-- Supabase can grant default access to newly created public relations.
-- Client access must pass through the partitioned parent's policies.
DO $partitions$
DECLARE
  child regclass;
BEGIN
  FOR child IN
    SELECT inhrelid::regclass FROM pg_inherits
    WHERE inhparent IN ('public.orders'::regclass, 'public.order_items'::regclass)
  LOOP
    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', child);
    EXECUTE format('REVOKE ALL ON TABLE %s FROM PUBLIC, anon, authenticated', child);
  END LOOP;
END
$partitions$;
COMMIT;
