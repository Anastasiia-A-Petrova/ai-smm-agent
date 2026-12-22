const http = require("http");
const fs = require("fs");
const path = require("path");

const {
  getApprovalQueue,
  findApproval,
  updateApprovalStatus,
  registerForApproval
} = require("../agents/approval-manager");

const {
  registerVisualTask,
  getVisualQueue,
  retryVisualTask
} = require("../agents/visual-queue");
const { spawn } = require("child_process");

const ROOT = path.join(__dirname, "../..");
require("dotenv").config({ path: path.join(ROOT, ".env") });
const { processVisualTask } = require("../agents/visual-worker");
const PUBLIC_DIR = __dirname;
const PORT = 3000;

// Фоновый запуск визуальной задачи
function startVisualTask(taskId) {
  setImmediate(() => {
    processVisualTask(taskId).catch(error => {
      console.error(
        `Не удалось запустить визуальную задачу ${taskId}:`,
        error.message
      );
    });
  });
}

let dailyRunState = {
  active: false,
  startedAt: null,
  finishedAt: null,
  exitCode: null,
  error: null,
  output: []
};

let retryRunState = {
  active: false,
  startedAt: null,
  finishedAt: null,
  exitCode: null,
  error: null,
  output: []
};

function send(res, status, data, type = "application/json; charset=utf-8") {
  res.writeHead(status, { "Content-Type": type });
  res.end(type.startsWith("application/json")
    ? JSON.stringify(data)
    : data
  );
}

function getPipelineReports() {
  const draftsDir = path.join(ROOT, "drafts");

  if (!fs.existsSync(draftsDir)) {
    return [];
  }

  const files = fs.readdirSync(draftsDir)
    .filter(file => file.endsWith("-pipeline-report.json"));

  const reports = files.map(file => {
    try {
      const fullPath = path.join(draftsDir, file);
      const report = JSON.parse(
        fs.readFileSync(fullPath, "utf8")
      );

      return {
        file,
        ...report
      };
    } catch (error) {
      return {
        file,
        parseError: error.message
      };
    }
  });

  return reports.sort((a, b) => {
    return new Date(b.createdAt || 0) -
           new Date(a.createdAt || 0);
  });
}



function getContentPlans() {
  const plansDir = path.join(ROOT, "plans");

  if (!fs.existsSync(plansDir)) {
    return [];
  }

  const files = fs.readdirSync(plansDir)
    .filter(file => file.endsWith("-plan.json"));

  const plans = files.map(file => {
    try {
      const fullPath = path.join(plansDir, file);
      const plan = JSON.parse(
        fs.readFileSync(fullPath, "utf8")
      );

      const selected = Array.isArray(plan.selected)
        ? plan.selected
        : [];

      const notSelected = Array.isArray(plan.notSelected)
        ? plan.notSelected
        : [];

      return {
        file,
        ...plan,
        statistics: {
          selected: selected.length,
          notSelected: notSelected.length,
          publicationsPlanned: selected.reduce(
            (total, item) =>
              total + (Array.isArray(item.platforms)
                ? item.platforms.length
                : 0),
            0
          )
        }
      };
    } catch (error) {
      return {
        file,
        parseError: error.message
      };
    }
  });

  return plans.sort((a, b) => {
    return (b.date || "").localeCompare(a.date || "");
  });
}


function readJsonFile(fullPath, file) {
  try {
    return {
      file,
      data: JSON.parse(fs.readFileSync(fullPath, "utf8"))
    };
  } catch (error) {
    return {
      file,
      parseError: error.message
    };
  }
}

function getResearchData() {
  const researchDir = path.join(ROOT, "research");

  if (!fs.existsSync(researchDir)) {
    return {
      reports: [],
      proposals: [],
      dailyReports: [],
      progress: null
    };
  }

  const files = fs.readdirSync(researchDir);

  const reports = files
    .filter(file => /^\d{4}-\d{2}-\d{2}-report\.json$/.test(file))
    .map(file =>
      readJsonFile(path.join(researchDir, file), file)
    );

  const proposals = files
    .filter(file => /^\d{4}-\d{2}-\d{2}-proposals\.json$/.test(file))
    .map(file =>
      readJsonFile(path.join(researchDir, file), file)
    );

  const dailyReportsDir = path.join(researchDir, "daily-reports");

  const dailyReports = fs.existsSync(dailyReportsDir)
    ? fs.readdirSync(dailyReportsDir)
        .filter(file => file.endsWith(".json"))
        .map(file =>
          readJsonFile(
            path.join(dailyReportsDir, file),
            `daily-reports/${file}`
          )
        )
    : [];

  const progressPath = path.join(researchDir, "daily-progress.json");

  const progress = fs.existsSync(progressPath)
    ? readJsonFile(progressPath, "daily-progress.json")
    : null;

  return {
    reports,
    proposals,
    dailyReports,
    progress
  };
}


