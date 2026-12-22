
const fs = require("fs");
const assert = require("assert");
const path = require("path");

const { createPost } = require("../src/agents/copywriter");
const { reviewPost } = require("../src/agents/editor");
const { checkFacts } = require("../src/agents/fact-checker");

const ROOT = path.join(__dirname, "..");
const DRAFTS_DIR = path.join(ROOT, "drafts");

async function testContentPipeline() {
  let draftFile = null;
  let reviewedFile = null;
  let editorReport = null;
  let factCheckReport = null;

  try {
    console.log("\n========== CONTENT PIPELINE TEST ==========\n");

    fs.mkdirSync(DRAFTS_DIR, { recursive: true });

    const topic = `Тестовая публикация ${Date.now()}`;

    const context = {
      date: "2026-11-09",
      occasionId: "test-sobr-day",
      contentFormat: "поздравительная публикация",
      angle: "уважительный и информативный",
      sources: [
        {
          sourceId: "test:1",
          title: "Тестовый источник",
          url: "https://example.com",
          extract:
            "9 ноября отмечается День специальных отрядов быстрого реагирования."
        }
      ]
    };

    // 1. COPYWRITER

    console.log("1. COPYWRITER");

    const copywriterResult = await createPost({
      topic,
      platform: "vk",
      context,
      testResult: {
        text: "Сегодня важная памятная дата. Поздравляем всех причастных!",
        provider: "test",
        model: "mock"
      }
    });

    draftFile = copywriterResult.file;

    assert.ok(fs.existsSync(draftFile), "Черновик Copywriter создан");
    assert.strictEqual(copywriterResult.provider, "test");

    console.log("✅ Copywriter создал публикацию");

    // 2. EDITOR

    console.log("\n2. EDITOR");

    const revisedText =
      "9 ноября отмечается День специальных отрядов быстрого реагирования.";

    const editorResult = await reviewPost(
      draftFile,
      context,
      {
        provider: "test",
        model: "mock",
        review: {
          score: 9,
          decision: "approved",
          issues: [],
          fact_check_required: true,
          revised_text: revisedText
        }
      }
    );

    reviewedFile = editorResult.file;
    editorReport = editorResult.report;

    assert.ok(fs.existsSync(reviewedFile), "Файл редактора создан");
    assert.ok(fs.existsSync(editorReport), "Отчёт редактора создан");
    assert.strictEqual(editorResult.decision, "approved");

    console.log("✅ Editor получил черновик");
    console.log("✅ Editor подготовил исправленный текст");

    // 3. FACT CHECKER

    console.log("\n3. FACT CHECKER");

    const factCheckResult = await checkFacts({
      post: editorResult.revised_text,
      context,
      testResult: {
        provider: "test",
        model: "mock",
        review: {
          claims: [
            {
              claim: revisedText,
              status: "supported",
              sourceId: "test:1",
              evidence: revisedText,
              explanation: "Утверждение подтверждается источником."
            }
          ],
          summary: "Фактическое утверждение подтверждено источником."
        }
      }
    });

    factCheckReport = factCheckResult.report;

    assert.ok(
      fs.existsSync(factCheckReport),
      "Отчёт Fact Checker создан"
    );

    assert.strictEqual(
      factCheckResult.status,
      "supported_by_sources"
    );

    assert.strictEqual(
      factCheckResult.counts.supported,
      1
    );

    console.log("✅ Fact Checker получил текст редактора");
    console.log("✅ Утверждение подтверждено источником");

    // 4. FINAL RESULT

    console.log("\n========== ИТОГ ==========\n");

    console.log("Copywriter:", copywriterResult.provider);
    console.log("Editor:", editorResult.provider);
    console.log("Fact Checker:", factCheckResult.provider);
    console.log("Editor decision:", editorResult.decision);
    console.log("Fact Check status:", factCheckResult.status);

    console.log("\n🎉 ИНТЕГРАЦИОННЫЙ ТЕСТ ПРОЙДЕН!");
    console.log("Все три агента успешно передали результаты друг другу.");
    console.log("AI API не вызывался.");

  } finally {
    for (const file of [
      draftFile,
      reviewedFile,
      editorReport,
      factCheckReport
    ]) {
      if (file && fs.existsSync(file)) {
        fs.unlinkSync(file);
      }
    }

    console.log("\n🧹 Временные файлы теста очищены");
  }
}

testContentPipeline().catch(error => {
  console.error("\n❌ Ошибка интеграционного теста:", error);
  process.exitCode = 1;
});
