# Supabase and Cloudflare setup

When signed in, learning state is backed up privately to the user's Supabase account. The private record excludes full name, unit, and uploaded avatar photos. The separate leaderboard table contains only a chosen nickname, emoji avatar, scores, and streak; it does not expose email or lesson history.

## Supabase

1. Run `supabase/schema.sql` once in the project's SQL Editor.
2. In Project Settings → API, use the project URL and the **publishable** client key. Never use a secret or service-role key in this app.
3. Email/password sign-in is handled by Supabase Auth. Set the app's deployed URL in Auth → URL Configuration → Redirect URLs.

## Cloudflare Pages

Connect this repository to a Pages project with no build command and the repository root as the output directory. Pages Functions in `functions/api/` provide the existing AI routes and `/api/config`.

Set these Pages environment variables for Production (and Preview only if you want preview builds connected):

- `SUPABASE_URL`: `https://qzwcnznbfabyxshsatmp.supabase.co`
- `SUPABASE_PUBLISHABLE_KEY`: the Supabase publishable client key
- `OPENAI_API_KEY`: needed only for the AI chat and voice transcription features

The config endpoint returns the Supabase URL and publishable key to browsers. This key is meant for client use; the SQL policies restrict score access to signed-in users and each user can write only their own row. Do not add a Supabase secret/service-role key here.