function getRuns() {
  const runsDir = path.join(ROOT, "history", "runs");

  if (!fs.existsSync(runsDir)) {
    return [];
  }

  const files = fs.readdirSync(runsDir)
    .filter(file => file.endsWith(".json"));

  const runs = files.map(file => {
    try {
      const fullPath = path.join(runsDir, file);
      const run = JSON.parse(
        fs.readFileSync(fullPath, "utf8")
      );

      return {
        ...run,
        file
      };
    } catch (error) {
      return {
        file,
        parseError: error.message
      };
    }
  });

  return runs.sort((a, b) => {
    return new Date(b.startedAt || 0) -
           new Date(a.startedAt || 0);
  });
}


function getErrors() {
  const errors = [];

  // 1. Ошибки запусков и отдельных этапов
  const runs = getRuns();

  for (const run of runs) {
    if (run.parseError) {
      errors.push({
        source: "run",
        file: run.file,
        type: "parse_error",
        message: run.parseError
      });

      continue;
    }

    if (run.error) {
      errors.push({
        source: "run",
        runId: run.id,
        type: "run_error",
        status: run.status,
        startedAt: run.startedAt,
        message: run.error.message || String(run.error)
      });
    }

    for (const stage of run.stages || []) {
      if (stage.error || stage.status === "failed") {
        errors.push({
          source: "stage",
          runId: run.id,
          runType: run.type,
          stageId: stage.id,
          stage: stage.name,
          type: "stage_error",
          status: stage.status,
          startedAt: stage.startedAt,
          message: stage.error?.message || "Этап завершился с ошибкой"
        });
      }
    }
  }

  // 2. Ошибки отдельных публикаций и повреждённых отчётов
  const research = getResearchData();

  for (const report of research.dailyReports) {
    if (report.parseError) {
      errors.push({
        source: "daily-report",
        file: report.file,
        type: "parse_error",
        message: report.parseError
      });

      continue;
    }

    const data = report.data;

    for (const post of data?.posts || []) {
      if (post.status === "error") {
        errors.push({
          source: "publication",
          file: report.file,
          type: "publication_error",
          date: data.date,
          occasionId: post.occasionId,
          occasionTitle: post.occasionTitle,
          platform: post.platform,
          message: post.reason || "Неизвестная ошибка публикации"
        });
      }
    }
  }

  // 3. Повреждённые pipeline-отчёты
  const pipeline = getPipelineReports();

  for (const report of pipeline) {
    if (report.parseError) {
      errors.push({
        source: "pipeline-report",
        file: report.file,
        type: "parse_error",
        message: report.parseError
      });
    }
  }

  return errors.sort((a, b) => {
    const dateA = a.startedAt || a.date || "";
    const dateB = b.startedAt || b.date || "";

    return String(dateB).localeCompare(String(dateA));
  });
}


