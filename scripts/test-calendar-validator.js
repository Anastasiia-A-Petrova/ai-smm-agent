
require("dotenv").config();

const fs = require("fs");
const vm = require("vm");
const path = require("path");

const { validateProposals } = require("../src/agents/calendar-researcher");

const collectionPath =
  process.env.MAX_OCCASIONS_PATH ||
  "C:\\Users\\knigh\\Desktop\\MAX-greeting-app\\src\\data\\occasions.js";

const collectionSource = fs
  .readFileSync(collectionPath, "utf8")
  .replace(/export default occasions\s*;?/, "module.exports = occasions;");

const sandbox = { module: { exports: {} } };
vm.runInNewContext(collectionSource, sandbox);

const collection = sandbox.module.exports;

const reportPath = path.join(
  __dirname,
  "../research/2026-12-report.json"
);

const proposalsPath = path.join(
  __dirname,
  "../research/2026-12-proposals.json"
);

const report = JSON.parse(fs.readFileSync(reportPath, "utf8"));

const sources = report.sources
  .map(source => ({
    ...source,
    sourceId:
      source.sourceId ||
      (source.pageId != null
        ? `wikipedia:${source.language}:${source.pageId}`
        : source.url?.includes("calend.ru")
          ? `calendru:${source.url}`
          : null)
  }))
  .filter(source => source.sourceId);

const proposalsData = JSON.parse(
  fs.readFileSync(proposalsPath, "utf8")
);

const proposals = proposalsData.map(occasion => {
  const reportItem = report.accepted.find(
    item => item.occasion.id === occasion.id
  );

  const oldIds =
    reportItem?.sourceIds ||
    reportItem?.sourcePageIds ||
    [];

  const sourceIds = oldIds
    .map(id => {
      const source = sources.find(
        item =>
          item.sourceId === id ||
          String(item.pageId) === String(id)
      );

      return source?.sourceId || null;
    })
    .filter(Boolean);

  return {
    occasion,
    sourceIds
  };
});

const result = validateProposals(
  proposals,
  collection,
  12,
  sources
);

console.log("\n==================================");
console.log("🧪 CALENDAR VALIDATOR TEST");
console.log("==================================");

console.log("\nИсточников:", sources.length);
console.log("Предложений:", proposals.length);
console.log("Принято:", result.accepted.length);
console.log("Отклонено:", result.rejected.length);

console.log("\n✅ ПРИНЯТЫЕ:");
console.log(
  JSON.stringify(
    result.accepted.map(item => item.occasion),
    null,
    2
  )
);

console.log("\n❌ ОТКЛОНЁННЫЕ:");
console.log(JSON.stringify(result.rejected, null, 2));
