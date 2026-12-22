
require("dotenv").config();

const {
  getDailyOccasions
} = require("../src/agents/content-planner");

const testDates = [
  "2026-11-09",
  "2026-11-29",
  "2026-09-13",
  "2026-06-21"
];

for (const date of testDates) {
  console.log("\n================================");
  const occasions = getDailyOccasions(date);

  for (const occasion of occasions) {
    console.log(
      `${occasion.icon} ${occasion.title} (${occasion.id})`
    );
  }
}
