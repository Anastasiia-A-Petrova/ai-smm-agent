const fs = require("fs");
const path = require("path");
const { generate } = require("../ai/ai-router");

const ROOT = path.join(__dirname, "../..");
const PROMPTS_DIR = path.join(ROOT, "prompts");
const DRAFTS_DIR = path.join(ROOT, "drafts");

function readPrompt(filename) {
  return fs.readFileSync(
    path.join(PROMPTS_DIR, filename),
    "utf8"
  ).trim();
}

function extractPost(content) {
  const sections = content.split(/\r?\n---\r?\n/);

  if (sections.length < 2) {
    throw new Error("Не удалось извлечь текст публикации из черновика");
  }

  return sections[1].trim();
}

function parseJson(text) {
  const cleaned = text
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");

  if (start === -1 || end === -1) {
    throw new Error("Редактор вернул ответ не в формате JSON");
  }

  return JSON.parse(cleaned.slice(start, end + 1));
}

async function reviewPost(filePath, context = null, testResult = null) {
  if (!filePath) {
    throw new Error("Не указан путь к черновику");
  }

  const absolutePath = path.resolve(filePath);

  if (!fs.existsSync(absolutePath)) {
    throw new Error(`Черновик не найден: ${absolutePath}`);
  }

  const content = fs.readFileSync(absolutePath, "utf8");
  const post = extractPost(content);

  const brand = readPrompt("brand.md");
  const audience = readPrompt("audience.md");
  const style = readPrompt("writing-style.md");

    let editorialContext = "";

    if (context) {
      editorialContext = `
  РЕДАКЦИОННЫЙ ПЛАН:

  Дата повода:
  ${context.date || "Не указана"}

  Формат публикации:
  ${context.contentFormat || "Не указан"}

  Угол подачи:
  ${context.angle || "Не указан"}

  Обоснование выбора темы:
  ${context.audienceRelevance || "Не указано"}

  Описание повода:
  ${context.description || "Не указано"}

  Подтверждённые источники:
  ${JSON.stringify(context.sources || [], null, 2)}

  ПРАВИЛА ПРОВЕРКИ КОНТЕКСТА:
  - Сверяй фактические утверждения публикации с переданными источниками.
  - Не считай утверждение достоверным только потому, что оно присутствует в публикации.
  - Не добавляй сведения, отсутствующие в исходных материалах.
  - Если источник не подтверждает утверждение, укажи это в issues.
  - Если источники противоречат друг другу, укажи противоречие.
  - Проверяй соответствие текста выбранному формату и углу подачи.
  - Не приписывай аудитории мнения, убеждения и предпочтения без оснований.
  - Если факт нельзя подтвердить, не маскируй неопределённость уверенной формулировкой.
  `;
    }

  const prompt = `
Ты — строгий, но конструктивный редактор SMM-проекта «ЕСТЬ ПОВОД!».

ТВОЯ ЗАДАЧА:
Проверить публикацию и подготовить улучшенную версию.

ИНФОРМАЦИЯ О БРЕНДЕ:
${brand}

ЦЕЛЕВАЯ АУДИТОРИЯ:
${audience}

СТИЛЬ:
${style}

${editorialContext}

ИСХОДНАЯ ПУБЛИКАЦИЯ:
${post}

ПРОВЕРЬ:
1. Соответствие позиционированию проекта.
2. Понятность и уместность текста для аудитории проекта 45–65 лет.
3. Соответствие редакционному плану, если он передан.
4. Соответствие выбранному формату публикации.
5. Соблюдение угла подачи.
6. Достоверность фактических утверждений относительно переданных источников.
7. Отсутствие неподтверждённых исторических сведений, дат, названий и статистики.
8. Естественность и выразительность языка.
9. Отсутствие повторов, штампов и нейросетевых оборотов.
10. Грамотность и читаемость.
11. Уместность рекламных упоминаний.
12. Соответствие площадке.

ВАЖНЫЕ ПРАВИЛА:
- Не выдумывай факты.
- Не добавляй неподтверждённые сведения.
- Сохраняй все URL из исходной публикации без изменений.
- Не добавляй новые ссылки.
- Не превращай текст в навязчивую рекламу.
- Если текст хороший, не переписывай его ради изменений.
- Если обнаружены сомнительные факты, укажи это в замечаниях.
- Оценка должна быть честной, а не завышенной.
- Для русскоязычной публикации используй кириллицу. Не допускай случайных латинских букв внутри русских слов и предложений.
- Исключения: URL, официальные названия брендов и общепринятые иностранные названия.
- Если указываешь стилистическую проблему, обязательно исправь её в revised_text.
- Избегай избитых выражений, банальных метафор и типичных нейросетевых оборотов.
- Не используй искусственные примеры семейных отношений, если они не нужны для темы.
- Не ставь approved, если в тексте остались обнаруженные тобой ошибки или неисправленные замечания.
- Не завышай оценку: 9–10 баллов — только для действительно качественного, практически готового к публикации текста.
- Если передан редакционный план, он является обязательным ориентиром.
- Не меняй смысл публикации и выбранный угол подачи без необходимости.
- Не исправляй фактические ошибки догадками.
- Если обнаружено неподтверждённое утверждение, постарайся удалить его или сформулировать осторожнее.
- fact_check_required = true, если остались факты, которые требуют ручной проверки.
- Если обнаружена существенная фактическая ошибка, которую нельзя надёжно исправить по источникам, decision должен быть needs_revision.
- Не ставь approved, если существенные замечания остались неисправленными.

ВЕРНИ ТОЛЬКО JSON С ТАКОЙ СТРУКТУРОЙ:

{
  "score": 8,
  "decision": "approved",
  "issues": ["Замечание 1"],
  "fact_check_required": false,
  "revised_text": "Полный исправленный текст публикации"
}

decision может быть только:
- "approved" — текст можно передавать на ручное одобрение.
- "needs_revision" — публикация требует дополнительной работы.

Оценка от 1 до 10.
revised_text должен содержать полную публикацию с заголовком.
`;

  console.log("\n🔎 Editor Agent");
  console.log("Проверяем публикацию...");

  const result = testResult || await generate(prompt);

  const review = testResult
    ? testResult.review
    : parseJson(result.text);

  if (
    !Number.isInteger(review.score) ||
    review.score < 1 ||
    review.score > 10 ||
    !["approved", "needs_revision"].includes(review.decision) ||
    !Array.isArray(review.issues) ||
    typeof review.revised_text !== "string" ||
    !review.revised_text.trim() ||
    typeof review.fact_check_required !== "boolean"
  ) {
    throw new Error("Редактор вернул некорректную структуру результата");
  }

  // Фактическая проверка пока требует участия человека.
  if (context) {
    review.fact_check_required = true;
  }

  const reviewedContent = content.replace(
    post,
    review.revised_text.trim()
  );

  const reviewedPath = path.join(
    DRAFTS_DIR,
    `reviewed-${path.basename(absolutePath)}`
  );

  const reportPath = reviewedPath.replace(/\.md$/i, "-review.json");

  fs.writeFileSync(reviewedPath, reviewedContent, "utf8");

  fs.writeFileSync(
    reportPath,
    JSON.stringify({
      ...review,
      provider: result.provider,
      model: result.model,
      reviewedAt: new Date().toISOString(),
      source: path.basename(absolutePath)
    }, null, 2),
    "utf8"
  );

  console.log("\n========== РЕЗУЛЬТАТ ПРОВЕРКИ ==========");
  console.log(`Оценка: ${review.score}/10`);
  console.log(`Решение: ${review.decision}`);
  console.log(`Нужна проверка фактов: ${review.fact_check_required ? "Да" : "Нет"}`);
  console.log(`Провайдер: ${result.provider}`);
  console.log("\nЗамечания:");

  if (review.issues.length) {
    review.issues.forEach((issue, index) => {
      console.log(`${index + 1}. ${issue}`);
    });
  } else {
    console.log("Замечаний нет");
  }

  console.log("\nИсправленная публикация:");
  console.log(review.revised_text);

  console.log("\nФайлы сохранены:");
  console.log(reviewedPath);
  console.log(reportPath);

  return {
    ...review,
    provider: result.provider,
    model: result.model,
    file: reviewedPath,
    report: reportPath
  };
}

module.exports = { reviewPost };
