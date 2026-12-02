import fs from "node:fs";
import path from "node:path";

import { expandWorkspaces, readJson, scanPackage } from "./scan.js";

// Packages whose real name is hidden behind a convention: eslint-config-airbnb
// is used as "airbnb" in an eslint config, prettier-plugin-tailwindcss as
// "tailwindcss", and so on.
const ALIAS_RULES = [
  [/^@types\//, (name) => [name.replace(/^@types\//, "")]],
  [/^eslint-config-/, (name) => [name.replace(/^eslint-config-/, "")]],
  [/^eslint-plugin-/, (name) => [name.replace(/^eslint-plugin-/, "")]],
  [/^@([^/]+)\/eslint-config$/, (name, match) => [match[1]]],
  [/^@([^/]+)\/eslint-plugin$/, (name, match) => [match[1]]],
  [/^prettier-plugin-/, (name) => [name.replace(/^prettier-plugin-/, "")]],
  [/^stylelint-config-/, (name) => [name.replace(/^stylelint-config-/, "")]],
  [/^babel-plugin-/, (name) => [name.replace(/^babel-plugin-/, "")]],
  [/^@babel\/plugin-/, (name) => [name.replace(/^@babel\/plugin-/, "")]],
  [/^postcss-/, (name) => [name.replace(/^postcss-/, "")]],
  [/^tailwindcss-/, (name) => [name.replace(/^tailwindcss-/, "")]],
];

// package.json fields that name a tool without importing it.
const TOOL_FIELDS = [
  "eslintConfig",
  "prettier",
  "babel",
  "jest",
  "lint-staged",
  "stylelint",
  "browserslist",
  "ava",
  "nyc",
  "mocha",
  "c8",
  "xo",
  "release-it",
  "commitlint",
  "simple-git-hooks",
  "husky",
];

export function shortNames(name) {
  const names = new Set([name]);
  for (const [pattern, build] of ALIAS_RULES) {
    const match = name.match(pattern);
    if (match) {
      for (const alias of build(name, match)) {
        if (alias) names.add(alias);
      }
    }
  }
  return names;
}

function tokensOf(text) {
  const tokens = new Set();
  for (const token of text.split(/[^A-Za-z0-9@/._:-]+/)) {
    const cleaned = token.replace(/^[-_.]+|[-_.]+$/g, "");
    if (!cleaned) continue;
    tokens.add(cleaned);
    // "plugin:react-hooks/recommended" and "@scope/plugin/sub" both name a
    // package somewhere inside a longer config string.
    for (const part of cleaned.split(/[/:]/)) {
      const trimmed = part.replace(/^[-_.]+|[-_.]+$/g, "");
      if (trimmed) tokens.add(trimmed);
    }
  }
  return tokens;
}

function scriptTokens(scripts) {
  const tokens = new Set();
  for (const command of Object.values(scripts || {})) {
    for (const token of String(command).split(/[\s;&|()]+/)) {
      const cleaned = token.replace(/^[-_./\\]+/, "").replace(/\.(js|mjs|cjs|ts)$/, "");
      if (cleaned && !cleaned.startsWith("-")) tokens.add(cleaned);
    }
  }
  return tokens;
}

function binNamesOf(projectRoot, name) {
  const names = new Set();
  for (const base of [projectRoot, process.cwd()]) {
    try {
      const manifest = readJson(path.join(base, "node_modules", name, "package.json"));
      if (typeof manifest.bin === "string") names.add(manifest.name);
      else if (manifest.bin && typeof manifest.bin === "object") {
        for (const bin of Object.keys(manifest.bin)) names.add(bin);
      }
      break;
    } catch {
      // not installed, or no manifest: fall through to the conventions below
    }
  }
  return names;
}

function tsconfigJsx(dir) {
  try {
    const raw = fs.readFileSync(path.join(dir, "tsconfig.json"), "utf8");
    const stripped = raw.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    const match = stripped.match(/"jsx"\s*:\s*"([^"]+)"/);
    return match ? match[1] : "";
  } catch {
    return "";
  }
}

