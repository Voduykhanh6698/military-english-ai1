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
- `AZURE_SPEECH_REGION`: the region of an Azure Speech resource (for example, `southeastasia` if the resource is there).
- `AZURE_SPEECH_KEY`: add the key for the same resource as an encrypted Cloudflare Pages secret. Keep it out of browser configuration, GitHub and chat.

Lao pronunciation and AI replies use the browser's Lao voice when available, or run Meta's Lao MMS-TTS (CC BY-NC 4.0, Sherpa ONNX conversion by Will Wade) on the device. The first use downloads about 114 MB of model data plus the ONNX Runtime. The model is stored in browser Cache Storage when available. This path needs no account or API key and keeps the text on the device. The current AI conversation service still needs an internet connection.

Azure Speech is an optional fallback for devices that cannot run the model. The fallback route verifies a Supabase session and sends only the Lao text to Azure Speech. Configure a usage limit appropriate to the Speech resource and apply a Cloudflare rate-limiting rule to `/api/lao-speech` where available. Deploy again after changing the environment settings.

The config endpoint returns the Supabase URL and publishable key to browsers. This key is meant for client use; the SQL policies restrict score access to signed-in users and each user can write only their own row. Do not add a Supabase secret/service-role key here.
