import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { parse } from 'jsonc-parser';
import { getConfig, togglePinScript } from '../config';
import { normalizeFsPath, resolveGitCommonDir } from '../git/worktreeDiscovery';
import { getRunScriptCommand } from '../pm/packageManagerDetector';
import { makeProcessKey, ProcessManager } from '../runner/processManager';
import { WorktreeStateStore } from '../state/worktreeStateStore';
import type { WorktreeItemData } from '../types';
import { RunningProcessTreeNode } from '../views/runningTreeProvider';
import { ScriptTreeNode, WorktreeTreeNode } from '../views/worktreeTreeProvider';
import { computeSyncedWorkspaceContent } from '../workspace/workspaceSync';

interface ScriptQuickPickItem extends vscode.QuickPickItem {
  worktree: WorktreeItemData;
  scriptName: string;
  isRunning: boolean;
}

interface RunningActionQuickPickItem extends vscode.QuickPickItem {
  action: 'focus' | 'stop' | 'stopAll' | 'runNew';
  processKey?: string;
}

async function pickWorktree(
  store: WorktreeStateStore,
  placeHolder: string,
): Promise<WorktreeItemData | undefined> {
  const worktrees = store.getAllWorktrees();
  if (worktrees.length === 0) {
    void vscode.window.showInformationMessage('No Git worktrees found in the current workspace.');
    return undefined;
  }
  if (worktrees.length === 1) {
    return worktrees[0];
  }

  const picked = await vscode.window.showQuickPick(
    worktrees.map((wt) => ({
      label: `$(git-branch) ${wt.label}`,
      description: `${wt.packageManager.name} · ${path.basename(wt.path)}`,
      detail: wt.path,
      worktree: wt,
    })),
    { placeHolder, matchOnDescription: true, matchOnDetail: true },
  );

  return picked?.worktree;
}

async function pickScriptQuickPick(
  store: WorktreeStateStore,
  processManager: ProcessManager,
): Promise<ScriptQuickPickItem | undefined> {
  const worktrees = store.getAllWorktrees();
  if (worktrees.length === 0) {
    void vscode.window.showInformationMessage('No Git worktrees found in the current workspace.');
    return undefined;
  }

  const items: ScriptQuickPickItem[] = [];
  for (const wt of worktrees) {
    for (const script of wt.scripts) {
      const running = processManager.isRunning(wt.path, script.name);
      const runCmd = getRunScriptCommand(wt.packageManager.name, script.name);
      const statusIcon = running ? '$(sync~spin) ' : script.isPinned ? '$(pin) ' : '';
      items.push({
        label: `${statusIcon}[${wt.label}] ${script.name}`,
        description: running ? `Running · ${runCmd}` : runCmd,
        detail: script.command,
        worktree: wt,
        scriptName: script.name,
        isRunning: running,
      });
    }
  }

  if (items.length === 0) {
    void vscode.window.showInformationMessage('No package.json scripts found across worktrees.');
    return undefined;
  }

  items.sort((a, b) => Number(b.isRunning) - Number(a.isRunning));

  return vscode.window.showQuickPick(items, {
    placeHolder: 'Select a worktree script to run (or focus if already running)',
    matchOnDescription: true,
    matchOnDetail: true,
  });
}

function resolveWorktreeAndScript(
  store: WorktreeStateStore,
  arg: unknown,
): { worktree: WorktreeItemData; scriptName: string; key: string } | undefined {
  if (arg instanceof ScriptTreeNode) {
    return {
      worktree: arg.worktree,
      scriptName: arg.script.name,
      key: arg.processKey,
    };
  }
  if (arg instanceof RunningProcessTreeNode) {
    const wt = store
      .getAllWorktrees()
      .find((item) => item.path === arg.process.worktreePath);
    if (!wt) {
      return undefined;
    }
    return {
      worktree: wt,
      scriptName: arg.process.scriptName,
      key: arg.process.key,
    };
  }
  return undefined;
}

function resolveProcessKey(arg: unknown): string | undefined {
  if (arg instanceof ScriptTreeNode) {
    return arg.processKey;
  }
  if (arg instanceof RunningProcessTreeNode) {
    return arg.process.key;
  }
  if (typeof arg === 'string') {
    return arg;
  }
  return undefined;
}

