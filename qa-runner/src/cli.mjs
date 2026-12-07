import { runWebsiteQa } from "./runQa.mjs";

const targetUrl = process.argv[2];
if (!targetUrl) {
  console.error("Usage: node src/cli.mjs <https://example.com>");
  process.exit(1);
}

const report = await runWebsiteQa({ targetUrl });
console.log(JSON.stringify(report, null, 2));
process.exit(report.summary.failed > 0 ? 2 : 0);