function collectContext(pkg, scan, projectRoot) {
  const configText = [
    JSON.stringify(pkg.scripts || {}),
    ...TOOL_FIELDS.map((field) => (pkg[field] ? JSON.stringify(pkg[field]) : "")),
    ...scan.configs.map((config) => config.content),
  ].join("\n");

  return {
    tokens: tokensOf(configText),
    weakTokens: scan.weakTokens,
    scripts: scriptTokens(pkg.scripts),
    jsx: tsconfigJsx(scan.dir),
    hasTsFiles: scan.hasTsFiles,
    hasTsx: scan.hasTsx,
    hasStylesheets: scan.hasStylesheets,
    hasHusky: scan.hasHusky,
    hasPostcssConfig: scan.hasPostcssConfig,
    importedBuiltin: scan.builtinImports.size > 0,
    projectRoot,
  };
}

function specialCase(name, context, imports, usedPackages) {
  if (name === "react" && context.hasTsx && context.jsx.startsWith("react-jsx")) {
    return "automatic JSX runtime in tsconfig.json";
  }
  if (name === "typescript" && (context.hasTsFiles || context.tokens.has("tsc"))) {
    return "TypeScript sources in the package";
  }
  if (name === "@types/node" && context.importedBuiltin) {
    return "Node built-in modules are imported";
  }
  if ((name === "sass" || name === "node-sass") && context.hasStylesheets) {
    return "stylesheet sources are present";
  }
  if (name === "less" && context.hasStylesheets) {
    return "stylesheet sources are present";
  }
  if (name === "husky" && context.hasHusky) {
    return "a .husky directory is present";
  }
  if (name === "postcss" && context.hasPostcssConfig) {
    return "a PostCSS config file is present";
  }
  if (name === "jsdom" && (context.tokens.has("jest") || context.tokens.has("vitest"))) {
    return "test environment for jest or vitest";
  }
  if (imports.has(name)) return `imported in ${imports.get(name)}`;
  return "";
}

