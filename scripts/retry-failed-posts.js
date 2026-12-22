require("dotenv").config();

const fs = require("fs");
const path = require("path");

const { createPlannedPost } = require("./create-planned-post");

const ROOT = path.join(__dirname, "..");
const REPORT_DIR = path.join(ROOT, "research", "daily-reports");

function readJson(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Файл не найден: ${filePath}`);
  }

  const content = fs.readFileSync(filePath, "utf8")
    .replace(/^\uFEFF/, "");

  return JSON.parse(content);
}

function saveJson(filePath, data) {
  const temporaryPath = `${filePath}.tmp`;

  fs.writeFileSync(
    temporaryPath,
    JSON.stringify(data, null, 2),
    "utf8"
  );

  fs.renameSync(temporaryPath, filePath);
}

async function main() {
  const args = process.argv.slice(2);
  const date = args.find(arg => !arg.startsWith("--")) || "2026-11-11";
  const execute = args.includes("--execute");

  const reportPath = path.join(
    REPORT_DIR,
    `${date}-report.json`
  );

  const report = readJson(reportPath);

  if (report.date !== date) {
    throw new Error(
        `Дата в отчёте (${report.date}) не совпадает с запрошенной (${date})`
    );
  }

  if (!Array.isArray(report.posts)) {
    throw new Error("В отчёте отсутствует массив posts");
  }

  const failedPosts = report.posts
    .map((post, index) => ({ post, index }))
    .filter(item => item.post.status === "error");

  console.log("\n🔄 RETRY FAILED POSTS");
  console.log("====================================");
  console.log(`Дата: ${date}`);
  console.log(`Ошибок для повторной обработки: ${failedPosts.length}`);

  if (failedPosts.length === 0) {
    console.log("\nНет задач для повторной обработки.");
    return;
  }

  console.log("\n📋 Задачи:");

  failedPosts.forEach(({ post }, index) => {
    console.log(`\n${index + 1}. ${post.occasionTitle}`);
    console.log(`   Площадка: ${post.platform}`);
    console.log(`   Причина: ${post.reason}`);
  });

  if (!execute) {
    console.log("\nℹ️ Проверочный режим. AI-вызовы не выполнялись.");
    console.log("Для реального запуска потребуется параметр --execute.");
    return;
  }

  console.log("\n🚀 Начинаем повторную обработку...");

  for (const { post, index } of failedPosts) {
    console.log("\n====================================");
    console.log(`Повод: ${post.occasionTitle}`);
    console.log(`Площадка: ${post.platform}`);
    console.log("====================================");

    try {
      const result = await createPlannedPost({
        date,
        occasionId: post.occasionId,
        requestedPlatform: post.platform
      });

      report.posts[index] = {
        ...post,
        status:
          result?.pipelineReport?.status ||
          (result?.skipped ? "skipped" : "unknown"),
        reason: result?.reason || null,
        pipelineReportPath: result?.pipelineReportPath || null,
        approvalId: result?.approval?.approvalId || null,
        approvalStatus: result?.approval?.status || null,
        retryAttemptedAt: new Date().toISOString()
      };

    } catch (error) {
      console.error(`❌ Ошибка: ${error.message}`);

      report.posts[index] = {
        ...post,
        status: "error",
        reason: error.message,
        retryAttemptedAt: new Date().toISOString()
      };
    }

    report.summary = {
      totalPosts: report.posts.length,
      readyForApproval: report.posts.filter(
        post => post.status === "ready_for_human_review"
      ).length,
      needsManualReview: report.posts.filter(
        post => post.status === "needs_manual_review"
      ).length,
      skipped: report.posts.filter(
        post => post.status === "skipped"
      ).length,
      unknown: report.posts.filter(
        post => post.status === "unknown"
      ).length,
      errors: report.posts.filter(
        post => post.status === "error"
      ).length
    };

    report.generatedAt = new Date().toISOString();
    report.lastRetryAt = new Date().toISOString();

    saveJson(reportPath, report);
  }

  console.log("\n📊 ИТОГИ ПОВТОРНОЙ ОБРАБОТКИ");
  console.log("------------------------------------");
  console.log(`Готовы к утверждению: ${report.summary.readyForApproval}`);
  console.log(`Требуют ручной проверки: ${report.summary.needsManualReview}`);
  console.log(`Ошибки: ${report.summary.errors}`);
  console.log(`\nОтчёт обновлён: ${reportPath}`);
}

main().catch(error => {
  console.error("\n❌ RETRY FAILED POSTS: ОШИБКА");
  console.error(error.message);
  process.exitCode = 1;
});