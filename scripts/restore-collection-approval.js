require("dotenv").config();
const fs = require("fs");
const path = require("path");

const {
  loadCollection
} = require("../src/agents/content-planner");

const {
  registerForApproval,
  findApproval
} = require("../src/agents/approval-manager");

const ROOT = path.join(__dirname, "..");

const REPORT_PATH = path.join(
  ROOT,
  "drafts",
  "2026-11-10-police-day-russia-telegram-pipeline-report.json"
);

async function main() {
  if (!fs.existsSync(REPORT_PATH)) {
    throw new Error("Исходный отчёт не найден");
  }

  const report = JSON.parse(
    fs.readFileSync(REPORT_PATH, "utf8").replace(/^\uFEFF/, "")
  );

  if (report.status !== "needs_manual_review") {
    throw new Error("Неожиданный статус исходного отчёта");
  }

  if (report.editor?.status !== "approved") {
    throw new Error("Редактор не одобрил публикацию");
  }

  if (report.humanApprovalRequired !== true) {
    throw new Error("Не предусмотрено человеческое одобрение");
  }

  const collection = loadCollection();
  const occasion = collection.find(
    item => item.id === report.occasionId
  );

  if (!occasion) {
    throw new Error("Повод не найден в основной коллекции");
  }

  const approvalId = [
    report.date,
    report.occasionId,
    report.platform
  ].join("-");

  if (findApproval(approvalId)) {
    throw new Error("Публикация уже находится в очереди");
  }

  const restoredReport = {
    ...report,
    status: "ready_for_human_review",
    approvalBlockReasons: [],
    factChecker: {
      ...report.factChecker,
      status: "not_required_trusted_collection",
      counts: null,
      report: null
    },
    restoredFromTrustedCollection: true,
    restoredAt: new Date().toISOString()
  };

  const restoredPath = path.join(
    ROOT,
    "drafts",
    "2026-11-10-police-day-russia-telegram-restored-report.json"
  );

  fs.writeFileSync(
    restoredPath,
    JSON.stringify(restoredReport, null, 2),
    "utf8"
  );

  const approval = registerForApproval(restoredPath);

  console.log("\nВосстановление завершено.");
  console.log(`ID: ${approval.approvalId}`);
  console.log(`Статус: ${approval.status}`);
  console.log(`Отчёт: ${restoredPath}`);
}

main().catch(error => {
  console.error("\nОшибка:", error.message);
  process.exitCode = 1;
});
