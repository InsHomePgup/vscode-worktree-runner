import * as vscode from 'vscode';
import { registerCommands } from './commands';
import { ProcessManager } from './runner/processManager';
import { WorktreeStateStore } from './state/worktreeStateStore';
import { RunningTreeProvider } from './views/runningTreeProvider';
import { WorktreeTreeProvider } from './views/worktreeTreeProvider';
import { WorkspaceSyncService } from './workspace/workspaceSyncService';

/**
 * Extension activation entry point.
 */
export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const output = vscode.window.createOutputChannel('Worktree Script Runner');
  const store = new WorktreeStateStore(output);
  const processManager = new ProcessManager(output);
  const workspaceSyncService = new WorkspaceSyncService(context.workspaceState, output);
  const worktreeTreeProvider = new WorktreeTreeProvider(
    store,
    processManager,
    workspaceSyncService,
  );
  const runningTreeProvider = new RunningTreeProvider(processManager);

  const statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  statusBarItem.command = 'worktreeRunner.statusBarAction';

  const updateStatusBar = () => {
    const runningCount = processManager.getRunningProcesses().length;
    const worktreeCount = store.getAllWorktrees().length;

    if (runningCount > 0) {
      statusBarItem.text = `$(sync~spin) ${runningCount} running`;
      statusBarItem.tooltip = `${runningCount} worktree script(s) running — click to focus or stop`;
      statusBarItem.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
    } else {
      statusBarItem.text = `$(git-branch) ${worktreeCount} worktree${worktreeCount === 1 ? '' : 's'}`;
      statusBarItem.tooltip = 'Worktree Script Runner — click to run a script';
      statusBarItem.backgroundColor = undefined;
    }

    if (worktreeCount > 0 || runningCount > 0) {
      statusBarItem.show();
    } else {
      statusBarItem.hide();
    }
  };

  context.subscriptions.push(
    output,
    store,
    processManager,
    worktreeTreeProvider,
    runningTreeProvider,
    statusBarItem,
    store.onDidChangeData(() => {
      updateStatusBar();
      void workspaceSyncService.syncActiveIfEnabled(store);
    }),
    processManager.onDidChangeProcesses(updateStatusBar),
    vscode.window.registerTreeDataProvider('worktreeRunner.worktrees', worktreeTreeProvider),
    vscode.window.registerTreeDataProvider('worktreeRunner.running', runningTreeProvider),
    ...registerCommands(store, processManager, workspaceSyncService, output),
  );

  await store.refresh();
  updateStatusBar();
}

/**
 * Extension deactivation hook.
 */
export function deactivate(): void {
  // Subscriptions registered on context are disposed automatically by VS Code.
}
