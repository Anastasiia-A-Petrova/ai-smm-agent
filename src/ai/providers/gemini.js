const { GoogleGenAI } = require("@google/genai");

async function generateWithGemini(prompt) {
  const apiKey = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

  if (!apiKey) {
    throw new Error("GEMINI_API_KEY не настроен");
  }

  const ai = new GoogleGenAI({ apiKey });

  const response = await ai.models.generateContent({
    model,
    contents: prompt
  });

  const text = response.text;

  if (!text || !text.trim()) {
    throw new Error("Gemini вернул пустой ответ");
  }

  return {
    text: text.trim(),
    provider: "Gemini",
    model
  };
}

module.exports = { generateWithGemini };
