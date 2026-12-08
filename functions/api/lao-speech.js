const MAX_TEXT_LENGTH = 600;
const AZURE_VOICE = "lo-LA-KeomanyNeural";
const LAO_TEXT = /[\u0E80-\u0EFF]/u;
const ALLOWED_TEXT = /^[\u0E80-\u0EFF\d\s.,!?;:()…–—-]+$/u;

export async function onRequestPost({ request, env }) {
  const region = String(env.AZURE_SPEECH_REGION || "").trim().toLowerCase();
  if (!env.AZURE_SPEECH_KEY || !/^[a-z0-9-]+$/.test(region)) {
    return error("Giọng tiếng Lào trên máy chủ chưa được kích hoạt.", 503);
  }
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) {
    return error("Yêu cầu phát âm không hợp lệ.", 403);
  }
  const auth = request.headers.get("Authorization") || "";
  if (!/^Bearer [\w.-]{20,4096}$/.test(auth)) return error("Hãy đăng nhập để dùng giọng tiếng Lào online.", 401);
  const supabase = String(env.SUPABASE_URL || "").trim();
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(supabase) || !env.SUPABASE_PUBLISHABLE_KEY) {
    return error("Dịch vụ tài khoản chưa được cấu hình.", 503);
  }

  const raw = await request.text();
  if (raw.length > 4096) return error("Đoạn cần đọc quá dài.", 413);
  let body;
  try { body = JSON.parse(raw); }
  catch { return error("Không đọc được yêu cầu phát âm.", 400); }
  const text = typeof body?.text === "string" ? body.text.trim().normalize("NFC") : "";
  if (text.length > MAX_TEXT_LENGTH || !LAO_TEXT.test(text) || !ALLOWED_TEXT.test(text)) {
    return error("Chỉ có thể đọc đoạn văn ngắn bằng chữ Lào.", 400);
  }

  try {
    const user = await fetch(`${supabase}/auth/v1/user`, {
      headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: auth },
      signal: AbortSignal.timeout(6000),
    });
    if (user.status === 401 || user.status === 403) return error("Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.", 401);
    if (!user.ok) return error("Chưa kiểm tra được phiên đăng nhập.", 502);

    const speech = await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
      method: "POST",
      headers: {
        "Ocp-Apim-Subscription-Key": env.AZURE_SPEECH_KEY,
        "Content-Type": "application/ssml+xml",
        "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3",
        "User-Agent": "LaoLearningApp",
      },
      body: `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="lo-LA"><voice name="${AZURE_VOICE}"><prosody rate="-12%">${text}</prosody></voice></speak>`,
      signal: AbortSignal.timeout(12000),
    });
    if (!speech.ok || !speech.body) return error("Chưa tạo được giọng đọc tiếng Lào. Hãy thử lại sau.", 502);
    return new Response(speech.body, {
      headers: { "Content-Type": "audio/mpeg", "Cache-Control": "private, no-store" },
    });
  } catch {
    return error("Kết nối giọng đọc tiếng Lào bị gián đoạn. Hãy thử lại.", 502);
  }
}

function error(message, status) {
  return Response.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}
