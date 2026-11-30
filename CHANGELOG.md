# Changelog

## 0.1.0 - 2026-11-30

First release.

- Report dependencies and devDependencies that no source file imports and no config or script names.
- Recognise imports, `require`, dynamic `import()`, `export ... from`, `require.resolve`, CSS imports and `@jsxImportSource`.
- Recognise tools named in eslint, prettier, babel, jest, lint-staged and similar config, including the usual plugin name conventions.
- Recognise binaries run by npm scripts.
- Handle `@types/*` pairs, the automatic JSX runtime, TypeScript and stylesheet sources.
- Read npm and Yarn workspaces, and treat root dependencies used by any workspace as used.
- `--json`, `--check`, `--prod`, `--verbose`, `--ignore` and `--fix`.
