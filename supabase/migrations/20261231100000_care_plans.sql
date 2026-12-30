create table public.care_plans (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  pet_id uuid not null references public.pets(id) on delete cascade,
  kind text not null check (kind in ('feed','clean','walk','bath','play')),
  interval_months int check (interval_months between 1 and 24),
  minutes int check (minutes is null or (minutes between 1 and 1440 and interval_months is null)),
  anchor_date date not null,
  remind_at text check (remind_at ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  created_at timestamptz default now(),
  unique (pet_id, kind)
);

create trigger care_plans_set_pet before insert or update of pet_id, user_id on public.care_plans
  for each row execute function public.set_record_pet();

alter table public.care_plans enable row level security;

create policy "care_plans_select_own" on public.care_plans
  for select to authenticated using ((select auth.uid())::text = user_id);
create policy "care_plans_insert_own" on public.care_plans
  for insert to authenticated with check ((select auth.uid())::text = user_id);
create policy "care_plans_update_own" on public.care_plans
  for update to authenticated
  using ((select auth.uid())::text = user_id) with check ((select auth.uid())::text = user_id);
create policy "care_plans_delete_own" on public.care_plans
  for delete to authenticated using ((select auth.uid())::text = user_id);

revoke all on public.care_plans from anon;
grant select, insert, update, delete on public.care_plans to authenticated, service_role;
