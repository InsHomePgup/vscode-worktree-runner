# Git Worktree Script Runner

[![VS Code Marketplace](https://img.shields.io/visual-studio-marketplace/v/inshomepgup.vscode-worktree-runner?label=VS%20Code%20Marketplace&color=007ACC)](https://marketplace.visualstudio.com/items?itemName=inshomepgup.vscode-worktree-runner)
[![Open VSX](https://img.shields.io/open-vsx/v/inshomepgup/vscode-worktree-runner?label=Open%20VSX&color=c160ef)](https://open-vsx.org/extension/inshomepgup/vscode-worktree-runner)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

[English](./README.md) | 简体中文

一个零配置的 VS Code 扩展，让你在一个侧边栏里统一运行、停止和监控所有 Git Worktree 下的 `package.json` 脚本——自动识别包管理器，并自动管理独立命名终端。

---

## 能做什么，能省下什么

无论是并行开发特性分支、评审 PR，还是同时跑多个 AI 编程 Agent，都能帮你省掉大量重复切换工作：

| 以前 | 用了 Worktree Script Runner 之后 |
| --- | --- |
| 切目录就要重新找路径 `cd`、记哪个终端对应哪个分支 | 自动发现仓库下所有 Worktree（`git worktree list`），在一个侧边栏或 QuickPick 里直接启停 |
| 容易混淆 `pnpm` / `npm` / `yarn` / `bun` / `deno` | 按 Worktree 自动探测并匹配正确的包管理器 |
| 一堆终端标签混在一起，分不清哪个 `dev` 在跑或已退出 | 每个 `(worktree, script)` 分配专属终端（如 `[feat/auth] dev`），并在 **Running Processes** 一键聚焦、重启、停止或全部停止 |
| 新建 Worktree 忘了装依赖，直接启动就报错 | 启动前自动检查 `node_modules`，缺失时弹窗支持一键 **Install & Run**（Deno 自动跳过） |
| 增删 Worktree 后还得手动改 `.code-workspace` 的 `folders` | 一键无损同步 `folders`，完整保留原有注释、格式、`tasks` 与 `settings` |

零侵入、无目录绑定——不建软链、不改 Git 工作流，单文件夹窗口与多根 `.code-workspace` 窗口开箱即用。

---

## 安装与上手

**环境要求：** VS Code `1.93+`（或 Cursor / Windsurf / VSCodium / Trae / Antigravity）以及系统 `PATH` 中可用的 `git`。

### 1. 安装
- **VS Code**：在 [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=inshomepgup.vscode-worktree-runner) 安装（插件商店搜索 `Git Worktree Script Runner`），或执行：
  ```bash
  code --install-extension inshomepgup.vscode-worktree-runner
  ```
- **Cursor / Windsurf / VSCodium / Trae / Antigravity**：在 [Open VSX](https://open-vsx.org/extension/inshomepgup/vscode-worktree-runner) 安装（扩展面板搜索 `Git Worktree Script Runner`）。

### 2. 打开仓库即自动识别
用编辑器打开任意包含 `package.json` 的 Git 仓库目录（主仓库、任意 worktree 或 `.code-workspace` 均可）。同仓库下的所有 worktree 会自动出现在侧边栏，无需任何配置。

### 3. 启动与管理脚本
- **侧边栏操作**：点击左侧活动栏 **Worktree Runner** 图标 → 在 **Worktrees & Scripts** 下展开对应 worktree → 点击 **▶** 直接运行（缺少 `node_modules` 时点击 **Install & Run** 自动安装并启动）。
- **集中监控**：在 **Running Processes** 视图一键完成聚焦终端、重启、停止或停止全部。
- **快捷键搜索**：打开命令面板（`Ctrl+Shift+P` / `Cmd+Shift+P`）运行 **Worktree Runner: Run Script**（或点击底部状态栏入口），模糊搜索 `[分支名] 脚本名` 一键启动或跳转终端。

---

## 更多配置与文档

- [配置项、命令列表与完整参考](./docs/configuration.zh-CN.md) — 包含全部 `worktreeRunner.*` 配置、13 个内置命令、包管理器识别优先级、`.code-workspace` 同步机制及本地开发说明。
- [更新日志（Changelog）](./CHANGELOG.md) · [贡献指南（Contributing）](./CONTRIBUTING.md) · [开源协议（MIT）](./LICENSE)
