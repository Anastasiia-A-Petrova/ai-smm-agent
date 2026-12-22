
const BASE_URL = "https://www.calend.ru";

function decodeHtml(text = "") {
  return text
    .replace(/&nbsp;/g, " ")
    .replace(/&mdash;/g, "—")
    .replace(/&ndash;/g, "–")
    .replace(/&laquo;/g, "«")
    .replace(/&raquo;/g, "»")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&#(\d+);/g, (_, code) =>
      String.fromCodePoint(Number(code))
    )
    .replace(/&#x([0-9a-f]+);/gi, (_, code) =>
      String.fromCodePoint(parseInt(code, 16))
    );
}

function stripTags(html = "") {
  return decodeHtml(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, "")
      .replace(/<style[\s\S]*?<\/style>/gi, "")
      .replace(/<[^>]*>/g, " ")
  ).replace(/\s+/g, " ").trim();
}

function extractHolidays(html) {
  const blockMatch = html.match(
    /<div class="block holidays">([\s\S]*?)(?=<div class="block |<\/main>|<\/body>)/i
  );

  if (!blockMatch) {
    return [];
  }

  const block = blockMatch[1];
  const items = block.match(/<li\b[\s\S]*?<\/li>/gi) || [];

  return items
    .map(item => {
      const titleMatch = item.match(
        /<span class="title">\s*<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i
      );

      if (!titleMatch) {
        return null;
      }

      const categoryMatch = item.match(
        /<div class="link">([\s\S]*?)<\/div>/i
      );

      const descriptionMatch = item.match(
        /<p class="descr[^"]*"[^>]*>([\s\S]*?)<\/p>/i
      );

      const href = titleMatch[1];

      return {
        title: stripTags(titleMatch[2]),
        url: href.startsWith("http")
          ? href
          : `${BASE_URL}${href}`,
        category: categoryMatch
          ? stripTags(categoryMatch[1])
          : "",
        description: descriptionMatch
          ? stripTags(descriptionMatch[1])
          : ""
      };
    })
    .filter(Boolean);
}

async function getCalendruDay(day, month, year) {
  const date = `${year}-${String(month).padStart(2, "0")}-${day}`;
  const url = `${BASE_URL}/day/${date}/`;

  const response = await fetch(url, {
    headers: {
      "User-Agent": "EstPovodCalendarResearcher/1.0"
    },
    signal: AbortSignal.timeout(20000)
  });

  if (!response.ok) {
    throw new Error(
      `Calend.ru: HTTP ${response.status} для ${date}`
    );
  }

  const html = await response.text();
  const holidays = extractHolidays(html);

  return holidays.map(holiday => ({
    ...holiday,
    date: `${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
    year
  }));
}

async function getCalendruMonth(month, year) {
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new Error("Месяц должен быть числом от 1 до 12");
  }

  if (!Number.isInteger(year) || year < 2020 || year > 2100) {
    throw new Error("Некорректный год");
  }

  const daysInMonth = new Date(year, month, 0).getDate();
  const holidays = [];
  const errors = [];

  console.log(`\n📅 Calend.ru: загружаем ${month}.${year}`);

  for (let day = 1; day <= daysInMonth; day++) {
    try {
      const dayHolidays = await getCalendruDay(day, month, year);

      holidays.push(...dayHolidays);

      console.log(
        `  ${String(day).padStart(2, "0")}.${String(month).padStart(2, "0")}: ${dayHolidays.length} поводов`
      );
    } catch (error) {
      errors.push({
        day,
        error: error.message
      });

      console.warn(`  ⚠️ День ${day}: ${error.message}`);
    }

    // Небольшая пауза между запросами к сайту
    if (day < daysInMonth) {
      await new Promise(resolve => setTimeout(resolve, 250));
    }
  }

  console.log("\nИТОГ:");
  console.log(`Получено поводов: ${holidays.length}`);
  console.log(`Ошибок загрузки: ${errors.length}`);

  return {
    month,
    year,
    holidays,
    errors
  };
}

module.exports = {
  getCalendruDay,
  getCalendruMonth
};