function getOverviewData() {
  const queue = getApprovalQueue(null).filter(item => !item.archivedAt);
  const pipeline = getPipelineReports();
  const plans = getContentPlans();
  const research = getResearchData();
  const runs = getRuns();
  const errors = getErrors();

  const countByStatus = (items) => {
    return items.reduce((result, item) => {
      const status = item.status || "unknown";
      result[status] = (result[status] || 0) + 1;
      return result;
    }, {});
  };

  const selectedOccasions = plans.reduce(
    (total, plan) =>
      total + (plan.statistics?.selected || 0),
    0
  );

  const plannedPublications = plans.reduce(
    (total, plan) =>
      total + (plan.statistics?.publicationsPlanned || 0),
    0
  );

  const researchDates = research.reports
    .filter(item => item.data?.generatedAt)
    .map(item => item.data.generatedAt);

  const lastResearchAt = researchDates.length
    ? researchDates.sort().reverse()[0]
    : null;

  return {
    generatedAt: new Date().toISOString(),

    queue: {
      total: queue.length,
      pending: queue.filter(item => item.status === "pending").length,
      byStatus: countByStatus(queue)
    },

    pipeline: {
      total: pipeline.length,
      byStatus: countByStatus(pipeline),
      recent: pipeline.slice(0, 5).map(report => ({
        date: report.date,
        occasionTitle: report.occasionTitle,
        platform: report.platform,
        status: report.status
      }))
    },

    plans: {
      total: plans.length,
      selectedOccasions,
      plannedPublications
    },

    research: {
      totalReports: research.reports.length,
      totalProposals: research.proposals.length,
      totalDailyReports: research.dailyReports.length,
      lastResearchAt,
      progress: research.progress?.data || null
    },

    runs: {
      total: runs.length,
      completed: runs.filter(
        run => run.status === "completed"
      ).length,
      completedWithErrors: runs.filter(
        run => run.status === "completed_with_errors"
      ).length,
      failed: runs.filter(
        run => run.status === "failed"
      ).length,
      running: runs.filter(
        run => run.status === "running"
      ).length,
      recent: runs.slice(0, 5).map(run => ({
        id: run.id,
        type: run.type,
        status: run.status,
        startedAt: run.startedAt,
        finishedAt: run.finishedAt,
        durationMs: run.durationMs
      }))
    },

    errors: {
      total: errors.length,
      recent: errors.slice(0, 5)
    }
  };
}


function readProjectFile(filePath) {
  const absolutePath = path.resolve(ROOT, filePath);

  if (!absolutePath.startsWith(ROOT + path.sep)) {
    throw new Error("Недопустимый путь к файлу");
  }

  if (!fs.existsSync(absolutePath)) {
    throw new Error("Файл не найден");
  }

  return fs.readFileSync(absolutePath, "utf8");
}


function getManualReviewDrafts() {
  const reports = getPipelineReports();
  const queue = getApprovalQueue(null);

  const queueKeys = new Set(
    queue.map(item =>
      `${item.date}|${item.occasionId}|${item.platform}`
    )
  );

  return reports
    .filter(report => {
      if (
        report.status !== "needs_manual_review" ||
        report.archivedAt
      ) {
        return false;
      }

      const key = `${report.date}|${report.occasionId}|${report.platform}`;
      return !queueKeys.has(key);
    })
    .map(report => {
      const draftPath = report.editor?.file || report.copywriter?.file;

      let draft = null;

      if (draftPath) {
        try {
          const relativePath = path.relative(ROOT, draftPath);
          draft = readProjectFile(relativePath);
        } catch (error) {
          console.error(
            "Не удалось прочитать черновик:",
            draftPath,
            error.message
          );
        }
      }

      let factCheckReport = null;
      const factCheckReportPath = report.factChecker?.report;

      if (factCheckReportPath) {
        try {
          const relativePath = path.relative(ROOT, factCheckReportPath);
          const reportContent = readProjectFile(relativePath);
          factCheckReport = JSON.parse(reportContent);
        } catch (error) {
          console.error(
            "Не удалось прочитать отчёт фактчекера:",
            factCheckReportPath,
            error.message
          );
        }
      }

      return {
        date: report.date,
        occasionId: report.occasionId,
        occasionTitle: report.occasionTitle,
        platform: report.platform,
        status: report.status,
        reasons: report.approvalBlockReasons || [],
        draft,
        editor: report.editor || null,
        factChecker: report.factChecker || null,
        factCheckReport,
        sources: report.sources || [],
        createdAt: report.createdAt
      };
    });
}

function getArchiveData() {
  const approvals = getApprovalQueue(null)
    .filter(item => Boolean(item.archivedAt))
    .map(item => {
      let draft = null;

      if (item.draftFile) {
        try {
          const relativePath = path.relative(ROOT, item.draftFile);
          draft = readProjectFile(relativePath);
        } catch (error) {
          console.error("Не удалось прочитать архивную публикацию:", error.message);
        }
      }

      return {
        type: "approval",
        ...item,
        draft
      };
    });

  const drafts = getPipelineReports()
    .filter(report =>
      report.status === "needs_manual_review" &&
      Boolean(report.archivedAt)
    )
    .map(report => {
      const draftPath = report.editor?.file || report.copywriter?.file;
      let draft = null;

      if (draftPath) {
        try {
          const relativePath = path.relative(ROOT, draftPath);
          draft = readProjectFile(relativePath);
        } catch (error) {
          console.error("Не удалось прочитать архивный черновик:", error.message);
        }
      }

      return {
        type: "draft",
        date: report.date,
        occasionId: report.occasionId,
        occasionTitle: report.occasionTitle,
        platform: report.platform,
        status: report.status,
        archivedAt: report.archivedAt,
        reasons: report.approvalBlockReasons || [],
        draft,
        editor: report.editor || null,
        factChecker: report.factChecker || null,
        sources: report.sources || [],
        createdAt: report.createdAt
      };
    });

  return [...approvals, ...drafts].sort((a, b) =>
    String(b.archivedAt || "").localeCompare(String(a.archivedAt || ""))
  );
}

