# Worktree Script Runner (`vscode-worktree-runner`) 设计方案与实施计划

> 本文档用于在编码前对齐整体架构、模块边界、交互设计与分阶段交付范围。确认后即可初始化扩展工程并推进开发。

---

## 1. 目标与适用范围

### 1.1 核心目标
- **长期免维护**：绝不硬编码任何 worktree 路径、分支或端口，动态读取 `git worktree list --porcelain` 与各目录 `package.json`。
- **开箱即用**：自动识别项目使用的包管理器（`pnpm` / `yarn` / `npm` / `bun` / `deno`），点击即可在隔离的专用终端启动脚本。
- **单仓 & Multi-root 通吃**：无论是只打开主仓库单文件夹，还是通过 `.code-workspace` 同时打开多个 worktree，都能聚合去重并统一控制。
- **轻量可靠**：零重型运行时依赖，打包体积小，兼容 Linux / WSL2 / macOS / Windows。

### 1.2 非目标（MVP 阶段暂不做）
- 不替代 Git 客户端做复杂的 commit / rebase / merge 冲突解决（已有 VS Code 内置 Git 与 GitLens 等工具）。
- 不内置 Webview 复杂仪表盘，优先使用 VS Code 原生 TreeView、QuickPick、StatusBar 与 Terminal API，保证启动速度与原生主题一致性。

---

## 2. 整体架构

```mermaid
flowchart TD
  UI["VS Code UI Layer (TreeView / QuickPick / StatusBar)"] --> CMD["Commands & State Coordinator"]
  CMD --> GIT["WorktreeDiscovery (git worktree list --porcelain)"]
  CMD --> PM["PackageManagerDetector (packageManager field & lockfiles)"]
  CMD --> PKG["PackageJsonReader (scripts & metadata)"]
  CMD --> RUN["ProcessManager (Dedicated VS Code Terminals)"]
  CMD --> WSSYNC["WorkspaceSync (.code-workspace JSONC)"]
  GIT --> WATCH["FileSystem & Git Head Watchers"]
  PKG --> WATCH
  WATCH --> UI
  RUN --> SHELL["Terminal Shell Integration / onDidCloseTerminal"]
  SHELL --> UI
```

### 数据流说明
1. 扩展激活后，`WorktreeDiscovery` 基于当前 `vscode.workspace.workspaceFolders` 探测所属 Git 仓库并通过 `git rev-parse --git-common-dir` 去重，解析出全部 worktree。
2. 对每个 worktree，`PackageJsonReader` 读取 `package.json` 的 `name`、`scripts`、`packageManager`，`PackageManagerDetector` 结合 lockfile 与用户配置给出最终包管理器及安装/运行命令模板。
3. 侧边栏 `WorktreeTreeProvider` 与 `RunningTreeProvider` 订阅状态事件渲染列表；`StatusBarItem` 实时反映运行中的进程数量。
4. 用户点击 Run 时，`ProcessManager` 检查 `node_modules`、创建或复用专属终端并执行脚本，同时监听终端生命周期刷新运行状态。

---

## 3. 拟定目录结构

