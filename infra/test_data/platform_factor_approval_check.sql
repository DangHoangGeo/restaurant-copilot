-- Rollback-only checks for audited platform authenticator approval.
-- Run on a disposable loopback database only:
--   psql -X "$LOCAL_DB" -v ON_ERROR_STOP=1 -f infra/test_data/platform_factor_approval_check.sql
BEGIN;
CREATE FUNCTION pg_temp.expect(ok boolean, scenario text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'Factor approval check failed: %', scenario; END IF;
END $$;
-- Returns the SQLSTATE raised by a statement, or NULL when it succeeded.
CREATE FUNCTION pg_temp.fails(stmt text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE stmt;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE;
END $$;

SELECT gen_random_uuid() AS admin, gen_random_uuid() AS peer, gen_random_uuid() AS outsider,
  gen_random_uuid() AS f1, gen_random_uuid() AS f2, gen_random_uuid() AS fpeer,
  gen_random_uuid() AS funverified, gen_random_uuid() AS foutsider,
  gen_random_uuid() AS s1, gen_random_uuid() AS s2 \gset

INSERT INTO auth.users(id, email) VALUES
  (:'admin', 'factor-admin@example.invalid'),
  (:'peer', 'factor-peer@example.invalid'),
  (:'outsider', 'factor-outsider@example.invalid');
INSERT INTO auth.mfa_factors(id, user_id, friendly_name, factor_type, status, created_at, updated_at) VALUES
  (:'f1', :'admin', 'pilot-1', 'totp', 'verified', now(), now()),
  (:'f2', :'admin', 'pilot-2', 'totp', 'verified', now(), now()),
  (:'funverified', :'admin', 'pilot-pending', 'totp', 'unverified', now(), now()),
  (:'fpeer', :'peer', 'peer-1', 'totp', 'verified', now(), now()),
  (:'foutsider', :'outsider', 'outsider-1', 'totp', 'verified', now(), now());
INSERT INTO public.platform_admins(user_id, email) VALUES
  (:'admin', 'factor-admin@example.invalid'),
  (:'peer', 'factor-peer@example.invalid');

-- Raw writes are refused even from privileged database roles.
SELECT pg_temp.expect(pg_temp.fails(format(
  'UPDATE public.platform_admins SET mfa_factor_id=%L WHERE user_id=%L', :'f1', :'admin')) = '42501',
  'raw owner update refused');
SELECT pg_temp.expect(pg_temp.fails(format(
  'INSERT INTO public.platform_admins(user_id,email,mfa_factor_id) VALUES (%L,%L,%L)',
  :'outsider', 'factor-outsider@example.invalid', :'foutsider')) = '42501', 'raw insert with factor refused');

-- API roles cannot call the procedure.
SELECT pg_temp.expect(NOT has_function_privilege(r, 'public.approve_platform_admin_factor(uuid,uuid,text,text)', 'EXECUTE'),
  r || ' cannot approve') FROM unnest(ARRAY['anon','authenticated','service_role']) r;
SELECT pg_temp.expect(NOT has_table_privilege(r, 'public.platform_admin_factor_events', 'SELECT'),
  r || ' cannot read factor events') FROM unnest(ARRAY['anon','authenticated','service_role']) r;

-- Validation failures leave no approval and no event.
SELECT pg_temp.expect(pg_temp.fails(format('SELECT public.approve_platform_admin_factor(%L,%L,%L,%L)',
  :'admin', :'f1', '', 'ticket-1')) = '22023', 'operator required');
SELECT pg_temp.expect(pg_temp.fails(format('SELECT public.approve_platform_admin_factor(%L,%L,%L,%L)',
  :'admin', :'f1', 'ops-lead', ' ')) = '22023', 'verification reference required');
SELECT pg_temp.expect(pg_temp.fails(format('SELECT public.approve_platform_admin_factor(%L,%L,%L,%L)',
  :'admin', :'funverified', 'ops-lead', 'ticket-1')) = '22023', 'unverified factor refused');
SELECT pg_temp.expect(pg_temp.fails(format('SELECT public.approve_platform_admin_factor(%L,%L,%L,%L)',
  :'admin', :'fpeer', 'ops-lead', 'ticket-1')) = '22023', 'another user''s factor refused');
SELECT pg_temp.expect(pg_temp.fails(format('SELECT public.approve_platform_admin_factor(%L,%L,%L,%L)',
  :'outsider', :'foutsider', 'ops-lead', 'ticket-1')) = 'P0002', 'non-admin refused');
SELECT pg_temp.expect(NOT EXISTS (SELECT FROM public.platform_admin_factor_events)
  AND NOT EXISTS (SELECT FROM public.platform_admins WHERE mfa_factor_id IS NOT NULL), 'failures had no side effects');

-- First approval keeps the session that verified the factor.
INSERT INTO auth.sessions(id, user_id, factor_id, aal) VALUES (:'s1', :'admin', :'f1', 'aal2');
SELECT public.approve_platform_admin_factor(:'admin', :'f1', 'ops-lead', 'ticket-1') AS e1 \gset
SELECT pg_temp.expect((SELECT mfa_factor_id = :'f1' FROM public.platform_admins WHERE user_id = :'admin')
  AND EXISTS (SELECT FROM auth.sessions WHERE id = :'s1'), 'first approval');
SELECT pg_temp.expect((SELECT action = 'approved' AND previous_factor_id IS NULL AND factor_id = :'f1'
  AND sessions_revoked = 0 AND operator = 'ops-lead' AND database_role = session_user
  FROM public.platform_admin_factor_events WHERE id = :'e1'), 'approval audited');
SELECT pg_temp.expect(pg_temp.fails(format('SELECT public.approve_platform_admin_factor(%L,%L,%L,%L)',
  :'admin', :'f1', 'ops-lead', 'ticket-1')) = '22023', 'unchanged approval refused');

-- The approved session is live for the platform gate.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', json_build_object('sub', :'admin', 'session_id', :'s1', 'aal', 'aal2')::text, true) IS NOT NULL;
SELECT pg_temp.expect(public.is_platform_admin(), 'approved session passes gate');
-- An approved administrator cannot rebind their own or a peer's authenticator.
SELECT pg_temp.expect(pg_temp.fails(format(
  'UPDATE public.platform_admins SET mfa_factor_id=%L WHERE user_id=%L', :'f2', :'admin')) = '42501',
  'admin cannot rebind own factor');
SELECT pg_temp.expect(pg_temp.fails(format(
  'UPDATE public.platform_admins SET mfa_factor_id=%L WHERE user_id=%L', :'fpeer', :'peer')) = '42501',
  'admin cannot approve peer factor');
-- The procedure's EXECUTE denial is asserted above with has_function_privilege.
-- Calling a denied function from this privileged session after SET ROLE
-- crashes Supabase Postgres 17.6.1.106 (supautils hint_roles), so do not.
-- Non-factor administration stays available to an approved administrator.
WITH changed AS (UPDATE public.platform_admins SET notes = 'pilot' WHERE user_id = :'peer' RETURNING id)
SELECT pg_temp.expect(count(*) = 1, 'other admin fields still editable') FROM changed;
RESET ROLE;

-- Replacement revokes every session, including the one that used the old factor.
INSERT INTO auth.sessions(id, user_id, factor_id, aal) VALUES (:'s2', :'admin', NULL, 'aal1');
SELECT public.approve_platform_admin_factor(:'admin', :'f2', ' ops-lead ', 'recovery-7') AS e2 \gset
SELECT pg_temp.expect((SELECT action = 'replaced' AND previous_factor_id = :'f1' AND factor_id = :'f2'
  AND sessions_revoked = 2 AND operator = 'ops-lead'
  FROM public.platform_admin_factor_events WHERE id = :'e2')
  AND NOT EXISTS (SELECT FROM auth.sessions WHERE user_id = :'admin'), 'replacement revokes sessions');
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect(NOT public.is_platform_admin(), 'revoked session fails gate');
RESET ROLE;

-- Removal clears approval and is audited.
SELECT public.approve_platform_admin_factor(:'admin', NULL, 'ops-lead', 'offboard-3') AS e3 \gset
SELECT pg_temp.expect((SELECT action = 'removed' AND previous_factor_id = :'f2' AND factor_id IS NULL
  FROM public.platform_admin_factor_events WHERE id = :'e3')
  AND (SELECT mfa_factor_id IS NULL FROM public.platform_admins WHERE user_id = :'admin'), 'removal audited');

-- Inactive administrators cannot be re-approved.
UPDATE public.platform_admins SET is_active = false WHERE user_id = :'admin';
SELECT pg_temp.expect(pg_temp.fails(format('SELECT public.approve_platform_admin_factor(%L,%L,%L,%L)',
  :'admin', :'f1', 'ops-lead', 'ticket-9')) = '22023', 'inactive admin refused');

-- The audit trail cannot be rewritten.
SELECT pg_temp.expect(pg_temp.fails('UPDATE public.platform_admin_factor_events SET operator = ''x''') = '42501'
  AND pg_temp.fails('DELETE FROM public.platform_admin_factor_events') = '42501'
  AND (SELECT count(*) = 3 FROM public.platform_admin_factor_events), 'events append-only');

\echo 'Platform factor approval checks passed'
ROLLBACK;
