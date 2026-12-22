
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { generate } = require("../ai/ai-router");
const {
  getCalendruDay,
  getCalendruMonth
} = require("../sources/calendru");

const ROOT = path.join(__dirname, "../..");

const COLLECTION_PATH =
  process.env.MAX_OCCASIONS_PATH ||
  "C:\\Users\\knigh\\Desktop\\MAX-greeting-app\\src\\data\\occasions.js";

const RESEARCH_DIR = path.join(ROOT, "research");

const MONTHS = [
  "январь", "февраль", "март", "апрель",
  "май", "июнь", "июль", "август",
  "сентябрь", "октябрь", "ноябрь", "декабрь"
];

const EN_MONTHS = [
  "January", "February", "March", "April",
  "May", "June", "July", "August",
  "September", "October", "November", "December"
];

function loadCollection() {
  if (!fs.existsSync(COLLECTION_PATH)) {
    throw new Error(
      `Не найдена коллекция: ${COLLECTION_PATH}\n` +
      "Проверь MAX_OCCASIONS_PATH."
    );
  }

  const source = fs.readFileSync(COLLECTION_PATH, "utf8");

  const executableSource = source.replace(
    /export\s+default\s+occasions\s*;?\s*$/,
    "module.exports = occasions;"
  );

  if (source === executableSource) {
    throw new Error("Не удалось прочитать экспорт occasions");
  }

  const sandbox = {
    module: { exports: {} }
  };

  vm.runInNewContext(executableSource, sandbox, {
    timeout: 3000
  });

  const occasions = sandbox.module.exports;

  if (!Array.isArray(occasions)) {
    throw new Error("Коллекция occasions не является массивом");
  }

  return occasions;
}

