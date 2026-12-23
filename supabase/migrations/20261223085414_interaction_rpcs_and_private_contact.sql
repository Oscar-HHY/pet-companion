-- #1  Hugs/tissues on other people's posts and "mark comments read" never
--     persisted: clients UPDATE rows they don't own, so RLS matched 0 rows with
--     no error. Two narrow SECURITY DEFINER functions replace those updates; the
--     UPDATE policies stay owner-only.
--
-- #2  user_profiles.contact_info was readable by every signed-in user (SELECT
--     policy is `true`), contradicting PRIVACY.md. It moves to an owner-only table.
--     Shipped clients (<= 1.1.0) still write the column on every profile save, so a
--     trigger moves non-blank values across and keeps the public column empty.
--     Blank values are ignored: those clients can no longer read the saved value,
--     so a blank from them does not mean "the user cleared it".

-- ── #1 ───────────────────────────────────────────────────────────────────
create or replace function public.toggle_post_interaction(p_post_id bigint, p_type text)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid text := (auth.uid())::text;
  v_users text[];
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  if p_type = 'hugs_users' then
    update public.community_posts
    set hugs_users = case when v_uid = any(coalesce(hugs_users, '{}'))
      then array_remove(hugs_users, v_uid) else array_append(hugs_users, v_uid) end
    where id = p_post_id returning hugs_users into v_users;
  elsif p_type = 'tissues_users' then
    update public.community_posts
    set tissues_users = case when v_uid = any(coalesce(tissues_users, '{}'))
      then array_remove(tissues_users, v_uid) else array_append(tissues_users, v_uid) end
    where id = p_post_id returning tissues_users into v_users;
  else
    raise exception 'invalid_interaction_type' using errcode = '22023';
  end if;

  if not found then
    raise exception 'post_not_found' using errcode = 'P0002';
  end if;
  return v_users;
end;
$$;

-- Marks other people's comments on my posts, and replies to my comments, as read.
create or replace function public.mark_my_comments_read()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.post_comments c
  set is_read = true
  where c.is_read = false
    and c.user_id <> (auth.uid())::text
    and (
      exists (select 1 from public.community_posts p
              where p.id = c.post_id and p.user_id = (auth.uid())::text)
      or exists (select 1 from public.post_comments mine
                 where mine.id = c.parent_comment_id and mine.user_id = (auth.uid())::text)
    );
$$;

revoke all on function public.toggle_post_interaction(bigint, text) from public, anon;
revoke all on function public.mark_my_comments_read() from public, anon;
grant execute on function public.toggle_post_interaction(bigint, text) to authenticated;
grant execute on function public.mark_my_comments_read() to authenticated;

-- ── #2 ───────────────────────────────────────────────────────────────────
-- No FK to user_profiles: the trigger below runs BEFORE the profile row exists on
-- first insert. delete-account removes these rows explicitly.
create table if not exists public.user_private_profiles (
  user_id text primary key,
  contact_info text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.user_private_profiles enable row level security;

create policy "user_private_profiles_select_own" on public.user_private_profiles
  for select to authenticated using ((select auth.uid())::text = user_id);
create policy "user_private_profiles_insert_own" on public.user_private_profiles
  for insert to authenticated with check ((select auth.uid())::text = user_id);
create policy "user_private_profiles_update_own" on public.user_private_profiles
  for update to authenticated
  using ((select auth.uid())::text = user_id) with check ((select auth.uid())::text = user_id);
create policy "user_private_profiles_delete_own" on public.user_private_profiles
  for delete to authenticated using ((select auth.uid())::text = user_id);

revoke all on public.user_private_profiles from anon;
grant select, insert, update, delete on public.user_private_profiles to authenticated, service_role;

insert into public.user_private_profiles (user_id, contact_info)
select id, contact_info from public.user_profiles
where btrim(coalesce(contact_info, '')) <> ''
on conflict (user_id) do nothing;

create or replace function public.move_profile_contact_info()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if btrim(coalesce(new.contact_info, '')) <> '' then
    insert into public.user_private_profiles (user_id, contact_info)
    values (new.id, new.contact_info)
    on conflict (user_id) do update
      set contact_info = excluded.contact_info, updated_at = now();
  end if;
  new.contact_info := null;
  return new;
end;
$$;

revoke all on function public.move_profile_contact_info() from public, anon, authenticated;

drop trigger if exists user_profiles_move_contact_info on public.user_profiles;
create trigger user_profiles_move_contact_info
  before insert or update on public.user_profiles
  for each row execute function public.move_profile_contact_info();

update public.user_profiles set contact_info = null where contact_info is not null;
