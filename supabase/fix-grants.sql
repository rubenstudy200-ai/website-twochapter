-- TWOCHAPTER — fix table privileges for signed-in users.
-- Run once in Supabase → SQL Editor → New query → Run. Safe to re-run.
-- RLS still controls which rows each user can see; these grants only let the
-- authenticated role reach the tables at all.

grant usage on schema public to anon, authenticated;

-- Profiles: own row (RLS enforces the row).
grant select, insert, update, delete on public.profiles to authenticated;

-- Inquiries: own rows + admin access (RLS enforces the rows).
grant select, insert, update, delete on public.inquiries to authenticated;

-- Schedule: admins only (RLS enforces), availability RPC is separate.
grant select, insert, update, delete on public.schedule to authenticated;

-- Functions used by the app.
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.get_availability() to authenticated;
grant execute on function public.admin_set_inquiry_status(uuid, text) to authenticated;

-- Make PostgREST pick up the new privileges immediately.
notify pgrst, 'reload schema';

-- Show the effective table privileges.
select grantee, table_name, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name in ('profiles', 'inquiries', 'schedule')
  and grantee = 'authenticated'
order by table_name, privilege_type;
