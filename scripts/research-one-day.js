require("dotenv").config();

const { researchCalendar } = require("../src/agents/calendar-researcher");

async function main() {
  const [day, month, year] = process.argv.slice(2).map(Number);

  if (
    !Number.isInteger(day) ||
    !Number.isInteger(month) ||
    !Number.isInteger(year)
  ) {
    throw new Error(
      "Укажи дату в формате: node scripts/research-one-day.js ДЕНЬ МЕСЯЦ ГОД"
    );
  }

  console.log("\n☀️ DAILY CALENDAR RESEARCH");
  console.log(`Дата: ${day}.${month}.${year}`);

  const result = await researchCalendar(month, year, day);

  console.log("\n✅ Исследование завершено");
  console.log(`Принято предложений: ${result.count}`);
  console.log(`Файл предложений: ${result.proposals}`);
  console.log(`Отчёт: ${result.report}`);
}

main().catch(error => {
  console.error("\n❌ Ошибка исследования:", error.message);
  process.exitCode = 1;
});
