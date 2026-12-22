require("dotenv").config();

const fs = require("fs");
const path = require("path");
const { researchCalendar } = require("../src/agents/calendar-researcher");
const { planContent } = require("../src/agents/content-planner");
const { createPlannedPost } = require("./create-planned-post");
const {
  startRun,
  startStage,
  finishStage,
  finishRun
} = require("../src/dashboard/run-logger");

const ROOT = path.join(__dirname, "..");
const PROGRESS_PATH = path.join(ROOT, "research", "daily-progress.json");

function getNextDate(dateString) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateString);

  if (!match) {
    throw new Error(`Некорректная дата в daily-progress.json: ${dateString}`);
  }

  const [, year, month, day] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));

  if (
    date.getUTCFullYear() !== Number(year) ||
    date.getUTCMonth() !== Number(month) - 1 ||
    date.getUTCDate() !== Number(day)
  ) {
    throw new Error(`Несуществующая дата: ${dateString}`);
  }

  date.setUTCDate(date.getUTCDate() + 1);

  return date.toISOString().slice(0, 10);
}

async function main() {
  const run = startRun("daily", {
    script: "run-daily.js"
  });

  let activeStageId = null;

  try {
  console.log("\n☀️ DAILY ORCHESTRATOR");
  console.log("====================================");

  if (!fs.existsSync(PROGRESS_PATH)) {
    throw new Error("Не найден файл research/daily-progress.json");
  }

  const progressContent = fs
    .readFileSync(PROGRESS_PATH, "utf8")
    .replace(/^\uFEFF/, "");

  const progress = JSON.parse(progressContent);

  const currentDate = progress.nextDate;

  if (!currentDate) {
    throw new Error("В daily-progress.json отсутствует nextDate");
  }

  const nextDate = getNextDate(currentDate);

  const reportDir = path.join(ROOT, "research", "daily-reports");

  const reportPath = path.join(
    reportDir,
    `${currentDate}-report.json`
  );

  if (fs.existsSync(reportPath)) {
    throw new Error(
      `Ежедневный отчёт уже существует: ${reportPath}. ` +
      "Проверь его вручную перед повторным запуском."
    );
  }

  if (!Array.isArray(progress.processedDates)) {
    throw new Error("processedDates должен быть массивом");
  }

  if (progress.processedDates.includes(currentDate)) {
    throw new Error(
      `Дата ${currentDate} уже отмечена как обработанная`
    );
  }

  const [year, month, day] = currentDate.split("-").map(Number);

  console.log(`\n📅 Дата исследования: ${currentDate}`);
  console.log("\n🚀 Запускаем Calendar Researcher...");

  activeStageId = startStage(run.id, "calendar-researcher");

  const result = await researchCalendar(month, year, day);

  finishStage(run.id, activeStageId, "completed");
  activeStageId = null;

  console.log("\n✅ Исследователь завершил работу");
  console.log(`Принято предложений: ${result.count}`);

  const dailyReport = {
    date: currentDate,
    research: {
      acceptedProposals: result.count
    },
    planning: {
      selectedOccasions: 0
    },
    posts: []
  };

  // Этап 2. Content Planner
  console.log("\n🧠 Запускаем Content Planner...");

  activeStageId = startStage(run.id, "content-planner");

  const plan = await planContent(currentDate);

  if (
    plan &&
    !Array.isArray(plan.selected)
  ) {
    throw new Error(
      "Content Planner вернул некорректный план: selected должен быть массивом."
    );
  }

  finishStage(run.id, activeStageId, "completed");
  activeStageId = null;
  activeStageId = startStage(run.id, "create-posts");
  if (!plan) {
    console.log("\nℹ️ На эту дату нет подходящих поводов.");
    console.log("Создание публикаций не требуется.");
  } else {
    console.log(`\n✅ Планирование завершено.`);
    console.log(`Выбрано поводов: ${plan.selected.length}`);
  
    dailyReport.planning.selectedOccasions = plan.selected.length;

    // Этап 3. Создание публикаций
    for (const planned of plan.selected) {

      if (
        !planned ||
        typeof planned.occasionId !== "string" ||
        !planned.occasionId.trim() ||
        typeof planned.title !== "string" ||
        !planned.title.trim() ||
        !Array.isArray(planned.platforms)
      ) {
        console.error("❌ Пропущен некорректный повод в плане:", planned);

        dailyReport.posts.push({
          occasionId: planned?.occasionId || null,
          occasionTitle: planned?.title || null,
          platform: null,
          status: "error",
          reason: "Некорректная запись в плане Content Planner"
        });
        continue;
      }

      console.log("\n====================================");
      console.log(`📝 Повод: ${planned.title}`);
      console.log("====================================");

      for (const platform of planned.platforms || []) {
        console.log(`\n📢 Площадка: ${platform}`);

        try {
          const postResult = await createPlannedPost({
            date: currentDate,
            occasionId: planned.occasionId,
            requestedPlatform: platform
          });

          dailyReport.posts.push({
            occasionId: planned.occasionId,
            occasionTitle: planned.title,
            platform,
            status:
              postResult?.pipelineReport?.status ||
              (postResult?.skipped ? "skipped" : "unknown"),
            reason: postResult?.reason || null,
            pipelineReportPath: postResult?.pipelineReportPath || null,
            approvalId: postResult?.approval?.approvalId || null,
            approvalStatus: postResult?.approval?.status || null
          });

        } catch (error) {
          console.error(`❌ Ошибка при создании публикации для ${platform}:`);
          console.error(error.message);

          dailyReport.posts.push({
            occasionId: planned.occasionId,
            occasionTitle: planned.title,
            platform,
            status: "error",
            reason: error.message
          });
        }
      }
    }
  }

  const postErrors = dailyReport.posts.filter(
    post => post.status === "error"
  ).length;

  finishStage(
    run.id,
    activeStageId,
    postErrors > 0 ? "completed_with_errors" : "completed"
  );

  activeStageId = null;

  // Этап 4. Формируем и сохраняем ежедневный отчёт
  fs.mkdirSync(reportDir, { recursive: true });


  dailyReport.summary = {
    totalPosts: dailyReport.posts.length,

    readyForApproval: dailyReport.posts.filter(
      post => post.status === "ready_for_human_review"
    ).length,

    needsManualReview: dailyReport.posts.filter(
      post => post.status === "needs_manual_review"
    ).length,

    skipped: dailyReport.posts.filter(
      post => post.status === "skipped"
    ).length,

    unknown: dailyReport.posts.filter(
      post => post.status === "unknown"
    ).length,

    errors: dailyReport.posts.filter(
      post => post.status === "error"
    ).length
  };

  dailyReport.generatedAt = new Date().toISOString();

  fs.writeFileSync(
    reportPath,
    JSON.stringify(dailyReport, null, 2),
    "utf8"
  );

  console.log("\n📊 ИТОГИ ОБРАБОТКИ ДНЯ");
  console.log("------------------------------------");
  console.log(`Всего публикаций: ${dailyReport.summary.totalPosts}`);
  console.log(`Готовы к утверждению: ${dailyReport.summary.readyForApproval}`);
  console.log(`Требуют ручной проверки: ${dailyReport.summary.needsManualReview}`);
  console.log(`Пропущено: ${dailyReport.summary.skipped}`);
  console.log(`Неизвестный статус: ${dailyReport.summary.unknown}`);
  console.log(`Ошибки: ${dailyReport.summary.errors}`);
  console.log(`\n📁 Отчёт сохранён: ${reportPath}`);

  // Продвигаем дату только после успешного завершения исследования.
  progress.lastCompletedDate = currentDate;
  progress.processedDates.push(currentDate);
  progress.nextDate = nextDate;

  const temporaryPath = `${PROGRESS_PATH}.tmp`;

  fs.writeFileSync(
    temporaryPath,
    JSON.stringify(progress, null, 2),
    "utf8"
  );

  fs.renameSync(temporaryPath, PROGRESS_PATH);

  finishRun(
    run.id,
    dailyReport.summary.errors > 0
      ? "completed_with_errors"
      : "completed"
  );

  console.log(`\n📊 Запуск записан в историю: ${run.id}`);

  console.log("\n====================================");
  console.log("📊 DAILY ORCHESTRATOR: ГОТОВО");
  console.log("====================================");
  console.log(`Обработана дата: ${progress.lastCompletedDate}`);
  console.log(`Следующая дата: ${progress.nextDate}`);
  console.log(`Всего обработано дней: ${progress.processedDates.length}`);

  } catch (error) {
    if (activeStageId) {
      try {
        finishStage(run.id, activeStageId, "failed", error);
      } catch (loggerError) {
        console.error("Не удалось записать ошибку этапа:", loggerError.message);
      }
    }

    try {
      finishRun(run.id, "failed", error);
    } catch (loggerError) {
      console.error("Не удалось записать ошибку запуска:", loggerError.message);
    }

    throw error;
  }
}

main().catch(error => {
  console.error("\n❌ DAILY ORCHESTRATOR: ОШИБКА");
  console.error(error.message);
  process.exitCode = 1;
});
