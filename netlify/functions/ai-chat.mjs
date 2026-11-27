export default async (request) => {
  if (request.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json" }
    });
  }

  if (!process.env.OPENAI_API_KEY) {
    return new Response(JSON.stringify({
      error: "Chưa cấu hình OPENAI_API_KEY trên Netlify"
    }), {
      status: 500,
      headers: { "Content-Type": "application/json" }
    });
  }

  let body;

  try {
    body = await request.json();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON" }), {
      status: 400,
      headers: { "Content-Type": "application/json" }
    });
  }

  const message = String(body.message || "").trim();

  if (!message) {
    return new Response(JSON.stringify({ error: "Message is empty" }), {
      status: 400,
      headers: { "Content-Type": "application/json" }
    });
  }

  const history = Array.isArray(body.history) ? body.history.slice(-8) : [];

  const instructions = `
You are MILI, a friendly AI English tutor in the Military English learning app.

Teach English to Vietnamese learners from beginner to advanced.
Use simple, natural English appropriate to the learner's level.
When the learner speaks English:
- Reply naturally in English.
- Provide a Vietnamese translation.
- Correct important mistakes gently.
- Keep answers short and suitable for voice conversation.

You may teach general English and non-operational military vocabulary,
ranks, greetings, classroom English, daily conversation and professional communication.

Do not provide instructions for weapons, combat tactics, violence or dangerous activities.

Return ONLY valid JSON:
{
  "english": "Your English response",
  "vietnamese": "Vietnamese translation",
  "correction": "Correction if needed, otherwise empty string"
}
`;

  try {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${process.env.OPENAI_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
        instructions,
        input: [
          ...history.map(item => ({
            role: item.role === "assistant" ? "assistant" : "user",
            content: item.content
          })),
          {
            role: "user",
            content: message
          }
        ]
      })
    });

    const data = await response.json();

    if (!response.ok) {
      return new Response(JSON.stringify({
        error: data.error?.message || "OpenAI API error"
      }), {
        status: response.status,
        headers: { "Content-Type": "application/json" }
      });
    }

    const text = data.output_text || "";

    let result;

    try {
      result = JSON.parse(text);
    } catch {
      result = {
        english: text,
        vietnamese: "",
        correction: ""
      };
    }

    return new Response(JSON.stringify(result), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*"
      }
    });

  } catch (error) {
    return new Response(JSON.stringify({
      error: error.message || "Server error"
    }), {
      status: 500,
      headers: { "Content-Type": "application/json" }
    });
  }
};
