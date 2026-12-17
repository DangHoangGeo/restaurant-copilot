-- Compare only inside the disposable drill. Never publish receipt or identity data.
SET timezone = 'UTC';
SELECT format('SELECT %L, count(*) FROM public.%I', tablename, tablename)
FROM pg_tables WHERE schemaname='public' ORDER BY tablename
\gexec
SELECT count(*) FROM auth.users;
SELECT restaurant_id, count(*), sum(total_amount) FROM public.orders
WHERE status='completed' GROUP BY restaurant_id ORDER BY restaurant_id;
SELECT DISTINCT ON (restaurant_id) restaurant_id,id,created_at,total_amount,payment_method
FROM public.orders WHERE status='completed' ORDER BY restaurant_id,created_at DESC,id;
SELECT order_id,menu_item_id,quantity,price_at_order,topping_ids FROM public.order_items ORDER BY id;
SELECT * FROM public.organization_members ORDER BY id;
SELECT * FROM public.organization_member_shop_scopes ORDER BY member_id,restaurant_id;
SELECT relname,relrowsecurity,relforcerowsecurity,pg_get_userbyid(relowner)
FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind IN ('r','p') ORDER BY relname;
SELECT tablename,policyname,roles,cmd,qual,with_check FROM pg_policies
WHERE schemaname='public' ORDER BY tablename,policyname;
SELECT table_name,grantee,privilege_type FROM information_schema.table_privileges
WHERE table_schema='public' ORDER BY 1,2,3;
SELECT routine_name,grantee,privilege_type FROM information_schema.routine_privileges
WHERE routine_schema='public' ORDER BY 1,2,3;
