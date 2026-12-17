-- Only in a disposable local stack. Requires psql and a fresh migrated schema.
-- Optional assertions run on the same connection, then the fixture rolls back.
\set ON_ERROR_STOP on
SELECT :'HOST' = '127.0.0.1' AND :'DBNAME' = 'postgres' AS local_target \gset
\if :local_target
\else
  \echo 'Expected a disposable loopback postgres database'
  DO $$ BEGIN RAISE EXCEPTION 'Unsafe fixture target'; END $$;
\endif
BEGIN;
DO $fixture$
DECLARE
  founder uuid := gen_random_uuid();
  other_owner uuid := gen_random_uuid();
  manager uuid := gen_random_uuid();
  revoked uuid := gen_random_uuid();
  staff uuid := gen_random_uuid();
  org uuid := gen_random_uuid();
  other_org uuid := gen_random_uuid();
  member uuid := gen_random_uuid();
  branch uuid;
  category uuid;
  item uuid;
  seat uuid;
  label text;
BEGIN
  IF EXISTS (SELECT FROM public.restaurants) THEN
    RAISE EXCEPTION 'Pilot fixture requires an empty restaurant database';
  END IF;

  INSERT INTO auth.users (id, email, aud, role)
  SELECT actor, actor::text || '@example.invalid', 'authenticated', 'authenticated'
  FROM unnest(ARRAY[founder, other_owner, manager, revoked, staff]) AS actor;

  INSERT INTO public.owner_organizations (id, name, slug, created_by, approval_status)
  VALUES (org, 'Pilot AB', 'pilot-ab', founder, 'approved'),
         (other_org, 'Pilot C', 'pilot-c-owner', other_owner, 'approved');

  INSERT INTO public.organization_members (id, organization_id, user_id, role, shop_scope, is_active)
  VALUES (gen_random_uuid(), org, founder, 'founder_full_control', 'all_shops', true),
         (gen_random_uuid(), other_org, other_owner, 'founder_full_control', 'all_shops', true),
         (member, org, manager, 'branch_general_manager', 'selected_shops', true),
         (gen_random_uuid(), org, revoked, 'founder_operations', 'all_shops', false);

  FOREACH label IN ARRAY ARRAY['a','b','c'] LOOP
    INSERT INTO public.restaurants (name, subdomain, branch_code, default_language, is_verified, onboarded)
    VALUES ('Pilot ' || label, 'pilot-' || label, 'pilot-' || label, 'vi', true, true)
    RETURNING id INTO branch;

    INSERT INTO public.organization_restaurants (organization_id, restaurant_id)
    VALUES (CASE WHEN label = 'c' THEN other_org ELSE org END, branch);

    INSERT INTO public.categories (restaurant_id, name_ja, name_en, name_vi)
    VALUES (branch, '麺', 'Noodles', 'Mì') RETURNING id INTO category;

    INSERT INTO public.menu_items (restaurant_id, category_id, name_ja, name_en, name_vi, price, available)
    VALUES (branch, category, 'フォー', 'Pho', 'Phở', CASE label WHEN 'a' THEN 900 WHEN 'b' THEN 1100 ELSE 1200 END, true)
    RETURNING id INTO item;
    INSERT INTO public.toppings (restaurant_id, menu_item_id, name_ja, name_en, name_vi, price)
    VALUES (branch, item, '卵', 'Egg', 'Trứng', 100);

    IF label = 'a' THEN
      INSERT INTO public.organization_member_shop_scopes (organization_id, member_id, restaurant_id)
      VALUES (org, member, branch);
      INSERT INTO public.users (id, restaurant_id, email, role)
      VALUES (staff, branch, 'staff@example.invalid', 'server');
      INSERT INTO public.employees (restaurant_id, user_id, role) VALUES (branch, staff, 'server');
      FOR i IN 1..2 LOOP
        INSERT INTO public.tables (restaurant_id, name, capacity)
        VALUES (branch, 'T' || i, 2) RETURNING id INTO seat;
        INSERT INTO public.orders (restaurant_id, table_id, session_id, total_amount)
        VALUES (branch, seat, gen_random_uuid(), 0);
      END LOOP;
    END IF;
  END LOOP;
END
$fixture$;

\if :{?pilot_assertions}
  \i :pilot_assertions
\endif
ROLLBACK;
