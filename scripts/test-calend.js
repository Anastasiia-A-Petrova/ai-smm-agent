
async function main() {
  const url = "https://www.calend.ru/day/2026-12-01/";

  const response = await fetch(url);
  const html = await response.text();

  console.log("Запрошенный URL:", url);
  console.log("Фактический URL:", response.url);

  const pageTitle = html.match(/<title>(.*?)<\/title>/i);
  console.log("Заголовок страницы:", pageTitle?.[1]);

  console.log("HTTP:", response.status);
  console.log("Размер HTML:", html.length);

  const h1Index = html.indexOf("<h1");

  console.log("\nФРАГМЕНТ HTML ВОКРУГ ОСНОВНОГО ЗАГОЛОВКА:\n");

    if (h1Index !== -1) {
    console.log(
        html.slice(h1Index - 1000, h1Index + 12000)
    );
    } else {
    console.log("Тег h1 не найден");
    }

  function cleanHtml(value) {
    return value
        .replace(/<[^>]*>/g, " ")
        .replace(/&nbsp;/g, " ")
        .replace(/&mdash;/g, "—")
        .replace(/&ndash;/g, "–")
        .replace(/&quot;/g, '"')
        .replace(/&#39;|&apos;/g, "'")
        .replace(/\s+/g, " ")
        .trim();
    }

    const holidaysMatch = html.match(
    /<div class="block holidays">[\s\S]*?<ul class="itemsNet">([\s\S]*?)<\/ul>/i
    );

    if (!holidaysMatch) {
    console.log("❌ Блок праздников не найден");
    process.exit(1);
    }

    const listHtml = holidaysMatch[1];

    const holidays = [
    ...listHtml.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)
    ].map(([_, item]) => {
    const titleMatch = item.match(
        /<span class="title">\s*<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i
    );

    const categoryMatch = item.match(
        /<div class="link">\s*<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i
    );

    const descriptionMatch = item.match(
        /<p class="descr descrFixed">\s*<a[^>]*>([\s\S]*?)<\/a>/i
    );

    if (!titleMatch) return null;

    return {
        title: cleanHtml(titleMatch[2]),
        url: titleMatch[1].startsWith("http")
        ? titleMatch[1]
        : `https://www.calend.ru${titleMatch[1]}`,
        category: categoryMatch
        ? cleanHtml(categoryMatch[2])
        : "",
        description: descriptionMatch
        ? cleanHtml(descriptionMatch[1])
        : ""
    };
    }).filter(Boolean);

    console.log("\n🎉 НАЙДЕННЫЕ ПРАЗДНИКИ:");
    console.log(`Всего: ${holidays.length}`);
    console.log(JSON.stringify(holidays, null, 2));

  const links = [...html.matchAll(
    /<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi
  )];

  const results = links
    .map(match => ({
      url: match[1],
      title: match[2]
        .replace(/<[^>]*>/g, " ")
        .replace(/\s+/g, " ")
        .trim()
    }))
    .filter(item =>
      item.title &&
      item.url.startsWith("/") &&
      ![
        "/calendar/",
        "/holidays/",
        "/names/",
        "/narod/",
        "/events/"
      ].includes(item.url)
    );

  console.log("\nСсылки страницы:");
  console.log(JSON.stringify(results.slice(0, 100), null, 2));
}

main().catch(error => {
  console.error("Ошибка:", error.message);
});
