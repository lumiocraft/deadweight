# deadweight

[![CI](https://github.com/lumiocraft/deadweight/actions/workflows/ci.yml/badge.svg)](https://github.com/lumiocraft/deadweight/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-2ea44f)](LICENSE) ![node](https://img.shields.io/badge/node-%3E%3D18-339933) ![dependencies](https://img.shields.io/badge/dependencies-none-brightgreen)

Find dependencies in `package.json` that nothing in your project uses.

`depcheck` is the tool everyone reaches for and it has been quiet for years. `deadweight` is a small, dependency-free replacement that understands the places a package can be used without being imported: npm scripts, eslint and prettier configs, plugin name conventions, `@types/*` pairs, the automatic JSX runtime, TypeScript, and monorepos.

![deadweight real run](docs/terminal.png)

```console
$ deadweight
deadweight 0.1.1
project  /tmp/monorepo (3 packages)

package  .
  dependencies    0 used · 0 unused
  devDependencies 1 used · 1 unused
    unused  rimraf                       not imported and not named in any config or script

package  packages/a (@monorepo/a)
  dependencies    1 used · 0 unused
  devDependencies 0 used · 0 unused

package  packages/b (@monorepo/b)
  dependencies    1 used · 1 unused
    unused  lodash                       not imported and not named in any config or script
  devDependencies 0 used · 0 unused

2 unused dependencies.
Remove them with: deadweight --fix
```

## Start here

1. Install it:

   ```sh
   npm install --global github:lumiocraft/deadweight
   ```

2. Run it in a project:

   ```sh
   deadweight
   ```

3. It lists the packages in `package.json` that nothing imports. `--check` turns that into a CI failure; [Usage](#usage) has the rest.

## Install

```console
$ npm install --global github:lumiocraft/deadweight
```

or run it without installing:

```console
$ npx github:lumiocraft/deadweight
```

Node 18 or newer. No dependencies.

## Usage

```console
deadweight [dir] [--json] [--check] [--prod] [--verbose] [--ignore <name>] [--fix]
```

| Flag | What it does |
| --- | --- |
| `--json` | Print the result as JSON, including the reason each package counts as used. |
| `--check` | Exit 1 when an unused dependency is found. Use it in CI. |
| `--prod` | Only look at `dependencies`, skip `devDependencies`. |
| `--verbose` | List used dependencies with the evidence for each one. |
| `--ignore <name>` | Never report this package. Repeatable. |
| `--fix` | Remove the unused entries from `package.json`. |

Exit codes: `0` clean, `1` unused dependencies found with `--check`, `2` no readable `package.json`.

### CI

```yaml
- name: Check for dead dependencies
  run: npx github:lumiocraft/deadweight --check
```

### Before removing anything

Run with `--verbose` first. The report tells you why every remaining package counts as used, so a surprise removal is easy to spot:

```console
$ deadweight --verbose
  devDependencies 5 used · 1 unused
    used    @types/node                  Node built-in modules are imported
    used    eslint-config-airbnb         named in a config file or package.json field
    used    prettier                     named in a config file or package.json field
    used    typescript                   TypeScript sources in the package
    unused  left-pad                     not imported and not named in any config or script
```

`--fix` rewrites `package.json` in place, keeping its own indentation (tabs or spaces) and trailing newline. Commit the change, run your tests, and remove the lockfile entries with your package manager.

## What counts as used

A dependency is used when any of these is true:

1. It is imported from a source file: `import`, `export ... from`, `require()`, dynamic `import()`, `require.resolve()`, CSS `@import`/`@use` (in .css, .scss, .sass, .less and .styl files), or `@jsxImportSource`.
2. Its name, or its conventional alias, appears in a config file or a tool field in `package.json` (`eslintConfig`, `prettier`, `babel`, `jest`, `lint-staged`, `browserslist`, and friends). `eslint-config-airbnb` matches `airbnb`, `prettier-plugin-tailwindcss` matches `tailwindcss`.
3. One of its binaries is run by an npm script, either from the installed `bin` field or from the package name.
4. It is a tool that works without being imported: `typescript` when the package has `.ts`/`.tsx` files, `@types/node` when Node built-ins are imported, `react` when `tsconfig.json` sets `jsx: react-jsx` and JSX files exist, `sass` or `less` when stylesheet sources exist, `jsdom` when jest or vitest is used.
5. Its name appears as a string in an `examples/`, `demo/`, `docs/`, `scripts/` or `benchmark/` directory. This is real evidence but weaker than an import, and the report says so.
6. It is the base package of a used `@types/*` package.
7. In a monorepo, a root dependency imported by any workspace counts as used at the root.

Workspaces are read from the `workspaces` field, including `packages/*` globs.

## Limits

- Dynamic requires whose argument is built at runtime (`require(path.join(dir, name))`) cannot be seen. If a package is loaded that way, add it with `--ignore`.
- Bundler aliases (`@/components` pointing into a dependency) are not resolved. The dependency will be reported if nothing else references it.
- Comments are ignored, but an import-looking line inside a template string or other string literal still counts as a use.
- Tools used outside npm, such as a formatter invoked by an editor plugin or a CLI run from a Dockerfile, are invisible. `--ignore` covers them.
- The report is a shortlist, not a verdict. Read it before running `--fix`.

## Tests

```console
$ npm test
```

22 tests on the Node built-in test runner, no dependencies: specifier extraction, scoped and subpath packages, config and script references, `@types` pairs, the JSX runtime, workspaces, and the CLI end to end including exit codes and `--fix`.

## License

MIT. See [LICENSE](LICENSE).

---

Made by Lumiocraft - https://github.com/lumiocraft
