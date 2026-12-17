-- Fresh installations only. Live installations use the partition rollout
-- and recurring maintenance. Keep the trusted role claim transaction-local.
BEGIN;
SET LOCAL request.jwt.claim.role = 'service_role';
SELECT public.create_monthly_order_partitions(CURRENT_DATE, 3);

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
