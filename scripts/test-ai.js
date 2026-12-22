require("dotenv").config();

const { generate } = require("../src/ai/ai-router");

async function main() {
  const prompt = `
Ты — дружелюбный SMM-специалист проекта «ЕСТЬ ПОВОД!».

Напиши короткий пост для русскоязычной аудитории 45–65 лет.

Тема: почему приятно получать открытки без особого повода.

Требования:
- Тёплый, естественный язык.
- Не используй банальные рекламные фразы.
- Объём: 500–700 символов.
- Добавь подходящий заголовок.
- В конце задай читателям один вопрос.
`;

  const result = await generate(prompt);

  console.log("\n================================");
  console.log("РЕЗУЛЬТАТ ГЕНЕРАЦИИ");
  console.log("================================");

  console.log("Провайдер:", result.provider);
  console.log("Модель:", result.model);

  console.log("\n" + result.text);
}

main().catch(error => {
  console.error("\nОшибка:", error.message);
  process.exitCode = 1;
});
