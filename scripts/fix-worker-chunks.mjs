/**
 * Post-build fix for Cloudflare Workers module-init crashes.
 *
 * Ensures every file that uses __exportAll has a proper import from _runtime.mjs.
 * Only patches files that call __exportAll() but don't already import it from any module.
 * Run after `vite build`, before `wrangler deploy`.
 */
import { readdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SERVER_DIR = fileURLToPath(new URL("../.output/server", import.meta.url));
const IMPORT_STMT = 'import { r as __exportAll } from "../_runtime.mjs";';

function listMjs(dir, out = []) {
	for (const entry of readdirSync(dir)) {
		const full = join(dir, entry);
		if (statSync(full).isDirectory()) listMjs(full, out);
		else if (entry.endsWith(".mjs")) out.push(full);
	}
	return out;
}

let count = 0;
for (const file of listMjs(SERVER_DIR)) {
	const src = readFileSync(file, "utf8");
	
	// Check if file uses __exportAll (calls it)
	if (!src.includes("__exportAll(")) continue;

	// Check if file already imports __exportAll from ANY module (rolldown-runtime, _runtime.mjs, etc.)
	if (/import\s*\{[^}]*__exportAll[^}]*\}\s*from\s*["']/.test(src)) continue;
	
	// Check if file has local var __exportAll
	if (/var __exportAll\s*=/.test(src)) continue;
	
	// Add import statement at the top (after other imports)
	const lines = src.split("\n");
	let insertIdx = 0;
	for (let i = 0; i < lines.length; i++) {
		const trimmed = lines[i].trim();
		if (trimmed.startsWith("import ") || trimmed.startsWith("export ")) {
			insertIdx = i + 1;
		} else if (insertIdx > 0 && trimmed !== "") {
			break;
		}
	}
	
	const newSrc = lines.slice(0, insertIdx).join("\n") + "\n" + IMPORT_STMT + "\n" + lines.slice(insertIdx).join("\n");
	writeFileSync(file, newSrc);
	console.log(`  patched ${file.split('/').pop()} (added __exportAll import)`);
	count++;
}

console.log(count ? `Fixed ${count} chunk(s).` : "No chunks needed fixing.");
