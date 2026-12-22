const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "../..");
const APPROVALS_DIR = path.join(ROOT, "approvals");
const QUEUE_DIR = path.join(APPROVALS_DIR, "queue");

const STATUSES = {
  PENDING: "pending",
  APPROVED: "approved",
  REVISION_REQUESTED: "revision_requested",
  REJECTED: "rejected"
};

function ensureDirectories() {
  fs.mkdirSync(QUEUE_DIR, { recursive: true });
}

function readJson(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Файл не найден: ${filePath}`);
  }

  return JSON.parse(
    fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "")
  );
}

function getApprovalPath(approvalId) {
  if (!/^[a-zA-Z0-9_-]+$/.test(approvalId)) {
    throw new Error("Некорректный идентификатор публикации");
  }

  return path.join(QUEUE_DIR, `${approvalId}.json`);
}

// Добавление публикации в очередь
function registerForApproval(pipelineReportPath) {
  ensureDirectories();

  const report = readJson(pipelineReportPath);

  if (report.status !== "ready_for_human_review") {
    throw new Error("Публикация не готова к проверке человеком");
  }

  if (report.humanApprovalRequired !== true) {
    throw new Error("Для публикации не предусмотрено ручное одобрение");
  }

  const approvalId = [
    report.date,
    report.occasionId,
    report.platform
  ].join("-");

  const approvalPath = getApprovalPath(approvalId);

  if (fs.existsSync(approvalPath)) {
    throw new Error(
      `Публикация уже находится в очереди: ${approvalId}`
    );
  }

  const approval = {
    approvalId,
    status: STATUSES.PENDING,

    occasionTitle: report.occasionTitle,
    occasionId: report.occasionId,
    date: report.date,
    platform: report.platform,

    draftFile: report.editor?.file || report.copywriter?.file || null,

    versions: [
    {
        version: 1,
        draftFile: report.editor?.file || report.copywriter?.file || null,
        pipelineReport: path.relative(ROOT, pipelineReportPath),
        createdAt: new Date().toISOString()
    }
    ],

    pipelineReport: path.relative(ROOT, pipelineReportPath),

    editor: report.editor || null,
    factChecker: report.factChecker || null,

    editorialContext: report.editorialContext || null,
    sources: report.sources || [],

    decisionNote: null,
    decisionHistory: [],

    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  fs.writeFileSync(
    approvalPath,
    JSON.stringify(approval, null, 2),
    "utf8"
  );

  console.log("\n📥 Публикация добавлена в очередь одобрения:");
  console.log(approvalPath);

  return approval;
}

// Получение очереди публикаций
function getApprovalQueue(status = STATUSES.PENDING) {
  ensureDirectories();

  const files = fs.readdirSync(QUEUE_DIR)
    .filter(file => file.endsWith(".json"));

  const queue = files.map(file =>
    readJson(path.join(QUEUE_DIR, file))
  );

  return queue
    .filter(item => !status || item.status === status)
    .sort((a, b) =>
      new Date(b.createdAt) - new Date(a.createdAt)
    );
}

// Поиск публикации по дате, поводу и площадке.
function findApproval(approvalId) {
  ensureDirectories();

  const approvalPath = getApprovalPath(approvalId);

  if (!fs.existsSync(approvalPath)) {
    return null;
  }

  return readJson(approvalPath);
}

// Изменение статуса публикации
function updateApprovalStatus(approvalId, status, note = "") {
  ensureDirectories();

  const allowedStatuses = [
    STATUSES.APPROVED,
    STATUSES.REVISION_REQUESTED,
    STATUSES.REJECTED
  ];

  if (!allowedStatuses.includes(status)) {
    throw new Error(`Недопустимый статус: ${status}`);
  }

  const approvalPath = getApprovalPath(approvalId);
  const approval = readJson(approvalPath);

  if (
    approval.status === STATUSES.APPROVED ||
    approval.status === STATUSES.REJECTED
  ) {
    throw new Error(
      `Нельзя изменить окончательное решение: ${approval.status}`
    );
  }

    const previousStatus = approval.status;
    const now = new Date().toISOString();

    approval.status = status;
    approval.decisionNote = note;
    approval.updatedAt = now;

    approval.decisionHistory = approval.decisionHistory || [];

    approval.decisionHistory.push({
    previousStatus,
    newStatus: status,
    note,
    decidedAt: now
    });

  fs.writeFileSync(
    approvalPath,
    JSON.stringify(approval, null, 2),
    "utf8"
  );

  console.log(`\n📋 Статус публикации изменён: ${status}`);

  return approval;
}


// Добавление новой версии публикации после доработки
function addApprovalVersion(approvalId, pipelineReportPath) {
  ensureDirectories();

  const report = readJson(pipelineReportPath);

  if (report.status !== "ready_for_human_review") {
    throw new Error("Новая версия не готова к проверке человеком");
  }

  if (report.humanApprovalRequired !== true) {
    throw new Error("Для публикации не предусмотрено ручное одобрение");
  }

  const approvalPath = getApprovalPath(approvalId);
  const approval = readJson(approvalPath);

  if (
    approval.status === STATUSES.APPROVED ||
    approval.status === STATUSES.REJECTED
  ) {
    throw new Error("Нельзя обновить окончательно одобренную или отклонённую публикацию");
  }

  const now = new Date().toISOString();
  const newVersion = (approval.versions?.length || 1) + 1;
  const draftFile = report.editor?.file || report.copywriter?.file || null;

  approval.versions = approval.versions || [];

  approval.versions.push({
    version: newVersion,
    draftFile,
    pipelineReport: path.relative(ROOT, pipelineReportPath),
    createdAt: now
  });

  approval.draftFile = draftFile;
  approval.pipelineReport = path.relative(ROOT, pipelineReportPath);
  approval.editor = report.editor || null;
  approval.factChecker = report.factChecker || null;
  approval.editorialContext = report.editorialContext || approval.editorialContext || null;
  approval.sources = report.sources || approval.sources || [];

    const previousStatus = approval.status;

    approval.status = STATUSES.PENDING;
    approval.decisionNote = null;
    approval.updatedAt = now;

    approval.decisionHistory = approval.decisionHistory || [];

    approval.decisionHistory.push({
    previousStatus,
    newStatus: STATUSES.PENDING,
    note: "Новая версия прошла проверки и возвращена в очередь одобрения",
    decidedAt: now
    });

  fs.writeFileSync(
    approvalPath,
    JSON.stringify(approval, null, 2),
    "utf8"
  );

  console.log(`\n📄 Добавлена версия ${newVersion} публикации: ${approvalId}`);
  console.log("📥 Публикация возвращена в очередь одобрения");

  return approval;
}

module.exports = {
  STATUSES,
  registerForApproval,
  getApprovalQueue,
  findApproval,
  updateApprovalStatus,
  addApprovalVersion
};