async function resolveWorkspaceFileForSync(): Promise<vscode.Uri | undefined> {
  const current = vscode.workspace.workspaceFile;
  if (current && current.scheme === 'file' && current.fsPath.endsWith('.code-workspace')) {
    return current;
  }

  const picked = await vscode.window.showOpenDialog({
    canSelectFiles: true,
    canSelectFolders: false,
    canSelectMany: false,
    filters: { 'VS Code Workspace': ['code-workspace'] },
    title: 'Select .code-workspace file to sync worktree folders into',
  });
  return picked?.[0];
}

async function syncCodeWorkspace(store: WorktreeStateStore): Promise<void> {
  const repos = store.getRepositories();
  if (repos.length === 0) {
    void vscode.window.showInformationMessage('No Git repositories found to sync.');
    return;
  }

  const workspaceUri = await resolveWorkspaceFileForSync();
  if (!workspaceUri) {
    return;
  }

  const existingContent = await fs.readFile(workspaceUri.fsPath, 'utf8');
  const workspaceDir = path.dirname(workspaceUri.fsPath);
  const repoCommonDirs = new Set(repos.map((r) => r.commonDir));

  // Identify existing folders in the workspace file that belong to the synced repos.
  const parsed = (parse(existingContent) ?? {}) as {
    folders?: Array<{ path?: string }>;
  };
  const managedFolderPaths = new Set<string>();
  for (const wt of repos.flatMap((r) => r.worktrees)) {
    managedFolderPaths.add(wt.path);
  }
  if (Array.isArray(parsed.folders)) {
    for (const folder of parsed.folders) {
      if (!folder?.path) {
        continue;
      }
      const absPath = normalizeFsPath(path.resolve(workspaceDir, folder.path));
      const commonDir = await resolveGitCommonDir(absPath);
      if (commonDir && repoCommonDirs.has(commonDir)) {
        managedFolderPaths.add(absPath);
      }
    }
  }

  const config = getConfig();
  const allWorktrees = repos.flatMap((r) => r.worktrees);
  const result = computeSyncedWorkspaceContent(
    existingContent,
    allWorktrees,
    workspaceUri.fsPath,
    {
      includeMain: config.workspaceSyncIncludeMain,
      managedFolderPaths,
    },
  );

  await fs.writeFile(workspaceUri.fsPath, result.content, 'utf8');
  void vscode.window.showInformationMessage(
    `Synced ${path.basename(workspaceUri.fsPath)}: ${result.totalFolders} folder(s) total (+${result.addedCount} / -${result.removedCount}, kept ${result.keptExternalCount} external).`,
  );
}

/**
 * Register all `worktreeRunner.*` commands and wire them to the store and process manager.
 */
