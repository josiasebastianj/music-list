# MDCHORD

**Version:** 3.5.0

MDCHORD (*One Church. One Sound. One Jesus.*) builds worship setlists. An Event holds Songs, and each Song holds Song Details (a name, a colour and a note). You can export a song as a PNG (pick Lyrics Only, Lyrics + Chords or Section Notes) and share a read-only link to an event. A dashboard lists your events.

It is a Next.js (TypeScript) app. Supabase provides the database and sign-in.

## Current status

- **Testing mode.** Everyone logs in with one shared password to one shared Supabase account. There is no sign-up and no Google sign-in. All testers see and edit the same events. See "Switching to real accounts" to change this.
- **Database.** Migrations `001`–`004` are needed. Also run `005_library_details.sql` for owner, rhythm, BPM, themes and the library pages, then `006_song_updated_at.sql` and `007_song_url.sql` (required: the Library and song pages won’t load without them).
- **Hosting.** Not deployed to Vercel yet. Run it locally with `npm run dev`.
- **Branch.** The app is on `main` (merged from `revamp-nextjs` in pull request #1). The old single-file v2.4.0 page is gone from `main`, and since `002` removed its open access policies, it couldn't save anyway.

## Requirements

- Node 22.18 or newer
- A Supabase project

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy `.env.local.example` to `.env.local` and fill in your project's values:

   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `SHARED_LOGIN_EMAIL`: the email of the shared tester account (see step 4). It stays on the server and is never sent to the browser.

3. Run the SQL files in `supabase/migrations/` from the Supabase **SQL Editor**, in order.

   Use the SQL Editor on purpose. It has no signed-in user, so `auth.uid()` is null when the `user_id` column default fills existing rows. That is how events from before v3.0.0 keep `user_id = null`.

   - **`001_share_function.sql`** adds the `updated_at` column and the `get_shared_event` function. Before you run it, check the column types:

     ```sql
     select column_name, data_type from information_schema.columns where table_name = 'events' and table_schema = 'public';
     ```

     The function has a `returns table (...)` clause. If `event_date` is not `date`, or `event_name` is not `text`, change the types in that clause to match. Afterwards, check that the function exists:

     ```sql
     select proname from pg_proc where proname = 'get_shared_event';
     ```

   - **`002_auth_and_rls.sql`** adds `user_id`, removes every existing policy on `events`, turns on Row Level Security and adds four owner-only policies. Afterwards, check the policies:

     ```sql
     select policyname, roles from pg_policies where tablename = 'events';
     ```

     You should see exactly four, all for `{authenticated}`: `own select`, `own insert`, `own update` and `own delete`.

   - **`003_event_members.sql`** adds the `members` column (a JSON list of `{name, role}`) and recreates `get_shared_event` so share links include the team. If you changed the types in `001`'s `returns table (...)`, make the same change here. Until it runs, saving an event fails with a missing `members` column error.

   - **`004_song_library.sql`** creates the shared `songs` table, a fast search index (`pg_trgm`) and the `search_songs` function. Logged-in users can search and add songs. As of `005`, library songs are edited and deleted in the app (the Library page).

   - **`005_library_details.sql`** adds `events.owner`, `songs.rhythm` and `bpm`, the `themes` and `song_themes` tables, and update/delete for library songs. It recreates `search_songs` and `get_shared_event`. It must run after `004`. If you ever re-run an older migration, re-run `005` afterwards (re-running `003` drops `owner` from share links).

   - **`006_song_updated_at.sql`** adds `songs.updated_at` (filled from `created_at` for existing songs) and a trigger that updates it on every save. The Library list shows it as "Updated …" (in Asia/Jakarta time) and won’t load until this has run. Safe to re-run.

   If you are moving from a live v2.x site, read "Switching over from v2.x" before running `002`.

4. Set up the shared tester login (testing mode):

   - **Create the shared account:** Authentication > Users > Add user. Use the email from `SHARED_LOGIN_EMAIL`, set the shared password and tick "Auto confirm user".
   - **Block sign-ups:** Authentication > Sign In / Providers. Turn off "Allow new users to sign up", so nobody can create accounts through the API.
   - **Revoking access:** change the password in Supabase. Everyone, including you, has to log in again.

5. Start the dev server:

   ```bash
   npm run dev
   ```

   Open http://localhost:3000 and log in with the shared password.

## Using the app

- **Events** (`/dashboard`): lists events (name, date, song count, owner). Filter by **Owner** and **month**, and sort by event date with **Date ↑ / ↓** (newest first by default; undated events last). Each row has **Edit** (or click the title), **Share** (copies the read-only link) and **Delete**. **New event** creates an empty event and opens it.
- **Editor:** **+ Add Song** opens a search. Type at least 3 letters of the title or any lyric line, then pick a song to import its lyrics, chords and key. **Add blank song** adds an empty one. **Autosave** stores your changes 1.5 seconds after you stop editing (the **Save** button still works). Each song also has a **Reference link** (YouTube, Spotify, ...). You can also reorder and delete songs and song details, cycle colours, export a song as PNG (pick Lyrics Only, Lyrics + Chords or Section Notes). **Team** (under the event date) opens a pop-up to add, edit and remove team members, each with a free-text name and role. **Save** stores the event. **Share** copies the read-only link. The **Events**, **Library** and **Theme** links in the top bar go back to those pages. The browser warns before you leave with unsaved changes, including with the Back button.
- **Song tabs:** **Lyrics Only** (large lyrics, no chords) and **Lyrics + Chords** (chords above the words, instrumental bars as `| E . . . |`; **Edit** shows the ChordPro text). **Section Notes** (the song details) sit beside them on the right on tablet and PC and follow you as you scroll; on phones they fold into a **Section Notes** bar above the tabs. New songs start with no notes.
- **Paste a chord sheet:** after **Add blank song**, open **Lyrics + Chords** and paste a chord sheet copied from the web (chords on their own line above the lyrics). It's converted to ChordPro, and the song's empty title, key, rhythm and BPM are filled in from it. **Undo** restores exactly what you pasted. ChordPro text and plain lyrics are pasted as they are. Some sites lose their chord alignment when copied; if chords land a few letters off, fix them with **Edit**.
- **Key:** − and + move the song one semitone and rewrite its chords. On a share link they change only your view; **Reset** returns to the event's key.
- **Sidebar:** **Events**, **Library** and **Theme** on the list pages. Inside an event, the same three links are in the top bar.
- **Events:** each event can have an **Owner** (free text, under the date), shown on the list and on share links.
- **Library:** all songs A–Z, with a filter by title, artist or lyrics and checkable theme chips (a song shows if it has any checked theme). Each row shows when the song was last updated. Open a song to view it, **Edit** its details and lyrics or chords, or **Delete** it (events keep their copy).
- **Add songs** (Library): paste a chord sheet or upload files, check each preview card (title, artist, key, rhythm, BPM, themes) and **Confirm** it (or **Confirm all ready**), then **Save**. Only confirmed songs are saved; Save warns if some ready previews aren’t confirmed. Pasted text stays in the box until its card is confirmed, and **Preview** again updates the card. Rhythm defaults to 4/4 and BPM to empty; `Tempo:`, `BPM:` and `Time:` lines prefill them.
- **Theme:** create, rename and delete themes. Deleting one removes it from every song.
- **Metronome and Tap:** the round ▶ button next to the tempo fields clicks and flashes at the song's BPM; it keeps running when you change songs and follows each song's tempo (press it once per visit, since browsers only allow sound after a click). **Tap** next to BPM (in events and in the library song fields) sets the BPM from your taps.
- **Rhythm and BPM in events:** imported songs bring their rhythm and BPM. Edit them next to the Key; share links show them as badges.
- **Share link:** `/share/<token>` shows the event read-only to anyone with the link, without logging in, including the team list under **Team**. Old `/?share=<token>` links redirect there.

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Starts the dev server |
| `npm run build` | Builds for production |
| `npm run start` | Runs the production build |
| `npm run lint` | Runs ESLint |
| `npm test` | Runs `lib/event.test.ts`, `lib/chordpro.test.ts`, `lib/library.test.ts` and `lib/exportPng.test.ts` with Node's test runner |

On a fresh clone, `npx tsc --noEmit` needs `npm run dev`, `npm run build` or `npx next typegen` to have run first. `next-env.d.ts` and `.next/types` are generated and git-ignored.

## Routes

| Route | Access | Purpose |
|---|---|---|
| `/` | everyone | Redirects to `/dashboard` or `/login`. Old `/?share=<token>` links redirect to `/share/<token>`. |
| `/login` | logged out | Shared-password login (testing mode) |
| `/auth/callback` | - | Finishes Google sign-in and email confirmation (unused in testing mode) |
| `/dashboard` | logged in | Events list: new, edit, share, delete, log out |
| `/events/[id]` | owner | The editor |
| `/share/[token]` | public | Read-only view of an event |
| `/library` | logged in | The song list |
| `/library/new` | logged in | Add songs |
| `/library/[id]` | logged in | One library song |
| `/themes` | logged in | Themes |
| `/library/upload` | logged in | Redirects to `/library/new` |
| `POST /api/library/songs` | API token | Adds one or more songs to the library (`Authorization: Bearer <token>`) |

## Library API

To add songs programmatically without a browser login or `service_role` key:

1. Run `supabase/migrations/008_api_tokens.sql` in the Supabase SQL Editor.
2. Generate a random token on your machine and store only its SHA-256 hash in `public.api_tokens` (see the SQL examples at the bottom of `008_api_tokens.sql`).
3. Call `POST /api/library/songs` with `Authorization: Bearer <token>`:

   ```bash
   curl -X POST http://localhost:3000/api/library/songs \
     -H "Authorization: Bearer <TOKEN>" \
     -H "Content-Type: application/json" \
     -d '{
       "content": "Way Maker\nKey: E\nTempo: 68\nTime: 4/4\n\nVerse 1:\nE       B\nYou are here",
       "artist": "Sinach",
       "url": "https://youtu.be/example",
       "themes": ["Worship"]
     }'
   ```

   `content` accepts either ChordPro or plain chords-above-lyrics text. Optional overrides: `title`, `artist`, `key`, `rhythm`, `bpm`, `url`, `themes` (existing theme names, case-insensitive) and `themeIds` (theme UUIDs). To send multiple songs in one call (up to 50), wrap them in `{ "songs": [ ... ] }`.

   To revoke a token, set `revoked_at = now()` on its row in `public.api_tokens`.

## Project layout

```
app/
  layout.tsx                  html shell, inline theme script (no flash), fonts
  globals.css                 styles (v2.4.0 CSS + dashboard/login additions)
  page.tsx                    redirect logic (+ legacy ?share=)
  login/page.tsx              redirects to /dashboard when already logged in
  login/LoginForm.tsx         password-only form (testing mode)
  login/actions.ts            server action: signs in to the shared account
  auth/callback/route.ts      OAuth / email-confirmation code exchange (unused in testing mode)
  dashboard/page.tsx          server: loads events -> <EventList>
  dashboard/EventList.tsx     owner/month filters, date sort, event rows
  dashboard/DashboardButtons.tsx  New event, Share, Delete, Log out
  events/[id]/page.tsx        server: load row (RLS) -> 404, error page or <EventEditor>
  share/[token]/page.tsx      server: rpc get_shared_event -> 404, error page or <EventEditor readOnly>
  library/upload/page.tsx     redirects to /library/new
  library/page.tsx            server: song list -> <LibraryList>
  library/LibraryList.tsx     A-Z list, text filter, theme chips, last update
  library/new/page.tsx        server: auth check -> <AddSongs>
  library/new/AddSongs.tsx    paste or upload, preview cards, save
  library/[id]/page.tsx       server: load one library song
  library/[id]/LibrarySongView.tsx  view, edit, delete
  themes/page.tsx             server: themes -> <ThemeManager>
  themes/ThemeManager.tsx     create, rename, delete themes
components/
  AddSongDialog.tsx           Add Song search pop-up (library search, blank song)
  AppShell.tsx                top bar, page frame, footer
  ChordSheet.tsx              chord sheet display shared by the library and events
  EventEditor.tsx             sidebar + song workspace; edit and read-only modes
  ExportDialog.tsx            Export PNG pop-up (Lyrics Only, Lyrics + Chords, Section Notes)
  Icon.tsx                    SVG icons
  KeyControl.tsx              key - / + buttons and Reset
  SectionLayout.tsx           page layout with the sidebar
  SectionNav.tsx              Events / Library / Theme links
  SectionNotes.tsx            the song details (Section Notes panel)
  SongFields.tsx              title, artist, key, rhythm, BPM and theme fields
  SongTabs.tsx                Lyrics Only / Lyrics + Chords tabs and the Section Notes panel
  TeamDialog.tsx              Team button + pop-up (edit and read-only)
  Metronome.tsx               round ▶ beat button (audio + flash)
  TapTempo.tsx                Tap button for BPM
  TempoControl.tsx            rhythm and BPM fields (badges on share links)
  ThemeToggle.tsx             light/dark switch
lib/
  chordpro.ts                 ChordPro parse, transpose, plain-text conversion, search text
  chordpro.test.ts            runnable check: node --test
  event.ts                    types (Event, Song, Section, Member), eventFromRow, safeColor, colors, formatEventDate, randomShareToken
  event.test.ts               runnable check: node --test
  exportPng.ts                PNG export
  exportPng.test.ts           runnable check: node --test
  library.ts                  library helpers (drafts, themes, filters)
  library.test.ts             runnable check: node --test
  supabase/client.ts          browser client
  supabase/server.ts          server client (cookies)
proxy.ts                      session refresh + login redirect
supabase/migrations/          001_share_function.sql, 002_auth_and_rls.sql, 003_event_members.sql, 004_song_library.sql, 005_library_details.sql, 006_song_updated_at.sql, 007_song_url.sql
.env.local.example            NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, SHARED_LOGIN_EMAIL
```

## Security model

- Row Level Security makes events owner-only. A signed-in user can read, change and delete only rows where `user_id = auth.uid()`. Logged-out visitors can't read the table at all.
- In testing mode, everyone shares one account, so everyone with the password can see and change every event that account owns. Sign-ups are turned off in Supabase.
- Share links go through the `get_shared_event(token)` function. It returns the name, date, data, team members and the free-text Owner for one share token, and no event id or `user_id`. Anyone with the link can read that event, and nobody can change it.
- Any logged-in user can add, edit and delete library songs, themes and theme links.
- The app uses only the publishable key. Never put the `service_role` or secret key in this app.
- `proxy.ts` refreshes the session cookie and sends logged-out visitors to `/login`. That is a convenience. RLS is the security boundary.
- Events saved before v3.0.0 have `user_id = null`. Their share links still work, but nobody can edit them, and they don't appear on the dashboard.

## Troubleshooting

- **"new row violates row-level security policy" when creating an event:** `002_auth_and_rls.sql` hasn't been run. The v2.3.0 policies only allow the `anon` role, and a logged-in user is `authenticated`. Run `002`.
- **Share links show an error page ("Could not find the function public.get_shared_event"):** the function doesn't exist. Run `003_event_members.sql` (it recreates the function and reloads the API).
- **Save fails with "Could not find the 'members' column":** `003_event_members.sql` hasn't been run.
- **Add Song search says "Could not find the function public.search_songs" or Upload fails on a missing `songs` table:** run `004_song_library.sql`.
- **"… does not exist" or "… schema cache" errors that mention owner, rhythm, bpm, themes or song_themes:** run `005_library_details.sql`.
- **"column songs.updated_at does not exist":** run `006_song_updated_at.sql`.
- **"column songs.url does not exist":** run `007_song_url.sql`.
- **A plain-text song uploads with chords in the wrong place:** the converter reads a line of only chords as chords for the line below, by column. Use spaces, not a proportional-font layout, or upload ChordPro.
- **"Wrong password." on login:** the password doesn't match the shared account, or `SHARED_LOGIN_EMAIL` doesn't match its email.
- **Dev console: "Encountered a script tag while rendering React component":** harmless. On 404 and error pages, Next re-renders the root layout in the browser during development, and React warns about the theme script, which already ran from the server HTML.

## Switching to real accounts

1. Restore the email and Google `app/login/LoginForm.tsx` from git history (commit `6617183`), delete `app/login/actions.ts` and the `SHARED_LOGIN_EMAIL` variable.
2. In Supabase, turn sign-ups back on and set up:
   - **Email:** Authentication > Providers > Email. Turn it on and turn on "Confirm email".
   - **Email limit:** Supabase's built-in email sender only sends a few confirmation emails per hour. Set up custom SMTP (Authentication > SMTP Settings) before a team signs up, or stagger sign-ups.
   - **URLs:** Authentication > URL Configuration. Set Site URL to `http://localhost:3000` and add the Redirect URL `http://localhost:3000/auth/callback`.
   - **Google:** in Google Cloud Console, create an OAuth client ID (Web application). Set the authorised redirect URI to `https://<project-ref>.supabase.co/auth/v1/callback`. Then open Authentication > Providers > Google in Supabase, turn it on and paste the Client ID and Secret.
3. Events owned by the shared account stay with it. Move them to a real account with an `update public.events set user_id = '<new user id>' where user_id = '<shared account id>';` in the SQL Editor if needed.

## Deploying

Deploy on Vercel.

1. Import the GitHub repo. Vercel detects Next.js.
2. Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `SHARED_LOGIN_EMAIL` for Production and Preview, then deploy.
3. For real accounts only: in Supabase, open Authentication > URL Configuration. Set Site URL to `https://<vercel-domain>` and add the Redirect URL `https://<vercel-domain>/auth/callback`. Keep the localhost entries for development.

### Switching over from v2.x

Share links already sent point at the old v2.x host. Replace the old host's page with a redirect stub, for example an `index.html` containing:

```html
<!doctype html><meta charset="utf-8"><script>location.replace("https://YOUR-VERCEL-DOMAIN/" + location.search + location.hash)</script>
```

`/?share=<token>` on the new app redirects to `/share/<token>`. If the old host is GitHub Pages serving this repo's `main` branch, the old `index.html` is already gone (v3.0.0 is merged), so old links show GitHub's 404. Add the stub (with the real domain) to the branch GitHub Pages serves. Vercel serves the Next.js app and ignores a root `index.html`.

On this project, `002` has already run and v3.0.0 is merged, so old v2.x share links don't work until the stub points at the deployed app.

## History

See `changelog/` for release notes. Older docs for v2.x are in `docs/`. The v3.0.0 design spec and implementation plan are in `docs/superpowers/`.
