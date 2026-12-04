# Worktree Script Runner (`vscode-worktree-runner`)

> ✅ **Status: MVP Implemented & Locally Installed (`0.1.0`)** — 已完成核心功能开发、单元测试与本地 `.vsix` 打包安装，详细架构与后续路线见 [设计方案与实施计划](./docs/design-plan.md)。

一个面向多 Git Worktree 开发场景的 VS Code 扩展：自动发现当前仓库的所有 Git Worktree、读取各目录下的 `package.json` 脚本、自动识别包管理器，并在侧边栏提供可视化的 **一键启动 / 停止 / 重启 / 终端聚焦** 体验。

---

## 为什么做这个扩展？

在使用多个 Git Worktree 并行开发不同分支时，常见痛点包括：

- 每次都要手动 `cd` 到不同 worktree 目录，再记清楚各自用 `pnpm` / `yarn` / `npm` / `bun` 启动
- 多个终端标签页混在一起，很难一眼分辨哪个分支的 `dev` 正在跑、哪个挂了
- 新建或删除 worktree 后，VS Code Multi-root `.code-workspace` 的 `folders` 还要手动维护
- 新建 worktree 忘记先装依赖（缺少 `node_modules`），直接启动就报错

**Worktree Script Runner** 不硬编码任何 worktree 路径或端口，每次打开工作区都动态从 Git 读取所有 worktree 状态，让多分支并行开发长期可用、开箱即用。

---

## 核心特性

### 1. 自动发现 Git Worktree（零硬编码）
- 自动执行 `git worktree list --porcelain`，识别当前工作区所属仓库的全部 worktree（含主仓、分支 worktree、detached HEAD 等）
- 支持单文件夹打开、Multi-root `.code-workspace` 打开，自动按 `git rev-parse --git-common-dir` 对同一仓库去重
- 监听 `.git/worktrees` 与 `**/package.json` 变化，新增、删除或切换分支时自动刷新侧边栏

### 2. 智能识别包管理器
支持自动识别 **`pnpm`**、**`yarn`**、**`npm`**、**`bun`**、**`deno`**，按以下优先级确定执行命令：

| 优先级 | 依据 | 说明 |
| --- | --- | --- |
| 1 | 扩展配置覆盖 (`worktreeRunner.packageManagerOverride`) | 强制指定使用某个包管理器（支持按工作区覆盖） |
| 2 | `package.json` 的 `packageManager` 字段 | 解析 Corepack 标准格式，例如 `pnpm@12.15.0+sha512...`、`yarn@4.x` |
| 3 | Lockfile 探测 | 按 `pnpm-lock.yaml` → `bun.lock` / `bun.lockb` → `yarn.lock` → `package-lock.json` / `npm-shrinkwrap.json` → `deno.lock` 顺序向上级目录查找（兼容 Monorepo） |
| 4 | 回退默认值 (`worktreeRunner.defaultPackageManager`) | 未匹配到任何标记时默认使用 `npm` |

### 3. 可视化侧边栏（Activity Bar）
提供两个协同视图：
- **Worktrees & Scripts**：按 worktree 分组展示分支名、目录、识别到的包管理器，以及 `package.json` 中的 `scripts`（常用脚本如 `dev` / `serve` / `start` / `build` / `test` 及置顶脚本优先排序）
- **Running Processes**：集中查看当前所有正在运行的 worktree 脚本，支持一键 **Stop**、**Restart**、**Focus Terminal** 与 **Stop All**
- 每个 `(worktree, script)` 对应独立命名终端（如 `[feat/circle-api-sync] dev`），日志互不干扰

### 4. `node_modules` 启动前检查
- 启动脚本前自动检查目标 worktree（及 Monorepo 根目录）是否存在 `node_modules`
- 若缺失，弹窗提示并支持使用识别到的包管理器 **一键安装依赖并继续启动**（如 `pnpm install && pnpm dev`）

### 5. 快捷键优先（QuickPick）与状态栏
- 命令面板 / 快捷键一键呼出 QuickPick，模糊搜索 `分支名 + 脚本名` 快速启动或切换
- 底部状态栏实时显示当前运行中的脚本数量，点击快速定位或管理运行中任务