```text
vscode-worktree-runner/
├── docs/
│   └── design-plan.md               # 本文档
├── resources/
│   └── icon.svg                     # Activity Bar 与扩展图标
├── src/
│   ├── extension.ts                 # 扩展入口：注册视图、命令、Watcher 与清理逻辑
│   ├── types.ts                     # 核心领域模型定义
│   ├── git/
│   │   └── worktreeDiscovery.ts     # Git worktree 解析、common-dir 去重与仓库识别
│   ├── pm/
│   │   └── packageManagerDetector.ts # 包管理器优先级检测与命令拼接
│   ├── scripts/
│   │   └── packageJsonReader.ts     # package.json 读取、脚本分类与排序
│   ├── runner/
│   │   └── processManager.ts        # 终端管理、运行态追踪、Stop / Restart / Focus
│   ├── views/
│   │   ├── worktreeTreeProvider.ts  # Worktrees & Scripts 侧边栏 TreeView
│   │   └── runningTreeProvider.ts   # Running Processes 侧边栏 TreeView
│   ├── workspace/
│   │   └── workspaceSync.ts         # .code-workspace JSONC 局部同步（Phase 2）
│   └── commands/
│       └── index.ts                 # 所有命令注册与 QuickPick 交互
├── tests/
│   ├── worktreeDiscovery.test.ts    # porcelain 输出解析与边界测试
│   ├── packageManagerDetector.test.ts # 包管理器优先级与 monorepo 测试
│   └── packageJsonReader.test.ts    # 脚本排序与缺失容错测试
├── .vscode/
│   ├── launch.json                  # Extension Development Host 调试配置
│   └── tasks.json                   # esbuild watch 构建任务
├── .github/
│   └── workflows/
│       └── ci.yml                   # Lint + Typecheck + Vitest + Package 检查
├── esbuild.config.mjs
├── package.json
├── tsconfig.json
└── README.md
```

---

## 4. 核心模块设计细节

### 4.1 Git Worktree 发现 (`worktreeDiscovery.ts`)
- **命令执行**：使用 `execFile('git', ['worktree', 'list', '--porcelain'], { cwd })`（不经过 shell 拼接，避免路径空格与注入问题）。
- **Porcelain 字段解析**：完整处理以下行格式：
  - `worktree <path>`：worktree 根目录
  - `HEAD <sha>`：当前 commit
  - `branch refs/heads/<name>`：提取可读短分支名
  - `detached`：标记为 detached HEAD，展示短 SHA
  - `bare`：跳过或单独标记，不作为可运行目录
  - `prunable` / `locked`：在 TreeItem description / tooltip 中标注提示
- **Multi-root 去重**：当用户用 `.code-workspace` 同时打开了同一个仓库下的 3 个 worktree 时，每个 folder 调用 `git rev-parse --git-common-dir` 会指向同一个 `.git` 目录，据此合并为同一个仓库视图，避免侧边栏出现 3 份重复列表。
- **自动刷新监听**：
  - 监听主仓 `.git/worktrees/**` 与各 worktree `.git`（或 `HEAD`）变更（防抖 300ms）
  - 监听 `**/package.json` 增删改（排除 `node_modules`）
  - 监听 `vscode.workspace.onDidChangeWorkspaceFolders`

### 4.2 包管理器检测 (`packageManagerDetector.ts`)
严格按以下顺序判定（命中即返回，附带 `source` 供 UI Tooltip 展示检测依据）：

1. **配置覆盖**：读取 `worktreeRunner.packageManagerOverride`；若非 `'auto'`，直接采用并标注 `source: 'override'`。
2. **`package.json` 的 `packageManager` 字段**：
   - 解析 `pnpm@12.15.0+sha512...`、`yarn@4.5.0`、`npm@10.x`、`bun@1.x`、`deno@2.x` 格式，提取前缀工具名；若当前目录未声明，继续向父目录查找到 Git 仓库根目录（兼容 Monorepo 子包）。
3. **Lockfile 探测**（同样支持从目标目录向上级目录查找到仓库根目录）：
   - `pnpm-lock.yaml` → `pnpm`
   - `bun.lock` / `bun.lockb` → `bun`
   - `yarn.lock` → `yarn`
   - `package-lock.json` / `npm-shrinkwrap.json` → `npm`
   - `deno.lock` → `deno`
4. **回退默认值**：读取 `worktreeRunner.defaultPackageManager`（默认 `'npm'`）。

**命令映射表**：

| 包管理器 | 运行脚本命令 | 安装依赖命令 |
| --- | --- | --- |
| `pnpm` | `pnpm run <script>` | `pnpm install` |
| `yarn` | `yarn <script>` | `yarn install` |
| `npm` | `npm run <script>` | `npm install` |
| `bun` | `bun run <script>` | `bun install` |
| `deno` | `deno task <script>` | `deno install` |

