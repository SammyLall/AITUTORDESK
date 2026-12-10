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
