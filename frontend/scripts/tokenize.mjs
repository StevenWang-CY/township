#!/usr/bin/env node
/**
 * tokenize — one palette, in one file.
 *
 * Every colour the interface uses is a token in src/styles/tokens.css. This
 * finds colours written out by hand anywhere else: a value that a token
 * already has is replaced by that token, and any other is reported, so that
 * it becomes a token or goes.
 *
 *   node scripts/tokenize.mjs            # rewrite files
 *   node scripts/tokenize.mjs --check    # list what would change, exit 1 if any
 *
 * Exempt: tokens.css itself, src/game (Phaser draws with numeric colours), any
 * rule under `.high-contrast` (which exists to override tokens), and a line
 * marked `tokenize: keep`. A scenario's own colours arrive with its data and
 * are never written here.
 */
import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..", "src");
const TOKENS = readFileSync(join(ROOT, "styles", "tokens.css"), "utf8");

/** Files whose colour literals are allowed. */
export const EXEMPT = [/^styles\/tokens\.css$/, /^game\//];

const HEX = /#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})\b/g;

function expand(hex) {
  const h = hex.slice(1).toLowerCase();
  return h.length === 3 ? "#" + h.split("").map((c) => c + c).join("") : "#" + h;
}

/** Each opaque colour the tokens declare, by value. The first name has it. */
export function namesOf(css) {
  const names = new Map();
  for (const [, name, hex] of css.matchAll(/(--color-[\w-]+):\s*(#[0-9a-fA-F]{3,6})\s*;/g)) {
    if (!names.has(expand(hex))) names.set(expand(hex), `var(${name})`);
  }
  return names;
}

export function tokenizeSource(text, rel, names = namesOf(TOKENS)) {
  const lines = text.split("\n");
  const residual = [];
  let changed = 0;
  let exempt = false;
  let comment = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (rel.endsWith(".css")) {
      if (/high-contrast/.test(line) && /\{\s*$/.test(line)) exempt = true;
      if (exempt && /^\s*\}/.test(line)) { exempt = false; continue; }
      if (exempt) continue;
      const inside = comment || /^\s*\/\*/.test(line);
      comment = inside && !/\*\//.test(line);
      if (inside) continue;
    }
    if (line.includes("tokenize: keep")) continue;
    const next = line.replace(HEX, (literal) => {
      const token = names.get(expand(literal));
      if (!token) residual.push({ line: i + 1, hex: literal });
      return token ?? literal;
    });
    if (next !== line) { lines[i] = next; changed++; }
  }
  return { text: lines.join("\n"), changed, residual };
}

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(css|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const check = process.argv.includes("--check");
  let total = 0;
  const residuals = [];
  for (const file of walk(ROOT)) {
    const rel = relative(ROOT, file).split("\\").join("/");
    if (EXEMPT.some((re) => re.test(rel))) continue;
    const { text, changed, residual } = tokenizeSource(readFileSync(file, "utf8"), rel);
    for (const r of residual) residuals.push(`${rel}:${r.line} ${r.hex}`);
    if (!changed) continue;
    total += changed;
    if (check) console.log(`would change ${rel} (${changed} lines)`);
    else writeFileSync(file, text);
  }
  if (residuals.length) console.log("no token has these:\n  " + residuals.join("\n  "));
  console.log(`${check ? "pending" : "rewrote"} ${total} lines`);
  if (check && total > 0) process.exit(1);
}
