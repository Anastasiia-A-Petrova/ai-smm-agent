require("dotenv").config();

const fs = require("fs");
const path = require("path");

const { createPost, PLATFORMS } = require("../src/agents/copywriter");
const { loadCollection } = require("../src/agents/content-planner");
const { reviewPost } = require("../src/agents/editor");
const { checkFacts } = require("../src/agents/fact-checker");
const {
  registerForApproval,
  findApproval
} = require("../src/agents/approval-manager");

const ROOT = path.join(__dirname, "..");
const RESEARCH_DIR = path.join(ROOT, "research");
const PLANS_DIR = path.join(ROOT, "plans");

function readJson(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Файл не найден: ${filePath}`);
  }

  const content = fs.readFileSync(filePath, "utf8")
    .replace(/^\uFEFF/, "");

  return JSON.parse(content);
}

async function createPlannedPost({
  date,
  occasionId,
  requestedPlatform
}) {
  if (!date || !occasionId) {
    throw new Error("Не указаны дата или ID повода");
  }

  const planPath = path.join(PLANS_DIR, `${date}-plan.json`);
  const plan = readJson(planPath);

  const planned = plan.selected.find(
    item => item.occasionId === occasionId
  );

  if (!planned) {
    throw new Error(`Повод ${occasionId} не найден в выбранных темах плана`);
  }

  const platformKey = requestedPlatform || planned.platforms?.[0];

  if (!PLATFORMS[platformKey]) {
    throw new Error(`Неизвестная площадка: ${platformKey}`);
  }

  const approvalId = `${date}-${occasionId}-${platformKey}`;
  const existingApproval = findApproval(approvalId);

  if (existingApproval) {
    console.log("\n⏭️ Публикация уже существует в очереди.");
    console.log(`ID: ${approvalId}`);
    console.log(`Статус: ${existingApproval.status}`);
    console.log("Повторная генерация не требуется.");

    return {
      skipped: true,
      reason: "already_in_approval_queue",
      approval: existingApproval
    };
  }

  const pipelineReportPath = path.join(
    ROOT,
    "drafts",
    `${date}-${occasionId}-${platformKey}-pipeline-report.json`
  );

  const processingPath = path.join(
    ROOT,
    "drafts",
    `${date}-${occasionId}-${platformKey}.processing`
  );

  if (fs.existsSync(pipelineReportPath)) {
    const existingReport = readJson(pipelineReportPath);

    if (
      existingReport.date !== date ||
      existingReport.occasionId !== occasionId ||
      existingReport.platform !== platformKey
    ) {
      throw new Error("Существующий отчёт относится к другой публикации");
    }

    if (existingReport.status === "needs_manual_review") {
      console.log("\n⏭️ Найден отчёт, требующий ручной проверки.");
      console.log("Повторная генерация не требуется.");
      console.log(`Отчёт: ${pipelineReportPath}`);

      return {
        skipped: true,
        reason: "needs_manual_review_exists",
        pipelineReport: existingReport,
        pipelineReportPath
      };
    }

    if (existingReport.status === "ready_for_human_review") {
      console.log("\n📥 Найден готовый отчёт без записи в очереди.");
      console.log("Восстанавливаем запись в очереди одобрения.");

      const approval = registerForApproval(pipelineReportPath);

      return {
        skipped: true,
        reason: "approval_recovered",
        pipelineReport: existingReport,
        pipelineReportPath,
        approval
      };
    }

    throw new Error(
      `Неизвестный статус существующего отчёта: ${existingReport.status}`
    );
  }

  if (fs.existsSync(processingPath)) {
    throw new Error(
      `Обнаружен маркер незавершённой генерации: ${processingPath}. ` +
      "Нужна ручная проверка перед повторным запуском."
    );
  }

  let occasion;

  if (planned.planningSource === "research") {
    const proposalsPath = path.join(
      RESEARCH_DIR,
      `${date}-proposals.json`
    );

    const proposalsData = readJson(proposalsPath);
    const proposals = Array.isArray(proposalsData)
      ? proposalsData
      : proposalsData.accepted || [];

    occasion = proposals.find(item => item.id === occasionId);

    if (!occasion) {
      throw new Error(
        `Повод ${occasionId} не найден в предложениях исследователя`
      );
    }
  } else {
    const collection = loadCollection();

    occasion = collection.find(item => item.id === occasionId);

    if (!occasion) {
      throw new Error(
        `Повод ${occasionId} не найден в основной коллекции`
      );
    }
  }

  const allSources = occasion.research?.sources || [];

  const selectedSources = planned.sourceIds?.length
    ? allSources.filter(source =>
        planned.sourceIds.includes(source.sourceId)
      )
    : allSources;

  const context = {
    occasionId,
    date,
    contentFormat: planned.contentFormat,
    angle: planned.angle,
    audienceRelevance: planned.audienceRelevance,
    description: occasion.description,
    sources: selectedSources,
    sourceIds: planned.sourceIds || []
  };

  console.log("\n☀️ PLANNED POST");
  console.log("==============================");
  console.log(`Дата: ${date}`);
  console.log(`Повод: ${planned.title}`);
  console.log(`Формат: ${planned.contentFormat}`);
  console.log(`Площадка: ${PLATFORMS[platformKey].name}`);
  console.log(`Источников: ${selectedSources.length}`);
  console.log("==============================");

  // Фиксируем начало генерации, чтобы избежать повторного запуска.
  fs.writeFileSync(
    processingPath,
    JSON.stringify({
      date,
      occasionId,
      platform: platformKey,
      startedAt: new Date().toISOString()
    }, null, 2),
    { encoding: "utf8", flag: "wx" }
  );

  try {

  const post = await createPost({
    topic: planned.title,
    platform: platformKey,
    context
  });

  console.log("\n📝 Передаём публикацию редактору...");

  const review = await reviewPost(post.file, context);

  let factCheck = null;

  if (selectedSources.length > 0) {
    console.log("\n🔎 Передаём публикацию на проверку фактов...");

    factCheck = await checkFacts({
        post: review.revised_text,
        context
    });
  } else {
    console.log("\n⚠️ Нет источников для проверки фактов.");
    console.log("Потребуется ручная проверка.");
  }

  const editorApproved = review.decision === "approved";

  const factsSupported =
    factCheck?.status === "supported_by_sources";

  const isTrustedCollectionOccasion =
    planned.planningSource === "collection";

  const canRegisterForApproval =
    editorApproved &&
    (isTrustedCollectionOccasion || factsSupported);

  const approvalBlockReasons = [];

  if (!editorApproved) {
    approvalBlockReasons.push("Редактор не одобрил публикацию");
  }

  if (!factsSupported && !isTrustedCollectionOccasion) {
    approvalBlockReasons.push(
      selectedSources.length === 0
        ? "Нет источников для проверки фактов"
        : "Фактчекер не подтвердил все утверждения"
    );
  }

    const pipelineReport = {
    date,
    occasionId,
    occasionTitle: planned.title,
    platform: platformKey,

    status: canRegisterForApproval
    ? "ready_for_human_review"
    : "needs_manual_review",
    approvalBlockReasons,
    humanApprovalRequired: true,

    copywriter: {
        status: "completed",
        file: post.file
    },

    editor: {
        status: review.decision,
        score: review.score,
        issues: review.issues,
        factCheckRequired: review.fact_check_required,
        file: review.file,
        report: review.report
    },

    factChecker: {
        status: factCheck?.status || "not_checked_no_sources",
        counts: factCheck?.counts || null,
        report: factCheck?.report || null
    },

    editorialContext: {
    contentFormat: planned.contentFormat,
    angle: planned.angle,
    audienceRelevance: planned.audienceRelevance,
    description: occasion.description
    },

    sources: selectedSources,

    createdAt: new Date().toISOString()
    };

    fs.writeFileSync(
    pipelineReportPath,
    JSON.stringify(pipelineReport, null, 2),
    "utf8"
    );

    console.log("\n📋 Итоговый отчёт:");
    console.log(pipelineReportPath);
    console.log(
    canRegisterForApproval
        ? "Статус: ожидает проверки человеком"
        : "Статус: требуется дополнительная проверка"
    );

    let approval = null;

    if (canRegisterForApproval) {
      console.log("\n📥 Добавляем публикацию в очередь одобрения...");

      approval = registerForApproval(pipelineReportPath);

      console.log(`ID публикации: ${approval.approvalId}`);
      console.log(`Статус: ${approval.status}`);
    } else {
      console.log("\n⚠️ Публикация не прошла все проверки.");
      console.log("В очередь одобрения не добавлена.");

      approvalBlockReasons.forEach(reason => {
        console.log(`- ${reason}`);
      });

      console.log("\nОтчёт сохранён для дальнейшей работы.");
    }

    return {
      pipelineReport,
      pipelineReportPath,
      approval
    };

    } finally {
      if (fs.existsSync(processingPath)) {
        try {
          fs.unlinkSync(processingPath);
        } catch (cleanupError) {
          console.error(
            "Не удалось удалить маркер выполнения:",
            cleanupError.message
          );
        }
      }
    }
    }

module.exports = {
  createPlannedPost
};

async function main() {
  const [, , date, occasionId, requestedPlatform] = process.argv;

  await createPlannedPost({
    date,
    occasionId,
    requestedPlatform
  });
}

if (require.main === module) {
  main().catch(error => {
    console.error("\n❌ Ошибка:", error.message);
    process.exitCode = 1;
  });
}