function stripHtml(value = "") {
  return value
    .replace(/<[^>]*>/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();
}

async function searchWikipedia(query, language) {
  const baseUrl = `https://${language}.wikipedia.org/w/api.php`;

  const params = new URLSearchParams({
    action: "query",
    list: "search",
    srsearch: query,
    srlimit: "10",
    format: "json",
    utf8: "1"
  });

  const response = await fetch(`${baseUrl}?${params}`, {
    headers: {
      "User-Agent": "EstPovodCalendarResearcher/1.0",
      "Accept": "application/json"
    },
    signal: AbortSignal.timeout(20000)
  });

  if (!response.ok) {
    throw new Error(
      `Wikipedia ${language}: HTTP ${response.status}`
    );
  }

  const data = await response.json();

  return (data.query?.search || []).map(item => ({
    pageId: item.pageid,
    title: item.title,
    snippet: stripHtml(item.snippet),
    language,
    query
  }));
}

async function getWikipediaExtracts(pages) {
  const results = [];

  for (const language of ["ru", "en"]) {
    const languagePages = pages.filter(
      page => page.language === language
    );

    if (!languagePages.length) continue;

    const baseUrl = `https://${language}.wikipedia.org/w/api.php`;

    const params = new URLSearchParams({
      action: "query",
      prop: "extracts",
      exintro: "1",
      explaintext: "1",
      pageids: languagePages.map(page => page.pageId).join("|"),
      format: "json",
      utf8: "1"
    });

    const response = await fetch(`${baseUrl}?${params}`, {
      headers: {
        "User-Agent": "EstPovodCalendarResearcher/1.0",
        "Accept": "application/json"
      },
      signal: AbortSignal.timeout(20000)
    });

    if (!response.ok) {
      console.warn(
        `⚠️ Не удалось получить описания Wikipedia ${language}`
      );
      continue;
    }

    const data = await response.json();

    for (const page of Object.values(data.query?.pages || {})) {
      const original = languagePages.find(
        item => item.pageId === page.pageid
      );

      results.push({
        sourceId: `wikipedia:${language}:${page.pageid}`,
        pageId: page.pageid,
        title: page.title,
        language,
        url: `https://${language}.wikipedia.org/?curid=${page.pageid}`,
        queries: original?.queries || [],
        extract: (page.extract || original?.snippet || "")
            .slice(0, 1800)
      });
    }
  }

  return results;
}

function getCategories(collection) {
  const categories = {};

  for (const item of collection) {
    if (!item.category) continue;

    categories[item.category] = item.categoryLabel || item.category;
  }

  return categories;
}

function parseJson(text) {
  const cleaned = text
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");

  if (start === -1 || end === -1) {
    throw new Error("Researcher не вернул JSON");
  }

  return JSON.parse(cleaned.slice(start, end + 1));
}


function validateProposals(proposals, collection, month, sources, day = null) {
  const existingIds = new Set(collection.map(item => item.id));

  const normalizeTitle = title =>
    title
      .toLowerCase()
      .replace(/ё/g, "е")
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .replace(/\s+/g, " ")
      .trim();

  const getTitleWords = title => {
    const ignored = new Set([
      "день",
      "праздник",
      "международный",
      "всемирный",
      "россии",
      "российский",
      "российская",
      "рф"
    ]);

    return new Set(
      normalizeTitle(title)
        .split(" ")
        .filter(word => word.length > 2 && !ignored.has(word))
    );
  };

  // Существующие категории и их подписи
  const categories = new Map();

  for (const item of collection) {
    if (item.category && item.categoryLabel) {
      categories.set(item.category, item.categoryLabel);
    }
  }

  // Типы, которые уже используются в коллекции
  const existingTypes = new Set(
    collection.map(item => item.type).filter(Boolean)
  );

  const sourceIds = new Set(
    sources.map(source => source.sourceId)
  );

  const sourceMap = new Map(
    sources.map(source => [source.sourceId, source])
  );

  const accepted = [];
  const rejected = [];

  for (const proposal of proposals) {
    const item = proposal.occasion;

    if (!item || typeof item !== "object") {
      rejected.push("Пропущена запись без occasion");
      continue;
    }

    const title = item.title || "Без названия";
    const monthString = String(month).padStart(2, "0");

    const expectedDate = day === null
    ? null
    : `${monthString}-${String(day).padStart(2, "0")}`;

    if (
    typeof item.date !== "string" ||
    !new RegExp(`^${monthString}-\\d{2}$`).test(item.date) ||
    (expectedDate !== null && item.date !== expectedDate)
    ) {
      rejected.push(`${title}: неверная дата`);
      continue;
    }

    if (
      !item.id ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.id)
    ) {
      rejected.push(`${title}: неверный ID`);
      continue;
    }

    if (existingIds.has(item.id)) {
      rejected.push(`${title}: ID уже существует`);
      continue;
    }

    if (typeof item.title !== "string" || !item.title.trim()) {
      rejected.push("Запись без названия");
      continue;
    }

    const normalizedTitle = normalizeTitle(item.title);

    const exactDuplicate = collection.some(
      existing =>
        normalizeTitle(existing.title) === normalizedTitle
    );

    if (exactDuplicate) {
      rejected.push(`${title}: такое название уже есть`);
      continue;
    }

    // Проверяем похожие названия только на ту же дату.
    // Несколько разных праздников в один день разрешены.
    const proposalWords = getTitleWords(item.title);

    const similarDuplicate = collection.some(existing => {
      if (existing.date !== item.date) return false;

      const existingWords = getTitleWords(existing.title);

      if (!proposalWords.size || !existingWords.size) {
        return false;
      }

      const intersection = [...proposalWords].filter(
        word => existingWords.has(word)
      ).length;

      const similarity =
        intersection /
        Math.min(proposalWords.size, existingWords.size);

      return similarity >= 0.75;
    });

    if (similarDuplicate) {
      rejected.push(`${title}: возможно, смысловой дубликат на эту дату`);
      continue;
    }

    if (
      typeof item.description !== "string" ||
      !item.description.trim()
    ) {
      rejected.push(`${title}: отсутствует описание`);
      continue;
    }

    if (
      !item.category ||
      !categories.has(item.category) ||
      categories.get(item.category) !== item.categoryLabel
    ) {
      rejected.push(`${title}: неизвестная категория или неверная подпись`);
      continue;
    }

    if (
      item.calendar !== "secular"
    ) {
      rejected.push(`${title}: недопустимый календарь`);
      continue;
    }

    if (
      !Number.isInteger(item.priority) ||
      item.priority < 1 ||
      item.priority > 100
    ) {
      rejected.push(`${title}: неверный priority`);
      continue;
    }

    if (
      typeof item.congratulatable !== "boolean" ||
      !Array.isArray(item.recipients)
    ) {
      rejected.push(`${title}: неверные поля поздравления`);
      continue;
    }

    if (
    typeof item.icon !== "string" ||
    !item.icon.trim() ||
    typeof item.type !== "string" ||
    !item.type.trim()
    ) {
    rejected.push(`${title}: отсутствует icon или type`);
    continue;
    }

    const validSourceIds = (proposal.sourceIds || []).filter(id => {
    const source = sourceMap.get(id);

    if (!source) return false;

    // Проверяем совпадение даты, если источник содержит дату.
    if (source.date && source.date !== item.date) {
        return false;
    }

    // Проверяем соответствие названия источника.
    const sourceWords = getTitleWords(source.title || "");

    if (!proposalWords.size || !sourceWords.size) {
        return false;
    }

    const intersection = [...proposalWords].filter(
        word => sourceWords.has(word)
    ).length;

    const titleMatch = intersection / proposalWords.size;

    return titleMatch >= 0.5;
    });

    if (!validSourceIds.length) {
    const mismatchedSource = (proposal.sourceIds || [])
        .map(id => sourceMap.get(id))
        .find(source => source?.date && source.date !== item.date);

    const unrelatedSource = (proposal.sourceIds || [])
    .map(id => sourceMap.get(id))
    .find(source => {
        if (!source) return false;

        const sourceWords = getTitleWords(source.title || "");

        if (!proposalWords.size || !sourceWords.size) {
        return true;
        }

        const intersection = [...proposalWords].filter(
        word => sourceWords.has(word)
        ).length;

        return intersection / proposalWords.size < 0.5;
    });

    rejected.push(
    mismatchedSource
        ? `${title}: источник «${mismatchedSource.title}» относится к ${mismatchedSource.date}, а повод указан на ${item.date}`
        : unrelatedSource
        ? `${title}: название источника «${unrelatedSource.title}» не соответствует поводу`
        : `${title}: нет подтверждённого источника`
    );

    continue;
    }

    accepted.push({
      occasion: {
        id: item.id,
        date: item.date,
        title: item.title,
        description: item.description,
        category: item.category,
        categoryLabel: item.categoryLabel,
        icon: item.icon,
        calendar: "secular",
        type: item.type,
        priority: item.priority,
        congratulatable: item.congratulatable,
        recipients: item.recipients
      },
      sourceIds: validSourceIds,
      confidence: proposal.confidence || "needs_review",
      notes: proposal.notes || ""
    });

    existingIds.add(item.id);
  }

  return { accepted, rejected };
}

