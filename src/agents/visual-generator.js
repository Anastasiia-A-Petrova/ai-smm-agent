const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "../..");
const GENERATED_DIR = path.join(ROOT, "visuals", "generated");

const MODEL = "@cf/black-forest-labs/flux-1-schnell";

function ensureDirectories() {
  fs.mkdirSync(GENERATED_DIR, { recursive: true });
}

async function generateImage(prompt, taskId) {
  if (!prompt || typeof prompt !== "string" || !prompt.trim()) {
    throw new Error("Пустой промпт для генерации изображения");
  }

  if (prompt.length > 2048) {
    throw new Error("Промпт превышает ограничение Cloudflare в 2048 символов");
  }

  if (!taskId || !/^[a-zA-Z0-9_-]+$/.test(taskId)) {
    throw new Error("Некорректный идентификатор визуальной задачи");
  }

  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const apiToken = process.env.CLOUDFLARE_API_TOKEN;

  if (!accountId || !apiToken) {
    throw new Error("Не найдены настройки Cloudflare в .env");
  }

  ensureDirectories();

  const imagePath = path.join(GENERATED_DIR, `${taskId}.jpg`);

  if (fs.existsSync(imagePath)) {
    throw new Error(`Изображение для задачи уже существует: ${taskId}`);
  }

  const url =
    `https://api.cloudflare.com/client/v4/accounts/${accountId}` +
    `/ai/run/${MODEL}`;

  console.log(`Генерация изображения: ${taskId}`);

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${apiToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      prompt: prompt.trim()
    }),
    signal: AbortSignal.timeout(180000)
  });

  const responseText = await response.text();

  let data;

  try {
    data = JSON.parse(responseText);
  } catch {
    throw new Error(
      `Cloudflare вернул некорректный ответ. HTTP ${response.status}`
    );
  }

  if (!response.ok || data.success !== true) {
    const details = (data.errors || [])
      .map(error => error.message)
      .join("; ");

    throw new Error(
      `Ошибка Cloudflare HTTP ${response.status}: ${details || "неизвестная ошибка"}`
    );
  }

  const imageBase64 = data.result?.image;

  if (
    typeof imageBase64 !== "string" ||
    !imageBase64 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(imageBase64)
  ) {
    throw new Error("Cloudflare не вернул корректное изображение");
  }

  const imageBuffer = Buffer.from(imageBase64, "base64");

  if (
    imageBuffer.length < 4 ||
    imageBuffer[0] !== 0xFF ||
    imageBuffer[1] !== 0xD8 ||
    imageBuffer[2] !== 0xFF
  ) {
    throw new Error("Полученные данные не являются корректным JPEG");
  }

  fs.writeFileSync(imagePath, imageBuffer, { flag: "wx" });

  console.log(`Изображение сохранено: ${imagePath}`);

  return {
    taskId,
    model: MODEL,
    imagePath,
    createdAt: new Date().toISOString()
  };
}

module.exports = {
  generateImage
};
