const {
  STATUSES,
  findVisualTask,
  updateVisualTaskStatus
} = require("./visual-queue");

const { createVisualPrompt } = require("./visual-prompt-generator");
const { generateImage } = require("./visual-generator");

// Защита от одновременной обработки одной задачи
const processingTasks = new Set();

// Обработка одной визуальной задачи
async function processVisualTask(taskId) {
  if (!taskId || typeof taskId !== "string") {
    throw new Error("Не указан идентификатор визуальной задачи");
  }

  if (processingTasks.has(taskId)) {
    return {
      success: false,
      skipped: true,
      reason: "Задача уже обрабатывается"
    };
  }

  const task = findVisualTask(taskId);

  if (!task) {
    throw new Error(`Визуальная задача не найдена: ${taskId}`);
  }

  if (task.status !== STATUSES.PENDING) {
    return {
      success: false,
      skipped: true,
      reason: `Недопустимый статус задачи: ${task.status}`
    };
  }

  processingTasks.add(taskId);

  try {
    // Отмечаем начало обработки
    updateVisualTaskStatus(taskId, STATUSES.PROCESSING);

    console.log(`\n🎨 Visual Worker: ${taskId}`);
    console.log("1. Создаём промпт...");

    // Создаём промпт на основе одобренной публикации
    const promptResult = await createVisualPrompt(task.draftFile);

    console.log(`Промпт получен: ${promptResult.provider}`);
    console.log("2. Генерируем изображение...");

    // Передаём промпт в Cloudflare FLUX
    const imageResult = await generateImage(
      promptResult.prompt,
      taskId
    );

    // Сохраняем результат и завершаем задачу
    const completedTask = updateVisualTaskStatus(
      taskId,
      STATUSES.COMPLETED,
      null,
      {
        prompt: promptResult.prompt,
        promptProvider: promptResult.provider,
        promptModel: promptResult.model,
        imagePath: imageResult.imagePath,
        imageModel: imageResult.model,
        imageCreatedAt: imageResult.createdAt,
        completedAt: new Date().toISOString()
      }
    );

    console.log(`✅ Визуальная задача завершена: ${taskId}`);

    return {
      success: true,
      task: completedTask
    };

  } catch (error) {
    console.error(
      `❌ Ошибка визуальной задачи ${taskId}:`,
      error.message
    );

    try {
      const failedTask = updateVisualTaskStatus(
        taskId,
        STATUSES.FAILED,
        error.message
      );

      return {
        success: false,
        task: failedTask,
        error: error.message
      };

    } catch (statusError) {
      console.error(
        "Не удалось сохранить статус failed:",
        statusError.message
      );

      throw statusError;
    }

  } finally {
    processingTasks.delete(taskId);
  }
}

module.exports = {
  processVisualTask
};