export function analyzeProject(projectRoot) {
  const rootManifestPath = path.join(projectRoot, "package.json");
  if (!fs.existsSync(rootManifestPath)) {
    throw new Error(`no package.json in ${projectRoot}`);
  }
  const rootManifest = readJson(rootManifestPath);

  const workspaceGlobs = Array.isArray(rootManifest.workspaces)
    ? rootManifest.workspaces
    : rootManifest.workspaces && Array.isArray(rootManifest.workspaces.packages)
      ? rootManifest.workspaces.packages
      : [];
  const workspaceDirs = expandWorkspaces(projectRoot, workspaceGlobs);

  const targets = [{ dir: projectRoot, manifest: rootManifest }];
  for (const dir of workspaceDirs) {
    targets.push({ dir, manifest: readJson(path.join(dir, "package.json")) });
  }

  const scans = targets.map((target) => scanPackage(target.dir));

  // A dependency declared at the root and imported by any workspace counts as used.
  const importsEverywhere = new Map();
  for (const scan of scans) {
    for (const [name, file] of scan.imports) {
      if (!importsEverywhere.has(name)) importsEverywhere.set(name, file);
    }
  }

  const packages = [];
  for (let index = 0; index < targets.length; index += 1) {
    const { dir, manifest } = targets[index];
    const scan = scans[index];
    const context = collectContext(manifest, scan, projectRoot);
    const imports = index === 0 ? importsEverywhere : scan.imports;
    if (index === 0) {
      // The root manifest covers the whole tree: a tool used by any workspace
      // is a used dependency at the root too.
      context.hasTsFiles = scans.some((entry) => entry.hasTsFiles);
      context.hasTsx = scans.some((entry) => entry.hasTsx);
      context.hasStylesheets = scans.some((entry) => entry.hasStylesheets);
      context.importedBuiltin = scans.some((entry) => entry.builtinImports.size > 0);
      context.jsx = scans.map((entry) => tsconfigJsx(entry.dir)).find(Boolean) || context.jsx;
    }

    const sections = [
      { key: "dependencies", label: "dependencies", deps: manifest.dependencies || {} },
      { key: "devDependencies", label: "devDependencies", deps: manifest.devDependencies || {} },
    ];

    const used = [];
    const unused = [];
    const usedNames = new Set();

    for (const section of sections) {
      for (const name of Object.keys(section.deps)) {
        const reason = specialCase(name, context, imports, usedNames);
        let evidence = reason;
        if (!evidence) {
          for (const alias of shortNames(name)) {
            if (context.tokens.has(alias)) {
              evidence = `named in a config file or package.json field`;
              break;
            }
          }
        }
        if (!evidence) {
          const bins = binNamesOf(projectRoot, name);
          for (const bin of bins) {
            if (context.scripts.has(bin)) {
              evidence = `run by a package.json script (${bin})`;
              break;
            }
          }
        }
        if (!evidence && context.scripts.has(name)) {
          evidence = "run by a package.json script";
        }
        if (!evidence) {
          for (const alias of shortNames(name)) {
            if (context.scripts.has(alias)) {
              evidence = "run by a package.json script";
              break;
            }
          }
        }
        if (!evidence) {
          for (const alias of shortNames(name)) {
            if (context.weakTokens.has(alias)) {
              evidence = "named in an example or script file";
              break;
            }
          }
        }

        if (evidence) {
          used.push({ name, section: section.key, evidence });
          usedNames.add(name);
        } else {
          unused.push({ name, section: section.key, reason: "not imported and not named in any config or script" });
        }
      }
    }

    // @types/foo only makes sense next to foo, and foo may be listed after it.
    const stillUnused = [];
    for (const entry of unused) {
      if (entry.name.startsWith("@types/")) {
        let base = entry.name.slice("@types/".length).replace(/__/g, "/");
        if (base.includes("/") && !base.startsWith("@")) base = `@${base}`;
        if (usedNames.has(base)) {
          used.push({ name: entry.name, section: entry.section, evidence: `types for ${base}, which is used` });
          usedNames.add(entry.name);
          continue;
        }
      }
      stillUnused.push(entry);
    }
    unused.length = 0;
    unused.push(...stillUnused);

    packages.push({
      dir,
      relative: path.relative(projectRoot, dir) || ".",
      name: manifest.name || path.basename(dir),
      used,
      unused,
    });
  }

  return {
    root: projectRoot,
    packageCount: packages.length,
    packages,
  };
}

// Keep the file's own indentation (tabs or N spaces) instead of forcing 2 spaces.
function detectIndent(text) {
  const match = text.match(/^([ \t]+)"/m);
  if (!match) return 2;
  return match[1][0] === "\t" ? "\t" : match[1].length;
}

export function removeUnused(projectRoot, result) {
  const removed = [];
  for (const pkg of result.packages) {
    if (!pkg.unused.length) continue;
    const manifestPath = path.join(pkg.dir, "package.json");
    const manifest = readJson(manifestPath);
    for (const entry of pkg.unused) {
      const section = manifest[entry.section];
      if (section && Object.prototype.hasOwnProperty.call(section, entry.name)) {
        delete section[entry.name];
        removed.push({ package: pkg.relative, name: entry.name, section: entry.section });
      }
    }
    const original = fs.readFileSync(manifestPath, "utf8");
    const indent = detectIndent(original);
    const newline = original.includes("\r\n") ? "\r\n" : "\n";
    const text = JSON.stringify(manifest, null, indent).replace(/\n/g, newline);
    fs.writeFileSync(manifestPath, original.endsWith("\n") ? text + newline : text);
  }
  return removed;
}
