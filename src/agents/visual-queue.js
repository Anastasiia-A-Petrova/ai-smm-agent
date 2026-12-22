
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "../..");
const VISUAL_QUEUE_DIR = path.join(ROOT, "visuals", "queue");

const STATUSES = {
  PENDING: "pending",
  PROCESSING: "processing",
  COMPLETED: "completed",
  FAILED: "failed"
};

function ensureDirectories() {
  fs.mkdirSync(VISUAL_QUEUE_DIR, { recursive: true });
}

function getTaskPath(taskId) {
  if (!/^[a-zA-Z0-9_-]+$/.test(taskId)) {
    throw new Error("Некорректный идентификатор визуальной задачи");
  }

  return path.join(VISUAL_QUEUE_DIR, `${taskId}.json`);
}

function readJson(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error("Файл визуальной задачи не найден");
  }

  return JSON.parse(
    fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "")
  );
}

// Постановка визуальной задачи в очередь
function registerVisualTask(approval) {
  ensureDirectories();

  if (!approval || approval.status !== "approved") {
    throw new Error("Можно создавать визуальную задачу только для одобренной публикации");
  }

  const versions = approval.versions || [];
  const currentVersion = versions[versions.length - 1];

  if (!currentVersion) {
    throw new Error("У публикации отсутствует информация о версии");
  }

  const version = currentVersion.version;
  const taskId = `${approval.approvalId}-v${version}`;
  const taskPath = getTaskPath(taskId);

  // Проверяем существующую задачу для этой версии
  if (fs.existsSync(taskPath)) {
    const existingTask = readJson(taskPath);

    // Не запускаем повторно активные или завершённые задачи
    if (existingTask.status !== STATUSES.FAILED) {
      return {
        created: false,
        task: existingTask
      };
    }

    // Неудачную задачу возвращаем в очередь
    existingTask.status = STATUSES.PENDING;
    existingTask.error = null;
    existingTask.retryCount = (existingTask.retryCount || 0) + 1;
    existingTask.updatedAt = new Date().toISOString();

    fs.writeFileSync(
      taskPath,
      JSON.stringify(existingTask, null, 2),
      "utf8"
    );

    console.log(`Визуальная задача возвращена в очередь: ${taskId}`);

    return {
      created: false,
      retried: true,
      task: existingTask
    };
  }

  const now = new Date().toISOString();

  const task = {
    taskId,
    approvalId: approval.approvalId,
    version,

    occasionTitle: approval.occasionTitle,
    occasionId: approval.occasionId,
    date: approval.date,
    platform: approval.platform,

    draftFile: currentVersion.draftFile,
    pipelineReport: currentVersion.pipelineReport,

    status: STATUSES.PENDING,
    error: null,
    retryCount: 0,

    createdAt: now,
    updatedAt: now
  };

  fs.writeFileSync(
    taskPath,
    JSON.stringify(task, null, 2),
    "utf8"
  );

  console.log(`Визуальная задача добавлена в очередь: ${taskId}`);

  return {
    created: true,
    task
  };
}

// Получение визуальных задач
function getVisualQueue(status = null) {
  ensureDirectories();

  const files = fs.readdirSync(VISUAL_QUEUE_DIR)
    .filter(file => file.endsWith(".json"));

  const tasks = files.map(file =>
    readJson(path.join(VISUAL_QUEUE_DIR, file))
  );

  return tasks
    .filter(task => !status || task.status === status)
    .sort((a, b) =>
      new Date(b.createdAt) - new Date(a.createdAt)
    );
}

// Поиск задачи
function findVisualTask(taskId) {
  ensureDirectories();

  const taskPath = getTaskPath(taskId);

  if (!fs.existsSync(taskPath)) {
    return null;
  }

  return readJson(taskPath);
}

// Повторная постановка неудачной задачи в очередь
function retryVisualTask(taskId) {
  ensureDirectories();

  const taskPath = getTaskPath(taskId);
  const task = readJson(taskPath);

  if (task.status !== STATUSES.FAILED) {
    throw new Error(
      "Повторить можно только задачу со статусом failed"
    );
  }

  task.status = STATUSES.PENDING;
  task.error = null;
  task.retryCount = (task.retryCount || 0) + 1;
  task.updatedAt = new Date().toISOString();

  fs.writeFileSync(
    taskPath,
    JSON.stringify(task, null, 2),
    "utf8"
  );

  console.log(`Визуальная задача возвращена в очередь: ${taskId}`);

  return task;
}

// Изменение статуса задачи и сохранение дополнительных данных
function updateVisualTaskStatus(taskId, status, error = null, data = {}) {
  ensureDirectories();

  if (!Object.values(STATUSES).includes(status)) {
    throw new Error(`Недопустимый статус визуальной задачи: ${status}`);
  }

  const taskPath = getTaskPath(taskId);
  const task = readJson(taskPath);

  task.status = status;
  task.error = status === STATUSES.FAILED ? error : null;

  if (data && typeof data === "object" && !Array.isArray(data)) {
    Object.assign(task, data);
  }

  task.updatedAt = new Date().toISOString();

  fs.writeFileSync(
    taskPath,
    JSON.stringify(task, null, 2),
    "utf8"
  );

  return task;
}

module.exports = {
  STATUSES,
  registerVisualTask,
  getVisualQueue,
  findVisualTask,
  updateVisualTaskStatus,
  retryVisualTask
};
