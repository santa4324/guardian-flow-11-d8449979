import { existsSync, readFileSync, writeFileSync } from "node:fs";

const workerFiles = [".output/server/index.mjs", ".output/server/wrangler.json"];

for (const file of workerFiles) {
  if (!existsSync(file)) continue;

  const source = readFileSync(file, "utf8");
  const updated = source.replaceAll("env.ASSETS", "env.STATIC_ASSETS").replaceAll('"ASSETS"', '"STATIC_ASSETS"');

  if (updated !== source) writeFileSync(file, updated);
}

const pagesConfigPath = "dist/_worker.js/wrangler.json";
if (existsSync(pagesConfigPath)) {
  const config = JSON.parse(readFileSync(pagesConfigPath, "utf8"));
  const pagesConfig = {
    ...(config.$schema ? { $schema: config.$schema } : {}),
    ...(config.name ? { name: config.name } : {}),
    ...(config.compatibility_date ? { compatibility_date: config.compatibility_date } : {}),
    ...(config.compatibility_flags ? { compatibility_flags: config.compatibility_flags } : {}),
    pages_build_output_dir: config.pages_build_output_dir ?? "..",
  };
  writeFileSync(pagesConfigPath, `${JSON.stringify(pagesConfig, null, 2)}\n`);
}
