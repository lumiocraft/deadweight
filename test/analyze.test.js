import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { analyzeProject, shortNames } from "../src/analyze.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = (name) => path.join(here, "fixtures", name);

function unusedNames(result) {
  return result.packages.flatMap((pkg) => pkg.unused.map((entry) => entry.name)).sort();
}

test("reports a dependency that is never imported", () => {
  const result = analyzeProject(fixture("basic"));
  assert.deepEqual(unusedNames(result), ["eslint", "left-pad"]);
});

test("a dependency imported through a subpath counts as used", () => {
  const result = analyzeProject(fixture("basic"));
  const used = result.packages[0].used.map((entry) => entry.name);
  assert.ok(used.includes("@scope/thing"));
  assert.ok(used.includes("lodash"));
});

test("tools named in config and scripts count as used", () => {
  const result = analyzeProject(fixture("config"));
  assert.deepEqual(unusedNames(result), []);
  const used = result.packages[0].used.map((entry) => entry.name).sort();
  assert.deepEqual(used, ["@types/node", "eslint-config-airbnb", "prettier"]);
});

test("types for an unused package are reported", () => {
  const result = analyzeProject(fixture("unused-types"));
  assert.deepEqual(unusedNames(result), ["@types/lodash"]);
});

test("workspaces are analyzed separately and the root sees their files", () => {
  const result = analyzeProject(fixture("monorepo"));
  assert.equal(result.packageCount, 3);
  const byName = Object.fromEntries(result.packages.map((pkg) => [pkg.relative, pkg]));
  const rootUsed = byName["."].used.map((entry) => entry.name);
  assert.ok(rootUsed.includes("typescript"), "typescript is used by a workspace");
  const packageA = byName[path.join("packages", "a")];
  assert.deepEqual(packageA.unused, []);
  const packageB = byName[path.join("packages", "b")];
  assert.deepEqual(packageB.unused.map((entry) => entry.name), ["lodash"]);
});

test("@types packages resolve after the base package is known", () => {
  const result = analyzeProject(fixture("types-order"));
  assert.deepEqual(unusedNames(result), []);
});

test("plugin extends strings and test environments count as used", () => {
  const result = analyzeProject(fixture("plugins"));
  assert.deepEqual(unusedNames(result), []);
});

test("short names cover the common plugin conventions", () => {
  assert.ok(shortNames("eslint-config-airbnb").has("airbnb"));
  assert.ok(shortNames("prettier-plugin-tailwindcss").has("tailwindcss"));
  assert.ok(shortNames("@types/node").has("node"));
});
