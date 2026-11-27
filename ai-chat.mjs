export default async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const key = process.env.OPENAI_API_KEY;
  if (!key) return Response.json({ error: "OPENAI_API_KEY is not configured" }, { status: 500 });
  let body;
  try { body = await req.json(); } catch { return Response.json({ error: "Invalid JSON" }, { status: 400 }); }
  const message = String(body.message || "").trim().slice(0, 1200);
  if (!message) return Response.json({ error: "Message required" }, { status: 400 });
  const history = Array.isArray(body.history) ? body.history.slice(-8).map(x => ({
    role: x.role === "assistant" ? "assistant" : "user",
    content: String(x.content || "").slice(0, 1200)
  })) : [];
  const level = String(body.level || "Beginner").slice(0, 40);
  const instructions = `You are MILI, a friendly English speaking tutor inside the MILITARY ENGLISH learning app.
Teach English for everyday conversation and safe, general military-life language. Avoid operational instructions, combat tactics, weapons guidance, or harmful content.
The learner is Vietnamese, current level: ${level}. Keep your spoken English natural, short, clear, and appropriate to their level. Do not use jargon unless teaching it.
Respond ONLY as valid JSON with exactly these keys:
{"english":"one natural spoken reply in English (1-3 short sentences)","vietnamese":"easy-to-understand Vietnamese translation of that reply","correction":"brief Vietnamese correction or encouragement; if the learner's sentence is correct, say so and optionally offer a more natural alternative"}
Do not repeat the learner's entire sentence. If their message is Vietnamese, gently invite them to try in English and optionally provide a useful English version.`;
  const input = [...history, { role: "user", content: message }];
  const resp = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { "Authorization": `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: process.env.OPENAI_MODEL || "gpt-4.1-mini", instructions, input, max_output_tokens: 300 })
  });
  if (!resp.ok) {
    const detail = await resp.text();
    return Response.json({ error: "OpenAI request failed", detail: detail.slice(0, 500) }, { status: 502 });
  }
  const data = await resp.json();
  const text = data.output_text || (data.output || []).flatMap(o => o.content || []).map(c => c.text || "").join("\n");
  let parsed;
  try { parsed = JSON.parse(text); } catch {
    parsed = { english: text.trim(), vietnamese: "", correction: "" };
  }
  return Response.json({
    english: String(parsed.english || "").slice(0, 1000),
    vietnamese: String(parsed.vietnamese || "").slice(0, 1000),
    correction: String(parsed.correction || "").slice(0, 500)
  });
};
