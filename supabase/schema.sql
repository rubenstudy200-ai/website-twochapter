-- ===========================================================================
-- TWOCHAPTER — Supabase schema
-- Run in Supabase Dashboard → SQL Editor (or `supabase db push`).
-- Safe to re-run: tables use IF NOT EXISTS, policies/functions are replaced.
--
-- Roles:
--   user  — default on signup, can read/write own profile, create inquiries,
--           read availability (date + status only).
--   admin — assigned manually (see README). Can read all data and manage
--           inquiries and the schedule.
--
-- Security model: RLS on every table. The service-role key is used only by
-- Vercel functions, never in the browser.
-- ===========================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. profiles
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  email text not null,
  phone text,
  role text not null default 'user' check (role in ('user', 'admin')),
  created_at timestamptz not null default now()
);

create index if not exists profiles_email_lower_idx
  on public.profiles (lower(email));
create index if not exists profiles_role_idx on public.profiles (role);

-- Admin check. SECURITY DEFINER avoids infinite recursion through profiles RLS.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role = 'admin'
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

-- Create a profile automatically for every new auth user.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email, phone)
  values (
    new.id,
    coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(btrim(new.raw_user_meta_data ->> 'name'), ''),
      split_part(new.email, '@', 1)
    ),
    new.email,
    nullif(btrim(new.raw_user_meta_data ->> 'phone'), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill profiles for users that already exist (safe to re-run).
insert into public.profiles (id, full_name, email)
select
  u.id,
  coalesce(nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''), ''),
  u.email
from auth.users u
on conflict (id) do nothing;

-- Users may edit their own name/phone, but never their role or email.
-- auth.uid() is null for SQL editor / service role, so manual admin
-- assignment still works.
create or replace function public.guard_profile_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.id is distinct from old.id then
    raise exception 'profiles.id is immutable';
  end if;

  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role then
      raise exception 'Only administrators can change roles';
    end if;
    if new.email is distinct from old.email then
      raise exception 'Email is managed by authentication';
    end if;
    new.created_at := old.created_at;
  end if;

  return new;
end;
$$;

drop trigger if exists profiles_guard_columns on public.profiles;
create trigger profiles_guard_columns
  before update on public.profiles
  for each row execute function public.guard_profile_columns();

-- ---------------------------------------------------------------------------
-- 2. inquiries
-- ---------------------------------------------------------------------------
create table if not exists public.inquiries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  service_type text not null
    check (service_type in ('personal', 'couple', 'family', 'travel', 'sports', 'corporate_events')),
  preferred_date date not null,
  location text not null,
  group_size smallint not null default 1 check (group_size between 1 and 50),
  phone text,
  country text,
  message text not null check (char_length(message) between 10 and 4000),
  payment_preference text
    check (payment_preference is null or payment_preference in ('bank', 'card', 'paypal', 'other')),
  referral_source text
    check (referral_source is null or referral_source in ('instagram', 'google', 'friend', 'other')),
  status text not null default 'pending'
    check (status in ('pending', 'confirmed', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists inquiries_user_idx
  on public.inquiries (user_id, created_at desc);
create index if not exists inquiries_status_idx
  on public.inquiries (status);
create index if not exists inquiries_date_idx
  on public.inquiries (preferred_date);

-- ---------------------------------------------------------------------------
-- 3. schedule (one row per date; a missing row means "available")
-- ---------------------------------------------------------------------------
create table if not exists public.schedule (
  date date primary key,
  status text not null default 'available'
    check (status in ('available', 'booked', 'unavailable')),
  note text check (note is null or char_length(note) <= 500),
  inquiry_id uuid references public.inquiries (id) on delete set null,
  updated_at timestamptz not null default now()
);

create index if not exists schedule_status_idx on public.schedule (status);

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists inquiries_touch_updated_at on public.inquiries;
create trigger inquiries_touch_updated_at
  before update on public.inquiries
  for each row execute function public.touch_updated_at();

drop trigger if exists schedule_touch_updated_at on public.schedule;
create trigger schedule_touch_updated_at
  before update on public.schedule
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- 4. Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.inquiries enable row level security;
alter table public.schedule enable row level security;

revoke all on public.profiles, public.inquiries, public.schedule from anon;

-- PostgREST needs table privileges for signed-in users. RLS still decides which
-- rows they can reach. Without these grants, authenticated selects fail 42501.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.inquiries to authenticated;
grant select, insert, update, delete on public.schedule to authenticated;

-- profiles: own row; admins see/update everyone (role escalation still guarded)
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or public.is_admin());

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles
  for update to authenticated
  using (id = (select auth.uid()) or public.is_admin())
  with check (id = (select auth.uid()) or public.is_admin());

-- inquiries: own rows; insert only as yourself and only as pending.
-- Status changes are admin-only (also enforced in the RPC below).
drop policy if exists inquiries_select on public.inquiries;
create policy inquiries_select on public.inquiries
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

drop policy if exists inquiries_insert on public.inquiries;
create policy inquiries_insert on public.inquiries
  for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'pending');

