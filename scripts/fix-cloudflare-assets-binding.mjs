import { existsSync, readFileSync, writeFileSync } from "node:fs";

const generatedFiles = [
  ".output/server/index.mjs",
  ".output/server/wrangler.json",
  "dist/_worker.js/wrangler.json",
];

for (const file of generatedFiles) {
  if (!existsSync(file)) continue;

  const source = readFileSync(file, "utf8");
  const updated = source.replaceAll("env.ASSETS", "env.STATIC_ASSETS").replaceAll('"ASSETS"', '"STATIC_ASSETS"');

  if (updated !== source) writeFileSync(file, updated);
}
