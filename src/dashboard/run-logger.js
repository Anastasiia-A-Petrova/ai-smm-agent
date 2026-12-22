const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const ROOT = path.join(__dirname, "../..");
const RUNS_DIR = path.join(ROOT, "history", "runs");

function writeRun(run) {
  fs.mkdirSync(RUNS_DIR, { recursive: true });

  const filePath = path.join(RUNS_DIR, `${run.id}.json`);
  const temporaryPath = `${filePath}.tmp`;

  fs.writeFileSync(
    temporaryPath,
    JSON.stringify(run, null, 2),
    "utf8"
  );

  fs.renameSync(temporaryPath, filePath);
}

function readRun(runId) {
  const filePath = path.join(RUNS_DIR, `${runId}.json`);

  if (!fs.existsSync(filePath)) {
    throw new Error(`Запуск не найден: ${runId}`);
  }

  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function startRun(type, metadata = {}) {
  const now = new Date();

  const run = {
    id: `run-${now.getTime()}-${crypto.randomUUID()}`,
    type,
    status: "running",
    startedAt: now.toISOString(),
    finishedAt: null,
    durationMs: null,
    metadata,
    stages: [],
    error: null
  };

  writeRun(run);

  return run;
}

function startStage(runId, name, metadata = {}) {
  const run = readRun(runId);

  const stage = {
    id: crypto.randomUUID(),
    name,
    status: "running",
    startedAt: new Date().toISOString(),
    finishedAt: null,
    durationMs: null,
    metadata,
    error: null
  };

  run.stages.push(stage);
  writeRun(run);

  return stage.id;
}

function finishStage(runId, stageId, status = "completed", error = null) {
  const run = readRun(runId);

  const stage = run.stages.find(item => item.id === stageId);

  if (!stage) {
    throw new Error(`Этап не найден: ${stageId}`);
  }

  const finishedAt = new Date();

  stage.status = status;
  stage.finishedAt = finishedAt.toISOString();
  stage.durationMs =
    finishedAt.getTime() - new Date(stage.startedAt).getTime();

  stage.error = error
    ? {
        message: error.message || String(error)
      }
    : null;

  writeRun(run);

  return stage;
}

function finishRun(runId, status = "completed", error = null) {
  const run = readRun(runId);
  const finishedAt = new Date();

  run.status = status;
  run.finishedAt = finishedAt.toISOString();
  run.durationMs =
    finishedAt.getTime() - new Date(run.startedAt).getTime();

  run.error = error
    ? {
        message: error.message || String(error),
        stack: error.stack || null
      }
    : null;

  writeRun(run);

  return run;
}

module.exports = {
  startRun,
  startStage,
  finishStage,
  finishRun
};
