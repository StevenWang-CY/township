import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { EXEMPT, namesOf, tokenizeSource } from "./tokenize.mjs";

const SRC = join(fileURLToPath(new URL(".", import.meta.url)), "..", "src");
const BREAKPOINTS = new Set(["480px", "768px", "1024px", "1280px"]);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(css|tsx)$/.test(name)) out.push(p);
  }
  return out;
}
const files = walk(SRC).map((p) => [relative(SRC, p).split("\\").join("/"), readFileSync(p, "utf8")]);
const styled = files.filter(([rel]) => !EXEMPT.some((re) => re.test(rel)));

test("no colour literal outside tokens.css, the canvas code and marked lines", () => {
  const offenders = [];
  for (const [rel, text] of styled) {
    const { residual, changed } = tokenizeSource(text, rel);
    for (const r of residual) offenders.push(`${rel}:${r.line} ${r.hex}`);
    if (changed) offenders.push(`${rel}: ${changed} line(s) still carry a mappable literal — run node scripts/tokenize.mjs`);
  }
  assert.deepEqual(offenders, []);
});

test("a hand-written colour becomes the token that has it, and a stranger is reported", () => {
  const names = namesOf("--color-ink: #2B2230;\n--color-title: #2b2230;\n--color-surface-card: #FFF;");
  const css = "/* once #000 */\n.a { color: #2b2230; background: #ffffff; border-color: #123456; }\nhtml.high-contrast {\n  --color-ink: #000;\n}\n";
  const { text, changed, residual } = tokenizeSource(css, "styles/x.css", names);
  assert.match(text, /color: var\(--color-ink\); background: var\(--color-surface-card\); border-color: #123456;/);
  assert.match(text, /--color-ink: #000;/);
  assert.equal(changed, 1);
  assert.deepEqual(residual, [{ line: 2, hex: "#123456" }]);
});

test("media queries use only the four breakpoints", () => {
  const offenders = [];
  for (const [rel, text] of files.filter(([r]) => r.endsWith(".css"))) {
    for (const m of text.matchAll(/@media[^{]*/g)) {
      const q = m[0];
      if (!/width/.test(q)) continue;
      for (const w of q.replace(/\([^()]*height[^()]*\)/g, "").matchAll(/(\d+)px/g)) if (!BREAKPOINTS.has(w[1] + "px")) offenders.push(`${rel}: ${q.trim()}`);
      if (/max-width|min-width/.test(q)) offenders.push(`${rel}: ${q.trim()} (use range syntax: width < 768px)`);
    }
  }
  assert.deepEqual(offenders, []);
});

/** The few rules that may set type by hand, and why. */
const SET_BY_HAND = {
  "styles/base.css": /@font-face|^body$|^h1, h2, h3$/, // what everything else starts from
  "styles/shell.css": /^\.app-wordmark$/, // the name, drawn to fit its mark
  "styles/atlas.css": /^\.atlas-name$/, // lettering that grows with the map
  "styles/stage.css": /^\.debug-overlay/, // for whoever works on the scene
};

/** What a rule may say about type: a role from tokens.css, or nothing. */
const ROLE = {
  font: /^(?:var\(--type-[a-z]+\)|inherit)$/,
  "font-size": /^inherit$/,
  "font-family": /^inherit$/,
  "font-weight": /^(?:var\(--strong-(?:text|note)\)|400|inherit)$/,
  "font-style": /^normal$/,
  "letter-spacing": /^(?:var\(--track-[a-z]+\)|0)$/,
  "line-height": /^(?:0|1)$/,
};

/** Every innermost rule of a sheet: what selects it, and what it declares. */
function* rulesOf(css) {
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const m of bare.matchAll(/([^{};]*)\{([^{}]*)\}/g)) {
    yield { selector: m[1].trim().replace(/\s+/g, " "), body: m[2].split(";").map((d) => /^\s*([\w-]+)\s*:\s*([\s\S]+?)\s*$/.exec(d)).filter(Boolean).map((d) => [d[1], d[2]]) };
  }
}

test("type is set by role: five sizes, two voices, and nothing by hand", () => {
  const offenders = [];
  for (const [rel, text] of files.filter(([r]) => r.endsWith(".css") && r !== "styles/tokens.css")) {
    for (const { selector, body } of rulesOf(text)) {
      if (SET_BY_HAND[rel]?.test(selector)) continue;
      for (const [property, value] of body) {
        if (!ROLE[property] || ROLE[property].test(value)) continue;
        // A word somebody leans on is the one thing set in italic.
        if (property === "font-style" && selector === ".prose em") continue;
        offenders.push(`${rel}: ${selector} { ${property}: ${value} }`);
      }
    }
  }
  assert.deepEqual(offenders, [], "use a --type-* role from styles/tokens.css");
});

test("no numeric z-index", () => {
  const offenders = [];
  for (const [rel, text] of files.filter(([r]) => r.endsWith(".css"))) {
    text.split("\n").forEach((line, i) => {
      if (/z-index:\s*-?\d/.test(line)) offenders.push(`${rel}:${i + 1} ${line.trim()} (use a --z-* token)`);
    });
  }
  assert.deepEqual(offenders, []);
});

test("every token the sheets reference is declared", () => {
  const tokens = readFileSync(join(SRC, "styles", "tokens.css"), "utf8");
  const declared = new Set([...tokens.matchAll(/(--[\w-]+):/g)].map((m) => m[1]));
  const missing = new Set();
  for (const [rel, text] of files) {
    if (/^game\//.test(rel)) continue;
    for (const m of text.matchAll(/var\((--(?:color|type|strong|track|radius|duration|ease|z|shadow|font|spacing|breakpoint)[\w-]*)\)/g)) {
      if (!declared.has(m[1])) missing.add(`${rel}: ${m[1]}`);
    }
  }
  assert.deepEqual([...missing], []);
});
