
const fs = require("fs");
const path = require("path");
const vm = require("vm");

function inspectCollection(filePath) {
  const absolutePath = path.resolve(filePath);

  if (!fs.existsSync(absolutePath)) {
    throw new Error(`Файл коллекции не найден: ${absolutePath}`);
  }

  const source = fs.readFileSync(absolutePath, "utf8");

  const executableSource = source.replace(
    /export\s+default\s+occasions\s*;?\s*$/,
    "module.exports = occasions;"
  );

  if (executableSource === source) {
    throw new Error("Не удалось распознать экспорт массива occasions");
  }

  const sandbox = {
    module: { exports: {} }
  };

  vm.runInNewContext(executableSource, sandbox, {
    timeout: 2000
  });

  const occasions = sandbox.module.exports;

  if (!Array.isArray(occasions)) {
    throw new Error("Коллекция не является массивом");
  }

  const categories = {};
  const dateRules = {};
  const ids = new Set();
  const duplicateIds = [];
  const invalidDates = [];

  for (const item of occasions) {
    const category = item.category || "без категории";

    categories[category] ??= {
      label: item.categoryLabel || category,
      count: 0
    };

    categories[category].count++;

    if (item.dateRule) {
      const ruleType = item.dateRule.type || "unknown";
      dateRules[ruleType] = (dateRules[ruleType] || 0) + 1;
    }

    if (ids.has(item.id)) {
      duplicateIds.push(item.id);
    }

    ids.add(item.id);

    if (item.date && !/^\d{2}-\d{2}$/.test(item.date)) {
      invalidDates.push(`${item.id}: ${item.date}`);
    }
  }

  console.log("\n====================================");
  console.log("☀️ АНАЛИЗ КОЛЛЕКЦИИ ЕСТЬ ПОВОД!");
  console.log("====================================");

  console.log(`\nВсего поводов: ${occasions.length}`);
  console.log(`Категорий: ${Object.keys(categories).length}`);
  console.log(`Поводов с вычисляемыми датами: ${
    occasions.filter(item => item.dateRule).length
  }`);

  console.log("\n📂 КАТЕГОРИИ:");

  for (const [id, category] of Object.entries(categories)) {
    console.log(
      `${id} — ${category.label}: ${category.count}`
    );
  }

  console.log("\n📅 ПРАВИЛА ДАТ:");

  if (Object.keys(dateRules).length) {
    for (const [type, count] of Object.entries(dateRules)) {
      console.log(`${type}: ${count}`);
    }
  } else {
    console.log("Вычисляемых дат нет");
  }

  console.log("\n🔍 ПРОВЕРКИ:");

  console.log(
    duplicateIds.length
      ? `⚠️ Повторяющиеся ID: ${duplicateIds.join(", ")}`
      : "✅ Повторяющихся ID нет"
  );

  console.log(
    invalidDates.length
      ? `⚠️ Некорректные даты: ${invalidDates.join("; ")}`
      : "✅ Формат фиксированных дат корректен"
  );

  console.log("\n📋 ПОЛЯ ПОВОДОВ:");

  const fields = [
    ...new Set(occasions.flatMap(item => Object.keys(item)))
  ];

  console.log(fields.join(", "));

  console.log("\n====================================");
  console.log("Анализ завершён. Исходный файл не изменён.");
  console.log("====================================\n");
}

const filePath = process.argv[2];

if (!filePath) {
  console.log(
    'Пример: node scripts/inspect-collection.js "путь-к-occasions.js"'
  );
  process.exitCode = 1;
} else {
  try {
    inspectCollection(filePath);
  } catch (error) {
    console.error("\n❌ Ошибка:", error.message);
    process.exitCode = 1;
  }
}