async function researchCalendar(month, year, day = null) {
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new Error("Месяц должен быть числом от 1 до 12");
  }

  if (!Number.isInteger(year) || year < 2020 || year > 2100) {
    throw new Error("Проверь год");
  }

  if (
    day !== null &&
    (
      !Number.isInteger(day) ||
      day < 1 ||
      day > new Date(year, month, 0).getDate()
    )
  ) {
    throw new Error("Некорректный день месяца");
  }

  const existingPrefix = day === null
    ? `${year}-${String(month).padStart(2, "0")}`
    : `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

  const existingProposalsPath = path.join(
    RESEARCH_DIR,
    `${existingPrefix}-proposals.json`
  );

  const existingReportPath = path.join(
    RESEARCH_DIR,
    `${existingPrefix}-report.json`
  );

  const hasExistingProposals = fs.existsSync(existingProposalsPath);
  const hasExistingReport = fs.existsSync(existingReportPath);

  if (hasExistingProposals && hasExistingReport) {
    const existingProposals = JSON.parse(
      fs.readFileSync(existingProposalsPath, "utf8").replace(/^\uFEFF/, "")
    );

    const existingReport = JSON.parse(
      fs.readFileSync(existingReportPath, "utf8").replace(/^\uFEFF/, "")
    );

    if (
      !Array.isArray(existingProposals) ||
      !existingReport.period ||
      existingReport.period.month !== month ||
      existingReport.period.year !== year ||
      existingReport.period.day !== day ||
      !Array.isArray(existingReport.accepted) ||
      existingReport.accepted.length !== existingProposals.length
    ) {
      throw new Error(
        "Существующие результаты исследования повреждены или не соответствуют запрошенной дате."
      );
    }

    console.log("\n📋 Найдены готовые результаты исследования.");
    console.log("Повторно используем сохранённые данные без нового поиска и обращения к AI.");

    return {
      proposals: existingProposalsPath,
      report: existingReportPath,
      count: existingProposals.length
    };
  }

  if (hasExistingProposals !== hasExistingReport) {
    throw new Error(
      "Найдены неполные результаты исследования. Нужна ручная проверка файлов."
    );
  }

  console.log("\n====================================");
  console.log("☀️ CALENDAR RESEARCHER");
  console.log("====================================");

  console.log(
  day === null
    ? `Период: ${MONTHS[month - 1]} ${year}`
    : `Дата: ${day} ${MONTHS[month - 1]} ${year}`
  );

  // 1. Читаем коллекцию
  console.log("\n📚 Загружаем коллекцию...");

  const collection = loadCollection();
  const categories = getCategories(collection);

  console.log(`Найдено поводов: ${collection.length}`);
  console.log(`Категорий: ${Object.keys(categories).length}`);

  // 2. Ищем информацию в интернете
  console.log("\n🌐 Ищем информацию в Wikipedia...");

  const monthName = MONTHS[month - 1];

  const queries = day === null
    ? [
        { language: "ru", query: `праздники ${monthName} календарь` },
        { language: "ru", query: `памятные даты ${monthName} Россия` },
        { language: "ru", query: `профессиональные праздники ${monthName} Россия` },
        { language: "ru", query: `праздники ${monthName} Беларусь Казахстан` },
        { language: "ru", query: `национальные праздники ${monthName} страны СНГ` },
        { language: "ru", query: `международные дни ${monthName} праздник` },
        { language: "en", query: `international days ${EN_MONTHS[month - 1]} observances` },
        { language: "en", query: `${EN_MONTHS[month - 1]} awareness days calendar` },
        { language: "en", query: `${EN_MONTHS[month - 1]} holidays festivals commemorative days` }
        ]
    : [
        { language: "ru", query: `${day} ${monthName} праздники памятные даты` },
        { language: "ru", query: `${day} ${monthName} исторические события` },
        { language: "ru", query: `${day} ${monthName} международные дни праздники` },
        { language: "en", query: `${EN_MONTHS[month - 1]} ${day} holidays observances` },
        { language: "en", query: `${EN_MONTHS[month - 1]} ${day} historical events` }
        ];

  const searchResults = await Promise.allSettled(
    queries.map(item =>
        searchWikipedia(item.query, item.language)
    )
    );

  const pages = [];
  const queryStats = [];

  searchResults.forEach((result, index) => {
    const searchQuery = queries[index];

    if (result.status === "fulfilled") {
        pages.push(...result.value);

        queryStats.push({
        language: searchQuery.language,
        query: searchQuery.query,
        resultCount: result.value.length,
        uniquePages: new Set(
            result.value.map(page => page.pageId)
        ).size,
        status: "success"
        });
    } else {
        console.warn(
        `⚠️ Не выполнен запрос: ${searchQuery.query}`
        );

        queryStats.push({
        language: searchQuery.language,
        query: searchQuery.query,
        resultCount: 0,
        uniquePages: 0,
        status: "failed",
        error: result.reason?.message || "Неизвестная ошибка"
        });
      }
    });

  const pageMap = new Map();

    for (const page of pages) {
    const key = `${page.language}-${page.pageId}`;

    if (pageMap.has(key)) {
        const existing = pageMap.get(key);

        if (!existing.queries.includes(page.query)) {
        existing.queries.push(page.query);
        }
    } else {
        pageMap.set(key, {
        ...page,
        queries: [page.query]
        });
    }
  }

  const uniquePages = [...pageMap.values()].slice(0, 40);

  console.log(`Найдено страниц: ${uniquePages.length}`);

  const wikipediaSources = await getWikipediaExtracts(uniquePages);

    console.log(
    `Получено описаний Wikipedia: ${wikipediaSources.length}`
    );

    // Загружаем праздники Calend.ru за весь месяц
    console.log("\n🌐 Загружаем календарь Calend.ru...");

    let calendruHolidays;

    if (day === null) {
    const calendruResult = await getCalendruMonth(month, year);
    calendruHolidays = calendruResult.holidays;
    } else {
    calendruHolidays = await getCalendruDay(day, month, year);
    }

    const calendruSources = calendruHolidays.map(holiday => ({
    sourceId: `calendru:${holiday.url}`,
    pageId: null,
    title: holiday.title,
    language: "ru",
    url: holiday.url,
    queries: [],
    date: holiday.date,
    category: holiday.category,
    extract: holiday.description
    }));

    const sources = [
    ...wikipediaSources,
    ...calendruSources
    ];

    console.log("\n📚 ОБЩИЕ РЕЗУЛЬТАТЫ ПОИСКА");
    console.log(`Wikipedia: ${wikipediaSources.length}`);
    console.log(`Calend.ru: ${calendruSources.length}`);
    console.log(`Всего источников: ${sources.length}`);

    if (!sources.length) {
    throw new Error("Не удалось получить содержимое источников");
    }

  console.log("\n📊 ЭФФЕКТИВНОСТЬ ПОИСКОВЫХ ЗАПРОСОВ");
  console.log("------------------------------------");

    for (const stat of queryStats) {
    const status = stat.status === "success" ? "✅" : "❌";

  console.log(
        `${status} [${stat.language.toUpperCase()}] ${stat.query}`
    );

  console.log(
        `   Результатов: ${stat.resultCount}`
    );
    }

  const successfulQueries = queryStats.filter(
    item => item.status === "success"
    ).length;

  const failedQueries = queryStats.length - successfulQueries;

  console.log("------------------------------------");
  console.log(`Успешных запросов: ${successfulQueries}`);
  console.log(`Ошибок: ${failedQueries}`);
  console.log(`Уникальных страниц после объединения: ${uniquePages.length}`);

  if (!sources.length) {
    throw new Error("Не удалось получить содержимое источников");
  }

  // 3. Передаём информацию Gemini
  console.log("\n🤖 Анализируем найденные сведения...");

  const existing = collection.map(item => ({
    id: item.id,
    date: item.date || null,
    dateRule: item.dateRule || null,
    title: item.title,
    category: item.category
  }));

  const prompt = `
