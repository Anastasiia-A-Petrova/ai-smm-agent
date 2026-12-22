const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { generate } = require("../ai/ai-router");

const ROOT = path.join(__dirname, "../..");


const REQUIRED_PLATFORMS = ["vk", "ok", "telegram", "max"];

function validatePlatformDistribution(plan, candidates = null) {
  const candidateMap = candidates
    ? new Map(candidates.map(item => [item.id, item]))
    : null;

  for (const item of plan.selected) {
    if (candidateMap) {
      const candidate = candidateMap.get(item.occasionId);

      if (!candidate) {
        throw new Error(`Неизвестный повод: ${item.occasionId}`);
      }

      if (item.planningSource !== candidate.planningSource) {
        throw new Error(
          `Изменён источник планирования повода: ${item.occasionId}`
        );
      }
    }

    if (!Array.isArray(item.platforms)) {
      throw new Error(
        `Не указан массив platforms: ${item.occasionId}`
      );
    }

    if (!Array.isArray(item.platformExclusions)) {
      throw new Error(
        `Не указан массив platformExclusions: ${item.occasionId}`
      );
    }

    const platforms = item.platforms;

    if (platforms.length === 0) {
      throw new Error(
        `У повода нет площадок для публикации: ${item.occasionId}`
      );
    }

    if (
      platforms.some(platform => !REQUIRED_PLATFORMS.includes(platform)) ||
      new Set(platforms).size !== platforms.length
    ) {
      throw new Error(
        `Некорректный список platforms: ${item.occasionId}`
      );
    }

    const exclusions = item.platformExclusions;
    const excludedPlatforms = [];

    for (const exclusion of exclusions) {
      if (
        !exclusion ||
        !REQUIRED_PLATFORMS.includes(exclusion.platform) ||
        typeof exclusion.reason !== "string" ||
        exclusion.reason.trim().length < 10
      ) {
        throw new Error(
          `Некорректное исключение площадки: ${item.occasionId}`
        );
      }

      if (excludedPlatforms.includes(exclusion.platform)) {
        throw new Error(
          `Площадка исключена несколько раз: ${exclusion.platform}`
        );
      }

      excludedPlatforms.push(exclusion.platform);
    }

    const overlap = platforms.filter(
      platform => excludedPlatforms.includes(platform)
    );

    if (overlap.length > 0) {
      throw new Error(
        `Площадка одновременно выбрана и исключена: ${overlap.join(", ")}`
      );
    }

    const coveredPlatforms = new Set([
      ...platforms,
      ...excludedPlatforms
    ]);

    const missingPlatforms = REQUIRED_PLATFORMS.filter(
      platform => !coveredPlatforms.has(platform)
    );

    if (missingPlatforms.length > 0) {
      throw new Error(
        `Planner не распределил площадки для ${item.occasionId}: ` +
        missingPlatforms.join(", ")
      );
    }
  }
}

const COLLECTION_PATH =
  process.env.MAX_OCCASIONS_PATH ||
  "C:\\Users\\knigh\\Desktop\\MAX-greeting-app\\src\\data\\occasions.js";

function loadCollection() {
  if (!fs.existsSync(COLLECTION_PATH)) {
    throw new Error(`Не найдена коллекция: ${COLLECTION_PATH}`);
  }

  let source = fs.readFileSync(COLLECTION_PATH, "utf8");

  source = source.replace(
    /export\s+default\s+occasions\s*;?/,
    "module.exports = occasions;"
  );

  const sandbox = { module: { exports: {} } };

  vm.runInNewContext(source, sandbox, { timeout: 3000 });

  return sandbox.module.exports;
}

// Возвращает дату праздника с вычисляемым правилом.
function getRuleDate(rule, year) {

  if (rule.type === "dayOfYear") {
    const date = new Date(Date.UTC(year, 0, rule.day));

    if (date.getUTCFullYear() !== year) return null;

    return {
        month: date.getUTCMonth() + 1,
        day: date.getUTCDate()
    };
  }

  if (rule.type === "nthWeekday") {
    const firstDay = new Date(Date.UTC(year, rule.month - 1, 1));
    const offset = (rule.weekday - firstDay.getUTCDay() + 7) % 7;
    const day = 1 + offset + (rule.occurrence - 1) * 7;

    if (day > new Date(Date.UTC(year, rule.month, 0)).getUTCDate()) {
      return null;
    }

    return { month: rule.month, day };
  }

  if (rule.type === "lastWeekday") {
    const lastDay = new Date(Date.UTC(year, rule.month, 0));
    const offset = (lastDay.getUTCDay() - rule.weekday + 7) % 7;

    return {
      month: rule.month,
      day: lastDay.getUTCDate() - offset
    };
  }

  return null;
}

function getOccasionsForDate(collection, dateString) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateString);

  if (!match) {
    throw new Error("Дата должна иметь формат YYYY-MM-DD");
  }

  const [, yearString, monthString, dayString] = match;
  const year = Number(yearString);
  const month = Number(monthString);
  const day = Number(dayString);

  const checkDate = new Date(Date.UTC(year, month - 1, day));

  if (
    checkDate.getUTCFullYear() !== year ||
    checkDate.getUTCMonth() + 1 !== month ||
    checkDate.getUTCDate() !== day
  ) {
    throw new Error(`Несуществующая дата: ${dateString}`);
  }

  const target = `${monthString}-${dayString}`;

  return collection.filter(occasion => {
    if (occasion.dateRule) {
      const calculated = getRuleDate(occasion.dateRule, year);

      return calculated &&
        calculated.month === month &&
        calculated.day === day;
    }

    return occasion.date === target;
  });
}


