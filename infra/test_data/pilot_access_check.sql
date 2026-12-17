-- Inside pilot_branch_fixture.sql. Setup is privileged, assertions are not.
SELECT id AS a FROM public.restaurants WHERE subdomain='pilot-a' \gset
SELECT id AS b FROM public.restaurants WHERE subdomain='pilot-b' \gset
SELECT id AS c FROM public.restaurants WHERE subdomain='pilot-c' \gset
SELECT user_id AS founder FROM public.organization_members WHERE role='founder_full_control'
  AND organization_id=(SELECT organization_id FROM public.organization_restaurants WHERE restaurant_id=:'a') \gset
SELECT user_id AS manager FROM public.organization_members WHERE role='branch_general_manager' \gset
SELECT user_id AS revoked FROM public.organization_members WHERE NOT is_active \gset
SELECT user_id AS staff FROM public.employees \gset
SELECT session_id AS party FROM public.orders JOIN public.tables t ON t.id=table_id WHERE t.name='T1' \gset
INSERT INTO public.users(id,email,restaurant_id,role) VALUES
  (:'manager','manager@example.invalid',:'b','manager'),
  (:'revoked','revoked@example.invalid',:'a','owner');
-- An obsolete scope must not survive the branch moving to another organization.
INSERT INTO public.organization_member_shop_scopes(organization_id,member_id,restaurant_id)
SELECT organization_id,id,:'c' FROM public.organization_members WHERE user_id=:'manager';
INSERT INTO storage.objects(bucket_id,name)
SELECT 'restaurant-uploads','restaurants/'||id||'/pilot.jpg' FROM public.restaurants;

CREATE FUNCTION pg_temp.expect(ok boolean, scenario text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'Access failed: %', scenario; END IF;
END $$;
-- Use synthetic session rows in this rollback-only fixture.
INSERT INTO auth.sessions(id,user_id)
SELECT id,id FROM auth.users WHERE id IN (:'founder',:'manager',:'staff',:'revoked');
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{}';
SET LOCAL request.jwt.claim.sub = :'revoked';
SELECT set_config('request.jwt.claims',json_build_object('sub',:'revoked','session_id',:'revoked','restaurant_id',:'a')::text,true) IS NOT NULL;
SELECT pg_temp.expect(public.get_user_restaurant_id() IS NULL AND NOT EXISTS(SELECT FROM public.orders)
  AND NOT EXISTS(SELECT FROM public.get_accessible_branches_for_current_user()),'revoked with stale token and profile');

SET LOCAL request.jwt.claims = '{}';
SET LOCAL request.jwt.claim.sub = :'founder';
SELECT set_config('request.jwt.claims',json_build_object('sub',:'founder','session_id',:'founder')::text,true) IS NOT NULL;
SELECT pg_temp.expect((SELECT count(*)=2 FROM public.get_accessible_branches_for_current_user()),'founder A+B');
SELECT set_config('request.headers',json_build_object('x-soder-active-restaurant-id',:'b')::text,true) IS NOT NULL;
SELECT pg_temp.expect(public.get_user_restaurant_id()=:'b' AND NOT EXISTS(SELECT FROM public.orders),'switch A to B');
SELECT set_config('request.headers',json_build_object('x-soder-active-restaurant-id',:'c')::text,true) IS NOT NULL;
SELECT pg_temp.expect(public.get_user_restaurant_id() IS NULL,'founder denied C');

SET LOCAL request.jwt.claim.sub = :'manager';
SELECT set_config('request.jwt.claims',json_build_object('sub',:'manager','session_id',:'manager')::text,true) IS NOT NULL;
SELECT set_config('request.headers',json_build_object('x-soder-active-restaurant-id',:'b')::text,true) IS NOT NULL;
SELECT pg_temp.expect(public.get_user_restaurant_id() IS NULL AND
  NOT public.user_has_restaurant_role(:'b',ARRAY['manager']) AND
  (SELECT array_agg(id)=ARRAY[:'a'::uuid] FROM public.get_accessible_branches_for_current_user()),'manager denied stale B');
SELECT set_config('request.headers',json_build_object('x-soder-active-restaurant-id',:'a')::text,true) IS NOT NULL;
SELECT pg_temp.expect((SELECT count(*)=2 FROM public.orders) AND
  (SELECT count(*)=1 FROM storage.objects WHERE bucket_id='restaurant-uploads')
  AND (SELECT count(*)=1 FROM public.organization_restaurants) AND
  NOT EXISTS(SELECT FROM public.organization_member_shop_scopes WHERE restaurant_id=:'c'),'manager A only');
WITH changed AS (UPDATE public.orders SET guest_count=2 RETURNING id)
SELECT pg_temp.expect(count(*)=2,'manager service write') FROM changed;
RESET ROLE;
UPDATE public.organization_members SET is_active=false WHERE user_id=:'manager';
SET LOCAL ROLE authenticated;
WITH changed AS (UPDATE public.orders SET guest_count=3 RETURNING id)
SELECT pg_temp.expect(count(*)=0 AND NOT EXISTS(SELECT FROM storage.objects),'same session revoked') FROM changed;

SET LOCAL request.jwt.claim.sub = :'staff';
SELECT set_config('request.jwt.claims',json_build_object('sub',:'staff','session_id',:'staff')::text,true) IS NOT NULL;
SELECT pg_temp.expect((SELECT count(*)=2 FROM public.orders) AND NOT EXISTS(SELECT FROM public.owner_organizations),'employee A only');
SELECT pg_temp.expect(NOT has_column_privilege('public.users','two_factor_secret','SELECT'),'MFA secret hidden');
WITH changed AS (UPDATE public.users SET name='Pilot staff' WHERE id=auth.uid() RETURNING id)
SELECT pg_temp.expect(count(*)=1,'staff can edit own name') FROM changed;
DO $$
BEGIN
  UPDATE public.users SET role='owner' WHERE id=auth.uid();
  RAISE EXCEPTION 'Profile role update accepted';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;
RESET ROLE;
UPDATE public.employees SET is_active=false WHERE user_id=:'staff';
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect(NOT EXISTS(SELECT FROM public.orders),'disabled employee');
RESET ROLE;
SET LOCAL request.jwt.claim.sub = '';
SET LOCAL request.jwt.claims = '{}';
SET LOCAL request.headers = '{}';
SET LOCAL app.current_restaurant_id = :'a';
SET LOCAL app.current_session_id = :'party';
SET LOCAL ROLE anon;
SELECT pg_temp.expect((SELECT count(*)=1 AND bool_and(session_id=:'party') FROM public.orders),'own party only');
WITH changed AS (UPDATE public.orders SET guest_count=4 WHERE session_id<>:'party' RETURNING id)
SELECT pg_temp.expect(count(*)=0,'other party unchanged') FROM changed;
RESET ROLE;
SELECT pg_temp.expect((SELECT bool_and(guest_count=2) FROM public.orders),'denied writes had no side effects');