Ты — Calendar Researcher проекта «ЕСТЬ ПОВОД!».

ТВОЯ ЗАДАЧА:
Найти новые интересные праздники и памятные даты для календаря
русскоязычной аудитории России и СНГ.

ПЕРИОД:
${day === null
  ? `${monthName} ${year}`
  : `${day} ${monthName} ${year}`}.

Если исследуется одна конкретная дата, предлагай исключительно поводы,
относящиеся к этой дате. Не включай соседние дни.

УЖЕ СУЩЕСТВУЮЩИЕ КАТЕГОРИИ:
${JSON.stringify(categories, null, 2)}

УЖЕ ИМЕЮЩИЕСЯ ПОВОДЫ:
${JSON.stringify(existing, null, 2)}

НАЙДЕННЫЕ ИНТЕРНЕТ-ИСТОЧНИКИ:
${JSON.stringify(sources, null, 2)}

ПРАВИЛА ИССЛЕДОВАНИЯ:

1. Предлагай только реальные праздники и памятные даты.
2. Учитывай Россию, СНГ и международные даты.
3. Не предлагай выдуманные, шуточные и сомнительные праздники.
4. Не повторяй существующие поводы, даже если название немного отличается.
5. Используй только сведения, подтверждаемые переданными источниками.
6. Если дата не подтверждается источником, не включай повод.
7. Не придумывай ссылки и номера страниц.
8. Не выдумывай официальность международного статуса.
9. Предпочитай поводы, для которых уместно поздравление,
   доброе пожелание или тематическая открытка.
