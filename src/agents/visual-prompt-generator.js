const fs = require("fs");
const path = require("path");
const { generate } = require("../ai/ai-router");

const ROOT = path.join(__dirname, "../..");
const PROMPTS_DIR = path.join(ROOT, "prompts");

function readPrompt(filename) {
  return fs.readFileSync(
    path.join(PROMPTS_DIR, filename),
    "utf8"
  ).replace(/^\uFEFF/, "").trim();
}

function extractPost(content) {
  const sections = content.split(/\r?\n---\r?\n/);

  if (sections.length < 2) {
    throw new Error("Не удалось извлечь текст публикации");
  }

  return sections[1].trim();
}

async function createVisualPrompt(draftFile) {
  if (!draftFile) {
    throw new Error("Не указан путь к публикации");
  }

  const absolutePath = path.resolve(ROOT, draftFile);

  if (!fs.existsSync(absolutePath)) {
    throw new Error(`Файл публикации не найден: ${absolutePath}`);
  }

  const content = fs.readFileSync(absolutePath, "utf8");
  const post = extractPost(content);

  if (!post) {
    throw new Error("Текст публикации пустой");
  }

  const visualInstructions = readPrompt("visual-creator.md");

  const prompt = `
${visualInstructions}

ТЕКСТ ОДОБРЕННОЙ ПУБЛИКАЦИИ:

${post}

Создай один визуальный промпт, точно соответствующий содержанию публикации.
`;

  console.log("\n🎨 Visual Prompt Generator");
  console.log("Подготавливаем описание изображения...");

  const result = await generate(prompt);
  const visualPrompt = result.text?.trim();

  if (!visualPrompt) {
    throw new Error("ИИ не вернул промпт для изображения");
  }

  if (visualPrompt.length > 2048) {
    throw new Error("Промпт превышает ограничение Cloudflare в 2048 символов");
  }

  return {
    prompt: visualPrompt,
    provider: result.provider,
    model: result.model
  };
}

module.exports = {
  createVisualPrompt,
  extractPost
};
