
require("dotenv").config();

const { processRevision } = require("../src/agents/revision-agent");

async function main() {
  const approvalId = process.argv[2];

  if (!approvalId) {
    console.log(
      "Использование: node scripts/revise-post.js <approval-id>"
    );
    process.exitCode = 1;
    return;
  }

  console.log("\n====================================");
  console.log("✏️ REVISION AGENT");
  console.log("====================================");
  console.log(`Публикация: ${approvalId}`);

  const result = await processRevision(approvalId);

  console.log("\n====================================");
  console.log("РЕЗУЛЬТАТ");
  console.log("====================================");

  console.log(`Статус: ${result.status}`);

  if (result.reasons?.length) {
    result.reasons.forEach(reason => {
      console.log(`⚠️ ${reason}`);
    });
  }

  if (result.pipelineReport) {
    console.log(`Отчёт: ${result.pipelineReport}`);
  }
}

main().catch(error => {
  console.error("\n❌ Ошибка Revision Agent:");
  console.error(error.message);
  process.exitCode = 1;
});
