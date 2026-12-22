
const {
  STATUSES,
  getApprovalQueue
} = require("../src/agents/approval-manager");

const status = process.argv[2] || STATUSES.PENDING;

const queue = getApprovalQueue(status);

console.log("\n☀️ ЕСТЬ ПОВОД! — ОЧЕРЕДЬ ОДОБРЕНИЯ");
console.log("====================================");

if (!queue.length) {
  console.log("\nПубликаций с таким статусом пока нет.");
  process.exit(0);
}

console.log(`\nНайдено публикаций: ${queue.length}\n`);

queue.forEach((item, index) => {
  console.log("------------------------------------");
  console.log(`${index + 1}. ${item.occasionTitle}`);
  console.log(`Дата: ${item.date}`);
  console.log(`Площадка: ${item.platform}`);
  console.log(`ID: ${item.approvalId}`);
  console.log(`Статус: ${item.status}`);
  console.log(`Черновик: ${item.draftFile || "не указан"}`);

  if (item.editor) {
    console.log(`Оценка редактора: ${item.editor.score}/10`);
    console.log(`Решение редактора: ${item.editor.status}`);
  }

  if (item.factChecker) {
    console.log(`Проверка фактов: ${item.factChecker.status}`);
  }

  if (item.decisionNote) {
    console.log(`Комментарий: ${item.decisionNote}`);
  }
});

console.log("\n====================================");
