import { test } from "node:test";
import assert from "node:assert/strict";
import { extractBearerToken, mapRpcError, prepareSongPayload } from "./songApi.ts";

const VALID_UUID = "11111111-2222-3333-4444-555555555555";

test("extractBearerToken parses valid Bearer headers and rejects others", () => {
  assert.equal(extractBearerToken("Bearer abc123"), "abc123");
  assert.equal(extractBearerToken("bearer   tok_xyz  "), "tok_xyz");
  assert.equal(extractBearerToken(null), null);
  assert.equal(extractBearerToken(""), null);
  assert.equal(extractBearerToken("Basic abc123"), null);
  assert.equal(extractBearerToken("Bearer   "), null);
});

test("prepareSongPayload converts chords above lyrics and extracts metadata", () => {
  const res = prepareSongPayload({
    content: "Way Maker\nKey: E\nTempo: 68\nTime: 4/4\n\nVerse 1:\nE       B\nYou are here",
    themes: [" Worship ", "Praise"],
  });
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.row.title, "Way Maker");
  assert.equal(res.row.song_key, "E");
  assert.equal(res.row.rhythm, "4/4");
  assert.equal(res.row.bpm, 68);
  assert.equal(res.row.url, null);
  assert.ok(res.row.content.includes("[E]"));
  assert.ok(res.row.search_text.includes("way maker"));
  assert.deepEqual(res.themeNames, ["Worship", "Praise"]);
  assert.deepEqual(res.themeIds, []);
});

test("prepareSongPayload accepts ChordPro and applies explicit overrides", () => {
  const res = prepareSongPayload({
    title: "Amazing Grace",
    artist: "John Newton",
    key: "G",
    rhythm: "3/4",
    bpm: 72,
    url: " https://youtu.be/example ",
    themeIds: [VALID_UUID],
    content: "{title: Ignored Title}\n{key: C}\n[C]Amazing [F]grace",
  });
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.row.title, "Amazing Grace");
  assert.equal(res.row.artist, "John Newton");
  assert.equal(res.row.song_key, "G");
  assert.equal(res.row.rhythm, "3/4");
  assert.equal(res.row.bpm, 72);
  assert.equal(res.row.url, "https://youtu.be/example");
  assert.deepEqual(res.themeIds, [VALID_UUID]);
});

test("prepareSongPayload rejects invalid payloads cleanly", () => {
  assert.equal(prepareSongPayload(null).ok, false);
  assert.equal(prepareSongPayload([]).ok, false);
  assert.equal(prepareSongPayload({ title: "No content" }).ok, false);
  assert.equal(prepareSongPayload({ content: "{title: Only Title}" }).ok, false);
  assert.equal(prepareSongPayload({ content: "Song\nKey: H\nH\nHi" }).ok, false);
  assert.equal(prepareSongPayload({ content: "Song\nKey: G\nG\nHi", bpm: 10 }).ok, false);
  assert.equal(prepareSongPayload({ content: "Song\nKey: G\nG\nHi", bpm: 72.5 }).ok, false);
  assert.equal(prepareSongPayload({ content: "Song\nKey: G\nG\nHi", bpm: true }).ok, false);
  assert.equal(prepareSongPayload({ content: "Song\nKey: G\nG\nHi", url: "javascript:alert(1)" }).ok, false);
  assert.equal(prepareSongPayload({ content: "Song\nKey: G\nG\nHi", themeIds: ["not-a-uuid"] }).ok, false);
  assert.equal(prepareSongPayload({ content: "Song\nKey: G\nG\nHi", themes: [""] }).ok, false);
  assert.equal(prepareSongPayload({ content: "Song\nKey: G\nG\nHi", themes: "Worship" }).ok, false);
});

test("mapRpcError maps Postgres and PostgREST errors to HTTP statuses", () => {
  assert.deepEqual(mapRpcError({ code: "28000", message: "bad" }), { status: 401, message: "Invalid or revoked API token." });
  assert.deepEqual(mapRpcError({ code: "23505", message: "dup" }), { status: 409, message: "Song already exists in library." });
  assert.deepEqual(mapRpcError({ code: "22023", message: "Unknown theme: Foo" }), { status: 400, message: "Unknown theme: Foo" });
  const missing = mapRpcError({ code: "PGRST202", message: "Could not find the function public.add_library_song" });
  assert.equal(missing.status, 500);
  assert.ok(missing.message.includes("008_api_tokens.sql"));
});
