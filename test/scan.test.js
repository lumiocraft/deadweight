import assert from "node:assert/strict";
import { test } from "node:test";

import { extractSpecifiers, packageNameOf } from "../src/scan.js";

test("finds every kind of import", () => {
  const source = `
    import a from "x";
    import { b, c } from 'y';
    import * as z from "w";
    import "side-effect";
    import type { T } from "types-only";
    const d = require("d");
    const e = await import("e");
    export * from "f";
    export { g } from "h";
    require.resolve("resolved");
  `;
  const found = extractSpecifiers(source);
  for (const name of ["x", "y", "w", "side-effect", "types-only", "d", "e", "f", "h", "resolved"]) {
    assert.ok(found.has(name), `missing ${name}`);
  }
});

test("finds css imports and the jsx import source", () => {
  const source = `
    @import "normalize.css";
    /** @jsxImportSource preact */
  `;
  const found = extractSpecifiers(source);
  assert.ok(found.has("normalize.css"));
  assert.ok(found.has("preact"));
});

test("reduces a specifier to its package name", () => {
  assert.equal(packageNameOf("lodash"), "lodash");
  assert.equal(packageNameOf("lodash/fp"), "lodash");
  assert.equal(packageNameOf("@scope/pkg"), "@scope/pkg");
  assert.equal(packageNameOf("@scope/pkg/deep/path"), "@scope/pkg");
  assert.equal(packageNameOf("node:fs"), null);
  assert.equal(packageNameOf("fs"), null);
  assert.equal(packageNameOf("./local"), null);
  assert.equal(packageNameOf("#internal"), null);
});
