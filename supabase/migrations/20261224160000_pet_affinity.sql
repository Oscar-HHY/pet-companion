-- Pats per pet and local day (counted on the phone), plus the affinity score.
create table public.pet_pats (
  pet_id uuid not null references public.pets(id) on delete cascade,
  user_id text not null default (auth.uid())::text,
  day date not null,
  count integer not null check (count between 1 and 100000),
  primary key (pet_id, day)
);
create index pet_pats_user_id_idx on public.pet_pats (user_id);
alter table public.pet_pats enable row level security;
revoke all on public.pet_pats from anon, authenticated;
grant select, insert, update on public.pet_pats to authenticated;

create policy pet_pats_select_own on public.pet_pats for select to authenticated
  using ((select auth.uid())::text = user_id);
create policy pet_pats_insert_own on public.pet_pats for insert to authenticated
  with check ((select auth.uid())::text = user_id
    and exists (select 1 from public.pets p where p.id = pet_id and p.owner_id = (select auth.uid())::text));
create policy pet_pats_update_own on public.pet_pats for update to authenticated
  using ((select auth.uid())::text = user_id)
  with check ((select auth.uid())::text = user_id
    and exists (select 1 from public.pets p where p.id = pet_id and p.owner_id = (select auth.uid())::text));

-- Daily points: up to 20 from companionship records and up to 10 from pats.
create function public.pet_affinity(tz text default 'Asia/Shanghai')
returns table (pet_id uuid, points integer)
language sql stable security invoker set search_path = ''
as $$
  with daily as (
    select a.pet_id as pet, least(20, sum(5 + least(greatest(coalesce(a.duration_seconds, 0), 0) / 60, 20))) as score
    from public.pet_activities a
    where a.user_id = (select auth.uid())::text and a.pet_id is not null
    group by a.pet_id, (a.created_at at time zone tz)::date
    union all
    select t.pet_id, least(10, t.count)
    from public.pet_pats t where t.user_id = (select auth.uid())::text
  )
  select p.id, coalesce(sum(d.score), 0)::integer
  from public.pets p left join daily d on d.pet = p.id
  where p.owner_id = (select auth.uid())::text
  group by p.id
$$;
revoke all on function public.pet_affinity(text) from public, anon;
grant execute on function public.pet_affinity(text) to authenticated;