**`node_modules` 前置检查**：
- 若 `worktreeRunner.checkNodeModulesBeforeRun` 为 `true`（且非 `deno`），在运行前检查 `<packageRoot>/node_modules` 或向上到 `<worktreeRoot>/node_modules` 是否存在。
- 缺失时弹出非阻塞提示框，提供三个选项：`Install & Run` / `Run Anyway` / `Cancel`。

### 4.3 脚本读取与排序 (`packageJsonReader.ts`)
- 安全读取并解析 `package.json`（处理不存在、JSON 语法错误、无 `scripts` 字段等场景，在树中友好展示空状态而不报错崩溃）。
- 排序优先级：
  1. 正在运行中的脚本（可选置顶或高亮）
  2. 用户手动置顶的脚本（`worktreeRunner.pinnedScripts`）
  3. 常用开发脚本顺序（`worktreeRunner.preferredScripts`，默认 `['dev', 'serve', 'start', 'preview', 'build', 'test']`）
  4. 其余脚本按字母序排列

### 4.4 进程与终端生命周期 (`processManager.ts`)
- **Terminal Key**：以 `${normalizedWorktreePath}::${scriptName}` 作为唯一键，保证同一分支的同一脚本始终复用专属终端，不同分支的 `dev` 完全隔离。
- **终端命名**：`[<branch>] <script>`（例如 `[feat/circle-api-sync] dev`），配合 `ThemeIcon('terminal')` 或状态图标区分。
- **状态追踪双通道**：
  - 优先使用 VS Code Terminal Shell Integration API（`onDidStartTerminalShellExecution` / `onDidEndTerminalShellExecution`）：可在终端内脚本自然退出或被 `Ctrl+C` 中断时准确切回 `idle` 状态，同时终端窗口仍可保留日志供查看。
  - 在未启用 Shell Integration 的旧版或受限终端环境下，优雅降级为通过 `sendText` 执行并用 `onDidCloseTerminal` 兜底清理运行状态（同时提供手动 Stop 按钮触发 `Ctrl+C` + 状态复位）。
- **Stop / Restart / Focus**：
  - `Stop`：向对应终端发送 `\u0003`（SIGINT），或按配置关闭/保留终端；更新状态为 `idle`。
  - `Restart`：先停止当前执行，等待短暂退出窗口后重新发送启动命令。
  - `Focus`：`terminal.show(false)` 聚焦日志面板。
- **跨平台与 WSL2 兼容**：
  - 在 Remote-WSL 下扩展运行在 WSL 侧，路径统一使用 POSIX 路径；避免假设固定 shell（如硬写 `bash -c`），直接使用 VS Code 为当前环境配置的默认集成终端。

### 4.5 UI 贡献点 (`package.json` `contributes`)
- **Activity Bar 容器** (`worktreeRunner`)：
  - View 1: `worktreeRunner.worktrees`（Worktrees & Scripts）
  - View 2: `worktreeRunner.running`（Running Processes）
- **节点 `contextValue` 规范**：
  - `repo`：多仓库时展示仓库分组节点
  - `worktree` / `worktree:main`：展示分支名、目录相对路径、PM 徽标（如 `pnpm`）
  - `script:idle`：inline 操作按钮为 `$(play)`（Run）
  - `script:running`：inline 操作按钮为 `$(debug-stop)`（Stop）、`$(debug-restart)`（Restart）、`$(terminal)`（Focus）
  - 右键菜单支持：Copy Path、Open in Integrated Terminal、Open in New Window、Install Dependencies、Pin/Unpin Script