10. Не добавляй слишком много узкоспециализированных дат.
11. Используй только существующие категории.
12. Не создавай новые категории.
13. Используй фиксированную дату в формате MM-DD.
14. Если точная дата не подтверждена, пропусти повод.
15. Не включай поводы, уже имеющиеся в коллекции.

ФОРМАТ КАЖДОГО ПОВОДА:

{
  "id": "english-lowercase-slug",
  "date": "MM-DD",
  "title": "Название",
  "description": "Краткое описание на русском языке",
  "category": "существующая категория",
  "categoryLabel": "существующая подпись категории",
  "icon": "подходящий emoji",
  "calendar": "secular",
  "type": "существующий тип",
  "priority": 70,
  "congratulatable": true,
  "recipients": ["Друзьям"]
}

ВЕРНИ ТОЛЬКО JSON:

{
  "summary": "Краткое описание результатов исследования",
  "proposals": [
    {
      "occasion": { ... },
      "sourceIds": ["wikipedia:ru:12345", "calendru:https://www.calend.ru/holidays/0/0/112/"],
      "confidence": "high",
      "notes": "Почему стоит добавить этот повод"
    }
  ]
}

sourceIds должны содержать точные sourceId из переданного списка источников.
Используй только реально переданные идентификаторы.

confidence может быть high, medium или low.