function updateArchiveStatus(type, action, data) {
  if (!["draft", "approval"].includes(type)) {
    throw new Error("Неизвестный тип записи");
  }

  if (!["archive", "restore"].includes(action)) {
    throw new Error("Неизвестное действие");
  }

  let filePath;

  if (type === "approval") {
    const { approvalId } = data;

    if (!/^[a-zA-Z0-9_-]+$/.test(approvalId || "")) {
      throw new Error("Некорректный идентификатор публикации");
    }

    const approval = findApproval(approvalId);

    if (!approval) {
      throw new Error("Публикация не найдена");
    }

    filePath = path.join(
      ROOT,
      "approvals",
      "queue",
      `${approvalId}.json`
    );
  }

  if (type === "draft") {
    const { date, occasionId, platform } = data;
    const allowedPlatforms = ["vk", "ok", "telegram", "max"];

    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date || "") ||
      !/^[a-z0-9-]+$/.test(occasionId || "") ||
      !allowedPlatforms.includes(platform)
    ) {
      throw new Error("Некорректные данные черновика");
    }

    filePath = path.join(
      ROOT,
      "drafts",
      `${date}-${occasionId}-${platform}-pipeline-report.json`
    );
  }

  if (!fs.existsSync(filePath)) {
    throw new Error("Файл записи не найден");
  }

  const record = JSON.parse(
    fs.readFileSync(filePath, "utf8")
  );

  if (type === "draft" && record.status !== "needs_manual_review") {
    throw new Error("Черновик больше не находится на ручной проверке");
  }

  if (action === "archive") {
    if (record.archivedAt) {
      throw new Error("Запись уже находится в архиве");
    }

    record.archivedAt = new Date().toISOString();
    record.archivedFrom = record.status;
  } else {
    if (!record.archivedAt) {
      throw new Error("Запись не находится в архиве");
    }

    delete record.archivedAt;
    delete record.archivedFrom;
  }

  fs.writeFileSync(
    filePath,
    JSON.stringify(record, null, 2),
    "utf8"
  );

  return record;
}

function startDailyRun() {
  if (dailyRunState.active || retryRunState.active) {
    return {
      started: false,
      reason: dailyRunState.active
        ? "already_running"
        : "retry_running"
    };
  }

  const startedAt = new Date().toISOString();

  dailyRunState = {
    active: true,
    startedAt,
    finishedAt: null,
    exitCode: null,
    error: null,
    output: []
  };

  const scriptPath = path.join(ROOT, "scripts", "run-daily.js");

  try {
    const child = spawn(
      process.execPath,
      [scriptPath],
      {
        cwd: ROOT,
        env: process.env,
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"]
      }
    );

    function addOutput(source, chunk) {
      dailyRunState.output.push({
        source,
        text: chunk.toString()
      });

      // Не храним бесконечно большой вывод
      if (dailyRunState.output.length > 200) {
        dailyRunState.output =
          dailyRunState.output.slice(-200);
      }
    }

    child.stdout.on("data", chunk => {
      addOutput("stdout", chunk);
    });

    child.stderr.on("data", chunk => {
      addOutput("stderr", chunk);
    });

    child.on("error", error => {
      dailyRunState.active = false;
      dailyRunState.finishedAt = new Date().toISOString();
      dailyRunState.error = error.message;
    });

    child.on("close", code => {
      dailyRunState.active = false;
      dailyRunState.finishedAt = new Date().toISOString();
      dailyRunState.exitCode = code;
    });

    return {
      started: true,
      startedAt
    };

  } catch (error) {
    dailyRunState.active = false;
    dailyRunState.finishedAt = new Date().toISOString();
    dailyRunState.error = error.message;

    return {
      started: false,
      error: error.message
    };
  }
}

