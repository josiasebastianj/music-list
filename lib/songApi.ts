import { draftFrom, toSongRow, validateFields, type Fields } from "./library.ts";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const MAX_BATCH_SONGS = 50;

export type SongRowPayload = ReturnType<typeof toSongRow>;

export type PreparedSong =
  | { ok: true; row: SongRowPayload; themeNames: string[]; themeIds: string[] }
  | { ok: false; error: string };

export function extractBearerToken(authHeader: string | null): string | null {
  if (!authHeader) return null;
  const m = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!m) return null;
  const token = m[1].trim();
  return token || null;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseOptionalString(obj: Record<string, unknown>, key: string): { ok: true; value: string | undefined } | { ok: false; error: string } {
  if (!(key in obj) || obj[key] === undefined || obj[key] === null) return { ok: true, value: undefined };
  if (typeof obj[key] !== "string") return { ok: false, error: `${key} must be a string.` };
  return { ok: true, value: obj[key] };
}

function parseOptionalBpm(obj: Record<string, unknown>): { ok: true; value: string | undefined } | { ok: false; error: string } {
  if (!("bpm" in obj) || obj.bpm === undefined) return { ok: true, value: undefined };
  if (obj.bpm === null || obj.bpm === "") return { ok: true, value: "" };
  if (typeof obj.bpm === "number") {
    if (!Number.isFinite(obj.bpm)) return { ok: false, error: "BPM must be a whole number from 20 to 300." };
    return { ok: true, value: String(obj.bpm) };
  }
  if (typeof obj.bpm === "string") return { ok: true, value: obj.bpm };
  return { ok: false, error: "BPM must be a whole number from 20 to 300." };
}

function parseStringArray(obj: Record<string, unknown>, key: string): { ok: true; value: string[] } | { ok: false; error: string } {
  if (!(key in obj) || obj[key] === undefined || obj[key] === null) return { ok: true, value: [] };
  if (!Array.isArray(obj[key])) return { ok: false, error: `${key} must be an array of strings.` };
  const values: string[] = [];
  for (const item of obj[key] as unknown[]) {
    if (typeof item !== "string" || !item.trim()) {
      return { ok: false, error: `${key} must contain non-empty strings.` };
    }
    values.push(item.trim());
  }
  return { ok: true, value: values };
}

export function prepareSongPayload(raw: unknown): PreparedSong {
  if (!isPlainObject(raw)) {
    return { ok: false, error: "Song payload must be a JSON object." };
  }
  if (typeof raw.content !== "string" || !raw.content.trim()) {
    return { ok: false, error: "Add song content (ChordPro or chords above lyrics)." };
  }

  const title = parseOptionalString(raw, "title");
  if (!title.ok) return title;
  const artist = parseOptionalString(raw, "artist");
  if (!artist.ok) return artist;
  const key = parseOptionalString(raw, "key");
  if (!key.ok) return key;
  const rhythm = parseOptionalString(raw, "rhythm");
  if (!rhythm.ok) return rhythm;
  const bpm = parseOptionalBpm(raw);
  if (!bpm.ok) return bpm;
  const url = parseOptionalString(raw, "url");
  if (!url.ok) return url;
  const themes = parseStringArray(raw, "themes");
  if (!themes.ok) return themes;
  const themeIds = parseStringArray(raw, "themeIds");
  if (!themeIds.ok) return themeIds;

  const badId = themeIds.value.find((id) => !UUID_RE.test(id));
  if (badId) return { ok: false, error: `Invalid themeId: ${badId}.` };

  const draft = draftFrom("API", raw.content, title.value?.trim() ?? "");
  if (draft.unreadable) {
    return { ok: false, error: "Couldn't read song content." };
  }

  const fields: Fields = {
    title: title.value !== undefined ? title.value : draft.fields.title,
    artist: artist.value !== undefined ? artist.value : draft.fields.artist,
    key: key.value !== undefined ? key.value : draft.fields.key,
    rhythm: rhythm.value !== undefined ? rhythm.value : draft.fields.rhythm,
    bpm: bpm.value !== undefined ? bpm.value : draft.fields.bpm,
    url: url.value !== undefined ? url.value : "",
    themeIds: themeIds.value,
  };

  const problem = validateFields(fields);
  if (problem) return { ok: false, error: problem };

  return {
    ok: true,
    row: toSongRow(fields, draft.content),
    themeNames: themes.value,
    themeIds: themeIds.value,
  };
}

export function mapRpcError(error: { code?: string; message?: string }): { status: 400 | 401 | 409 | 500; message: string } {
  const code = error.code ?? "";
  const message = error.message ?? "Database error.";

  if (code === "28000") {
    return { status: 401, message: "Invalid or revoked API token." };
  }
  if (code === "23505") {
    return { status: 409, message: "Song already exists in library." };
  }
  if (code === "22023" || code === "23514" || code === "22P02") {
    return { status: 400, message };
  }
  if (code === "PGRST202" || (/add_library_song/i.test(message) && /(does not exist|schema cache|could not find)/i.test(message))) {
    return { status: 500, message: `${message} — run supabase/migrations/008_api_tokens.sql in the Supabase SQL Editor.` };
  }
  return { status: 500, message };
}