### 6. VS Code Multi-root `.code-workspace` 同步
- 提供同步命令，将 `git worktree list` 的结果同步写入当前 `.code-workspace` 的 `folders`
- 使用 JSONC 解析与局部编辑，**完整保留你自定义的 `settings`、注释及其他非同源文件夹**

---

## 计划配置项（`worktreeRunner.*`）

| 配置项 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `worktreeRunner.defaultPackageManager` | `'npm' \| 'pnpm' \| 'yarn' \| 'bun' \| 'deno'` | `'npm'` | 无法通过字段或 lockfile 识别时的回退包管理器 |
| `worktreeRunner.packageManagerOverride` | `'auto' \| 'npm' \| 'pnpm' \| 'yarn' \| 'bun' \| 'deno'` | `'auto'` | 强制覆盖自动检测结果 |
| `worktreeRunner.preferredScripts` | `string[]` | `["dev", "serve", "start", "preview", "build", "test"]` | 在列表顶部优先排序的脚本名 |
| `worktreeRunner.pinnedScripts` | `Record<string, string[]>` | `{}` | 手动置顶的脚本列表 |
| `worktreeRunner.checkNodeModulesBeforeRun` | `boolean` | `true` | 运行脚本前是否检查 `node_modules` |
| `worktreeRunner.revealTerminalOnRun` | `boolean` | `true` | 启动脚本后是否自动聚焦对应终端 |
| `worktreeRunner.workspaceSyncIncludeMain` | `boolean` | `true` | 同步 `.code-workspace` 时是否包含主仓库目录 |

---

## 计划命令（Commands）

| 命令 ID | 标题 | 说明 |
| --- | --- | --- |
| `worktreeRunner.refresh` | Refresh Worktrees | 重新扫描 Git worktree 与 `package.json` |
| `worktreeRunner.runScript` | Run Script | 运行指定或通过 QuickPick 选择的脚本 |
| `worktreeRunner.stopScript` | Stop Script | 停止正在运行的脚本进程 |
| `worktreeRunner.restartScript` | Restart Script | 重启指定脚本 |
| `worktreeRunner.focusTerminal` | Focus Script Terminal | 聚焦到对应脚本的终端面板 |
| `worktreeRunner.stopAll` | Stop All Running Scripts | 停止当前所有运行中的脚本 |
| `worktreeRunner.installDependencies` | Install Dependencies | 使用识别到的包管理器安装当前 worktree 依赖 |
| `worktreeRunner.openInNewWindow` | Open Worktree in New Window | 在新 VS Code 窗口打开指定 worktree |
| `worktreeRunner.syncCodeWorkspace` | Sync .code-workspace Folders | 将 `git worktree list` 同步到 `.code-workspace` |

---

## 路线图（Roadmap）

- **Phase 1 — MVP（核心可用）**：Worktree 自动发现、包管理器自动识别、侧边栏 TreeView、独立终端 Run / Stop / Restart / Focus、`node_modules` 缺失提示、QuickPick 与状态栏、Vitest 单元测试与本地 `.vsix` 打包安装。
- **Phase 2 — 工作流增强**：Running Processes 独立视图与 Stop All、`.code-workspace` 一键同步、UI 新建/删除 Worktree（支持可选复制 `.env*.local` 等被忽略文件）、Monorepo 子包识别（`pnpm-workspace.yaml` / `workspaces`）。
- **Phase 3 — 体验打磨与发布**：自动探测本地端口与 URL（一键在浏览器打开）、中英文 i18n、发布至 VS Code Marketplace 与 Open VSX。

---

## 本地开发与打包

```bash
# 安装依赖
pnpm install

# 编译 / 监听构建
pnpm build
pnpm watch

# 类型检查、Lint 与单元测试
pnpm typecheck
pnpm lint
pnpm test

# 在 VS Code 中按 F5 启动 Extension Development Host 调试（已预设 xc-course-dashboard-vue 调试配置）

# 打包为 .vsix 并本地安装
pnpm package
code --install-extension vscode-worktree-runner-0.1.0.vsix --force
```

---

## 设计文档

详细模块划分、终端生命周期管理、UI 贡献点与确认清单请参阅：[设计方案与实施计划](./docs/design-plan.md)。