drop policy if exists inquiries_update_admin on public.inquiries;
create policy inquiries_update_admin on public.inquiries
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists inquiries_delete_admin on public.inquiries;
create policy inquiries_delete_admin on public.inquiries
  for delete to authenticated
  using (public.is_admin());

-- schedule: admin-only base table. Customer-facing reads go through
-- get_availability(), which exposes only date + status (never notes).
drop policy if exists schedule_admin_all on public.schedule;
create policy schedule_admin_all on public.schedule
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- 5. Availability for any signed-in customer
-- ---------------------------------------------------------------------------
create or replace function public.get_availability()
returns table (day date, status text)
language sql
stable
security definer
set search_path = public
as $$
  select s.date, s.status
  from public.schedule s
  where s.date >= current_date
  order by s.date;
$$;

revoke all on function public.get_availability() from public;
grant execute on function public.get_availability() to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Atomic admin status change + schedule book/free
--    Called from /api/admin/inquiry-status after the admin's JWT is verified.
-- ---------------------------------------------------------------------------
create or replace function public.admin_set_inquiry_status(
  p_inquiry_id uuid,
  p_status text
)
returns public.inquiries
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inquiry public.inquiries;
  v_old_status text;
begin
  if not public.is_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  if p_status not in ('pending', 'confirmed', 'cancelled') then
    raise exception 'invalid status' using errcode = '22023';
  end if;

  select *
    into v_inquiry
    from public.inquiries
   where id = p_inquiry_id
     for update;

  if not found then
    raise exception 'inquiry not found' using errcode = 'P0002';
  end if;

  v_old_status := v_inquiry.status;

  update public.inquiries
     set status = p_status
   where id = p_inquiry_id
  returning * into v_inquiry;

  if p_status = 'confirmed' then
    if exists (
      select 1
        from public.schedule s
       where s.date = v_inquiry.preferred_date
         and s.status = 'booked'
         and s.inquiry_id is distinct from v_inquiry.id
    ) then
      raise exception 'That date is already booked by another inquiry'
        using errcode = '23505';
    end if;

    insert into public.schedule (date, status, inquiry_id)
    values (v_inquiry.preferred_date, 'booked', v_inquiry.id)
    on conflict (date) do update
      set status = 'booked',
          inquiry_id = excluded.inquiry_id;
  elsif v_old_status = 'confirmed' then
    -- Cancelling or re-opening a confirmed inquiry frees its date.
    update public.schedule
       set status = 'available',
           inquiry_id = null
     where date = v_inquiry.preferred_date
       and inquiry_id = v_inquiry.id;
  end if;

  return v_inquiry;
end;
$$;

revoke all on function public.admin_set_inquiry_status(uuid, text) from public;
grant execute on function public.admin_set_inquiry_status(uuid, text) to authenticated;

-- Refresh PostgREST's schema cache after changing grants/policies.
notify pgrst, 'reload schema';
