# Git Worktree Script Runner

[![VS Code Marketplace](https://img.shields.io/visual-studio-marketplace/v/inshomepgup.vscode-worktree-runner?label=VS%20Code%20Marketplace&color=007ACC)](https://marketplace.visualstudio.com/items?itemName=inshomepgup.vscode-worktree-runner)
[![Open VSX](https://img.shields.io/open-vsx/v/inshomepgup/vscode-worktree-runner?label=Open%20VSX&color=c160ef)](https://open-vsx.org/extension/inshomepgup/vscode-worktree-runner)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

[English](./README.md) | 简体中文

在你的Git Worktree，用可视化快速运行你的每个分支的项目。

> **适用范围**：本扩展仅针对包含 `package.json` 的项目（前端 / Node.js / Bun / Deno，支持 `npm`、`pnpm`、`yarn`、`bun`、`deno`），不适用于无 `package.json` 的其他语言项目。

## 快速上手

1. **安装**：从 [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=inshomepgup.vscode-worktree-runner) 或 [Open VSX](https://open-vsx.org/extension/inshomepgup/vscode-worktree-runner)（Cursor / Windsurf / VSCodium / Trae）安装，或执行 `code --install-extension inshomepgup.vscode-worktree-runner`。
2. **Reload Window**：按 `Ctrl + Shift + P`（Windows/Linux）或 `Cmd + Shift + P`（macOS），输入并执行 `Developer: Reload Window`。
3. **运行 Workspace 里的多个项目**：打开左侧 **Worktree Runner** 侧边栏，一键运行、重启或停止各个 Worktree 下的脚本（自动识别包管理器、独立命名终端，缺 `node_modules` 时支持一键安装并启动）。

## 让 `.code-workspace` 与 Git Worktree 保持一致

如果你使用 `.code-workspace` 多目录工作区同时打开多个 worktree，可以让 `folders` 列表始终与 `git worktree list` 保持一致：

- **一键手动同步**：点击 **Worktrees & Scripts** 面板顶部的 **Sync .code-workspace** 按钮（或视图标题栏图标），或在命令面板执行 **`Worktree Runner: Sync .code-workspace Folders`**。
- **自动同步（可选）**：开启 `"worktreeRunner.autoSyncCodeWorkspace": true`（默认 `false`）后，增删 worktree 或切换分支时会自动更新当前 `.code-workspace`，新增目录自动加入、已删除的 worktree 自动清理。
- **无损编辑**：基于 JSONC AST 更新，完整保留原有注释、`tasks`、`settings` 以及磁盘上仍存在的其他外部项目目录；可通过 `worktreeRunner.workspaceSyncIncludeMain`（默认 `true`）控制是否包含主仓库，通过 `worktreeRunner.workspaceSyncPruneMissingFolders`（默认 `true`）自动清理已从磁盘删除的失效目录。

```json
{
  "worktreeRunner.autoSyncCodeWorkspace": true,
  "worktreeRunner.workspaceSyncIncludeMain": true,
  "worktreeRunner.workspaceSyncPruneMissingFolders": true
}
```

## Vite 多 Worktree 端口配置示例

例如主仓库是5173这个port，其他worktree可以用以下配置自动分配。

主仓库固定 `5173`，其余 worktree 自动分配稳定端口且不冲突（`vite.config.ts`）：

```ts
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';

function getWorktreePort(basePort = 5173, range = 500): number {
  if (process.env.PORT) return Number(process.env.PORT);

  // 主仓库的 .git 是目录，固定用 5173；linked worktree 的 .git 是文件
  try {
    if (fs.statSync(path.join(process.cwd(), '.git')).isDirectory()) {
      return basePort;
    }
  } catch {
    // monorepo 子目录等场景继续按完整路径计算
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

[配置与完整参考](./docs/configuration.zh-CN.md) · [更新日志](./CHANGELOG.md) · [贡献指南](./CONTRIBUTING.md) · [MIT License](./LICENSE)
