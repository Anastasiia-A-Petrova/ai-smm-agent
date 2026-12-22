require("dotenv").config();

async function main() {
  if (!process.env.GROQ_API_KEY) {
    throw new Error("GROQ_API_KEY не найден в .env");
  }

  const { default: Groq } = await import("groq-sdk");

  const groq = new Groq({
    apiKey: process.env.GROQ_API_KEY
  });

  const response = await groq.chat.completions.create({
    model: process.env.GROQ_MODEL || "openai/gpt-oss-20b",
    messages: [
      {
        role: "user",
        content: "Ответь одной короткой фразой на русском: Groq API работает."
      }
    ],
    max_completion_tokens: 200
  });

  console.log("Модель:", response.model);
  console.log("Ответ:", response.choices[0].message.content);
}

main().catch(error => {
  console.error("Ошибка Groq:", error.status || "");
  console.error(error.message);
  process.exit(1);
});
