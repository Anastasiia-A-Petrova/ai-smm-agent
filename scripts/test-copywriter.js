
const fs = require("fs");
const assert = require("assert");
const { createPost } = require("../src/agents/copywriter");

async function testCopywriter() {
  let draftFile = null;

  try {
    console.log("\n🧪 COPYWRITER TEST\n");

    const uniqueTopic = `Тестовая публикация ${Date.now()}`;
    const mockText = "Это тестовый текст публикации.";

    const result = await createPost({
      topic: uniqueTopic,
      platform: "vk",
      testResult: {
        text: mockText,
        provider: "test",
        model: "mock"
      }
    });

    draftFile = result.file;

    assert.ok(fs.existsSync(draftFile), "Файл черновика создан");

    const content = fs.readFileSync(draftFile, "utf8");

    assert.ok(content.includes(uniqueTopic), "Тема сохранена");
    assert.ok(content.includes("ВКонтакте"), "Площадка сохранена");
    assert.ok(content.includes(mockText), "Текст сохранён");
    assert.strictEqual(result.provider, "test");
    assert.strictEqual(result.model, "mock");

    console.log("✅ Создание черновика");
    console.log("✅ Сохранение темы");
    console.log("✅ Сохранение площадки");
    console.log("✅ Сохранение текста");
    console.log("✅ Использование тестового результата без AI");

    console.log("\n🎉 Все тесты Copywriter пройдены!");
  } finally {
    if (draftFile && fs.existsSync(draftFile)) {
      fs.unlinkSync(draftFile);
      console.log("\n🧹 Временный черновик удалён");
    }
  }
}

testCopywriter().catch(error => {
  console.error("\n❌ Ошибка теста:", error);
  process.exitCode = 1;
});
