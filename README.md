# Worktree Script Runner

[![CI](https://github.com/InsHomePgup/vscode-worktree-runner/actions/workflows/ci.yml/badge.svg)](https://github.com/InsHomePgup/vscode-worktree-runner/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![VS Code](https://img.shields.io/badge/VS%20Code-%5E1.93.0-007ACC.svg)](https://code.visualstudio.com/)

English | [简体中文](./README.zh-CN.md)

**Worktree Script Runner** is a lightweight, zero-config VS Code extension for multi-worktree development. It automatically discovers all Git worktrees of your repository, detects each worktree's package manager (`pnpm`, `npm`, `yarn`, `bun`, or `deno`), and lets you run, stop, restart, and monitor `package.json` scripts in dedicated terminals from a unified sidebar.

---

## Why Worktree Script Runner?

When working across multiple Git worktrees in parallel—whether reviewing PRs, isolating features, or running parallel AI coding agents—routine script management gets repetitive fast:

- Remembering which directory belongs to which branch and `cd`-ing between them
- Mixing up package managers (`pnpm` vs. `npm` vs. `yarn` vs. `bun`) across projects or branches
- Losing track of which terminal tab is running `dev` for which worktree
- Hitting missing `node_modules` errors in newly created worktrees
- Manually updating `.code-workspace` `folders` whenever worktrees are added or removed

**Worktree Script Runner** stays completely out of your Git workflow—no symlinks, no forced folder layouts, no hardcoded paths. It reads live `git worktree list` output and adapts as your worktrees change.

---

## Features

### 1. Automatic Git Worktree Discovery
- Runs `git worktree list --porcelain` on open workspace folders and groups worktrees by repository (`git rev-parse --git-common-dir`), deduplicating overlapping workspace folders.
- Works seamlessly in single-folder windows and multi-root `.code-workspace` setups.
- Watches `.git/worktrees`, `HEAD`, and `**/package.json` so the sidebar updates automatically when worktrees are created, removed, or switched.

### 2. Smart Package Manager Detection
Supports **`pnpm`**, **`yarn`**, **`npm`**, **`bun`**, and **`deno`**, resolved per worktree in priority order:

| Priority | Source | Details |
| --- | --- | --- |
| 1 | `worktreeRunner.packageManagerOverride` | Explicit extension setting override (supports workspace overrides) |
| 2 | `package.json` `"packageManager"` field | Parses Corepack strings such as `pnpm@12.15.0+sha512...` or `yarn@4.x` |
| 3 | Lockfile detection | Checks `pnpm-lock.yaml` → `bun.lock` / `bun.lockb` → `yarn.lock` → `package-lock.json` / `npm-shrinkwrap.json` → `deno.lock` |
| 4 | `worktreeRunner.defaultPackageManager` | Configurable fallback when no field or lockfile is found (default: `npm`) |

### 3. Sidebar Views & Dedicated Terminals
- **Worktrees & Scripts**: Groups scripts under each worktree (showing branch/detached label, detected package manager, folder name, running count, and missing `node_modules` hints). Pin favorite scripts or rely on `preferredScripts` sorting.
- **Running Processes**: Displays every active `(worktree, script)` process in one place with one-click **Focus Terminal**, **Restart**, **Stop**, and **Stop All**.
- **Dedicated Terminal Reuse**: Each `(worktree, script)` pair gets a named terminal (e.g., `[feat/auth] dev`), reused across restarts and automatically tracked via VS Code terminal shell integration & close events.

### 4. Pre-Run `node_modules` Guard
- Checks whether `node_modules` exists before running a script (skipped for `deno`).
- If missing, prompts with **Install & Run** (e.g., `pnpm install && pnpm run dev`), **Run Anyway**, or **Cancel**.

### 5. QuickPick & Status Bar Control
- Trigger **Worktree Runner: Run Script** from the Command Palette or status bar to fuzzy-search `[branch] script` across all worktrees and run or focus in one keystroke.
- The status bar displays either the discovered worktree count or a live spinning count of running scripts.

### 6. Non-Destructive `.code-workspace` Sync
- Run **Worktree Runner: Sync .code-workspace Folders** to update `folders` in your `.code-workspace` file from `git worktree list`.
- Uses JSONC AST edits (`jsonc-parser`) so comments, formatting, `tasks`, `settings`, and unrelated external folders stay untouched.

---

## Commands

| Command ID | Title | Description |
| --- | --- | --- |
| `worktreeRunner.refresh` | Refresh Worktrees | Re-scan Git worktrees and `package.json` files |
| `worktreeRunner.runScript` | Run Script | Run a script from the tree or via QuickPick (or focus if running) |
| `worktreeRunner.stopScript` | Stop Script | Send `SIGINT` to a running script terminal |
| `worktreeRunner.restartScript` | Restart Script | Stop and re-run a script in its dedicated terminal |
| `worktreeRunner.focusTerminal` | Focus Script Terminal | Reveal and focus the terminal for a script |
| `worktreeRunner.stopAll` | Stop All Running Scripts | Stop all currently running worktree scripts |
| `worktreeRunner.installDependencies` | Install Dependencies | Run `<pm> install` in the selected worktree |
| `worktreeRunner.openTerminal` | Open in Integrated Terminal | Open a general shell terminal in the worktree directory |
| `worktreeRunner.openInNewWindow` | Open Worktree in New Window | Open the selected worktree in a new VS Code window |
| `worktreeRunner.copyPath` | Copy Worktree Path | Copy the worktree's filesystem path to the clipboard |
| `worktreeRunner.pinScript` | Pin Script | Pin a script to the top of its worktree script list |
| `worktreeRunner.unpinScript` | Unpin Script | Unpin a previously pinned script |
| `worktreeRunner.syncCodeWorkspace` | Sync .code-workspace Folders | Sync Git worktree folders into a `.code-workspace` file |

---

## Configuration

| Setting | Type | Default | Description |
| --- | --- | --- | --- |
| `worktreeRunner.defaultPackageManager` | `'npm' \| 'pnpm' \| 'yarn' \| 'bun' \| 'deno'` | `'npm'` | Fallback package manager when no `packageManager` field or lockfile is detected |
| `worktreeRunner.packageManagerOverride` | `'auto' \| 'npm' \| 'pnpm' \| 'yarn' \| 'bun' \| 'deno'` | `'auto'` | Force a specific package manager instead of auto-detecting |
| `worktreeRunner.preferredScripts` | `string[]` | `["dev", "serve", "start", "preview", "build", "test"]` | Scripts sorted near the top of each worktree's script list |
| `worktreeRunner.pinnedScripts` | `Record<string, string[]>` | `{}` | Pinned scripts keyed by worktree path, branch label, or `'*'` for all worktrees |
| `worktreeRunner.checkNodeModulesBeforeRun` | `boolean` | `true` | Check if `node_modules` exists before running scripts (excluding Deno) and offer to install |
| `worktreeRunner.revealTerminalOnRun` | `boolean` | `true` | Automatically focus the script's terminal when starting or restarting |
| `worktreeRunner.workspaceSyncIncludeMain` | `boolean` | `true` | Include the main worktree folder when syncing `.code-workspace` folders |

---

## Requirements

- VS Code **1.93.0** or newer
- `git` CLI available in `PATH`

---

## Development

```bash
# Install dependencies
pnpm install

# Build / watch bundle
pnpm build
pnpm watch

# Typecheck, lint, and run unit tests
pnpm check

# Build production VSIX package
pnpm package
```

Press `F5` in VS Code to launch an Extension Development Host for interactive debugging.

---

## Links & Contributing

- [Changelog](./CHANGELOG.md)
- [Contributing Guide](./CONTRIBUTING.md)
- [License (MIT)](./LICENSE)
