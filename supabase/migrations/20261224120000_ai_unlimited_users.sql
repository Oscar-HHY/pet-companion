-- The owner adds rows by hand to exempt users from the pixel pet daily limit.
create table if not exists public.ai_unlimited_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.ai_unlimited_users enable row level security;
revoke all on public.ai_unlimited_users from anon, authenticated;
grant select on public.ai_unlimited_users to service_role;
