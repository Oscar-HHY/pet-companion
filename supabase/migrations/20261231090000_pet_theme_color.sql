alter table public.pets add column theme_color text check (theme_color ~ '^#[0-9a-f]{6}$');
