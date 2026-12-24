-- Several pets per user, without breaking app versions that assume one.
--
-- pets.owner_id is the owner of every pet. pets.user_id stays UNIQUE and is set
-- only on the owner's main pet (NULL on the others), so 1.1.0 / 1.2.0 clients,
-- which read by user_id and upsert ON CONFLICT (user_id), keep seeing one pet.
-- New clients insert with owner_id only; the first pet becomes the main one.
--
-- Records get pet_id. Old clients do not send it: a trigger files their rows
-- under the main pet. It stays NULL only while the user has no pet at all.

alter table public.pets add column owner_id text;
alter table public.pets add column created_at timestamptz not null default now();
update public.pets set owner_id = user_id;
alter table public.pets alter column owner_id set not null;
alter table public.pets alter column user_id drop not null;
alter table public.pets add constraint pets_main_is_owner check (user_id = owner_id);
create index pets_owner_idx on public.pets (owner_id, created_at);

create function public.set_pet_owner() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.owner_id := coalesce(new.owner_id, new.user_id);
  if new.user_id is null and new.owner_id is not null then
    -- Two first pets saved at once must not both become the main one.
    perform pg_advisory_xact_lock(hashtextextended(new.owner_id, 0));
    if not exists (select 1 from public.pets where user_id = new.owner_id) then
      new.user_id := new.owner_id;
    end if;
  end if;
  return new;
end $$;
create trigger pets_set_owner before insert on public.pets
  for each row execute function public.set_pet_owner();

drop policy "pets delete own rows" on public.pets;
drop policy "Enable insert for authenticated users only" on public.pets;
drop policy "Enable update  for authenticated users only" on public.pets;
create policy "pets_insert_own" on public.pets
  for insert to authenticated with check ((select auth.uid())::text = owner_id);
create policy "pets_update_own" on public.pets
  for update to authenticated
  using ((select auth.uid())::text = owner_id) with check ((select auth.uid())::text = owner_id);
create policy "pets_delete_own" on public.pets
  for delete to authenticated using ((select auth.uid())::text = owner_id);

create function public.set_record_pet() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.pet_id is null then
    select id into new.pet_id from public.pets where user_id = new.user_id;
  elsif not exists (select 1 from public.pets where id = new.pet_id and owner_id = new.user_id) then
    raise exception 'pet_not_owned' using errcode = '42501';
  end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['pet_activities', 'health_questionnaires', 'medical_records',
                           'vaccinations', 'dewormings', 'weight_records'] loop
    execute format('alter table public.%I add column pet_id uuid references public.pets(id) on delete cascade', t);
    execute format('update public.%I r set pet_id = p.id from public.pets p where p.user_id = r.user_id', t);
    execute format('create index %I on public.%I (pet_id)', t || '_pet_idx', t);
    execute format('create trigger %I before insert or update of pet_id, user_id on public.%I
                    for each row execute function public.set_record_pet()', t || '_set_pet', t);
  end loop;
end $$;

-- Records saved before the user created a pet belong to the first pet.
-- SECURITY DEFINER because not every record table has an UPDATE policy.
create function public.adopt_unassigned_records() returns trigger
language plpgsql security definer set search_path = '' as $$
declare t text;
begin
  foreach t in array array['pet_activities', 'health_questionnaires', 'medical_records',
                           'vaccinations', 'dewormings', 'weight_records'] loop
    execute format('update public.%I set pet_id = $1 where user_id = $2 and pet_id is null', t)
      using new.id, new.user_id;
  end loop;
  return null;
end $$;
create trigger pets_adopt_records after insert on public.pets
  for each row when (new.user_id is not null) execute function public.adopt_unassigned_records();

-- Deletes one of the caller's pets with its records (cascade); if it was the
-- main pet, the oldest remaining one takes over. RLS applies (invoker rights).
create function public.delete_pet(p_pet_id uuid) returns void
language plpgsql set search_path = '' as $$
declare v_uid text := (select auth.uid())::text;
begin
  perform pg_advisory_xact_lock(hashtextextended(v_uid, 0));
  delete from public.pets where id = p_pet_id and owner_id = v_uid;
  if not found then raise exception 'pet_not_found'; end if;
  if not exists (select 1 from public.pets where user_id = v_uid) then
    update public.pets set user_id = v_uid
     where id = (select id from public.pets where owner_id = v_uid order by created_at, id limit 1);
  end if;
end $$;

revoke all on function public.set_pet_owner(), public.set_record_pet(),
  public.adopt_unassigned_records(), public.delete_pet(uuid) from public, anon;
grant execute on function public.delete_pet(uuid) to authenticated;
