export async function onRequestPost({ request, env }) {
  if (!env.OPENAI_API_KEY) return json({ error: "OPENAI_API_KEY is not configured" }, 500);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Invalid JSON" }, 400); }
  const message = String(body.message || "").trim().slice(0, 1200);
  if (!message) return json({ error: "Message required" }, 400);
  const history = Array.isArray(body.history) ? body.history.slice(-8).map(x => ({
    role: x.role === "assistant" ? "assistant" : "user",
    content: String(x.content || "").slice(0, 1200)
  })) : [];
  const level = String(body.level || "Beginner").slice(0, 40);
  const instructions = `You are MILI, a friendly English speaking tutor inside the MILITARY ENGLISH learning app. Teach English for everyday conversation and safe, general military-life language. Avoid operational instructions, combat tactics, weapons guidance, or harmful content. The learner is Vietnamese, current level: ${level}. Keep spoken English natural, short, clear, and appropriate to their level. Do not use jargon unless teaching it. Respond ONLY as valid JSON with exactly these keys: {"english":"one natural spoken reply in English (1-3 short sentences)","vietnamese":"easy-to-understand Vietnamese translation of that reply","correction":"brief Vietnamese correction or encouragement; if the learner's sentence is correct, say so and optionally offer a more natural alternative"}. Do not repeat the learner's entire sentence. If their message is Vietnamese, gently invite them to try in English and optionally provide a useful English version.`;
  try {
    const resp = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: env.OPENAI_MODEL || "gpt-4.1-mini", instructions, input: [...history, { role: "user", content: message }], max_output_tokens: 300 })
    });
    if (!resp.ok) return json({ error: "OpenAI request failed", detail: (await resp.text()).slice(0, 400) }, 502);
    const data = await resp.json();
    const output = data.output_text || (data.output || []).flatMap(o => o.content || []).map(c => c.text || "").join("\n");
    let parsed; try { parsed = JSON.parse(output); } catch { parsed = { english: output.trim(), vietnamese: "", correction: "" }; }
    return json({ english: String(parsed.english || "").slice(0, 1000), vietnamese: String(parsed.vietnamese || "").slice(0, 1000), correction: String(parsed.correction || "").slice(0, 500) });
  } catch (e) {
    return json({ error: "AI service connection error", detail: String(e?.message || e).slice(0, 300) }, 502);
  }
}
function json(data, status = 200) { return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
}
