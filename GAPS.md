---
title: Guardrails and gaps
description: Guardrails, gaps, and suggested improvements for this repository
ms.date: 2026-01-30
---

## Guardrails present

* Typecheck via `npm run check-types`
* Lint via `npm run lint`
* Format via `npm run format`
* Integration tests via `npm test` using `@vscode/test-electron`
* Production bundling via `npm run build`

## Gaps

### Automation gaps

* No continuous integration workflow is checked into the repo
* No repeatable packaging command that produces a VSIX artifact (for example, `vsce package`)
* Build scripts include Unix-only shell commands (`cp`, `mkdir -p`), which blocks Windows CI

### Reliability gaps for tests

* Tests depend on `jj` being available on `PATH` or configured via `JJ_PATH`
* Some tests depend on `fakeeditor` binaries, which require Zig to build
* Running a single test or filtered subset is not wired into the test harness because tests are bundled into one entry

### Developer experience gaps

* VS Code task configuration references `watch-tests`, but there is no corresponding npm script

## Suggested guardrails

### Minimum CI

Add a CI workflow that runs on pull requests:

```bash
npm ci
npm run check-types
npm run lint
npm test
```

### Packaging verification

Add a script that produces a VSIX artifact and run it in CI.

### Cross-platform builds

Replace shell utilities used by `npm run build` with a Node-based copy step so CI can run on Windows and macOS consistently.

### Test ergonomics

Add a way to run a subset of tests, such as supporting a grep pattern passed to Mocha, or splitting tests into unit tests (Node) and integration tests (extension host).
