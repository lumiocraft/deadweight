import path from "node:path";
import { fileURLToPath } from "node:url";

import { analyzeProject, removeUnused } from "./analyze.js";

const VERSION = "0.1.2";

const HELP = `deadweight ${VERSION}

Find dependencies in package.json that nothing in your project uses.

Usage
  deadweight [dir] [options]

Options
  --json            print the result as JSON
  --check           exit 1 when an unused dependency is found (for CI)
  --prod            only look at dependencies, skip devDependencies
  --verbose         list used dependencies with the reason they count as used
  --ignore <name>   never report this package (repeatable)
  --fix             remove unused dependencies from package.json
  --version         print the version
  --help            print this text

Exit codes
  0 clean, 1 unused dependencies found with --check, 2 could not read the project
`;

function parseArgs(argv) {
  const options = {
    dir: ".",
    json: false,
    check: false,
    prod: false,
    verbose: false,
    fix: false,
    ignore: new Set(),
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--json") options.json = true;
    else if (arg === "--check") options.check = true;
    else if (arg === "--prod") options.prod = true;
    else if (arg === "--verbose") options.verbose = true;
    else if (arg === "--fix") options.fix = true;
    else if (arg === "--ignore") {
      index += 1;
      if (!argv[index] || argv[index].startsWith("-")) throw new Error("--ignore needs a package name");
      options.ignore.add(argv[index]);
    } else if (arg === "--version") options.version = true;
    else if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg.startsWith("-")) throw new Error(`unknown option ${arg}`);
    else options.dir = arg;
  }
  return options;
}

function filterIgnored(result, ignore) {
  if (!ignore.size) return result;
  for (const pkg of result.packages) {
    pkg.unused = pkg.unused.filter((entry) => !ignore.has(entry.name));
  }
  return result;
}

function renderText(result, options) {
  const lines = [];
  lines.push(`deadweight ${VERSION}`);
  lines.push(`project  ${result.root} (${result.packageCount} package${result.packageCount === 1 ? "" : "s"})`);
  lines.push("");

  let totalUnused = 0;
  for (const pkg of result.packages) {
    const sections = options.prod ? ["dependencies"] : ["dependencies", "devDependencies"];
    const shown = pkg.unused.filter((entry) => sections.includes(entry.section));
    const usedShown = pkg.used.filter((entry) => sections.includes(entry.section));
    totalUnused += shown.length;

    lines.push(`package  ${pkg.relative}${pkg.name && pkg.relative !== "." ? ` (${pkg.name})` : ""}`);
    for (const section of sections) {
      const unusedHere = shown.filter((entry) => entry.section === section);
      const usedHere = usedShown.filter((entry) => entry.section === section);
      const label = section === "dependencies" ? "dependencies   " : "devDependencies";
      lines.push(`  ${label} ${usedHere.length} used · ${unusedHere.length} unused`);
      for (const entry of unusedHere) {
        lines.push(`    unused  ${entry.name.padEnd(28)} ${entry.reason}`);
      }
      if (options.verbose) {
        for (const entry of usedHere) {
          lines.push(`    used    ${entry.name.padEnd(28)} ${entry.evidence}`);
        }
      }
    }
    lines.push("");
  }

  if (totalUnused === 0) {
    lines.push("No unused dependencies found.");
  } else {
    lines.push(`${totalUnused} unused dependenc${totalUnused === 1 ? "y" : "ies"}.`);
    lines.push("Remove them with: deadweight --fix");
  }
  return lines.join("\n");
}

export async function main(argv) {
  let options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    return 2;
  }
  if (options.help) {
    process.stdout.write(HELP);
    return 0;
  }
  if (options.version) {
    process.stdout.write(`${VERSION}\n`);
    return 0;
  }

  const projectRoot = path.resolve(options.dir);
  let result;
  try {
    result = analyzeProject(projectRoot);
  } catch (error) {
    process.stderr.write(`deadweight: ${error.message}\n`);
    return 2;
  }
  filterIgnored(result, options.ignore);

  let removed = [];
  if (options.fix) {
    removed = removeUnused(projectRoot, result);
  }

  if (options.json) {
    process.stdout.write(`${JSON.stringify({ ...result, removed }, null, 2)}\n`);
  } else {
    process.stdout.write(`${renderText(result, options)}\n`);
    if (options.fix) {
      process.stdout.write(
        removed.length
          ? `\nRemoved ${removed.length} dependenc${removed.length === 1 ? "y" : "ies"} from package.json.\n`
          : "\nNothing to remove.\n"
      );
    }
  }

  const unusedCount = result.packages.reduce((total, pkg) => {
    const sections = options.prod ? ["dependencies"] : ["dependencies", "devDependencies"];
    return total + pkg.unused.filter((entry) => sections.includes(entry.section)).length;
  }, 0);
  if (options.check && unusedCount > 0) return 1;
  return 0;
}

const isDirectRun = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isDirectRun) {
  process.exitCode = await main(process.argv.slice(2));
}
