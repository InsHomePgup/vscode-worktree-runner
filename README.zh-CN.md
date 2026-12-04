# Worktree Script Runner (`vscode-worktree-runner`)

[![CI](https://github.com/InsHomePgup/vscode-worktree-runner/actions/workflows/ci.yml/badge.svg)](https://github.com/InsHomePgup/vscode-worktree-runner/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![VS Code](https://img.shields.io/badge/VS%20Code-%5E1.93.0-007ACC.svg)](https://code.visualstudio.com/)

[English](./README.md) | 简体中文

**Worktree Script Runner** 是一个面向多 Git Worktree 开发场景的轻量级、零侵入 VS Code 扩展：自动发现当前仓库的所有 Git Worktree、读取各目录下的 `package.json` 脚本、自动识别包管理器，并在侧边栏提供可视化的 **一键启动 / 停止 / 重启 / 终端聚焦** 体验。

---

## 为什么做这个扩展？

在使用多个 Git Worktree 并行开发不同分支（例如评审 PR、特性隔离或配合多个 AI 编程 Agent 并行开发）时，常见痛点包括：

- 每次都要手动 `cd` 到不同 worktree 目录，再记清楚各自用 `pnpm` / `yarn` / `npm` / `bun` / `deno` 启动
- 多个终端标签页混在一起，很难一眼分辨哪个分支的 `dev` 正在跑、哪个已经退出
- 新建或删除 worktree 后，VS Code Multi-root `.code-workspace` 的 `folders` 还要手动维护
- 新建 worktree 忘记先装依赖（缺少 `node_modules`），直接启动就报错

**Worktree Script Runner** 不强加任何目录约定、不创建额外软链、也不硬编码任何路径，始终直接读取 `git worktree list` 的实时状态，开箱即用。

---

## 核心特性

### 1. 自动发现 Git Worktree（零硬编码）
- 自动执行 `git worktree list --porcelain`，识别当前工作区所属仓库的全部 worktree（含主仓、分支 worktree、detached HEAD 等）
- 支持单文件夹打开、Multi-root `.code-workspace` 打开，自动按 `git rev-parse --git-common-dir` 对同一仓库去重
- 监听 `.git/worktrees`、`HEAD` 与 `**/package.json` 变化，新增、删除或切换分支时自动刷新侧边栏

### 2. 智能识别包管理器
支持自动识别 **`pnpm`**、**`yarn`**、**`npm`**、**`bun`**、**`deno`**，按以下优先级确定执行命令：

| 优先级 | 依据 | 说明 |
| --- | --- | --- |
| 1 | 扩展配置覆盖 (`worktreeRunner.packageManagerOverride`) | 强制指定使用某个包管理器（支持按工作区覆盖） |
| 2 | `package.json` 的 `packageManager` 字段 | 解析 Corepack 标准格式，例如 `pnpm@12.15.0+sha512...`、`yarn@4.x` |
| 3 | Lockfile 探测 | 按 `pnpm-lock.yaml` → `bun.lock` / `bun.lockb` → `yarn.lock` → `package-lock.json` / `npm-shrinkwrap.json` → `deno.lock` 顺序查找 |
| 4 | 回退默认值 (`worktreeRunner.defaultPackageManager`) | 未匹配到任何标记时默认使用 `npm` |

### 3. 可视化侧边栏（Activity Bar）与独立终端
- **Worktrees & Scripts**：按 worktree 分组展示分支名、目录、识别到的包管理器、缺失 `node_modules` 提示，以及 `package.json` 中的 `scripts`（支持置顶脚本与常用脚本优先排序）
- **Running Processes**：集中查看当前所有正在运行的 worktree 脚本，支持一键 **Focus Terminal**、**Restart**、**Stop** 与 **Stop All**
- 每个 `(worktree, script)` 对应独立命名终端（如 `[feat/circle-api-sync] dev`），重启时复用终端并通过终端退出/Shell 集成事件自动同步运行状态

### 4. `node_modules` 启动前检查
- 启动脚本前自动检查目标 worktree 是否存在 `node_modules`（`deno` 除外）
- 若缺失，弹窗提示并支持使用识别到的包管理器 **一键安装依赖并继续启动**（如 `pnpm install && pnpm run dev`）

### 5. QuickPick 与状态栏控制
- 通过命令面板或底部状态栏一键呼出 QuickPick，模糊搜索 `[分支名] 脚本名` 快速启动或切换到已运行终端
- 底部状态栏实时显示已发现的 worktree 数量或正在运行的脚本数量

### 6. 无损同步 `.code-workspace`
- 提供 `Sync .code-workspace Folders` 命令，将 `git worktree list` 的结果同步写入 `.code-workspace` 的 `folders`
- 基于 JSONC AST 编辑（`jsonc-parser`），**完整保留原有的注释、格式化、自定义 `tasks`、`settings` 及其他非同源外部文件夹**

---

## 命令列表（Commands）

| 命令 ID | 标题 | 说明 |
| --- | --- | --- |
| `worktreeRunner.refresh` | Refresh Worktrees | 重新扫描 Git worktree 与 `package.json` |
| `worktreeRunner.runScript` | Run Script | 运行指定或通过 QuickPick 选择的脚本（若运行中则聚焦） |
| `worktreeRunner.stopScript` | Stop Script | 向运行中的脚本终端发送 `SIGINT` 停止进程 |
| `worktreeRunner.restartScript` | Restart Script | 在专用终端中重启指定脚本 |
| `worktreeRunner.focusTerminal` | Focus Script Terminal | 聚焦到对应脚本的终端面板 |
| `worktreeRunner.stopAll` | Stop All Running Scripts | 停止当前所有运行中的脚本 |
| `worktreeRunner.installDependencies` | Install Dependencies | 使用识别到的包管理器在目标 worktree 安装依赖 |
| `worktreeRunner.openTerminal` | Open in Integrated Terminal | 在目标 worktree 目录打开集成终端 |
| `worktreeRunner.openInNewWindow` | Open Worktree in New Window | 在新 VS Code 窗口打开指定 worktree |
| `worktreeRunner.copyPath` | Copy Worktree Path | 复制 worktree 路径到剪贴板 |
| `worktreeRunner.pinScript` | Pin Script | 将脚本置顶到该 worktree 脚本列表顶部 |
| `worktreeRunner.unpinScript` | Unpin Script | 取消脚本置顶 |
| `worktreeRunner.syncCodeWorkspace` | Sync .code-workspace Folders | 将 `git worktree list` 同步到 `.code-workspace` |

---

## 配置项（`worktreeRunner.*`）

| 配置项 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `worktreeRunner.defaultPackageManager` | `'npm' \| 'pnpm' \| 'yarn' \| 'bun' \| 'deno'` | `'npm'` | 无法通过字段或 lockfile 识别时的回退包管理器 |
| `worktreeRunner.packageManagerOverride` | `'auto' \| 'npm' \| 'pnpm' \| 'yarn' \| 'bun' \| 'deno'` | `'auto'` | 强制覆盖自动检测结果 |
| `worktreeRunner.preferredScripts` | `string[]` | `["dev", "serve", "start", "preview", "build", "test"]` | 在列表顶部优先排序的脚本名 |
| `worktreeRunner.pinnedScripts` | `Record<string, string[]>` | `{}` | 置顶脚本映射（Key 可为 worktree 路径、分支名或全局 `'*'`） |
| `worktreeRunner.checkNodeModulesBeforeRun` | `boolean` | `true` | 运行脚本前是否检查 `node_modules`（Deno 除外） |
| `worktreeRunner.revealTerminalOnRun` | `boolean` | `true` | 启动或重启脚本后是否自动聚焦对应终端 |
| `worktreeRunner.workspaceSyncIncludeMain` | `boolean` | `true` | 同步 `.code-workspace` 时是否包含主仓库目录 |

---

## 环境要求

- VS Code **1.93.0** 及以上
- 系统 `PATH` 中可用的 `git` 命令行工具

---

## 本地开发与打包

```bash
# 安装依赖
pnpm install

# 编译 / 监听构建
pnpm build
pnpm watch

# 类型检查、Lint 与单元测试
pnpm check

# 打包生产环境 .vsix
pnpm package
```

在 VS Code 中按 `F5` 可启动 Extension Development Host 进行交互式调试。

---

## 相关文档

- [更新日志（Changelog）](./CHANGELOG.md)
- [贡献指南（Contributing）](./CONTRIBUTING.md)
- [开源协议（MIT）](./LICENSE)
