require("dotenv").config();

const { researchCalendar } = require("../src/agents/calendar-researcher");

async function main() {
  const month = Number(process.argv[2]);
  const year = Number(process.argv[3]);

  if (!month || !year) {
    console.log(`
Использование:
node scripts/research-calendar.js <месяц> <год>

Пример:
node scripts/research-calendar.js 12 2026
`);
    process.exitCode = 1;
    return;
  }

  await researchCalendar(month, year);
}

main().catch(error => {
  console.error("\n❌ Ошибка Calendar Researcher:");
  console.error(error.message);
  process.exitCode = 1;
});