export function registerCommands(
  store: WorktreeStateStore,
  processManager: ProcessManager,
  output: vscode.OutputChannel,
): vscode.Disposable[] {
  return [
    vscode.commands.registerCommand('worktreeRunner.refresh', async () => {
      await store.refresh();
    }),

    vscode.commands.registerCommand('worktreeRunner.showOutput', () => {
      output.show(true);
    }),

    vscode.commands.registerCommand('worktreeRunner.reopenInWsl', async () => {
      const cmds = await vscode.commands.getCommands(true);
      if (cmds.includes('remote-wsl.reopenInWSL')) {
        await vscode.commands.executeCommand('remote-wsl.reopenInWSL');
      } else {
        await vscode.commands.executeCommand(
          'workbench.extensions.search',
          'ms-vscode-remote.remote-wsl',
        );
      }
    }),

    vscode.commands.registerCommand('worktreeRunner.runScript', async (arg?: unknown) => {
      const resolved = resolveWorktreeAndScript(store, arg);
      if (resolved) {
        await processManager.runScript(resolved.worktree, resolved.scriptName);
        return;
      }

      const picked = await pickScriptQuickPick(store, processManager);
      if (!picked) {
        return;
      }
      if (picked.isRunning) {
        processManager.focusTerminal(makeProcessKey(picked.worktree.path, picked.scriptName));
      } else {
        await processManager.runScript(picked.worktree, picked.scriptName);
      }
    }),

    vscode.commands.registerCommand('worktreeRunner.stopScript', async (arg?: unknown) => {
      const key = resolveProcessKey(arg);
      if (key) {
        await processManager.stopScript(key);
        return;
      }

      const running = processManager.getRunningProcesses();
      if (running.length === 0) {
        void vscode.window.showInformationMessage('No running worktree scripts.');
        return;
      }
      const picked = await vscode.window.showQuickPick(
        running.map((p) => ({
          label: `[${p.worktreeLabel}] ${p.scriptName}`,
          description: p.command,
          processKey: p.key,
        })),
        { placeHolder: 'Select a running script to stop' },
      );
      if (picked) {
        await processManager.stopScript(picked.processKey);
      }
    }),

    vscode.commands.registerCommand('worktreeRunner.restartScript', async (arg?: unknown) => {
      const resolved = resolveWorktreeAndScript(store, arg);
      if (resolved) {
        await processManager.restartScript(resolved.worktree, resolved.scriptName);
      }
    }),

    vscode.commands.registerCommand('worktreeRunner.focusTerminal', (arg?: unknown) => {
      const key = resolveProcessKey(arg);
      if (key) {
        processManager.focusTerminal(key);
      }
    }),

    vscode.commands.registerCommand('worktreeRunner.stopAll', async () => {
      await processManager.stopAll();
    }),

    vscode.commands.registerCommand('worktreeRunner.installDependencies', async (arg?: unknown) => {
      const worktree =
        arg instanceof WorktreeTreeNode
          ? arg.worktree
          : await pickWorktree(store, 'Select a worktree to install dependencies');
      if (worktree) {
        processManager.installDependencies(worktree);
      }
    }),

    vscode.commands.registerCommand('worktreeRunner.openTerminal', async (arg?: unknown) => {
      const worktree =
        arg instanceof WorktreeTreeNode
          ? arg.worktree
          : await pickWorktree(store, 'Select a worktree to open a terminal');
      if (worktree) {
        processManager.openTerminal(worktree);
      }
    }),

    vscode.commands.registerCommand('worktreeRunner.openInNewWindow', async (arg?: unknown) => {
      const worktree =
        arg instanceof WorktreeTreeNode
          ? arg.worktree
          : await pickWorktree(store, 'Select a worktree to open in a new window');
      if (worktree) {
        await vscode.commands.executeCommand(
          'vscode.openFolder',
          vscode.Uri.file(worktree.path),
          { forceNewWindow: true },
        );
      }
    }),

    vscode.commands.registerCommand('worktreeRunner.copyPath', async (arg?: unknown) => {
      const worktree =
        arg instanceof WorktreeTreeNode
          ? arg.worktree
          : await pickWorktree(store, 'Select a worktree to copy path');
      if (worktree) {
        await vscode.env.clipboard.writeText(worktree.path);
        void vscode.window.showInformationMessage(`Copied worktree path: ${worktree.path}`);
      }
    }),

    vscode.commands.registerCommand('worktreeRunner.pinScript', async (arg?: unknown) => {
      if (arg instanceof ScriptTreeNode) {
        await togglePinScript(arg.worktree.label, arg.script.name, true, arg.worktree.path);
      }
    }),

    vscode.commands.registerCommand('worktreeRunner.unpinScript', async (arg?: unknown) => {
      if (arg instanceof ScriptTreeNode) {
        await togglePinScript(arg.worktree.label, arg.script.name, false, arg.worktree.path);
      }
    }),

    vscode.commands.registerCommand('worktreeRunner.syncCodeWorkspace', async () => {
      await syncCodeWorkspace(store);
    }),

    vscode.commands.registerCommand('worktreeRunner.statusBarAction', async () => {
      const running = processManager.getRunningProcesses();
      if (running.length === 0) {
        await vscode.commands.executeCommand('worktreeRunner.runScript');
        return;
      }

      const items: RunningActionQuickPickItem[] = running.map((p) => ({
        label: `$(terminal) Focus [${p.worktreeLabel}] ${p.scriptName}`,
        description: p.command,
        action: 'focus',
        processKey: p.key,
      }));
      for (const p of running) {
        items.push({
          label: `$(debug-stop) Stop [${p.worktreeLabel}] ${p.scriptName}`,
          description: p.command,
          action: 'stop',
          processKey: p.key,
        });
      }
      items.push(
        {
          label: '$(play) Run Another Script...',
          action: 'runNew',
        },
        {
          label: `$(stop-circle) Stop All (${running.length})`,
          action: 'stopAll',
        },
      );

      const picked = await vscode.window.showQuickPick(items, {
        placeHolder: `${running.length} worktree script(s) running`,
      });
      if (!picked) {
        return;
      }
      switch (picked.action) {
        case 'focus':
          if (picked.processKey) {
            processManager.focusTerminal(picked.processKey);
          }
          break;
        case 'stop':
          if (picked.processKey) {
            await processManager.stopScript(picked.processKey);
          }
          break;
        case 'stopAll':
          await processManager.stopAll();
          break;
        case 'runNew':
          await vscode.commands.executeCommand('worktreeRunner.runScript');
          break;
      }
    }),
  ];
}
