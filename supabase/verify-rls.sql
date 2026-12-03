-- TWOCHAPTER — RLS verification helper.
-- Run in Supabase SQL Editor to inspect policies and grants.
-- It does not modify anything.

select schemaname, tablename, policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename in ('profiles', 'inquiries', 'schedule')
order by tablename, policyname;

select grantee, table_name, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name in ('profiles', 'inquiries', 'schedule')
  and grantee in ('anon', 'authenticated')
order by grantee, table_name, privilege_type;

select
  (select count(*) from public.profiles) as profiles,
  (select count(*) from public.profiles where role = 'admin') as admins,
  (select count(*) from public.inquiries) as inquiries,
  (select count(*) from public.schedule) as schedule_rows;

-- Manual isolation test:
-- 1. Sign in as customer A, copy the access token from the browser session.
-- 2. Call the REST API with Authorization: Bearer <token>:
--    /rest/v1/inquiries?select=*&user_id=eq.<customer B id>
--    It must return [] (RLS hides the row), never customer B's data.
-- 3. Visit /admin.html as customer A. Middleware redirects to the dashboard.
-- 4. Select the schedule table with customer A's token. It is admin-only and
--    must be denied; get_availability() returns only day + status.
