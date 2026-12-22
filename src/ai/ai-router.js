
const { generateWithGemini } = require("./providers/gemini");
const { generateWithGroq } = require("./providers/groq");

// Ограничения Gemini
const MIN_GEMINI_INTERVAL_MS = 6000;
const GEMINI_COOLDOWN_MS = 60_000;

let nextGeminiRequestAt = 0;
let geminiCooldownUntil = 0;
let geminiQueue = Promise.resolve();

function wait(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function isRateLimitError(error) {
  const message = error?.message || "";

  let details = {};

  try {
    details = JSON.parse(message);
  } catch {}

  const status = Number(
    error?.status ??
    error?.statusCode ??
    error?.code ??
    details?.error?.code
  );

  return (
    status === 429 ||
    /RESOURCE_EXHAUSTED|rate.?limit|quota exceeded/i.test(message)
  );
}

// Последовательная очередь запросов к Gemini
function generateWithGeminiLimited(prompt) {
  const request = geminiQueue.then(async () => {
    if (Date.now() < geminiCooldownUntil) {
      throw new Error("Gemini временно на паузе после превышения лимита");
    }

    const delay = Math.max(
      0,
      nextGeminiRequestAt - Date.now()
    );

    if (delay > 0) {
      await wait(delay);
    }

    nextGeminiRequestAt = Date.now() + MIN_GEMINI_INTERVAL_MS;

    try {
      return await generateWithGemini(prompt);
    } catch (error) {
      if (isRateLimitError(error)) {
        geminiCooldownUntil = Date.now() + GEMINI_COOLDOWN_MS;
        console.log("⏳ Gemini: пауза 60 секунд после ошибки 429");
      }

      throw error;
    }
  });

  geminiQueue = request.catch(() => {});

  return request;
}

async function generate(prompt) {
  if (!prompt || !prompt.trim()) {
    throw new Error("Пустой запрос к ИИ");
  }

  console.log("\n🤖 AI Router: начинаем генерацию");
  console.log("1. Пробуем Gemini...");

  try {
    const result = await generateWithGeminiLimited(prompt);

    console.log("✅ Ответ получен от Gemini");

    return result;
  } catch (geminiError) {
    console.error("⚠️ Gemini недоступен:", geminiError.message);
    console.log("2. Переключаемся на Groq...");
  }

  try {
    const result = await generateWithGroq(prompt);

    console.log("✅ Ответ получен от Groq");

    return result;
  } catch (groqError) {
    console.error("❌ Groq тоже недоступен:", groqError.message);

    throw new Error(
      "Все AI-провайдеры недоступны. Gemini и Groq не смогли выполнить запрос."
    );
  }
}

module.exports = { generate };
