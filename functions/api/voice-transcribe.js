export async function onRequestPost({ request, env }) {
  if (!env.OPENAI_API_KEY) return json({ error: "Voice transcription is not configured", detail: "Cloudflare Pages thiếu OPENAI_API_KEY." }, 500);
  let form;
  try { form = await request.formData(); }
  catch { return json({ error: "Invalid audio upload", detail: "Không đọc được tệp âm thanh gửi lên." }, 400); }

  const audio = form.get("audio");
  const language = String(form.get("language") || "en").toLowerCase();
  if (!(audio instanceof File) || !audio.size) return json({ error: "Audio required", detail: "Không nhận được đoạn ghi âm." }, 400);
  if (audio.size > 15 * 1024 * 1024) return json({ error: "Audio too large", detail: "Đoạn ghi quá dài; hãy nói tối đa khoảng một phút." }, 413);
  if (!["en", "lo", "vi"].includes(language)) return json({ error: "Unsupported language" }, 400);

  const upload = new FormData();
  upload.append("file", audio, audio.name || "speech.webm");
  upload.append("model", "gpt-transcribe");
  const prompts = {
    lo: "ກະລຸນາຖອດສຽງພາສາລາວເປັນອັກສອນລາວ. ຢ່າແປເປັນພາສາອື່ນ.",
    en: "Transcribe the spoken English faithfully in English.",
    vi: "Chép lại chính xác lời nói tiếng Việt bằng tiếng Việt."
  };
  upload.append("prompt", prompts[language]);
  upload.append("response_format", "json");
  try {
    const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: "Bearer " + env.OPENAI_API_KEY },
      body: upload
    });
    if (!response.ok) return json({ error: "Transcription failed", detail: (await response.text()).slice(0, 400) }, 502);
    const result = await response.json();
    const text = String(result.text || "").trim().slice(0, 1200);
    return text ? json({ text }) : json({ error: "No speech recognized", detail: "Không nhận ra lời nói. Hãy nói rõ hơn rồi thử lại." }, 422);
  } catch (error) {
    return json({ error: "Transcription service unavailable", detail: String(error?.message || error).slice(0, 300) }, 502);
  }
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
}
