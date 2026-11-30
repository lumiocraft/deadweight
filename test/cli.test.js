import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const binary = path.join(here, "..", "bin", "deadweight.js");
const fixture = (name) => path.join(here, "fixtures", name);

function run(args) {
  return spawnSync(process.execPath, [binary, ...args], { encoding: "utf8" });
}

function copyFixture(name) {
  const target = fs.mkdtempSync(path.join(os.tmpdir(), "deadweight-"));
  fs.cpSync(fixture(name), target, { recursive: true });
  return target;
}

test("--check exits 1 when something is unused", () => {
  const result = run([fixture("basic"), "--check"]);
  assert.equal(result.status, 1);
  assert.match(result.stdout, /left-pad/);
});

test("--check exits 0 on a clean project", () => {
  const result = run([fixture("config"), "--check"]);
  assert.equal(result.status, 0);
});

test("--json prints the machine readable result", () => {
  const result = run([fixture("basic"), "--json"]);
  const parsed = JSON.parse(result.stdout);
  assert.equal(parsed.packageCount, 1);
  const unused = parsed.packages[0].unused.map((entry) => entry.name).sort();
  assert.deepEqual(unused, ["eslint", "left-pad"]);
});

test("--ignore hides a package", () => {
  const result = run([fixture("basic"), "--ignore", "left-pad", "--json"]);
  const parsed = JSON.parse(result.stdout);
  assert.deepEqual(parsed.packages[0].unused.map((entry) => entry.name), ["eslint"]);
});

test("--fix removes the unused entries from package.json", () => {
  const dir = copyFixture("basic");
  const result = run([dir, "--fix"]);
  assert.equal(result.status, 0);
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
  assert.equal(manifest.dependencies["left-pad"], undefined);
  assert.equal(manifest.dependencies.lodash, "^4.17.21");
  assert.equal(manifest.devDependencies.eslint, undefined);
  assert.equal(manifest.devDependencies.jest, "^29.7.0");
  fs.rmSync(dir, { recursive: true, force: true });
});

test("a directory without package.json exits 2", () => {
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), "deadweight-empty-"));
  const result = run([empty]);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /no package.json/);
  fs.rmSync(empty, { recursive: true, force: true });
});