function startRetryRun() {
  if (dailyRunState.active || retryRunState.active) {
    return {
      started: false,
      reason: dailyRunState.active
        ? "daily_running"
        : "already_running"
    };
  }

  const failedPosts = getErrors()
    .filter(error =>
      error.source === "publication" &&
      error.date
    );

  if (failedPosts.length === 0) {
    return {
      started: false,
      reason: "no_failed_posts"
    };
  }

  const dates = failedPosts
    .map(post => post.date)
    .sort()
    .reverse();

  const date = dates[0];

  const failedCount = failedPosts.filter(
    post => post.date === date
  ).length;

  const startedAt = new Date().toISOString();

  retryRunState = {
    active: true,
    startedAt,
    finishedAt: null,
    exitCode: null,
    error: null,
    date,
    total: failedCount,
    output: []
  };

  const scriptPath = path.join(
    ROOT,
    "scripts",
    "retry-failed-posts.js"
  );

  try {
    const child = spawn(
      process.execPath,
      [scriptPath, date, "--execute"],
      {
        cwd: ROOT,
        env: process.env,
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"]
      }
    );

    function addOutput(source, chunk) {
      retryRunState.output.push({
        source,
        text: chunk.toString()
      });

      if (retryRunState.output.length > 200) {
        retryRunState.output =
          retryRunState.output.slice(-200);
      }
    }

    child.stdout.on("data", chunk => {
      addOutput("stdout", chunk);
    });

    child.stderr.on("data", chunk => {
      addOutput("stderr", chunk);
    });

    child.on("error", error => {
      retryRunState.active = false;
      retryRunState.finishedAt = new Date().toISOString();
      retryRunState.error = error.message;
    });

    child.on("close", code => {
      retryRunState.active = false;
      retryRunState.finishedAt = new Date().toISOString();
      retryRunState.exitCode = code;
    });

    return {
      started: true,
      startedAt,
      date,
      total: failedCount
    };

  } catch (error) {
    retryRunState.active = false;
    retryRunState.finishedAt = new Date().toISOString();
    retryRunState.error = error.message;

    return {
      started: false,
      error: error.message
    };
  }
}

