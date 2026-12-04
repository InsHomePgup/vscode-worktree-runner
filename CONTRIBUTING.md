# Contributing to Worktree Script Runner

Thank you for your interest in contributing to **Worktree Script Runner**!

## Prerequisites

- **Node.js** 20+
- **pnpm** 9+
- **Git** CLI available on `PATH`
- **VS Code** 1.93.0+ (for interactive Extension Development Host debugging)

## Getting Started

```bash
git clone https://github.com/InsHomePgup/vscode-worktree-runner.git
cd vscode-worktree-runner
pnpm install
```

### Common Scripts

| Script | Description |
| --- | --- |
| `pnpm build` | Build `dist/extension.js` with source maps |
| `pnpm watch` | Rebuild automatically on source changes |
| `pnpm typecheck` | Run TypeScript type checking (`tsc --noEmit`) |
| `pnpm lint` | Run ESLint across `src` and `tests` |
| `pnpm test` | Run Vitest unit and bundle tests |
| `pnpm check` | Run `typecheck`, `lint`, and `test` together |
| `pnpm package` | Build production bundle and package `.vsix` |

### Debugging in VS Code

Open the repository in VS Code and press `F5` (or choose **Run Extension (Current Workspace)** / **Run Extension (Empty Window)** from the Run & Debug panel). This runs the `build` task and opens an Extension Development Host window.

## Project Structure

```text
src/
  commands/     # Command Palette & tree context menu command handlers
  git/          # Git worktree discovery & porcelain parsing
  pm/           # Package manager & lockfile detection
  runner/       # Dedicated terminal & process lifecycle management
  scripts/      # package.json parsing and script sorting
  state/        # WorktreeStateStore and file watchers
  views/        # TreeDataProviders for sidebar views
  workspace/    # Non-destructive .code-workspace JSONC sync
  config.ts     # VS Code configuration helpers
  extension.ts  # Activation entry point & status bar wiring
  types.ts      # Shared TypeScript interfaces
tests/          # Vitest unit & bundle smoke tests
```

## Pull Request Guidelines

1. Open an issue first for major features or architectural changes so we can align on design.
2. Keep changes focused and add/update Vitest tests for new behavior or bug fixes.
3. Run `pnpm check` and `pnpm package` locally before opening a PR.
4. Use clear, concise commit messages (Conventional Commits such as `feat:`, `fix:`, `docs:`, `chore:` are encouraged).
5. Update `CHANGELOG.md` under `[Unreleased]` for user-facing changes.

## Releasing

This project uses `release-it` with `@release-it/conventional-changelog` for local versioning, `.vsix` packaging, and changelog generation:

1. Preview the next version bump and `CHANGELOG.md` diff:
   ```bash
   pnpm release:dry
   ```
2. Cut a release from a clean `main` branch:
   ```bash
   pnpm release
   ```
   This runs `pnpm check`, bumps `package.json`, builds `vscode-worktree-runner-X.Y.Z.vsix` via `pnpm package`, updates `CHANGELOG.md`, commits `chore(release): vX.Y.Z`, creates tag `vX.Y.Z`, and pushes `main` and the tag.
3. Publish the packaged `.vsix` to extension marketplaces and GitHub Releases as needed:
   ```bash
   pnpm publish:vscode
   pnpm publish:ovsx vscode-worktree-runner-X.Y.Z.vsix
   gh release create vX.Y.Z vscode-worktree-runner-X.Y.Z.vsix --title vX.Y.Z --notes-file <(git show vX.Y.Z:CHANGELOG.md)
   ```

## Code of Conduct

Please read and follow our [Code of Conduct](./CODE_OF_CONDUCT.md) in all interactions.
