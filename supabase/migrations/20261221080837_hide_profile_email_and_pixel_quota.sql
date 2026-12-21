-- #1  user_profiles.email was readable by every signed-in user (SELECT policy is
--     `true`) and shown on other people's profile pages, contradicting PRIVACY.md.
--     Shipped clients (<= 1.1.0) write the login email on every profile save, so
--     clearing the column once isn't enough: a trigger keeps it empty. The app
--     reads the user's own email from auth, so nothing is lost. The column stays
--     because shipped clients still send it.
--
-- #2  Allow the 'pixel' usage kind so generate-pixel-pet can be rate limited.
--     Must be applied BEFORE deploying that function.

-- ── #1 ───────────────────────────────────────────────────────────────────
create or replace function public.clear_profile_email()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.email := null;
  return new;
end;
$$;

revoke all on function public.clear_profile_email() from public, anon, authenticated;

drop trigger if exists user_profiles_clear_email on public.user_profiles;
create trigger user_profiles_clear_email
  before insert or update on public.user_profiles
  for each row execute function public.clear_profile_email();

update public.user_profiles set email = null where email is not null;

-- ── #2 ───────────────────────────────────────────────────────────────────
alter table public.ai_usage_events drop constraint if exists ai_usage_events_kind_check;
alter table public.ai_usage_events
  add constraint ai_usage_events_kind_check check (kind in ('chat', 'ocr', 'pixel'));
