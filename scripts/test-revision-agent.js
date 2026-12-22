
const fs = require("fs");
const path = require("path");

const {
  loadRevisionContext,
  saveRevisedDraft,
  canSubmitForApproval
} = require("../src/agents/revision-agent");

const {
  addApprovalVersion
} = require("../src/agents/approval-manager");

const ROOT = path.join(__dirname, "..");
const QUEUE_DIR = path.join(ROOT, "approvals", "queue");
const DRAFTS_DIR = path.join(ROOT, "drafts", "revisions");

const testId = `TEST-REVISION-${Date.now()}`;
const approvalPath = path.join(QUEUE_DIR, `${testId}.json`);
const originalPath = path.join(DRAFTS_DIR, `${testId}-original.md`);
const reportPath = path.join(DRAFTS_DIR, `${testId}-report.json`);

let revisedPath = null;

function assert(condition, message) {
  if (!condition) {
    throw new Error(`Тест не пройден: ${message}`);
  }

  console.log(`✅ ${message}`);
}

function expectError(callback, message) {
  let failed = false;

  try {
    callback();
  } catch {
    failed = true;
  }

  assert(failed, message);
}

async function main() {
  fs.mkdirSync(QUEUE_DIR, { recursive: true });
  fs.mkdirSync(DRAFTS_DIR, { recursive: true });

  try {
    // Подготавливаем тестовую публикацию
    fs.writeFileSync(
      originalPath,
      "Исходный тестовый текст публикации.",
      "utf8"
    );

    const approval = {
      approvalId: testId,
      status: "revision_requested",
      occasionId: "test-occasion",
      occasionTitle: "Тестовый повод",
      date: "2026-11-10",
      platform: "vk",
      draftFile: originalPath,
      decisionNote: "Сделать текст короче.",
      editorialContext: {
        contentFormat: "greeting",
        angle: "Тестовый угол"
      },
      sources: [],
      versions: [
        {
          version: 1,
          draftFile: originalPath
        }
      ],
      decisionHistory: []
    };

    fs.writeFileSync(
      approvalPath,
      JSON.stringify(approval, null, 2),
      "utf8"
    );

    console.log("\n🧪 REVISION AGENT TEST\n");

    // Проверяем защиту от неверного ID
    expectError(
      () => loadRevisionContext("../invalid"),
      "Отклонение некорректного ID"
    );

    // Проверяем загрузку контекста
    const context = loadRevisionContext(testId);

    assert(
      context.feedback === "Сделать текст короче.",
      "Загрузка замечаний человека"
    );

    assert(
      context.originalText === "Исходный тестовый текст публикации.",
      "Загрузка исходного текста"
    );

    // Проверяем сохранение новой версии
    const revision = saveRevisedDraft(context, {
      text: "Исправленный тестовый текст.",
      provider: "test",
      model: "test-model"
    });

    revisedPath = revision.file;

    assert(
      fs.existsSync(revisedPath),
      "Сохранение новой версии отдельным файлом"
    );

    assert(
      fs.readFileSync(revisedPath, "utf8") ===
        "Исправленный тестовый текст.",
      "Сохранение содержимого новой версии"
    );

    assert(
      revision.version === 2,
      "Правильная нумерация версии"
    );

    // Проверяем условия повторного одобрения
    const approvedValidation = {
      editor: { status: "approved" },
      factChecker: { status: "supported_by_sources" }
    };

    assert(
      canSubmitForApproval(approvedValidation).ready,
      "Разрешение при успешных проверках"
    );

    const rejectedValidation = {
      editor: { status: "needs_revision" },
      factChecker: { status: "supported_by_sources" }
    };

    assert(
      !canSubmitForApproval(rejectedValidation).ready,
      "Запрет при замечаниях редактора"
    );

    const manualValidation = {
      editor: { status: "approved" },
      factChecker: { status: "needs_manual_check" }
    };

    assert(
      !canSubmitForApproval(manualValidation).ready,
      "Запрет при необходимости ручной проверки фактов"
    );

    const noSourcesValidation = {
    editor: { status: "approved" },
    factChecker: { status: "not_checked_no_sources" }
    };

    assert(
    !canSubmitForApproval(noSourcesValidation).ready,
    "Запрет автоматического одобрения без источников"
    );

    // Проверяем обновление записи Approval Manager
    const pipelineReport = {
      date: "2026-11-10",
      occasionId: "test-occasion",
      platform: "vk",
      status: "ready_for_human_review",
      humanApprovalRequired: true,
      editor: {
        status: "approved",
        file: revisedPath
      },
      factChecker: {
        status: "supported_by_sources"
      },
      sources: []
    };

    fs.writeFileSync(
      reportPath,
      JSON.stringify(pipelineReport, null, 2),
      "utf8"
    );

    const updated = addApprovalVersion(testId, reportPath);

    assert(
      updated.status === "pending",
      "Возврат публикации в очередь одобрения"
    );

    assert(
    updated.decisionHistory.length === 1 &&
        updated.decisionHistory[0].previousStatus === "revision_requested" &&
        updated.decisionHistory[0].newStatus === "pending",
    "Сохранение перехода в истории решений"
    );

    assert(
      updated.versions.length === 2,
      "Сохранение истории двух версий"
    );

    assert(
      updated.draftFile === revisedPath,
      "Обновление актуального файла публикации"
    );

    console.log("\n🎉 Все тесты Revision Agent пройдены!");
  } finally {
    // Удаляем все временные тестовые файлы
    for (const file of [
      approvalPath,
      originalPath,
      revisedPath,
      reportPath
    ]) {
      if (file && fs.existsSync(file)) {
        fs.unlinkSync(file);
      }
    }
  }
}

main().catch(error => {
  console.error("\n❌ Ошибка тестирования:");
  console.error(error);
  process.exitCode = 1;
});
