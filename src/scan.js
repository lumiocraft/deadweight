import fs from "node:fs";
import path from "node:path";
import { builtinModules } from "node:module";

export const BUILTINS = new Set([
  ...builtinModules,
  ...builtinModules.map((name) => name.replace(/^node:/, "")),
]);

const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  ".hg",
  ".svn",
  "dist",
  "build",
  "out",
  "coverage",
  ".next",
  ".nuxt",
  ".output",
  ".svelte-kit",
  ".turbo",
  ".cache",
  "vendor",
  "__pycache__",
  ".venv",
  "venv",
  "tmp",
]);

const SOURCE_EXTENSIONS = new Set([
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".ts",
  ".tsx",
  ".mts",
  ".cts",
  ".vue",
  ".svelte",
  ".astro",
  ".mdx",
]);

const STYLE_EXTENSIONS = new Set([".css", ".scss", ".sass", ".less", ".styl"]);

const CONFIG_EXTENSIONS = new Set([
  ".js",
  ".cjs",
  ".mjs",
  ".ts",
  ".json",
  ".jsonc",
  ".yaml",
  ".yml",
  ".toml",
  ".rc",
]);

const MAX_FILE_BYTES = 1024 * 1024;

// Directories where a package can be named without being imported: examples,
// demos and one-off scripts. Evidence from here is real but weaker than an
// import, so it is reported separately.
const WEAK_DIRS = new Set(["example", "examples", "demo", "demos", "docs", "scripts", "benchmark", "benchmarks"]);

const SPECIFIER_PATTERNS = [
  /\bimport\s+(?:[^'"();]*?\bfrom\s*)?["']([^"']+)["']/g,
  /\bexport\s+(?:\*[^'"]*?|\{[^}]*?\})\s*from\s*["']([^"']+)["']/g,
  /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g,
  /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
  /\brequire\.resolve\s*\(\s*["']([^"']+)["']\s*\)/g,
  /@(?:import|use|forward)\s+(?:url\(\s*)?["']([^"']+)["']/g,
  /@jsxImportSource\s+([\w@/.-]+)/g,
];

export function packageNameOf(specifier) {
  if (!specifier) return null;
  const spec = specifier.trim();
  if (!spec) return null;
  if (spec.startsWith(".") || spec.startsWith("/") || spec.startsWith("#")) return null;
  if (spec.startsWith("node:") || BUILTINS.has(spec)) return null;
  if (spec.startsWith("@")) {
    const parts = spec.split("/");
    return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : spec;
  }
  return spec.split("/")[0];
}

// Remove comments so a commented-out import does not count as a use.
// A // only starts a comment at the start of a line or after whitespace or
// punctuation, so URLs such as https://example.com are left alone.
export function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[\s;{}()=,])\/\/[^\n]*/g, "$1");
}

export function extractSpecifiers(rawSource) {
  const source = stripComments(rawSource);
  const found = new Set();
  for (const pattern of SPECIFIER_PATTERNS) {
    pattern.lastIndex = 0;
    let match;
    while ((match = pattern.exec(source)) !== null) {
      found.add(match[1]);
    }
  }
  // @jsxImportSource lives inside a comment, so read it from the raw text.
  for (const match of rawSource.matchAll(/@jsxImportSource\s+([\w@/.-]+)/g)) found.add(match[1]);
  return found;
}

function walk(dir, files, root) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.name.startsWith(".") && entry.name !== ".storybook" && entry.name !== ".config") {
      if (entry.isDirectory()) continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walk(full, files, root);
      continue;
    }
    const extension = path.extname(entry.name).toLowerCase();
    if (!SOURCE_EXTENSIONS.has(extension) && !STYLE_EXTENSIONS.has(extension)) continue;
    try {
      const stat = fs.statSync(full);
      if (stat.size > MAX_FILE_BYTES) continue;
    } catch {
      continue;
    }
    files.push(full);
  }
}

const CONFIG_FILE = /(^|\/)(\.eslintrc|\.babelrc|\.prettierrc|\.stylelintrc|\.lintstagedrc|\.mocharc|\.swcrc|\.npmrc|\.yarnrc)[\w.-]*$|(^|\/)[\w.-]+\.(config|conf)\.(js|cjs|mjs|ts|json)$|(^|\/)tsconfig[\w.-]*\.json$|(^|\/)jsconfig\.json$|\.(ya?ml|toml)$/i;

export function isConfigFile(name) {
  return CONFIG_FILE.test(name);
}

function readConfigFiles(dir) {
  const results = [];
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return results;
  }
  for (const entry of entries) {
    if (entry.isDirectory()) continue;
    if (!isConfigFile(entry.name)) continue;
    const full = path.join(dir, entry.name);
    try {
      const stat = fs.statSync(full);
      if (stat.size > MAX_FILE_BYTES) continue;
      results.push({ path: full, content: fs.readFileSync(full, "utf8") });
    } catch {
      continue;
    }
  }
  return results;
}

export function scanPackage(dir) {
  const files = [];
  walk(dir, files, dir);

  const imports = new Map(); // package name -> first file that imported it
  const builtinImports = new Set();
  const weakTokens = new Set();
  for (const file of files) {
    let source;
    try {
      source = fs.readFileSync(file, "utf8");
    } catch {
      continue;
    }
    const relative = path.relative(dir, file).split(path.sep);
    if (relative.slice(0, -1).some((part) => WEAK_DIRS.has(part))) {
      for (const match of source.matchAll(/["'`]([A-Za-z0-9@][\w@/.-]{1,80})["'`]/g)) {
        weakTokens.add(match[1]);
      }
    }
    for (const specifier of extractSpecifiers(source)) {
      if (specifier.startsWith("node:") || BUILTINS.has(specifier)) builtinImports.add(specifier);
      const name = packageNameOf(specifier);
      if (name && !imports.has(name)) {
        imports.set(name, path.relative(dir, file) || file);
      }
    }
  }

  const configs = readConfigFiles(dir);
  const hasTsFiles = files.some((file) => /\.(ts|tsx|mts|cts)$/.test(file));
  const hasTsx = files.some((file) => /\.(jsx|tsx)$/.test(file));
  const hasHusky = fs.existsSync(path.join(dir, ".husky"));
  const hasPostcssConfig = fs.readdirSync(dir).some((name) => /^(\.postcssrc|postcss\.config\.)/.test(name));
  const hasStylesheets = files.some((file) => /\.(scss|sass|less|styl)$/.test(file));

  return {
    dir,
    files,
    imports,
    builtinImports,
    weakTokens,
    configs,
    hasTsFiles,
    hasTsx,
    hasStylesheets,
    hasHusky,
    hasPostcssConfig,
  };
}

export function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

export function expandWorkspaces(root, globs) {
  const dirs = [];
  for (const pattern of globs) {
    if (pattern.includes("*")) {
      const base = pattern.slice(0, pattern.indexOf("*")).replace(/\/$/, "");
      const baseDir = path.join(root, base || ".");
      let entries = [];
      try {
        entries = fs.readdirSync(baseDir, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        if (entry.name === "node_modules") continue;
        const candidate = path.join(baseDir, entry.name);
        if (fs.existsSync(path.join(candidate, "package.json"))) dirs.push(candidate);
      }
    } else {
      const candidate = path.join(root, pattern);
      if (fs.existsSync(path.join(candidate, "package.json"))) dirs.push(candidate);
    }
  }
  return dirs;
}
