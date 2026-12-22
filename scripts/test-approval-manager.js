
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const {
  STATUSES,
  registerForApproval,
  getApprovalQueue,
  updateApprovalStatus
} = require("../src/agents/approval-manager");

const ROOT = path.join(__dirname, "..");
const DRAFTS_DIR = path.join(ROOT, "drafts");

const testDate = `TEST-${Date.now()}`;
const occasionId = "approval-manager-test";
const platform = "vk";

const approvalId = `${testDate}-${occasionId}-${platform}`;

const reportPath = path.join(
  DRAFTS_DIR,
  `${approvalId}-report.json`
);

const approvalPath = path.join(
  ROOT,
  "approvals",
  "queue",
  `${approvalId}.json`
);

try {
  fs.mkdirSync(DRAFTS_DIR, { recursive: true });

  const pipelineReport = {
    date: testDate,
    occasionId,
    occasionTitle: "Тестовая публикация",
    platform,
    status: "ready_for_human_review",
    humanApprovalRequired: true,
    copywriter: {
      status: "completed",
      file: "drafts/test-post.md"
    },
    editor: {
      status: "approved",
      score: 9,
      issues: []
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

  // 1. Регистрация публикации
  const registered = registerForApproval(reportPath);

  assert.strictEqual(registered.status, STATUSES.PENDING);

  console.log("✅ Регистрация публикации");

  // 2. Получение очереди
  const queue = getApprovalQueue(STATUSES.PENDING);

  assert(queue.some(item => item.approvalId === approvalId));

  console.log("✅ Получение очереди");

  // 3. Возврат на доработку
  const revision = updateApprovalStatus(
    approvalId,
    STATUSES.REVISION_REQUESTED,
    "Добавить подтверждённые факты"
  );

  assert.strictEqual(
    revision.status,
    STATUSES.REVISION_REQUESTED
  );

  assert.strictEqual(revision.decisionHistory.length, 1);

  console.log("✅ Возврат на доработку");

  // 4. Проверка истории
  assert.strictEqual(
    revision.decisionHistory[0].note,
    "Добавить подтверждённые факты"
  );

  console.log("✅ Сохранение истории решений");

  // 5. Одобрение публикации
  const approved = updateApprovalStatus(
    approvalId,
    STATUSES.APPROVED,
    "Готово"
  );

  assert.strictEqual(approved.status, STATUSES.APPROVED);
  assert.strictEqual(approved.decisionHistory.length, 2);

  console.log("✅ Одобрение публикации");

  // 6. Проверка запрета изменения окончательного решения
  assert.throws(() => {
    updateApprovalStatus(
      approvalId,
      STATUSES.REJECTED,
      "Тест"
    );
  });

  console.log("✅ Защита окончательного решения");

  console.log("\n🎉 Все тесты Approval Manager пройдены!");

} catch (error) {
  console.error("\n❌ Ошибка тестирования:", error.message);
  process.exitCode = 1;

} finally {
  if (fs.existsSync(reportPath)) {
    fs.unlinkSync(reportPath);
  }

  if (fs.existsSync(approvalPath)) {
    fs.unlinkSync(approvalPath);
  }
}
