-- Run this once in Supabase > SQL Editor.

-- One row per tutor: plan, trial and monthly AI usage.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  plan text not null default 'trial' check (plan in ('trial','starter','pro','none')),
  status text,
  trial_ends_at timestamptz default (now() + interval '7 days'),
  stripe_customer_id text unique,
  stripe_subscription_id text,
  ai_month text,
  ai_used integer not null default 0,
  created_at timestamptz not null default now()
);

-- Every pupil, session, note, invoice and saved setting, private to its tutor.
create table if not exists public.records (
  user_id uuid not null references auth.users(id) on delete cascade,
  coll text not null,
  id text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, coll, id)
);

alter table public.profiles enable row level security;
alter table public.records enable row level security;

-- Tutors can read their own profile; only the server changes plans and usage.
drop policy if exists "read own profile" on public.profiles;
create policy "read own profile" on public.profiles for select using (auth.uid() = id);

-- Tutors can read and write only their own records.
drop policy if exists "own records" on public.records;
create policy "own records" on public.records for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- New sign-ups start a 7-day trial.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email) values (new.id, new.email) on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- Counts one AI request. Returns the new monthly total, or -1 if the limit is reached.
create or replace function public.use_ai(uid uuid, lim integer) returns integer
language plpgsql security definer set search_path = public as $$
declare m text := to_char(now() at time zone 'Europe/London', 'YYYY-MM'); n integer;
begin
  update public.profiles
     set ai_used = case when ai_month = m then ai_used + 1 else 1 end, ai_month = m
   where id = uid and (ai_month is distinct from m or ai_used < lim)
  returning ai_used into n;
  return coalesce(n, -1);
end $$;
revoke execute on function public.use_ai(uuid, integer) from public, anon, authenticated;

-- Give the app's roles access to the tables (row-level security above still limits each tutor to their own rows).
grant usage on schema public to anon, authenticated, service_role;
grant select on public.profiles to authenticated;
grant all on public.profiles to service_role;
grant select, insert, update, delete on public.records to authenticated;
grant all on public.records to service_role;
grant execute on function public.use_ai(uuid, integer) to service_role;

-- ---------------------------------------------------------------
-- Extra AI requests (top-up packs). Safe to run more than once.
alter table public.profiles add column if not exists ai_extra integer not null default 0;

-- One row per paid top-up, so a payment is never counted twice.
create table if not exists public.credit_purchases (
  session_id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  credits integer not null check (credits > 0),
  created_at timestamptz not null default now()
);
alter table public.credit_purchases enable row level security;
grant all on public.credit_purchases to service_role;

-- Use one request: from this month's allowance first, then from extra requests.
create or replace function public.use_ai(uid uuid, lim integer) returns integer
language plpgsql security definer set search_path = public as $$
declare m text := to_char(now() at time zone 'Europe/London', 'YYYY-MM'); n integer;
begin
  update public.profiles
     set ai_used = case when ai_month = m then ai_used + 1 else 1 end, ai_month = m
   where id = uid and (ai_month is distinct from m or ai_used < lim)
  returning ai_used into n;
  if n is not null then return n; end if;
  update public.profiles set ai_extra = ai_extra - 1
   where id = uid and ai_extra > 0
  returning lim + 1 into n;
  return coalesce(n, -1);
end $$;
revoke execute on function public.use_ai(uuid, integer) from public, anon, authenticated;
grant execute on function public.use_ai(uuid, integer) to service_role;

-- Add a paid top-up once per Stripe checkout session.
create or replace function public.add_ai_credits(uid uuid, sid text, n integer) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  insert into public.credit_purchases (session_id, user_id, credits) values (sid, uid, n) on conflict (session_id) do nothing;
  if not found then return false; end if;
  update public.profiles set ai_extra = ai_extra + n where id = uid;
  return true;
end $$;
revoke execute on function public.add_ai_credits(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.add_ai_credits(uuid, text, integer) to service_role;
