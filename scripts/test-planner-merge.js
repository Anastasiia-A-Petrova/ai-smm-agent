
require("dotenv").config();

const {
  getPlanningCandidates
} = require("../src/agents/content-planner");

const candidates = getPlanningCandidates("2026-11-09");

console.log("\n================================");

for (const item of candidates) {
  console.log(
    `${item.icon} ${item.title}`
  );

  console.log(`   ID: ${item.id}`);
  console.log(`   Источник: ${item.planningSource}`);

  if (item.research?.sources) {
    console.log(
      `   Подтверждающих источников: ${item.research.sources.length}`
    );
  }
}
