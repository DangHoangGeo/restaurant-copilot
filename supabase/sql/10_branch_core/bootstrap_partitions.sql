-- Fresh installations only. Live installations use the partition rollout
-- and recurring maintenance. Keep the trusted role claim transaction-local.
BEGIN;
SET LOCAL request.jwt.claim.role = 'service_role';
SELECT public.create_monthly_order_partitions(CURRENT_DATE, 3);
COMMIT;
