
const { getCalendruMonth } = require("../src/sources/calendru");

async function main() {
  const result = await getCalendruMonth(12, 2026);

  console.log("\n🎉 РЕЗУЛЬТАТ ЗА ДЕКАБРЬ 2026");
  console.log(`Всего поводов: ${result.holidays.length}`);
  console.log(`Ошибок: ${result.errors.length}`);

  const byDate = {};

  for (const holiday of result.holidays) {
    byDate[holiday.date] = (byDate[holiday.date] || 0) + 1;
  }

  console.log("\nРаспределение по дням:");
  console.log(byDate);

  console.log("\nПервые 5 найденных поводов:");
  console.log(
    JSON.stringify(result.holidays.slice(0, 5), null, 2)
  );
}

main().catch(error => {
  console.error("❌ Ошибка:", error);
  process.exitCode = 1;
});
