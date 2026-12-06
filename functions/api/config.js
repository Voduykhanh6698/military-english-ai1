// Only public client configuration is returned here. Never put service-role keys
// or other private credentials in a Pages environment variable used by this route.
export async function onRequestGet({ env }) {
  const url = String(env.SUPABASE_URL || "").trim();
  const key = String(env.SUPABASE_PUBLISHABLE_KEY || "").trim();
  const enabled = /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url) && Boolean(key);
  return new Response(JSON.stringify(enabled ? { enabled, url, key } : { enabled: false }), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}
