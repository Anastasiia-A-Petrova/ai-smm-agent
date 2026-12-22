
require("dotenv").config();

const { createPost } = require("../src/agents/copywriter");
const { reviewPost } = require("../src/agents/editor");

async function runPipeline({ platform, topic }) {
  console.log("\n====================================");
  console.log("☀️ ЕСТЬ ПОВОД! — SMM PIPELINE");
  console.log("====================================");

  console.log(`Площадка: ${platform}`);
  console.log(`Тема: ${topic}`);

  // ЭТАП 1. Создание публикации
  console.log("\n📝 ЭТАП 1. COPYWRITER");
  console.log("Создаём публикацию...");

  const draft = await createPost({ topic, platform });

  if (!draft || !draft.file) {
    throw new Error("Copywriter не вернул путь к черновику");
  }

  console.log("✅ Черновик создан:");
  console.log(draft.file);

  // ЭТАП 2. Редакторская проверка
  console.log("\n🔎 ЭТАП 2. EDITOR");
  console.log("Передаём черновик на проверку...");

  const review = await reviewPost(draft.file);

  console.log("\n====================================");
  console.log("🎉 PIPELINE ЗАВЕРШЁН");
  console.log("====================================");

  console.log(`Оценка редактора: ${review.score}/10`);
  console.log(`Решение: ${review.decision}`);

  console.log("\n📄 Итоговая публикация:");
  console.log(review.file);

  console.log("\n📋 Отчёт редактора:");
  console.log(review.report);

  return { draft, review };
}

async function main() {
  const platform = process.argv[2];
  const topic = process.argv.slice(3).join(" ").trim();

  const allowedPlatforms = ["vk", "ok", "telegram", "max"];

  if (!allowedPlatforms.includes(platform) || !topic) {
    console.log(`
Использование:
node scripts/run-pipeline.js <площадка> "<тема>"

Площадки: vk, ok, telegram, max

Пример:
node scripts/run-pipeline.js vk "Почему важно радовать близких без повода"
`);
    process.exitCode = 1;
    return;
  }

  await runPipeline({ platform, topic });
}

main().catch(error => {
  console.error("\n❌ PIPELINE завершился с ошибкой:");
  console.error(error.message);
  process.exitCode = 1;
});

