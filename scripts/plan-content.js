
require("dotenv").config();

const {
  planContent
} = require("../src/agents/content-planner");

async function main() {
  const dateString = process.argv[2];

  if (!dateString) {
    throw new Error(
      "Укажи дату. Пример: node scripts/plan-content.js 2026-11-09"
    );
  }

  await planContent(dateString);
}

main().catch(error => {
  console.error("\n❌ Ошибка Content Planner:");
  console.error(error.message);
  process.exitCode = 1;
});
