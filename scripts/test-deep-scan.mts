// Manual check of the deep instant scan against real public sites.
// Usage: node scripts/test-deep-scan.mts <url> [url...]
import { runPassiveScan } from "../src/lib/passive-scan.ts";

const urls = process.argv.slice(2);
if (urls.length === 0) {
  console.error("Usage: node scripts/test-deep-scan.mts <url> [url...]");
  process.exit(1);
}

for (const url of urls) {
  console.log(`\n=== ${url}`);
  const started = Date.now();
  const res = await runPassiveScan(url);
  if (!res.ok) {
    console.log("FAILED:", res.error);
    continue;
  }
  console.log(
    JSON.stringify(
      {
        score: res.score,
        grade: res.grade,
        verdict: res.verdict,
        level: res.level,
        levelLabel: res.levelLabel,
        summary: res.summary,
        ms: Date.now() - started,
        requests: res.requestsMade,
        checked: res.checked,
        notChecked: res.notChecked,
        visibility: res.visibility,
        findings: res.findings.map((f) => ({
          severity: f.severity,
          confidence: f.confidence,
          ruleId: f.ruleId,
          message: f.message,
          fileUrl: f.fileUrl,
        })),
      },
      null,
      2,
    ),
  );
}
