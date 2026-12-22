-- v3.6.0: API tokens for adding songs to the library via POST /api/library/songs.
-- Safe to re-run. Stores only SHA-256 hashes of tokens; no service_role key needed in the app.

create table if not exists public.api_tokens (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  token_hash text not null unique,
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

alter table public.api_tokens enable row level security;
revoke all on table public.api_tokens from public, anon, authenticated;

-- Adds one library song if p_token matches an active (non-revoked) hash in public.api_tokens.
-- Runs as definer so anon callers cannot access api_tokens, songs, themes, or song_themes directly.
create or replace function public.add_library_song(
  p_token text,
  p_title text,
  p_artist text default null,
  p_song_key text default '',
  p_rhythm text default null,
  p_bpm integer default null,
  p_url text default null,
  p_content text default '',
  p_search_text text default '',
  p_theme_names text[] default null,
  p_theme_ids uuid[] default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_raw_token text := btrim(coalesce(p_token, ''));
  v_hash text;
  v_created_by uuid;
  v_missing text;
  v_song public.songs%rowtype;
  v_themes jsonb;
begin
  if v_raw_token = '' then
    raise exception 'Invalid or revoked API token.' using errcode = '28000';
  end if;

  v_hash := encode(sha256(convert_to(v_raw_token, 'UTF8')), 'hex');

  update public.api_tokens
  set last_used_at = now()
  where token_hash = v_hash and revoked_at is null
  returning created_by into v_created_by;

  if not found then
    raise exception 'Invalid or revoked API token.' using errcode = '28000';
  end if;

  if p_theme_ids is not null and cardinality(p_theme_ids) > 0 then
    select string_agg(req_id::text, ', ')
    into v_missing
    from (select distinct x as req_id from unnest(p_theme_ids) as x) r
    where not exists (select 1 from public.themes t where t.id = r.req_id);

    if v_missing is not null then
      raise exception 'Unknown theme id: %', v_missing using errcode = '22023';
    end if;
  end if;

  if p_theme_names is not null and cardinality(p_theme_names) > 0 then
    select string_agg(req_name, ', ')
    into v_missing
    from (select distinct btrim(x) as req_name from unnest(p_theme_names) as x) r
    where r.req_name = ''
      or not exists (select 1 from public.themes t where lower(t.name) = lower(r.req_name));

    if v_missing is not null then
      raise exception 'Unknown theme: %', v_missing using errcode = '22023';
    end if;
  end if;

  insert into public.songs (title, artist, song_key, rhythm, bpm, url, content, search_text, created_by)
  values (
    btrim(p_title),
    nullif(btrim(coalesce(p_artist, '')), ''),
    btrim(p_song_key),
    nullif(btrim(coalesce(p_rhythm, '')), ''),
    p_bpm,
    nullif(btrim(coalesce(p_url, '')), ''),
    p_content,
    p_search_text,
    v_created_by
  )
  returning * into v_song;

  if p_theme_ids is not null and cardinality(p_theme_ids) > 0 then
    insert into public.song_themes (song_id, theme_id)
    select v_song.id, t.id
    from public.themes t
    where t.id = any(p_theme_ids)
    on conflict do nothing;
  end if;

  if p_theme_names is not null and cardinality(p_theme_names) > 0 then
    insert into public.song_themes (song_id, theme_id)
    select v_song.id, t.id
    from public.themes t
    where lower(t.name) = any(select lower(btrim(x)) from unnest(p_theme_names) as x)
    on conflict do nothing;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name) order by lower(t.name)), '[]'::jsonb)
  into v_themes
  from public.song_themes st
  join public.themes t on t.id = st.theme_id
  where st.song_id = v_song.id;

  return jsonb_build_object(
    'id', v_song.id,
    'title', v_song.title,
    'artist', v_song.artist,
    'song_key', v_song.song_key,
    'rhythm', v_song.rhythm,
    'bpm', v_song.bpm,
    'url', v_song.url,
    'content', v_song.content,
    'themes', v_themes,
    'created_at', v_song.created_at,
    'updated_at', v_song.updated_at
  );
end;
$$;

revoke all on function public.add_library_song(text, text, text, text, text, integer, text, text, text, text[], uuid[]) from public;
grant execute on function public.add_library_song(text, text, text, text, text, integer, text, text, text, text[], uuid[]) to anon, authenticated;

notify pgrst, 'reload schema';

-- How to manage tokens in the Supabase SQL Editor:
--
-- 1. Generate a random token on your machine:
--      node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
--
-- 2. Store only its SHA-256 hash (replace <TOKEN>, <NAME>, and optionally <USER_UUID>):
--      insert into public.api_tokens (name, token_hash, created_by)
--      values (
--        '<NAME>',
--        encode(sha256(convert_to('<TOKEN>', 'UTF8')), 'hex'),
--        (select id from auth.users order by created_at asc limit 1)
--      );
--
-- 3. List tokens:
--      select id, name, created_by, created_at, last_used_at, revoked_at
--      from public.api_tokens
--      order by created_at desc;
--
-- 4. Revoke a token:
--      update public.api_tokens set revoked_at = now() where name = '<NAME>';
