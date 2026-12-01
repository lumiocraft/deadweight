# Changelog
## 0.1.1

- Re-captured docs/terminal.png: same real run over the bundled monorepo fixture. The output text is the real captured run, verbatim; the window frame around it (title bar, dots, colors) is a rendered terminal frame in the warm Lumio palette, not a photo of a screen.


## 0.1.0 - 2026-11-30

First release.

- Report dependencies and devDependencies that no source file imports and no config or script names.
- Recognise imports, `require`, dynamic `import()`, `export ... from`, `require.resolve`, CSS imports and `@jsxImportSource`.
- Recognise tools named in eslint, prettier, babel, jest, lint-staged and similar config, including the usual plugin name conventions.
- Recognise binaries run by npm scripts.
- Handle `@types/*` pairs, the automatic JSX runtime, TypeScript and stylesheet sources.
- Read npm and Yarn workspaces, and treat root dependencies used by any workspace as used.
- `--json`, `--check`, `--prod`, `--verbose`, `--ignore` and `--fix`.
