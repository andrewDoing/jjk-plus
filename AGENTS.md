# Prerequisites

* Node.js and npm
* Jujutsu (`jj`) installed and runnable
  * Tests call `jj` directly unless `JJ_PATH` is set
* Zig (only required if you build or test `fakeeditor`)
* VS Code compatible with `engines.vscode` in [package.json](package.json)

## Version Control

This repository uses **Jujutsu (JJ)** for version control. JJ is a modern VCS that works on top of Git, providing a more intuitive workflow with features like automatic rebasing, change IDs, and operation undo.

For JJ command reference and best practices, see the skill at [.github/skills/jj-vcs/SKILL.md](.github/skills/jj-vcs/SKILL.md).

> [!IMPORTANT]
> Tests create a temporary repository by running `jj init --git`. If `jj` is not available, `npm test` will fail.

### Shared JJ Config

Copy the shared config to enable pre-push hooks that run checks before pushing:

```bash
cp .jj-config.toml .jj/repo/config.toml
```

This provides:

| Command | Behavior |
|---------|----------|
| `jj push` | Runs `check-types`, `lint`, and `test` before pushing |
| `jj unsafe-push` | Direct push without checks |

## Install dependencies

```bash
npm install
```

## Build and watch

```bash
npm run compile
```

```bash
npm run watch
```

> [!NOTE]
> `npm run build` runs a production bundle and also builds the bundled `fakeeditor`, which requires Zig.

## Run the extension

1. Open this repo in VS Code
2. Press `F5` to launch an Extension Development Host

If you are iterating on code, run `npm run watch` in a terminal first so the extension bundle stays up to date.

## Run tests

```bash
npm test
```

## Test configuration

### Override the `jj` binary

```bash
export JJ_PATH=/absolute/path/to/jj
npm test
```

### Add new tests

Tests are bundled into a single file and loaded by the extension host.

* Add a new `*.test.ts` file under `src/test/`
* Ensure it is imported from `src/test/all-tests.ts` so it is included in the bundle

## What to run before finishing a change

```bash
npm run check-types
npm run lint
npm test
```

If you changed packaging, webview assets, config defaults, or `fakeeditor`, also run:

```bash
npm run build
```
