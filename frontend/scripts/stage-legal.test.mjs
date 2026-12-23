import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const notices = read("../../THIRD_PARTY_NOTICES.md");

test("every package in the bundle has its notice, and no other", () => {
  const { packages } = JSON.parse(read("../package-lock.json"));
  const shipped = Object.entries(packages)
    .filter(([path, p]) => path && !p.dev && !p.devOptional && !p.optional)
    .map(([path]) => path.split("node_modules/").at(-1));
  const table = notices.slice(notices.indexOf("| Package | Copyright notice |"), notices.indexOf("Phaser carries"));
  const listed = [...table.matchAll(/^\| ([^|]+?) \| Copyright \(c\)/gm)].map((row) => row[1].toLowerCase().replaceAll(" ", "-"));
  assert.deepEqual(listed.sort(), [...new Set(shipped)].sort());
});

test("every file the notices name is there", () => {
  const named = [...notices.matchAll(/`((?:frontend|scripts|docs)\/[^`]+)`/g)].map((m) => m[1]);
  assert.ok(named.length > 10);
  // `maps/**/*.tmj` names a folder's worth: look for the folder.
  for (const path of named) assert.ok(existsSync(new URL(`../../${path.replace(/[^/]*\*.*$/, "")}`, import.meta.url)), path);
});
