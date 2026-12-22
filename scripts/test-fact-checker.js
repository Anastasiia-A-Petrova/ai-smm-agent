
const { validateEvidence } = require("../src/agents/fact-checker");

const sources = [
  {
    sourceId: "test:1",
    title: "Тестовый источник",
    extract: "9 ноября отмечается День специальных отрядов быстрого реагирования."
  }
];

const claims = [
  {
    claim: "9 ноября отмечается День специальных отрядов быстрого реагирования.",
    status: "supported",
    sourceId: "test:1",
    evidence: "9 ноября отмечается День специальных отрядов быстрого реагирования.",
    explanation: "Прямая цитата из источника."
  },
  {
    claim: "СОБР занимается борьбой с терроризмом.",
    status: "supported",
    sourceId: "test:1",
    evidence: "СОБР занимается борьбой с терроризмом.",
    explanation: "Модель считает утверждение подтверждённым."
  },
  {
    claim: "Праздник отмечается 10 ноября.",
    status: "contradictory",
    sourceId: "test:1",
    evidence: "",
    explanation: "Противоречит дате в источнике."
  }
];

const result = validateEvidence(claims, sources);

console.log("\n========== FACT CHECK TEST ==========\n");

result.forEach((claim, index) => {
  console.log(`${index + 1}. ${claim.claim}`);
  console.log(`Статус: ${claim.status}`);

  if (claim.validationNote) {
    console.log(`Причина: ${claim.validationNote}`);
  }

  console.log("");
});

console.log("Ожидаемые результаты:");
console.log("1. supported");
console.log("2. unsupported");
console.log("3. contradictory");

const passed =
  result[0].status === "supported" &&
  result[1].status === "unsupported" &&
  result[2].status === "contradictory";

console.log(
  passed
    ? "\n✅ Все тесты пройдены"
    : "\n❌ Есть ошибки"
);

if (!passed) {
  process.exitCode = 1;
}