Не пытайся заполнить список любой ценой.
Лучше 3 достоверных предложения, чем 15 сомнительных.
`;

  const aiResult = await generate(prompt);
  const research = parseJson(aiResult.text);

  if (!Array.isArray(research.proposals)) {
    throw new Error("В ответе отсутствует массив proposals");
  }

  // 4. Проверяем результат
  console.log("\n🔍 Проверяем предложения...");

  const { accepted, rejected } = validateProposals(
    research.proposals,
    collection,
    month,
    sources,
    day
  );

  // 5. Сохраняем результаты
  fs.mkdirSync(RESEARCH_DIR, { recursive: true });

  const proposalsPath = existingProposalsPath;
  const reportPath = existingReportPath;

  const sourceMap = Object.fromEntries(
    sources.map(source => [source.sourceId, source])
  );

  const importData = accepted.map(item => ({
    ...item.occasion,
    research: {
        confidence: item.confidence,
        notes: item.notes,
        sources: item.sourceIds
        .map(id => sourceMap[id])
        .filter(Boolean)
        .map(source => ({
            sourceId: source.sourceId,
            title: source.title,
            url: source.url,
            language: source.language,
            extract: source.extract
        }))
    }
  }));

  fs.writeFileSync(
    proposalsPath,
    JSON.stringify(importData, null, 2),
    "utf8"
  );

  fs.writeFileSync(
    reportPath,
    JSON.stringify({
      period: { month, year, day },
      generatedAt: new Date().toISOString(),
      provider: aiResult.provider,
      model: aiResult.model,
      collectionSize: collection.length,
      sources,
      queryStats,
      summary: research.summary || "",
      accepted,
      rejected
    }, null, 2),
    "utf8"
  );

  // 6. Выводим результат
  console.log("\n====================================");
  console.log("📊 РЕЗУЛЬТАТ ИССЛЕДОВАНИЯ");
  console.log("====================================");

  console.log(`Предложено ИИ: ${research.proposals.length}`);
  console.log(`Прошло проверку: ${accepted.length}`);
  console.log(`Отклонено: ${rejected.length}`);

  console.log("\nНовые поводы:");

  if (accepted.length) {
    for (const item of accepted) {
      console.log(
        `\n${item.occasion.date} — ${item.occasion.title}`
      );
      console.log(`Категория: ${item.occasion.categoryLabel}`);
      console.log(`Уверенность: ${item.confidence}`);

      for (const id of item.sourceIds) {
        console.log(`Источник: ${sourceMap[id].url}`);
      }
    }
  } else {
    console.log("Подтверждённых новых поводов пока нет.");
  }

  if (rejected.length) {
    console.log("\nОтклонённые предложения:");

    rejected.forEach(item => console.log(`- ${item}`));
  }

  console.log("\nСохранены файлы:");
  console.log(proposalsPath);
  console.log(reportPath);

  console.log("\n⚠️ JSON не добавлен в приложение автоматически.");

  return {
    proposals: proposalsPath,
    report: reportPath,
    count: accepted.length
  };
}

module.exports = {
  researchCalendar,
  validateProposals
};
