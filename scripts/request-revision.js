
const {
  STATUSES,
  updateApprovalStatus
} = require("../src/agents/approval-manager");

const approvalId = process.argv[2];
const note = process.argv.slice(3).join(" ");

if (!approvalId) {
  throw new Error(
    "Использование: node scripts/request-revision.js approval-id [комментарий]"
  );
}

if (!note) {
  throw new Error("Укажи, что именно нужно исправить.");
}

try {
  const approval = updateApprovalStatus(
    approvalId,
    STATUSES.REVISION_REQUESTED,
    note
  );

  console.log("\n🔄 Публикация возвращена на доработку.");
  console.log(`Повод: ${approval.occasionTitle}`);
  console.log(`Площадка: ${approval.platform}`);
  console.log(`Что исправить: ${approval.decisionNote}`);
} catch (error) {
  console.error("\n❌ Ошибка:", error.message);
  process.exitCode = 1;
}
