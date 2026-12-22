require("dotenv").config();

async function main() {
  const { default: Groq } = await import("groq-sdk");

  const groq = new Groq({
    apiKey: process.env.GROQ_API_KEY
  });

  const response = await groq.chat.completions.create({
    model: process.env.GROQ_MODEL || "openai/gpt-oss-20b",
    messages: [{
      role: "user",
      content: "Найди официальную страницу ООН о Всемирном дне борьбы с диабетом. Кратко укажи дату и верни ссылки на источники."
    }],
    tools: [{ type: "browser_search" }],
    tool_choice: "required",
    max_completion_tokens: 1200
  });

  const message = response.choices[0].message;

  console.log("\n--- ОТВЕТ ---\n");
  console.log(message.content);

  console.log("\n--- АННОТАЦИИ / ССЫЛКИ ---\n");
  console.log(JSON.stringify(message.annotations || [], null, 2));

  console.log("\n--- ДОПОЛНИТЕЛЬНЫЕ ПОЛЯ ---\n");
  console.log(
    JSON.stringify(
      Object.keys(response).filter(key =>
        !["id", "object", "created", "model", "choices", "usage"].includes(key)
      ),
      null,
      2
    )
  );
}

main().catch(error => {
  console.error("Ошибка:", error.status || "");
  console.error(error.message);
  process.exit(1);
});
