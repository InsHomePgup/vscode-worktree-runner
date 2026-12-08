# 配置与完整参考

[← 返回 README](../README.zh-CN.md)

[English](./configuration.md) | 简体中文

---

## 配置项（`worktreeRunner.*`）

| 配置项 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `worktreeRunner.defaultPackageManager` | `'npm' \| 'pnpm' \| 'yarn' \| 'bun' \| 'deno'` | `'npm'` | 无法通过 `packageManager` 字段或 lockfile 识别时的回退包管理器 |
| `worktreeRunner.packageManagerOverride` | `'auto' \| 'npm' \| 'pnpm' \| 'yarn' \| 'bun' \| 'deno'` | `'auto'` | 强制覆盖自动检测结果，指定包管理器 |
| `worktreeRunner.preferredScripts` | `string[]` | `["dev", "serve", "start", "preview", "build", "test"]` | 在每个 worktree 的脚本列表顶部优先排序的脚本名 |
| `worktreeRunner.pinnedScripts` | `Record<string, string[]>` | `{}` | 置顶脚本映射（Key 可为 worktree 路径、分支名，或全局 `'*'`） |
| `worktreeRunner.checkNodeModulesBeforeRun` | `boolean` | `true` | 运行脚本前是否检查 `node_modules`（Deno 除外）并提示安装依赖 |
| `worktreeRunner.revealTerminalOnRun` | `boolean` | `true` | 启动或重启脚本后是否自动聚焦对应终端 |
| `worktreeRunner.workspaceSyncIncludeMain` | `boolean` | `true` | 同步 `.code-workspace` 文件夹时是否包含主仓库目录 |
| `worktreeRunner.workspaceSyncPruneMissingFolders` | `boolean` | `true` | 同步时自动清理磁盘上已不存在的 `.code-workspace` 失效目录项 |
| `worktreeRunner.autoSyncCodeWorkspace` | `boolean` | `false` | 在增删 worktree 或切换分支时，自动将 Git worktree 同步到当前打开的 `.code-workspace` 文件 |

### `settings.json` 配置示例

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

## 命令列表（Commands）

| 命令 ID | 标题 | 说明 |
| --- | --- | --- |
| `worktreeRunner.refresh` | Refresh Worktrees | 重新扫描 Git worktree 与 `package.json` |
| `worktreeRunner.runScript` | Run Script | 运行指定或通过 QuickPick 选择的脚本（若运行中则聚焦） |
| `worktreeRunner.stopScript` | Stop Script | 向运行中的脚本终端发送 `SIGINT` 停止进程 |
| `worktreeRunner.restartScript` | Restart Script | 在专用终端中停止并重启指定脚本 |
| `worktreeRunner.focusTerminal` | Focus Script Terminal | 聚焦到对应脚本的终端面板 |
| `worktreeRunner.stopAll` | Stop All Running Scripts | 停止当前所有运行中的脚本 |
| `worktreeRunner.installDependencies` | Install Dependencies | 使用识别到的包管理器在目标 worktree 安装依赖 |
| `worktreeRunner.openTerminal` | Open in Integrated Terminal | 在目标 worktree 目录打开普通集成终端 |
| `worktreeRunner.openInNewWindow` | Open Worktree in New Window | 在新 VS Code 窗口打开指定 worktree |
| `worktreeRunner.copyPath` | Copy Worktree Path | 复制 worktree 路径到剪贴板 |
| `worktreeRunner.pinScript` | Pin Script | 将脚本置顶到该 worktree 脚本列表顶部 |
| `worktreeRunner.unpinScript` | Unpin Script | 取消脚本置顶 |
| `worktreeRunner.syncCodeWorkspace` | Sync .code-workspace Folders | 将 `git worktree list` 同步到 `.code-workspace` |

---

## 包管理器识别优先级

支持 **`pnpm`**、**`yarn`**、**`npm`**、**`bun`** 与 **`deno`**，每个 worktree 按以下优先级独立识别：

| 优先级 | 依据 | 说明 |
| --- | --- | --- |
| 1 | `worktreeRunner.packageManagerOverride` | 扩展设置强行指定（支持按工作区覆盖） |
| 2 | `package.json` 的 `packageManager` 字段 | 解析 Corepack 标准格式，例如 `pnpm@12.15.0+sha512...`、`yarn@4.x` |
| 3 | Lockfile 探测 | 按 `pnpm-lock.yaml` → `bun.lock` / `bun.lockb` → `yarn.lock` → `package-lock.json` / `npm-shrinkwrap.json` → `deno.lock` 顺序查找 |
| 4 | `worktreeRunner.defaultPackageManager` | 未匹配到任何标记时的回退默认值（默认为 `npm`） |

---

## 无损同步 `.code-workspace`

执行 **Worktree Runner: Sync .code-workspace Folders** 会读取 `git worktree list` 并更新 `.code-workspace` 文件中的 `folders`：

- 基于 JSONC AST 编辑（`jsonc-parser`），完整保留原有注释、格式化、自定义 `tasks`、`settings` 及磁盘上仍存在的外部目录。
- 可通过 `worktreeRunner.workspaceSyncIncludeMain`（默认 `true`）控制是否包含主仓库目录。
- 可通过 `worktreeRunner.workspaceSyncPruneMissingFolders`（默认 `true`）自动移除磁盘上已不存在的目录项（包含插件尚未记录过的历史已删 worktree），同时完整保留仍存在的外部目录。
- 将 `worktreeRunner.autoSyncCodeWorkspace` 设为 `true`（默认 `false`）后，增删 worktree 或切换分支时会自动同步当前激活的 `.code-workspace` 文件。
- 自动跳过 `bare` / `prunable` 失效条目，并精准清理先前同步过或已失效的目录，绝不误删仍存在的外部文件夹。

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
