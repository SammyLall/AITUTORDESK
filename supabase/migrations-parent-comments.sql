-- Two-way comments between parents and tutors on the parent portal. Safe to run more than once.
create table if not exists public.parent_comments (
  id bigint generated always as identity primary key,
  link_id uuid not null references public.parent_links(id) on delete cascade,
  tutor_id uuid not null references auth.users(id) on delete cascade,
  pupil_id text not null,
  parent_email text not null,
  author text not null check (author in ('parent','tutor')),
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists parent_comments_tutor on public.parent_comments (tutor_id, pupil_id, created_at);
create index if not exists parent_comments_link on public.parent_comments (link_id, created_at);
alter table public.parent_comments enable row level security;
grant all on public.parent_comments to service_role;
