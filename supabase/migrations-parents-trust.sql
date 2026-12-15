-- Parent portal and AI mistake reports. Safe to run more than once.

-- Who an account belongs to: a tutor (the default) or a parent who only views the portal.
alter table public.profiles add column if not exists role text not null default 'tutor';
do $$ begin
  alter table public.profiles add constraint profiles_role_check check (role in ('tutor','parent'));
exception when duplicate_object then null; end $$;

-- New accounts made from the parent sign-in page are marked as parents.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, role, plan)
  values (new.id, new.email,
          case when new.raw_user_meta_data->>'role' = 'parent' then 'parent' else 'tutor' end,
          case when new.raw_user_meta_data->>'role' = 'parent' then 'none' else 'trial' end)
  on conflict (id) do nothing;
  return new;
end $$;

-- One row per parent email per pupil. The tutor's app publishes a read-only copy (snapshot) of what the parent may see.
create table if not exists public.parent_links (
  id uuid primary key default gen_random_uuid(),
  tutor_id uuid not null references auth.users(id) on delete cascade,
  pupil_id text not null,
  parent_email text not null check (parent_email = lower(parent_email)),
  snapshot jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_seen_at timestamptz,
  unique (tutor_id, pupil_id, parent_email)
);
create index if not exists parent_links_email on public.parent_links (parent_email);
alter table public.parent_links enable row level security;
grant all on public.parent_links to service_role;

-- Mistakes tutors report in AI results, for the owner to review.
create table if not exists public.ai_reports (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  email text,
  tool text,
  note text not null,
  excerpt text,
  created_at timestamptz not null default now()
);
alter table public.ai_reports enable row level security;
grant all on public.ai_reports to service_role;
