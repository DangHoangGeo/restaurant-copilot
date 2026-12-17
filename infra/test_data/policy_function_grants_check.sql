-- Fails when a row-level policy that a role can reach calls a function that
-- role cannot execute. Besides being an authorization error, Supabase Postgres
-- 17.6.1.106 crashes the whole server (signal 11) when such a policy or call is
-- evaluated from a privileged session after a role switch, the pattern used by
-- SQL test harnesses, dashboard role impersonation and Realtime authorization.
-- Read-only. Run on any database:
--   psql -X "$LOCAL_DB" -v ON_ERROR_STOP=1 -f infra/test_data/policy_function_grants_check.sql
CREATE TEMP VIEW policy_function_grant_gaps AS
WITH policy_roles AS (
  SELECT p.oid, p.polname, p.polrelid, p.polcmd,
    CASE WHEN p.polroles = '{0}' THEN ARRAY['anon', 'authenticated', 'service_role']::name[]
         ELSE ARRAY(SELECT rolname FROM pg_roles WHERE oid = ANY(p.polroles)) END AS roles
  FROM pg_policy p
), reachable AS (
  SELECT pr.*, r AS role
  FROM policy_roles pr CROSS JOIN unnest(pr.roles) r
  WHERE r IN ('anon', 'authenticated', 'service_role')
    AND NOT (SELECT rolbypassrls FROM pg_roles WHERE rolname = r)
    AND CASE pr.polcmd
      WHEN 'r' THEN has_table_privilege(r, pr.polrelid, 'SELECT')
      WHEN 'a' THEN has_table_privilege(r, pr.polrelid, 'INSERT')
      WHEN 'w' THEN has_table_privilege(r, pr.polrelid, 'UPDATE')
      WHEN 'd' THEN has_table_privilege(r, pr.polrelid, 'DELETE')
      ELSE has_table_privilege(r, pr.polrelid, 'SELECT,INSERT,UPDATE,DELETE')
    END
)
SELECT DISTINCT rc.polrelid::regclass AS table_name, rc.polname AS policy, rc.role,
  d.refobjid::regprocedure AS function_name
FROM reachable rc
JOIN pg_depend d ON d.classid = 'pg_policy'::regclass AND d.objid = rc.oid
  AND d.refclassid = 'pg_proc'::regclass
WHERE NOT has_function_privilege(rc.role, d.refobjid, 'EXECUTE');

SELECT * FROM policy_function_grant_gaps ORDER BY 1, 2, 3;
DO $$
DECLARE gaps integer;
BEGIN
  SELECT count(*) INTO gaps FROM policy_function_grant_gaps;
  IF gaps > 0 THEN
    RAISE EXCEPTION '% reachable policy function grant gap(s) listed above', gaps;
  END IF;
END $$;
\echo 'Policy function grant check passed'