function getPlanningCandidates(dateString) {
  const collection = loadCollection();

  // Поводы, которые уже есть в приложении.
  const existing = getOccasionsForDate(collection, dateString);

  // Предложения Calendar Researcher за эту дату.
  const proposalsPath = path.join(
    ROOT,
    "research",
    `${dateString}-proposals.json`
  );

  let proposals = [];

  if (fs.existsSync(proposalsPath)) {
    proposals = JSON.parse(
      fs.readFileSync(proposalsPath, "utf8").replace(/^\uFEFF/, "")
    );

    if (!Array.isArray(proposals)) {
      throw new Error("Файл предложений должен содержать массив");
    }
  }

  const monthDay = dateString.slice(5);

  // Существующие поводы имеют приоритет при совпадении.
  const candidates = existing.map(occasion => ({
    ...occasion,
    plannedDate: dateString,
    planningSource: "collection"
  }));

  const existingIds = new Set(
    candidates.map(item => item.id)
  );

  const existingTitles = new Set(
    candidates.map(item => item.title.toLowerCase().trim())
  );

  for (const proposal of proposals) {
    if (proposal.date !== monthDay) continue;

    const normalizedTitle = proposal.title
      ?.toLowerCase()
      .trim();

    if (
      existingIds.has(proposal.id) ||
      existingTitles.has(normalizedTitle)
    ) {
      continue;
    }

    candidates.push({
      ...proposal,
      plannedDate: dateString,
      planningSource: "research"
    });

    existingIds.add(proposal.id);
    existingTitles.add(normalizedTitle);
  }

  console.log(`\n📋 Кандидаты для контент-плана: ${dateString}`);
  console.log(`Из коллекции: ${existing.length}`);
  console.log(`Новых предложений: ${candidates.length - existing.length}`);
  console.log(`Всего: ${candidates.length}`);

  return candidates;
}


function getDailyOccasions(dateString) {
  const collection = loadCollection();

  const occasions = getOccasionsForDate(collection, dateString);

  console.log(`\n📅 Поводы из коллекции на ${dateString}`);
  console.log(`Найдено: ${occasions.length}`);

  return occasions;
}

async function planContent(dateString) {
  const plansDir = path.join(ROOT, "plans");

  const outputPath = path.join(
    plansDir,
    `${dateString}-plan.json`
  );

  // Если план уже существует, используем его повторно.
  if (fs.existsSync(outputPath)) {
    console.log("\n📋 Найден существующий контент-план.");

    const existingPlan = JSON.parse(
      fs.readFileSync(outputPath, "utf8").replace(/^\uFEFF/, "")
    );

    if (
      existingPlan.date !== dateString ||
      !Array.isArray(existingPlan.selected) ||
      !Array.isArray(existingPlan.notSelected) ||
      existingPlan.selected.length > 3
    ) {
      throw new Error("Существующий контент-план повреждён или имеет неправильную структуру");
    }

    validatePlatformDistribution(existingPlan);

    console.log("Повторно используем сохранённый план.");
    console.log(`Выбрано тем: ${existingPlan.selected.length}`);

    return existingPlan;
  }

  const candidates = getPlanningCandidates(dateString);

  if (candidates.length === 0) {
    console.log("\nНет кандидатов для контент-плана.");
    return null;
  }

  const promptPath = path.join(
    ROOT,
    "prompts",
    "content-planner.md"
  );

  const plannerInstructions = fs.readFileSync(
    promptPath,
    "utf8"
  );

  const prompt = `
${plannerInstructions}

## Дата планирования

${dateString}

## Кандидаты

${JSON.stringify(candidates, null, 2)}

Составь редакционный план на указанную дату.
Верни только JSON.
`;

  console.log("\n🤖 CONTENT PLANNER");
  console.log("Передаём кандидатов ИИ...");

  const aiResult = await generate(prompt);

  const response = aiResult.text;

    let plan;

    try {
    const cleaned = response
        .replace(/```json/gi, "")
        .replace(/```/g, "")
        .trim();

    plan = JSON.parse(cleaned);

  } catch (error) {
    throw new Error(
      `Content Planner вернул некорректный JSON: ${error.message}`
    );
  }

  if (
    plan.date !== dateString ||
    !Array.isArray(plan.selected) ||
    !Array.isArray(plan.notSelected)
  ) {
    throw new Error("Content Planner вернул неправильную структуру плана");
  }

  if (plan.selected.length > 3) {
    throw new Error("Content Planner выбрал больше трёх тем");
  }

  // Проверяем, что ИИ не добавил отсутствующие поводы.
  const candidateIds = new Set(
    candidates.map(item => item.id)
  );

  for (const item of plan.selected) {
    if (!candidateIds.has(item.occasionId)) {
      throw new Error(
        `ИИ выбрал неизвестный повод: ${item.occasionId}`
      );
    }
  }
  validatePlatformDistribution(plan, candidates);
  plan.provider = aiResult.provider;
  plan.model = aiResult.model;

  fs.mkdirSync(plansDir, { recursive: true });

  fs.writeFileSync(
    outputPath,
    JSON.stringify(plan, null, 2),
    "utf8"
  );

  console.log("\n✅ Контент-план создан");
  console.log(`Выбрано тем: ${plan.selected.length}`);
  console.log(`Не выбрано: ${plan.notSelected.length}`);
  console.log(`Файл: ${outputPath}`);

  return plan;
}

module.exports = {
  loadCollection,
  getRuleDate,
  getOccasionsForDate,
  getDailyOccasions,
  getPlanningCandidates,
  planContent
};
