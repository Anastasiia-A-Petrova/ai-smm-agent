
const {
  STATUSES,
  updateApprovalStatus
} = require("../src/agents/approval-manager");

const approvalId = process.argv[2];
const note = process.argv.slice(3).join(" ");

if (!approvalId) {
  throw new Error(
    "Использование: node scripts/reject-post.js approval-id [причина]"
  );
}

if (!note) {
  throw new Error("Укажи причину отклонения публикации.");
}

try {
  const approval = updateApprovalStatus(
    approvalId,
    STATUSES.REJECTED,
    note
  );

  console.log("\n❌ Публикация отклонена.");
  console.log(`Повод: ${approval.occasionTitle}`);
  console.log(`Площадка: ${approval.platform}`);
  console.log(`Причина: ${approval.decisionNote}`);
} catch (error) {
  console.error("\n❌ Ошибка:", error.message);
  process.exitCode = 1;
}