### 4.6 `.code-workspace` 同步 (`workspaceSync.ts`，Phase 2)
- 使用微软官方 `jsonc-parser`（`parse` + `modify` + `applyEdits`），只更新根节点的 `folders` 数组，保留所有注释、缩进、`settings` 与用户手工配置。
- 自动定位当前打开的 `.code-workspace` 文件（若当前为单文件夹打开，支持提示选择或生成到父目录）。
- 同步策略：将当前仓库下所有非 bare worktree 映射为 `{ name: branchName, path: relativePath }`，并保留不属于该仓库的其他独立文件夹。

---

## 5. 技术栈与工程规范

- **语言与构建**：TypeScript（`strict: true`）+ `esbuild`（单文件打包至 `dist/extension.js`，激活耗时 < 50ms）
- **包管理**：`pnpm`
- **测试框架**：`vitest`（纯逻辑模块如 porcelain 解析、PM 检测、脚本排序全部覆盖单元测试，脱离 VS Code 宿主也可秒级运行）
- **代码规范**：ESLint + `@typescript-eslint`
- **打包发布**：`@vscode/vsce` 生成 `.vsix`，GitHub Actions 自动跑 `lint` + `typecheck` + `test` + `package`

---

## 6. 分阶段交付计划

### Phase 1：MVP（最小可用版本，能直接日常使用）
- [ ] 初始化扩展工程骨架（`package.json`、`tsconfig.json`、`esbuild`、`vitest`、调试配置）
- [ ] 实现 `WorktreeDiscovery`（`git worktree list --porcelain` 解析、common-dir 去重、文件系统监听）
- [ ] 实现 `PackageManagerDetector`（配置覆盖 + `packageManager` 字段 + lockfile 向上探测 + 回退默认值）
- [ ] 实现 `PackageJsonReader`（读取 `scripts`、优先脚本排序）
- [ ] 实现 `ProcessManager`（专用终端 Run / Stop / Restart / Focus、`node_modules` 缺失提示）
- [ ] 实现 `WorktreeTreeProvider`、QuickPick 命令与 StatusBar 状态栏计数
- [ ] 编写单元测试并本地打包 `.vsix` 在当前 `xc-course-dashboard-vue` 的 3 个 worktree 上实测验证

### Phase 2：工作流增强
- [ ] 实现 `RunningTreeProvider` 与 `Stop All` 命令
- [ ] 实现 `.code-workspace` JSONC 一键同步命令（`worktreeRunner.syncCodeWorkspace`）
- [ ] 侧边栏支持新建 / 删除 Worktree（创建时可选复制主仓 `.env*.local` 等被 gitignore 的本地文件，并提示安装依赖）
- [ ] 支持 Monorepo 子包（扫描 `pnpm-workspace.yaml` / `package.json#workspaces` 下的子项目脚本）

### Phase 3：打磨与公开发布
- [ ] 终端输出 URL / 端口探测（为运行中脚本提供一键 Open in Browser 按钮）
- [ ] 完整中英文双语本地化（`package.nls.json` / `package.nls.zh-cn.json`）
- [ ] 补充截图/GIF 演示，配置 Marketplace / Open VSX 发布流程

---

## 7. 待确认清单（确认后开始写代码）

在开始初始化扩展代码前，请确认以下 5 个问题（均可直接按默认方案推进）：

1. **仓库与扩展命名**：目前使用 `vscode-worktree-runner`（显示名 `Worktree Script Runner`），是否满意？
2. **Phase 1 MVP 范围**：上述 Phase 1 列表是否合适？是否希望把 **`.code-workspace` 自动同步** 提前到 Phase 1 一起做掉？
3. **默认界面语言**：命令标题与提示信息先用英文还是中文（Phase 3 再补全双语）？
4. **运行脚本行为**：点击 Run 时是否默认自动聚焦终端（`revealTerminalOnRun: true`），还是后台静默启动不抢焦点？
5. **当前初始文档提交**：当前仓库仅生成了 `README.md` 与 `docs/design-plan.md`（未自动 commit/push）。确认方案后需要时可一起提交推送，或由你手动提交。
