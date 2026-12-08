# Configuration & Reference

[← Back to README](../README.md)

English | [简体中文](./configuration.zh-CN.md)

---

## Settings (`worktreeRunner.*`)

| Setting | Type | Default | Description |
| --- | --- | --- | --- |
| `worktreeRunner.defaultPackageManager` | `'npm' \| 'pnpm' \| 'yarn' \| 'bun' \| 'deno'` | `'npm'` | Fallback package manager when neither `packageManager` field nor lockfiles are detected |
| `worktreeRunner.packageManagerOverride` | `'auto' \| 'npm' \| 'pnpm' \| 'yarn' \| 'bun' \| 'deno'` | `'auto'` | Force a specific package manager instead of auto-detecting |
| `worktreeRunner.preferredScripts` | `string[]` | `["dev", "serve", "start", "preview", "build", "test"]` | Scripts sorted near the top of each worktree's script list |
| `worktreeRunner.pinnedScripts` | `Record<string, string[]>` | `{}` | Pinned scripts keyed by worktree path, branch label, or `'*'` for all worktrees |
| `worktreeRunner.checkNodeModulesBeforeRun` | `boolean` | `true` | Check if `node_modules` exists before running scripts (excluding Deno) and offer to install dependencies |
| `worktreeRunner.revealTerminalOnRun` | `boolean` | `true` | Automatically focus the script's terminal when starting or restarting |
| `worktreeRunner.workspaceSyncIncludeMain` | `boolean` | `true` | Include the main worktree folder when syncing `.code-workspace` folders |
| `worktreeRunner.workspaceSyncPruneMissingFolders` | `boolean` | `true` | Remove `.code-workspace` folder entries whose directories no longer exist on disk during sync |
| `worktreeRunner.autoSyncCodeWorkspace` | `boolean` | `false` | Automatically sync Git worktrees into the active `.code-workspace` file when worktrees are added, removed, or change branches |

### Example `settings.json`

```json
{
  "worktreeRunner.packageManagerOverride": "auto",
  "worktreeRunner.preferredScripts": ["dev", "test", "build", "lint"],
  "worktreeRunner.pinnedScripts": {
    "*": ["dev", "test"],
    "feat/auth": ["storybook"]
  }
}
```

---

## Commands

| Command ID | Title | Description |
| --- | --- | --- |
| `worktreeRunner.refresh` | Refresh Worktrees | Re-scan Git worktrees and `package.json` files |
| `worktreeRunner.runScript` | Run Script | Run a script from the tree or via QuickPick (or focus if already running) |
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

## Package Manager Detection Priority

Supported package managers: **`pnpm`**, **`yarn`**, **`npm`**, **`bun`**, and **`deno`**. Resolved per worktree in priority order:

| Priority | Source | Details |
| --- | --- | --- |
| 1 | `worktreeRunner.packageManagerOverride` | Explicit extension setting override (supports workspace overrides) |
| 2 | `package.json` `"packageManager"` field | Parses Corepack strings such as `pnpm@12.15.0+sha512...` or `yarn@4.x` |
| 3 | Lockfile detection | Checks `pnpm-lock.yaml` → `bun.lock` / `bun.lockb` → `yarn.lock` → `package-lock.json` / `npm-shrinkwrap.json` → `deno.lock` |
| 4 | `worktreeRunner.defaultPackageManager` | Configurable fallback when no field or lockfile is found (default: `npm`) |

---

## Non-Destructive `.code-workspace` Sync

Running **Worktree Runner: Sync .code-workspace Folders** updates the `folders` array in your `.code-workspace` file directly from `git worktree list`:

- Uses JSONC AST edits (`jsonc-parser`), so comments, formatting, `tasks`, `settings`, and existing unrelated external folders stay untouched.
- Controlled by `worktreeRunner.workspaceSyncIncludeMain` (default `true`) to decide whether the main worktree folder is included.
- Controlled by `worktreeRunner.workspaceSyncPruneMissingFolders` (default `true`) to remove `.code-workspace` entries whose directories no longer exist on disk (including legacy deleted worktrees not tracked by the extension), while preserving existing external folders.
- Set `worktreeRunner.autoSyncCodeWorkspace` to `true` (default `false`) to keep the active `.code-workspace` file synchronized automatically whenever worktrees are added, removed, or change branches.
- Prunable/bare entries are skipped and previously synced worktree folders that were removed are cleaned up automatically without touching existing external folders.

---

## Local Development & Packaging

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
