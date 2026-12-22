const Groq = require("groq-sdk");

async function generateWithGroq(prompt) {
  const apiKey = process.env.GROQ_API_KEY;
  const model = process.env.GROQ_MODEL || "openai/gpt-oss-20b";

  if (!apiKey) {
    throw new Error("GROQ_API_KEY не настроен");
  }

  const groq = new Groq({ apiKey });

  const response = await groq.chat.completions.create({
    model,
    messages: [
      {
        role: "user",
        content: prompt
      }
    ]
  });

  const text = response.choices?.[0]?.message?.content;

  if (!text || !text.trim()) {
    throw new Error("Groq вернул пустой ответ");
  }

  return {
    text: text.trim(),
    provider: "Groq",
    model
  };
}

module.exports = { generateWithGroq };
