
const fs = require("fs");
const path = require("path");
const { generate } = require("../ai/ai-router");
const { reviewPost } = require("./editor");
const { checkFacts } = require("./fact-checker");
const { addApprovalVersion } = require("./approval-manager");

const ROOT = path.join(__dirname, "../..");
const QUEUE_DIR = path.join(ROOT, "approvals", "queue");

// Чтение JSON-файла
function readJson(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Файл не найден: ${filePath}`);
  }

  return JSON.parse(
    fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "")
  );
}

// Преобразование пути к файлу публикации
function resolveProjectPath(filePath) {
  if (!filePath) {
    throw new Error("В записи одобрения не указан файл публикации");
  }

  return path.isAbsolute(filePath)
    ? filePath
    : path.join(ROOT, filePath);
}

// Загрузка публикации, возвращённой на доработку
function loadRevisionContext(approvalId) {
  if (!/^[a-zA-Z0-9_-]+$/.test(approvalId)) {
    throw new Error("Некорректный идентификатор публикации");
  }

  const approvalPath = path.join(
    QUEUE_DIR,
    `${approvalId}.json`
  );

  const approval = readJson(approvalPath);

  if (approval.status !== "revision_requested") {
    throw new Error(
      `Публикация не возвращена на доработку. Текущий статус: ${approval.status}`
    );
  }

  if (!approval.decisionNote || !approval.decisionNote.trim()) {
    throw new Error("Не указаны замечания для доработки");
  }

  const draftPath = resolveProjectPath(approval.draftFile);

  if (!fs.existsSync(draftPath)) {
    throw new Error(`Файл публикации не найден: ${draftPath}`);
  }

  const originalText = fs.readFileSync(draftPath, "utf8");

  return {
    approvalId: approval.approvalId,
    occasionId: approval.occasionId,
    occasionTitle: approval.occasionTitle,
    date: approval.date,
    platform: approval.platform,
    feedback: approval.decisionNote,
    originalText,
    editorialContext: approval.editorialContext || null,
    sources: approval.sources || [],
    versions: approval.versions || [],
    draftPath
  };
}

// Подготовка исправленной версии публикации
async function revisePost(context) {
  const prompt = `
Ты — редактор социальных сетей проекта «ЕСТЬ ПОВОД!».

Твоя задача — исправить публикацию с учётом замечаний человека.

ИСХОДНАЯ ПУБЛИКАЦИЯ:
${context.originalText}

ЗАМЕЧАНИЯ ЧЕЛОВЕКА:
${context.feedback}

ПОВОД:
${context.occasionTitle}

ПЛОЩАДКА:
${context.platform}

РЕДАКЦИОННЫЙ КОНТЕКСТ:
${JSON.stringify(context.editorialContext, null, 2)}

ИСТОЧНИКИ:
${JSON.stringify(context.sources, null, 2)}

ПРАВИЛА:
- Учитывай каждое замечание человека.
- Не меняй тему и основной смысл публикации без необходимости.
- Сохраняй подходящий стиль проекта «ЕСТЬ ПОВОД!».
- Не добавляй неподтверждённые факты.
- Не выдумывай цитаты, даты и исторические сведения.
- Не объясняй, какие изменения ты сделал.
- Верни только полный исправленный текст публикации.
`;

  const result = await generate(prompt);

  const revisedText = result.text?.trim();

  if (!revisedText) {
    throw new Error("Revision Agent не вернул исправленный текст");
  }

  return {
    text: revisedText,
    provider: result.provider,
    model: result.model
  };
}

 // Сохранение исправленной версии отдельным файлом
function saveRevisedDraft(context, revision) {
  const versionsDir = path.join(ROOT, "drafts", "revisions");

  fs.mkdirSync(versionsDir, { recursive: true });

  const nextVersion = (context.versions?.length || 1) + 1;

  const filename = `${context.approvalId}-v${nextVersion}.md`;
  const filePath = path.join(versionsDir, filename);

  fs.writeFileSync(
    filePath,
    revision.text,
    "utf8"
  );

  return {
    version: nextVersion,
    file: filePath,
    createdAt: new Date().toISOString(),
    provider: revision.provider,
    model: revision.model
  };
}

 // Повторная проверка исправленной публикации
async function validateRevision(context, savedRevision) {
  const review = await reviewPost(
    savedRevision.file,
    {
      date: context.date,
      contentFormat: context.editorialContext?.contentFormat,
      angle: context.editorialContext?.angle,
      audienceRelevance: context.editorialContext?.audienceRelevance,
      description: context.editorialContext?.description,
      sources: context.sources,
      sourceIds: context.sources.map(source => source.sourceId)
    }
  );

  const factCheck = context.sources.length
    ? await checkFacts({
        post: review.revised_text,
        context: {
          ...context,
          sources: context.sources
        }
      })
    : null;

  return {
    editor: {
      status: review.decision,
      score: review.score,
      issues: review.issues,
      factCheckRequired: review.fact_check_required,
      file: review.file,
      report: review.report
    },
    factChecker: factCheck
      ? {
          status: factCheck.status,
          counts: factCheck.counts,
          report: factCheck.report
        }
      : {
          status: "not_checked_no_sources",
          counts: null,
          report: null
        }
  };
}

function canSubmitForApproval(validation) {
  const editorApproved =
    validation.editor?.status === "approved";

  const factsSupported =
    validation.factChecker?.status === "supported_by_sources";

  const reasons = [];

  if (!editorApproved) {
    reasons.push("Редактор не одобрил новую версию");
  }

  if (!factsSupported) {
    if (validation.factChecker?.status === "not_checked_no_sources") {
      reasons.push("Нет источников для проверки фактов");
    } else {
      reasons.push("Фактическая проверка требует дополнительного внимания");
    }
  }

  return {
    ready: editorApproved && factsSupported,
    reasons
  };
}

 // Полный цикл доработки публикации
async function processRevision(approvalId) {
  // 1. Загружаем публикацию и замечания человека
  const context = loadRevisionContext(approvalId);

  // 2. Генерируем исправленный текст
  const revision = await revisePost(context);

  // 3. Сохраняем новую версию
  const savedRevision = saveRevisedDraft(context, revision);

  // 4. Повторно проверяем публикацию
  const validation = await validateRevision(context, savedRevision);

  // 5. Определяем, можно ли вернуть публикацию в очередь
  const readiness = canSubmitForApproval(validation);

  if (!readiness.ready) {
    const result = {
      approvalId,
      version: savedRevision.version,
      status: "needs_manual_review",
      reasons: readiness.reasons,
      validation,
      savedRevision,
      createdAt: new Date().toISOString()
    };

    const reportPath = path.join(
      ROOT,
      "drafts",
      "revisions",
      `${approvalId}-v${savedRevision.version}-validation.json`
    );

    fs.writeFileSync(
      reportPath,
      JSON.stringify(result, null, 2),
      "utf8"
    );

    console.log("\n⚠️ Новая версия требует дополнительной проверки");
    console.log(reportPath);

    return result;
  }

  // 6. Формируем отчёт для Approval Manager
  const pipelineReport = {
    date: context.date,
    occasionId: context.occasionId,
    occasionTitle: context.occasionTitle,
    platform: context.platform,

    status: "ready_for_human_review",
    humanApprovalRequired: true,

    copywriter: {
      status: "completed",
      file: savedRevision.file
    },

    editor: validation.editor,
    factChecker: validation.factChecker,

    editorialContext: context.editorialContext,
    sources: context.sources,

    revision: {
      version: savedRevision.version,
      previousDraft: context.draftPath,
      feedback: context.feedback,
      provider: revision.provider,
      model: revision.model
    },

    createdAt: new Date().toISOString()
  };

  const pipelineReportPath = path.join(
    ROOT,
    "drafts",
    "revisions",
    `${approvalId}-v${savedRevision.version}-pipeline-report.json`
  );

  fs.writeFileSync(
    pipelineReportPath,
    JSON.stringify(pipelineReport, null, 2),
    "utf8"
  );

  // 7. Добавляем версию и возвращаем публикацию в очередь
  const approval = addApprovalVersion(
    approvalId,
    pipelineReportPath
  );

  console.log("\n✅ Новая версия прошла проверки");
  console.log("📥 Публикация возвращена на одобрение");

  return {
    status: "pending",
    approval,
    validation,
    pipelineReport: pipelineReportPath
  };
}

module.exports = {
  loadRevisionContext,
  revisePost,
  saveRevisedDraft,
  validateRevision,
  canSubmitForApproval,
  processRevision
};