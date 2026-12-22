import { createClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { MAX_BATCH_SONGS, extractBearerToken, mapRpcError, prepareSongPayload } from "@/lib/songApi";

function createAnonClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

type InsertOutcome = { ok: true; status: 201; song: unknown } | { ok: false; status: 400 | 401 | 409 | 500; error: string };

async function insertSong(supabase: NonNullable<ReturnType<typeof createAnonClient>>, token: string, item: unknown): Promise<InsertOutcome> {
  const prepared = prepareSongPayload(item);
  if (!prepared.ok) {
    return { ok: false, status: 400, error: prepared.error };
  }

  const { data, error } = await supabase.rpc("add_library_song", {
    p_token: token,
    p_title: prepared.row.title,
    p_artist: prepared.row.artist,
    p_song_key: prepared.row.song_key,
    p_rhythm: prepared.row.rhythm,
    p_bpm: prepared.row.bpm,
    p_url: prepared.row.url,
    p_content: prepared.row.content,
    p_search_text: prepared.row.search_text,
    p_theme_names: prepared.themeNames.length ? prepared.themeNames : null,
    p_theme_ids: prepared.themeIds.length ? prepared.themeIds : null,
  });

  if (error) {
    const mapped = mapRpcError(error);
    return { ok: false, status: mapped.status, error: mapped.message };
  }
  return { ok: true, status: 201, song: data };
}

export async function POST(request: NextRequest) {
  const token = extractBearerToken(request.headers.get("authorization"));
  if (!token) {
    return NextResponse.json({ error: "Missing Authorization: Bearer <token> header." }, { status: 401 });
  }

  const supabase = createAnonClient();
  if (!supabase) {
    return NextResponse.json({ error: "Server is missing Supabase configuration." }, { status: 500 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  // Batch mode: { songs: [...] }
  if (typeof body === "object" && body !== null && !Array.isArray(body) && "songs" in body) {
    const list = (body as { songs: unknown }).songs;
    if (!Array.isArray(list) || list.length === 0) {
      return NextResponse.json({ error: "songs must be a non-empty array." }, { status: 400 });
    }
    if (list.length > MAX_BATCH_SONGS) {
      return NextResponse.json({ error: `Too many songs in one request (max ${MAX_BATCH_SONGS}).` }, { status: 400 });
    }

    const results: Array<{ index: number; status: number; song?: unknown; error?: string }> = [];
    let added = 0;
    let failed = 0;
    for (let i = 0; i < list.length; i++) {
      const outcome = await insertSong(supabase, token, list[i]);
      if (!outcome.ok && outcome.status === 401) {
        return NextResponse.json({ error: outcome.error }, { status: 401 });
      }
      if (outcome.ok) {
        added++;
        results.push({ index: i, status: 201, song: outcome.song });
      } else {
        failed++;
        results.push({ index: i, status: outcome.status, error: outcome.error });
      }
    }

    const status = failed === 0 ? 201 : added === 0 ? (results[0]?.status ?? 400) : 207;
    return NextResponse.json({ added, failed, results }, { status });
  }

  // Single song mode: { content, title?, artist?, key?, rhythm?, bpm?, url?, themes?, themeIds? }
  const outcome = await insertSong(supabase, token, body);
  if (!outcome.ok) {
    return NextResponse.json({ error: outcome.error }, { status: outcome.status });
  }
  return NextResponse.json({ song: outcome.song }, { status: 201 });
}
