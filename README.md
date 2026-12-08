# Git Worktree Script Runner

[![VS Code Marketplace](https://img.shields.io/visual-studio-marketplace/v/inshomepgup.vscode-worktree-runner?label=VS%20Code%20Marketplace&color=007ACC)](https://marketplace.visualstudio.com/items?itemName=inshomepgup.vscode-worktree-runner)
[![Open VSX](https://img.shields.io/open-vsx/v/inshomepgup/vscode-worktree-runner?label=Open%20VSX&color=c160ef)](https://open-vsx.org/extension/inshomepgup/vscode-worktree-runner)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

English | [简体中文](./README.zh-CN.md)

Visually and quickly run each branch's project across your Git worktrees.

> **Scope**: Specifically for projects with a `package.json` (JavaScript / TypeScript / Node.js / Bun / Deno — supporting `npm`, `pnpm`, `yarn`, `bun`, and `deno`). Projects in other languages without `package.json` are not supported.

## Quick Start

1. **Install** from [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=inshomepgup.vscode-worktree-runner), [Open VSX](https://open-vsx.org/extension/inshomepgup/vscode-worktree-runner) (Cursor / Windsurf / VSCodium / Trae), or `code --install-extension inshomepgup.vscode-worktree-runner`.
2. **Reload Window** — press `Ctrl + Shift + P` (Windows/Linux) or `Cmd + Shift + P` (macOS), then run `Developer: Reload Window`.
3. **Run multiple projects in your workspace** — open the **Worktree Runner** sidebar and click **▶** to run, restart, or stop scripts across every worktree (dedicated named terminals, auto package manager detection, and 1-click install if `node_modules` is missing).

## Keep `.code-workspace` in Sync with Worktrees

If you open multiple worktrees in a `.code-workspace` file, you can keep its `folders` list aligned with `git worktree list`:

- **One-click manual sync**: click **Sync .code-workspace** at the top of the **Worktrees & Scripts** view (or the sync icon in the view title bar) or run **`Worktree Runner: Sync .code-workspace Folders`** from the Command Palette.
- **Automatic sync (optional)**: enable `"worktreeRunner.autoSyncCodeWorkspace": true` (default `false`) to automatically add new worktrees, update branch names, and remove deleted managed worktrees from the active `.code-workspace` whenever your worktrees change.
- **Non-destructive JSONC edits**: comments, formatting, `tasks`, `settings`, and existing unrelated external folders are always preserved. Control whether the main repo folder is included via `worktreeRunner.workspaceSyncIncludeMain` (default `true`), and whether non-existent folders are pruned via `worktreeRunner.workspaceSyncPruneMissingFolders` (default `true`).

```json
{
  "worktreeRunner.autoSyncCodeWorkspace": true,
  "worktreeRunner.workspaceSyncIncludeMain": true,
  "worktreeRunner.workspaceSyncPruneMissingFolders": true
}
```

## Vite Multi-Worktree Port Example

For example, if your main repo uses port `5173`, other worktrees can auto-assign ports with the following config.

Keep the main repo on `5173` and give each linked worktree a stable, conflict-free port (`vite.config.ts`):

```ts
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';

function getWorktreePort(basePort = 5173, range = 500): number {
  if (process.env.PORT) return Number(process.env.PORT);

  // Main repo has a `.git` directory (fixed 5173); linked worktrees have a `.git` file
  try {
    if (fs.statSync(path.join(process.cwd(), '.git')).isDirectory()) {
      return basePort;
    }
  } catch {
    // Fall back to path hashing (e.g. monorepo subdirectories)
  }

  let hash = 0;
  for (const ch of process.cwd()) {
    hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  }
  return basePort + 1 + (hash % range);
}

export default defineConfig({
  server: {
    port: getWorktreePort(),
    strictPort: false,
  },
});
```

---

[Configuration & Reference](./docs/configuration.md) · [Changelog](./CHANGELOG.md) · [Contributing](./CONTRIBUTING.md) · [MIT License](./LICENSE)
