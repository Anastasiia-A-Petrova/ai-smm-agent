require("dotenv").config();

const { createPost } = require("../src/agents/copywriter");

async function main() {
  const args = process.argv.slice(2);

  const platform = args[0];
  const topic = args.slice(1).join(" ").trim();

  if (!platform || !topic) {
    console.log(`
Использование:
node scripts/create-post.js <площадка> "<тема>"

Площадки:
vk
ok
telegram
max

Пример:
node scripts/create-post.js vk "Почему важно радовать близких без повода"
`);
    process.exitCode = 1;
    return;
  }

  const result = await createPost({ topic, platform });

  console.log("\n========== РЕЗУЛЬТАТ ==========");
  console.log("Провайдер:", result.provider);
  console.log("Модель:", result.model);
  console.log("Площадка:", result.platform);
  console.log("Черновик:", result.file);
}

main().catch(error => {
  console.error("\n❌ Ошибка:", error.message);
  process.exitCode = 1;
});
