/**
 * Post-build fix for Cloudflare Workers module-init crashes.
 *
 * Rolldown's SSR code-splitting can emit sibling chunks that import a tiny
 * runtime helper (`__exportAll`) from each other in a cycle. Node.js tolerates
 * the cyclic live bindings, but workerd's module init runs the chunk that calls
 * the helper before the sibling has exported it, throwing:
 *   TypeError: __exportAll is not a function
 *
 * Fix: rewrite each chunk that imports `__exportAll*` from any sibling so the
 * helper is defined locally instead (identical rolldown semantics, duplicated
 * into each chunk). Run after `vite build`, before `wrangler deploy`.
 */
import { readdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { join, dirname, basename, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SERVER_DIR = fileURLToPath(new URL("../.output/server", import.meta.url));
const HELPER_ALIAS = /__exportAll\d*/;

const HELPER_FN = (name) =>
  `var ${name} = (all, no_symbols) => {\n` +
  `\tlet target = {};\n` +
  `\tfor (var name in all) Object.defineProperty(target, name, {\n` +
  `\t\tget: all[name],\n` +
  `\t\tenumerable: true\n` +
  `\t});\n` +
  `\tif (!no_symbols) Object.defineProperty(target, Symbol.toStringTag, { value: "Module" });\n` +
  `\treturn target;\n` +
  `};\n`;

function listMjs(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) listMjs(full, out);
    else if (entry.endsWith(".mjs")) out.push(full);
  }
  return out;
}

const IMPORT_RE = /import\s+\{([^}]*)\}\s+from\s+"(\.[^"]*?\.mjs)";/g;

function patchFile(file) {
  const src = readFileSync(file, "utf8");
  const importRe = new RegExp(IMPORT_RE.source, "g");
  const imports = [...src.matchAll(importRe)];
  if (!imports.length) return false;

  const replacements = [];
  const helperDefs = [];
  let changed = false;

  for (const m of imports) {
    const specifiers = m[1].split(",").map((s) => s.trim()).filter(Boolean);
    const rest = specifiers.filter((s) => {
      const am = s.match(/^\w+\s+as\s+(\w+)$/);
      if (am && HELPER_ALIAS.test(am[1])) {
        helperDefs.push(am[1]);
        changed = true;
        return false;
      }
      return true;
    });
    if (rest.length !== specifiers.length) {
      const newImport = rest.length
        ? `import { ${rest.join(", ")} } from "${m[2]}";`
        : "";
      replacements.push({ start: m.index, end: m.index + m[0].length, text: newImport });
    }
  }

  if (!changed) return false;

  let out = src;
  for (const r of replacements.reverse()) {
    out = out.slice(0, r.start) + r.text + out.slice(r.end);
  }

  // Insert helper definitions after the final remaining import statement.
  const insertion = "\n" + helperDefs.map(HELPER_FN).join("\n");
  const lastImport = out.lastIndexOf("import ");
  const anchor = lastImport >= 0 ? out.indexOf(";", lastImport) + 1 : 0;
  out = out.slice(0, anchor) + insertion + out.slice(anchor);

  writeFileSync(file, out);
  console.log(`  patched ${basename(file)} (inlined ${helperDefs.join(", ")})`);
  return true;
}

let count = 0;
for (const file of listMjs(SERVER_DIR)) {
  if (patchFile(file)) count++;
}
console.log(count ? `Fixed ${count} chunk(s).` : "No chunks needed fixing.");
