
const {
  STATUSES,
  updateApprovalStatus
} = require("../src/agents/approval-manager");

const approvalId = process.argv[2];
const note = process.argv.slice(3).join(" ");

if (!approvalId) {
  throw new Error(
    "Использование: node scripts/approve-post.js approval-id [комментарий]"
  );
}

try {
  const approval = updateApprovalStatus(
    approvalId,
    STATUSES.APPROVED,
    note
  );

  console.log("\n✅ Публикация одобрена!");
  console.log(`Повод: ${approval.occasionTitle}`);
  console.log(`Площадка: ${approval.platform}`);
  console.log(`ID: ${approval.approvalId}`);
} catch (error) {
  console.error("\n❌ Ошибка:", error.message);
  process.exitCode = 1;
}
