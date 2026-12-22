const fs = require("fs");
const path = require("path");
const { generate } = require("../ai/ai-router");

const ROOT = path.join(__dirname, "../..");
const PROMPTS_DIR = path.join(ROOT, "prompts");
const DRAFTS_DIR = path.join(ROOT, "drafts");

const PLATFORMS = {
  vk: {
    name: "ВКонтакте",
    instructions: `
- Подготовь полноценную публикацию для сообщества.
- Используй абзацы, удобные для чтения.
- Можно добавить уместные эмодзи.
- В конце предложи читателям обсудить тему.
- Хештеги: 3–5 штук.
`
  },

  ok: {
    name: "Одноклассники",
    instructions: `
- Пиши тепло, понятно и по-человечески.
- Избегай молодёжного сленга и сложных оборотов.
- Делай текст удобным для чтения с телефона.
- В конце задай простой вопрос читателям.
- Хештеги: 2–4 штуки.
`
  },

  telegram: {
    name: "Telegram",
    instructions: `
- Сделай текст живым и содержательным.
- Используй короткие абзацы.
- Не перегружай эмодзи.
- В конце добавь естественный призыв к обсуждению.
- Хештеги необязательны.
`
  },

  max: {
    name: "MAX",
    instructions: `
- Подготовь самостоятельную публикацию для канала MAX.
- Пиши естественно и доброжелательно.
- Используй короткие абзацы.
- Не перегружай текст эмодзи.
- В конце добавь уместный вопрос читателям.
`
  }
};

function readPrompt(filename) {
  const file = path.join(PROMPTS_DIR, filename);

  if (!fs.existsSync(file)) {
    throw new Error(`Не найден файл промпта: ${filename}`);
  }

  return fs.readFileSync(file, "utf8").trim();
}


function createPrompt(topic, platform, context = null) {
  const brand = readPrompt("brand.md");
  const audience = readPrompt("audience.md");
  const style = readPrompt("writing-style.md");

  let editorialContext = "";

  if (context) {
    editorialContext = `
РЕДАКЦИОННЫЙ ПЛАН:

Формат публикации:
${context.contentFormat || "Не указан"}

Угол подачи:
${context.angle || "Не указан"}

Почему тема интересна аудитории:
${context.audienceRelevance || "Не указано"}

Описание повода:
${context.description || "Не указано"}

Подтверждённые источники:
${JSON.stringify(context.sources || [], null, 2)}

Дополнительные ограничения:
- Используй источники как справочный материал.
- Не добавляй факты, которых нет в описании или источниках.
- Не придумывай исторические обстоятельства.
- Соблюдай выбранный угол подачи.
- Не превращай информационную публикацию в поздравление, если это не соответствует формату.
`;
  }

  return `
Ты — профессиональный SMM-копирайтер проекта «ЕСТЬ ПОВОД!».

ИНФОРМАЦИЯ О ПРОЕКТЕ:
${brand}

ЦЕЛЕВАЯ АУДИТОРИЯ:
${audience}

СТИЛЬ КОММУНИКАЦИИ:
${style}

ПЛОЩАДКА:
${platform.name}

ТРЕБОВАНИЯ ПЛОЩАДКИ:
${platform.instructions}

ТЕМА ПУБЛИКАЦИИ:
${topic}

${editorialContext}

ЗАДАНИЕ:
Напиши готовую публикацию для указанной площадки.

ПРАВИЛА:
1. Не выдумывай исторические факты, даты и статистику.
2. Не выдавай предположения за достоверную информацию.
3. Не используй искусственные рекламные формулировки.
4. Не повторяй одну мысль разными словами.
5. Не упоминай искусственный интеллект и генерацию текста.
6. Не добавляй пояснения о своей работе.
7. Верни только текст публикации с заголовком.
`;
}

function createFilename(
  topic,
  platformKey,
  date = new Date().toISOString().slice(0, 10)
) {

  const slug = topic
    .toLowerCase()
    .replace(/[^a-zа-яё0-9]+/gi, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 50);

  return `${date}-${platformKey}-${slug || "post"}.md`;
}

async function createPost({
  topic,
  platform: platformKey,
  context = null,
  testResult = null
}) {
  if (!topic || !topic.trim()) {
    throw new Error("Не указана тема публикации");
  }

  const platform = PLATFORMS[platformKey];

  if (!platform) {
    throw new Error(
      `Неизвестная площадка: ${platformKey}. Доступны: ${Object.keys(PLATFORMS).join(", ")}`
    );
  }

  console.log(`\n✍️ Copywriter Agent`);
  console.log(`Тема: ${topic}`);
  console.log(`Площадка: ${platform.name}`);

  const prompt = createPrompt(topic.trim(), platform, context);

  const result = testResult || await generate(prompt);

  fs.mkdirSync(DRAFTS_DIR, { recursive: true });

  const baseFilename = createFilename(
    topic,
    platformKey,
    context?.date
  );

  const extension = path.extname(baseFilename);
  const baseName = path.basename(baseFilename, extension);

  let filename = baseFilename;
  let outputPath = path.join(DRAFTS_DIR, filename);
  let version = 2;

  while (fs.existsSync(outputPath)) {
    filename = `${baseName}-${version}${extension}`;
    outputPath = path.join(DRAFTS_DIR, filename);
    version++;
  }

  const content = `# ${topic}

**Площадка:** ${platform.name}

**Дата создания:** ${new Date().toLocaleString("ru-RU")}

**Статус:** Ожидает проверки

**AI-провайдер:** ${result.provider}

**Модель:** ${result.model}

---

${result.text}

---

*Черновик подготовлен SMM-агентом «ЕСТЬ ПОВОД!»*
`;

  fs.writeFileSync(outputPath, content, "utf8");

  console.log("\n✅ Черновик сохранён!");
  console.log(`Файл: ${outputPath}`);

  return {
    ...result,
    platform: platformKey,
    file: outputPath
  };
}

module.exports = { createPost, PLATFORMS };
