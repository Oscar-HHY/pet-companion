-- Deworming log + next-due reminder (Health screen).
--
-- Dates are plain `date` (calendar days, no timezone shift). The reminder itself
-- is a local notification on the device; reminder_notification_id is its
-- expo-notifications identifier so it can be cancelled later.
--
-- Owner-only RLS. Like the AI tables there is no FK to user_profiles;
-- delete-account removes these rows explicitly. Grants are explicit because
-- default privileges do not cover service_role (see 20261011000000).

create table if not exists public.dewormings (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  deworm_type text not null check (deworm_type in ('internal', 'external', 'both')),
  deworm_date date not null,
  next_due_date date check (next_due_date > deworm_date),
  reminder_notification_id text,
  created_at timestamptz not null default now()
);

create index if not exists dewormings_user_date_idx
  on public.dewormings (user_id, deworm_date desc);

alter table public.dewormings enable row level security;

create policy "dewormings_select_own" on public.dewormings
  for select to authenticated using ((select auth.uid())::text = user_id);
create policy "dewormings_insert_own" on public.dewormings
  for insert to authenticated with check ((select auth.uid())::text = user_id);
create policy "dewormings_update_own" on public.dewormings
  for update to authenticated
  using ((select auth.uid())::text = user_id) with check ((select auth.uid())::text = user_id);
create policy "dewormings_delete_own" on public.dewormings
  for delete to authenticated using ((select auth.uid())::text = user_id);

revoke all on public.dewormings from anon;
grant select, insert, update, delete on public.dewormings to authenticated, service_role;
