require("dotenv").config();

const { reviewPost } = require("../src/agents/editor");

async function main() {
  const filePath = process.argv[2];

  if (!filePath) {
    console.log(`
Использование:
node scripts/review-post.js "путь-к-черновику"

Пример:
node scripts/review-post.js "drafts/2026-11-09-vk-post.md"
`);
    process.exitCode = 1;
    return;
  }

  await reviewPost(filePath);
}

main().catch(error => {
  console.error("\n❌ Ошибка редактора:", error.message);
  process.exitCode = 1;
});
