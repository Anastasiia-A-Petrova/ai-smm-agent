const fs = require("fs");
const path = require("path");
const { reviewPost } = require("../src/agents/editor");

const ROOT = path.join(__dirname, "..");
const DRAFTS_DIR = path.join(ROOT, "drafts");

async function main() {
  fs.mkdirSync(DRAFTS_DIR, { recursive: true });

  const sourcePath = path.join(
    DRAFTS_DIR,
    `editor-test-${Date.now()}.md`
  );

  const sourceContent = `# Тестовая публикация

**Площадка:** ВКонтакте

---

Исходный тестовый текст публикации.

---

Дополнительная информация.
`;

  const testResult = {
    provider: "test",
    model: "mock",
    review: {
      score: 8,
      decision: "approved",
      issues: [],
      fact_check_required: false,
      revised_text: "Исправленный тестовый текст публикации."
    }
  };

  let result;

  try {
    fs.writeFileSync(sourcePath, sourceContent, "utf8");

    result = await reviewPost(sourcePath, null, testResult);

    if (!fs.existsSync(result.file)) {
      throw new Error("Файл отредактированной публикации не создан");
    }

    if (!fs.existsSync(result.report)) {
      throw new Error("Отчёт редактора не создан");
    }

    const reviewedContent = fs.readFileSync(result.file, "utf8");
    const report = JSON.parse(
      fs.readFileSync(result.report, "utf8")
    );

    if (!reviewedContent.includes(testResult.review.revised_text)) {
      throw new Error("Исправленный текст отсутствует в публикации");
    }

    if (report.decision !== "approved") {
      throw new Error("Решение редактора сохранено неверно");
    }

    console.log("ТЕСТ РЕДАКТОРА ПРОЙДЕН");
    console.log("Файл публикации создан:", fs.existsSync(result.file));
    console.log("Отчёт создан:", fs.existsSync(result.report));
    console.log("Решение:", report.decision);
    console.log("Провайдер:", report.provider);
    console.log("API не вызывался.");
  } finally {
    for (const file of [
      sourcePath,
      result?.file,
      result?.report
    ]) {
      if (file && fs.existsSync(file)) {
        fs.unlinkSync(file);
      }
    }
  }
}

main().catch(error => {
  console.error("Ошибка теста:", error.message);
  process.exitCode = 1;
});