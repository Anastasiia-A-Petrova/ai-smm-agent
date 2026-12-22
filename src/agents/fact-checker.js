const fs = require("fs");
const path = require("path");
const { generate } = require("../ai/ai-router");

const ROOT = path.join(__dirname, "../..");
const DRAFTS_DIR = path.join(ROOT, "drafts");

function parseJson(text) {
  const cleaned = text
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");

  if (start === -1 || end === -1) {
    throw new Error("Fact Checker вернул ответ не в формате JSON");
  }

  return JSON.parse(cleaned.slice(start, end + 1));
}

function normalizeText(text) {
  return String(text)
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/\s+/g, " ")
    .replace(/[«»"“”]/g, "")
    .trim();
}


function validateEvidence(claims, sources, post) {
  const sourceMap = new Map(
    sources.map(source => [source.sourceId, source])
  );

  const normalizedPost = normalizeText(post);

  return claims.map(claim => {
    const postEvidence = normalizeText(claim.postEvidence || "");

    if (
      !postEvidence ||
      !normalizedPost.includes(postEvidence)
    ) {
      return {
        ...claim,
        status: "unsupported",
        validationNote: "Утверждение не связано с текстом публикации"
      };
    }

    if (claim.status === "supported") {
      const source = sourceMap.get(claim.sourceId);

      if (!source || !claim.evidence) {
        return {
          ...claim,
          status: "unsupported",
          validationNote: "Источник или цитата не найдены"
        };
      }

      const sourceText = normalizeText(source.extract || "");
      const evidenceText = normalizeText(claim.evidence);

      if (!sourceText.includes(evidenceText)) {
        return {
          ...claim,
          status: "unsupported",
          validationNote: "Цитата не обнаружена в тексте источника"
        };
      }
    }

    if (
      !["supported", "unsupported", "contradictory"].includes(
        claim.status
      )
    ) {
      return {
        ...claim,
        status: "unsupported",
        validationNote: "Неизвестный статус проверки"
      };
    }

    return claim;
  });
}


async function checkFacts({ post, context, testResult = null }) {
  if (!post || !post.trim()) {
    throw new Error("Не передан текст публикации");
  }

  if (!context || !Array.isArray(context.sources)) {
    throw new Error("Не переданы источники для проверки фактов");
  }

  const sources = context.sources;

  if (!sources.length) {
    throw new Error("Нет источников для проверки фактов");
  }

  const prompt = `
Ты — Fact Checker SMM-проекта «ЕСТЬ ПОВОД!».

ТВОЯ ЗАДАЧА:
Проверить фактические утверждения публикации исключительно по переданным источникам.

ПУБЛИКАЦИЯ:
${post}

ИСТОЧНИКИ:
${JSON.stringify(sources, null, 2)}

ПРАВИЛА:

1. Выдели конкретные проверяемые фактические утверждения публикации.

1.1. Для каждого claim обязательно укажи postEvidence — дословный фрагмент публикации, на основании которого выделено утверждение.
1.2. postEvidence должен полностью присутствовать в тексте публикации. Не создавай его из собственных знаний или источников.
1.3. Если утверждение нельзя привязать к конкретному фрагменту публикации, не включай его в claims.

2. КАЖДОЕ утверждение в claims должно присутствовать
   в самой публикации. Запрещено добавлять сведения
   из собственных знаний, источников или контекста,
   если они не изложены в публикации.

3. Не добавляй исторические сведения, даты, имена,
   обстоятельства и другие факты, которых нет
   в проверяемом тексте.

4. Если в публикации нет фактического утверждения,
   не создавай его самостоятельно.

5. Не проверяй эмоциональные пожелания, призывы
   и субъективные оценки.
6. Для каждого утверждения определи статус:
   - supported — источник прямо подтверждает утверждение;
   - unsupported — подтверждения в источниках нет;
   - contradictory — источник содержит противоречащие сведения.
7. Если статус supported, обязательно укажи sourceId и дословную цитату evidence.
8. Цитата должна быть взята именно из extract соответствующего источника.
9. Не выдавай собственные знания за подтверждение источником.
10. Не додумывай отсутствующие сведения.
11. Не считай похожую формулировку достаточным доказательством.
12. Если источник подтверждает только часть утверждения, всё утверждение считается unsupported.
13. Если фактических утверждений нет, верни пустой массив claims.

ВЕРНИ ТОЛЬКО JSON:

{
  "claims": [
    {
      "claim": "Проверяемое утверждение",
      "postEvidence": "Дословный фрагмент публикации, содержащий это утверждение",
      "status": "supported",
      "sourceId": "идентификатор источника",
      "evidence": "Дословная цитата из источника",
      "explanation": "Почему источник подтверждает утверждение"
    }
  ],
  "summary": "Краткий вывод"
}
`;

  console.log("\n🔎 Fact Checker");
  console.log("Проверяем фактические утверждения...");

    const result = testResult || await generate(prompt);

    const review = testResult
    ? testResult.review
    : parseJson(result.text);

  if (
    !Array.isArray(review.claims) ||
    typeof review.summary !== "string"
  ) {
    throw new Error("Fact Checker вернул некорректную структуру");
  }

  const claims = validateEvidence(review.claims, sources, post);

  const counts = {
    supported: claims.filter(item => item.status === "supported").length,
    unsupported: claims.filter(item => item.status === "unsupported").length,
    contradictory: claims.filter(item => item.status === "contradictory").length
  };

  const factCheckStatus =
    counts.unsupported > 0 || counts.contradictory > 0
      ? "needs_manual_check"
      : "supported_by_sources";

  const report = {
    date: context.date || null,
    occasionId: context.occasionId || null,
    status: factCheckStatus,
    counts,
    claims,
    summary: review.summary,
    provider: result.provider,
    model: result.model,
    checkedAt: new Date().toISOString(),
    sources: sources.map(source => ({
      sourceId: source.sourceId,
      title: source.title,
      url: source.url
    }))
  };

  const reportPath = path.join(
    DRAFTS_DIR,
    `fact-check-${Date.now()}.json`
  );

  fs.writeFileSync(
    reportPath,
    JSON.stringify(report, null, 2),
    "utf8"
  );

  console.log("\n========== FACT CHECK ==========");
  console.log(`Подтверждено: ${counts.supported}`);
  console.log(`Не подтверждено: ${counts.unsupported}`);
  console.log(`Противоречий: ${counts.contradictory}`);
  console.log(`Итог: ${factCheckStatus}`);
  console.log(`Отчёт: ${reportPath}`);

  return {
    ...report,
    report: reportPath
  };
}

module.exports = {
  checkFacts,
  validateEvidence
};
