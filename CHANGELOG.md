# Changelog

All notable changes to **Worktree Script Runner** will be documented in this file.


## [0.3.0](https://github.com/InsHomePgup/vscode-worktree-runner/compare/v0.2.0...v0.3.0) (2026-12-05)

### Features

* add automatic .code-workspace sync and prune removed worktrees ([3bc8995](https://github.com/InsHomePgup/vscode-worktree-runner/commit/3bc8995dd499808b0449eebcdeaa232bac196982))

## [0.2.0](https://github.com/InsHomePgup/vscode-worktree-runner/compare/v0.1.2...v0.2.0) (2026-12-05)

### Features

* add empty-state diagnostics and Remote-WSL guidance ([aacf48b](https://github.com/InsHomePgup/vscode-worktree-runner/commit/aacf48b1b0df547da9c0608d927fd3376a8dd4d3))

## [0.1.2](https://github.com/InsHomePgup/vscode-worktree-runner/compare/v0.1.1...v0.1.2) (2026-12-05)

### Documentation

* specify keyboard shortcuts for Reload Window ([b87079b](https://github.com/InsHomePgup/vscode-worktree-runner/commit/b87079bbd8f3ce680ff3f95bdb98778fd3729641))

## [0.1.1](https://github.com/InsHomePgup/vscode-worktree-runner/compare/v0.1.0...v0.1.1) (2026-12-05)

### Documentation

* simplify README quick start, add Vite port example and package.json scope ([7164a2b](https://github.com/InsHomePgup/vscode-worktree-runner/commit/7164a2bfd3bdb9b3c07e33dc977e5bf8ff72cb26))
* streamline README and extract configuration reference ([5742681](https://github.com/InsHomePgup/vscode-worktree-runner/commit/5742681b43688d9e43da99439c06ef46b04038d9))

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.0] - 2026-12-04

### Added
- Automatic Git worktree discovery via `git worktree list --porcelain` with `git-common-dir` deduplication and live file watchers.
- Package manager detection supporting `pnpm`, `yarn`, `npm`, `bun`, and `deno` via configuration overrides, `package.json#packageManager`, lockfiles, and fallback defaults.
- **Worktrees & Scripts** and **Running Processes** sidebar views in the Activity Bar.
- Dedicated per-`(worktree, script)` terminal management with Run, Stop (`SIGINT`), Restart, Focus Terminal, and Stop All commands.
- Pre-run `node_modules` check with one-click **Install & Run** prompt.
- QuickPick script launcher (`worktreeRunner.runScript`), script pinning (`pinScript` / `unpinScript`), and live status bar indicator.
- Non-destructive `.code-workspace` folder synchronization preserving JSONC comments, `tasks`, `settings`, and external folders.

### Fixed
- Bundled `jsonc-parser` using ESM resolution (`mainFields: ['module', 'main']`) in esbuild to prevent missing `./impl/format` module errors at extension activation.