const server = http.createServer((req, res) => {
  try {
    const url = new URL(req.url, `http://localhost:${PORT}`);

    if (req.method === "POST" && url.pathname === "/api/run-daily") {
      const result = startDailyRun();

      if (!result.started) {
        return send(
          res,
          result.reason === "already_running" ? 409 : 500,
          result
        );
      }

      return send(res, 202, result);
    }

    if (req.method === "POST" && url.pathname === "/api/retry-failed") {
      const result = startRetryRun();

      if (!result.started) {
        return send(res, 409, result);
      }

      return send(res, 200, result);
    }

    if (req.method === "GET" && url.pathname === "/api/retry-status") {
      return send(res, 200, retryRunState);
    }

    if (req.method === "GET" && url.pathname === "/api/run-status") {
      const runs = getRuns();

      const currentRun = dailyRunState.startedAt
        ? runs.find(run =>
            !run.parseError &&
            run.type === "daily" &&
            run.startedAt >= dailyRunState.startedAt
          ) || null
        : null;

      return send(res, 200, {
        ...dailyRunState,
        run: currentRun,
        currentStage: currentRun
          ? currentRun.stages.find(stage => stage.status === "running") || null
          : null
      });
    }

    if (req.method === "GET" && url.pathname === "/api/runs") {
      const runs = getRuns();

      return send(res, 200, {
        total: runs.length,
        runs
      });
    }

    if (req.method === "GET" && url.pathname === "/api/errors") {
      const errors = getErrors();

      return send(res, 200, {
        total: errors.length,
        errors
      });
    }

    if (req.method === "GET" && url.pathname === "/api/queue") {
      const queue = getApprovalQueue(null).filter(item => !item.archivedAt);
      return send(res, 200, queue);
    }

    if (req.method === "GET" && url.pathname === "/api/visual-queue") {
      const queue = getVisualQueue().map(task => ({
        ...task,
        imageUrl: task.status === "completed"
          ? `/visuals/${task.taskId}.jpg`
          : null
      }));

      return send(res, 200, queue);
    }

    // Безопасная выдача сгенерированных изображений
    if (req.method === "GET" && url.pathname.startsWith("/visuals/")) {
      const fileName = url.pathname.slice("/visuals/".length);

      if (!/^[a-zA-Z0-9_-]+\.jpg$/.test(fileName)) {
        return send(res, 400, {
          error: "Некорректное имя изображения"
        });
      }

      const generatedDir = path.join(ROOT, "visuals", "generated");
      const imagePath = path.join(generatedDir, fileName);

      if (!fs.existsSync(imagePath) || !fs.statSync(imagePath).isFile()) {
        return send(res, 404, {
          error: "Изображение не найдено"
        });
      }

      res.writeHead(200, {
        "Content-Type": "image/jpeg",
        "Cache-Control": "no-cache",
        "X-Content-Type-Options": "nosniff"
      });

      return fs.createReadStream(imagePath).pipe(res);
    }

    if (req.method === "GET" && url.pathname === "/api/pipeline") {
      const reports = getPipelineReports();

      return send(res, 200, {
        total: reports.length,
        reports
      });
    }

    if (req.method === "GET" && url.pathname === "/api/drafts") {
      const drafts = getManualReviewDrafts();

      return send(res, 200, {
        total: drafts.length,
        drafts
      });
    }

    if (req.method === "GET" && url.pathname === "/api/plans") {
      const plans = getContentPlans();

      return send(res, 200, {
        total: plans.length,
        plans
      });
    }

    if (req.method === "GET" && url.pathname === "/api/research") {
      const research = getResearchData();

      return send(res, 200, {
        totalReports: research.reports.length,
        totalProposals: research.proposals.length,
        totalDailyReports: research.dailyReports.length,
        research
      });
    }

    if (req.method === "GET" && url.pathname === "/api/overview") {
      const overview = getOverviewData();
      return send(res, 200, overview);
    }

    if (req.method === "GET" && url.pathname === "/api/archive") {
      const archive = getArchiveData();

      return send(res, 200, {
        total: archive.length,
        approvals: archive.filter(item => item.type === "approval"),
        drafts: archive.filter(item => item.type === "draft")
      });
    }

    if (req.method === "GET" && url.pathname.startsWith("/api/approval/")) {
      const approvalId = decodeURIComponent(
        url.pathname.slice("/api/approval/".length)
      );

      const approval = findApproval(approvalId);

      if (!approval) {
        return send(res, 404, { error: "Публикация не найдена" });
      }

      const draft = approval.draftFile
        ? readProjectFile(approval.draftFile)
        : "";

      return send(res, 200, { approval, draft });
    }

    if (req.method === "POST" && url.pathname === "/api/archive") {
      let body = "";

      req.on("data", chunk => {
        body += chunk;

        if (body.length > 10000) {
          req.destroy();
        }
      });

      req.on("end", () => {
        try {
          const { type, action, ...data } = JSON.parse(body);

          const record = updateArchiveStatus(type, action, data);

          return send(res, 200, {
            success: true,
            message: action === "archive"
              ? "Запись перемещена в архив"
              : "Запись восстановлена",
            record
          });
        } catch (error) {
          return send(res, 400, {
            error: error.message
          });
        }
      });

      return;
    }

    if (req.method === "POST" && url.pathname === "/api/manual-approve") {
      let body = "";

      req.on("data", chunk => {
        body += chunk;
        if (body.length > 10000) {
          req.destroy();
        }
      });

      req.on("end", () => {
        try {
          const { date, occasionId, platform, note = "" } = JSON.parse(body);

          const allowedPlatforms = ["vk", "ok", "telegram", "max"];

          if (
            !/^\d{4}-\d{2}-\d{2}$/.test(date || "") ||
            !/^[a-z0-9-]+$/.test(occasionId || "") ||
            !allowedPlatforms.includes(platform)
          ) {
            return send(res, 400, {
              error: "Некорректные данные публикации"
            });
          }

          const reportFile = `${date}-${occasionId}-${platform}-pipeline-report.json`;
          const reportPath = path.join(ROOT, "drafts", reportFile);

          if (!fs.existsSync(reportPath)) {
            return send(res, 404, {
              error: "Отчёт конвейера не найден"
            });
          }

          const report = JSON.parse(
            fs.readFileSync(reportPath, "utf8")
          );

          if (
            report.date !== date ||
            report.occasionId !== occasionId ||
            report.platform !== platform
          ) {
            return send(res, 400, {
              error: "Данные отчёта не совпадают с запросом"
            });
          }

          const approvalId = `${date}-${occasionId}-${platform}`;

          if (findApproval(approvalId)) {
            return send(res, 409, {
              error: "Эта публикация уже находится в очереди согласования"
            });
          }

          if (report.status !== "needs_manual_review") {
            return send(res, 409, {
              error: "Черновик не находится в статусе ручной проверки"
            });
          }

          if (report.humanApprovalRequired !== true) {
            return send(res, 400, {
              error: "Для этой публикации не предусмотрено ручное согласование"
            });
          }

          if (report.editor?.status !== "approved") {
            return send(res, 409, {
              error: "Редакторская проверка не пройдена. Передача запрещена"
            });
          }

          const now = new Date().toISOString();

          report.manualReview = {
            status: "approved",
            reviewedAt: now,
            source: "dashboard",
            note: String(note).slice(0, 2000),
            overriddenReasons: report.approvalBlockReasons || []
          };

          report.status = "ready_for_human_review";

          fs.writeFileSync(
            reportPath,
            JSON.stringify(report, null, 2),
            "utf8"
          );

          const approval = registerForApproval(reportPath);

          return send(res, 200, {
            success: true,
            message: "Черновик передан в очередь согласования",
            approval
          });

        } catch (error) {
          return send(res, 400, {
            error: error.message
          });
        }
      });

      return;
    }


    if (req.method === "POST" && url.pathname === "/api/decision") {
      let body = "";

      req.on("data", chunk => {
        body += chunk;

        if (body.length > 10000) {
          req.destroy();
        }
      });

      req.on("end", () => {
        try {
          const { approvalId, status, note = "" } = JSON.parse(body);

          const allowed = [
            "approved",
            "revision_requested",
            "rejected"
          ];

          if (!allowed.includes(status)) {
            return send(res, 400, { error: "Недопустимый статус" });
          }

          const existingApproval = findApproval(approvalId);

          if (existingApproval?.archivedAt) {
            return send(res, 409, {
              error: "Архивную публикацию нельзя согласовать. Сначала восстановите её из архива."
            });
          }

          const result = updateApprovalStatus(approvalId, status, note);

          let visualTask = null;
          let visualTaskError = null;

          // Создаём задачу на визуал только после одобрения публикации
          if (status === "approved") {
            try {
              const registration = registerVisualTask(result);

              visualTask = {
                created: registration.created,
                taskId: registration.task.taskId,
                status: registration.task.status
              };

              console.log(
                `Визуальная задача: ${visualTask.taskId} (${visualTask.status})`
              );
              if (registration.task.status === "pending") {
                startVisualTask(registration.task.taskId);
              }
            } catch (visualError) {
              visualTaskError = visualError.message;

              console.error(
                "Не удалось поставить задачу на визуал:",
                visualError.message
              );
            }
          }

          return send(res, 200, {
            success: true,
            approval: result,
            visualTask,
            visualTaskError
          });

        } catch (error) {
          return send(res, 400, { error: error.message });
        }
      });

      return;
    }

    // Повторная обработка неудачной визуальной задачи
    if (req.method === "POST" && url.pathname === "/api/visual-retry") {
      let body = "";

      req.on("data", chunk => {
        body += chunk;

        if (body.length > 10000) {
          req.destroy();
        }
      });

      req.on("end", () => {
        try {
          const { taskId } = JSON.parse(body);

          if (!taskId || typeof taskId !== "string") {
            return send(res, 400, {
              error: "Не указан идентификатор визуальной задачи"
            });
          }

          const task = retryVisualTask(taskId);
          startVisualTask(task.taskId);

          return send(res, 200, {
            success: true,
            task
          });

        } catch (error) {
          return send(res, 400, {
            error: error.message
          });
        }
      });

      return;
    }

    if (req.method === "GET" && url.pathname === "/") {
      const htmlPath = path.join(PUBLIC_DIR, "index.html");

      if (!fs.existsSync(htmlPath)) {
        return send(res, 404, "Интерфейс ещё не создан", "text/plain; charset=utf-8");
      }

      return send(res, 200, fs.readFileSync(htmlPath, "utf8"), "text/html; charset=utf-8");
    }

    return send(res, 404, { error: "Маршрут не найден" });
  } catch (error) {
    return send(res, 500, { error: error.message });
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`\nПанель SMM-агента: http://localhost:${PORT}`);
});







