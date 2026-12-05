# Git Worktree Script Runner

[![VS Code Marketplace](https://img.shields.io/visual-studio-marketplace/v/inshomepgup.vscode-worktree-runner?label=VS%20Code%20Marketplace&color=007ACC)](https://marketplace.visualstudio.com/items?itemName=inshomepgup.vscode-worktree-runner)
[![Open VSX](https://img.shields.io/open-vsx/v/inshomepgup/vscode-worktree-runner?label=Open%20VSX&color=c160ef)](https://open-vsx.org/extension/inshomepgup/vscode-worktree-runner)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

English | [简体中文](./README.zh-CN.md)

A zero-config VS Code extension for running, stopping, and monitoring `package.json` scripts across all your Git worktrees from one sidebar—with automatic package manager detection and dedicated terminals.

---

## What It Does & Saves You

Whether you're reviewing PRs, isolating features, or running parallel AI coding agents across worktrees:

| Without it | With Worktree Script Runner |
| --- | --- |
| Repeatedly `cd`-ing across worktree folders to run scripts | Auto-discovers all worktrees (`git worktree list`) with 1-click Run / Stop / Restart from one sidebar or QuickPick |
| Mixing up `pnpm` / `npm` / `yarn` / `bun` / `deno` across branches | Auto-detects the right package manager per worktree |
| Losing track of which terminal runs which branch's `dev` server | Dedicated named terminals (`[branch] script`) + a **Running Processes** view with 1-click Focus, Restart, Stop, and Stop All |
| Fresh worktrees failing to start due to missing `node_modules` | Pre-run guard prompts **Install & Run** in one click (skipped for Deno) |
| Manually editing `.code-workspace` `folders` when worktrees change | 1-click non-destructive sync that preserves comments, formatting, `tasks`, and `settings` |

Zero lock-in—no symlinks, no forced folder layout; works in both single-folder and multi-root `.code-workspace` windows.

---

## Install & Quick Start

**Requirements:** VS Code `1.93+` (or Cursor / Windsurf / VSCodium / Trae / Antigravity) and `git` available in `PATH`.

### 1. Install
- **VS Code**: Install from [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=inshomepgup.vscode-worktree-runner) (search `Git Worktree Script Runner`), or run:
  ```bash
  code --install-extension inshomepgup.vscode-worktree-runner
  ```
- **Cursor / Windsurf / VSCodium / Trae / Antigravity**: Install from [Open VSX](https://open-vsx.org/extension/inshomepgup/vscode-worktree-runner) (search `Git Worktree Script Runner`).

### 2. Open your repository
Open any folder in a Git repository (main repo, any worktree, or a `.code-workspace`) containing `package.json`. All sibling worktrees appear automatically—zero configuration needed.

### 3. Run scripts
- **Sidebar**: Click the **Worktree Runner** icon in the Activity Bar → expand a worktree under **Worktrees & Scripts** → click **▶** to run (or **Install & Run** if `node_modules` is missing).
- **Monitor**: View, focus, restart, or stop all active scripts in **Running Processes**.
- **QuickPick**: Open the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) → **Worktree Runner: Run Script** (or click the status bar item) to fuzzy-search `[branch] script`.

---

## Configuration & Reference

- [Configuration, Commands & Reference](./docs/configuration.md) — all `worktreeRunner.*` settings, full command list, package manager detection order, `.code-workspace` sync, and local development.
- [Changelog](./CHANGELOG.md) · [Contributing](./CONTRIBUTING.md) · [MIT License](./LICENSE)
