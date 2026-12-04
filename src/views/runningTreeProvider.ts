import * as vscode from 'vscode';
import { ProcessManager } from '../runner/processManager';
import type { RunningProcessInfo } from '../types';

export class RunningProcessTreeNode extends vscode.TreeItem {
  public readonly kind = 'runningProcess';

  constructor(public readonly process: RunningProcessInfo) {
    super(
      `[${process.worktreeLabel}] ${process.scriptName}`,
      vscode.TreeItemCollapsibleState.None,
    );
    this.id = `running:${process.key}`;
    this.contextValue = 'runningProcess';
    this.description = `${process.packageManager} · ${process.command}`;
    this.iconPath = new vscode.ThemeIcon(
      'sync~spin',
      new vscode.ThemeColor('testing.iconPassed'),
    );
    this.tooltip = new vscode.MarkdownString(
      `**[${process.worktreeLabel}] ${process.scriptName}**\n\n` +
        `- **Command**: \`${process.command}\`\n` +
        `- **Directory**: \`${process.worktreePath}\``,
    );
    this.command = {
      command: 'worktreeRunner.focusTerminal',
      title: 'Focus Script Terminal',
      arguments: [this],
    };
  }
}

/**
 * TreeDataProvider for the `Running Processes` sidebar view.
 */
export class RunningTreeProvider
  implements vscode.TreeDataProvider<RunningProcessTreeNode>, vscode.Disposable
{
  private readonly _onDidChangeTreeData = new vscode.EventEmitter<
    RunningProcessTreeNode | undefined | void
  >();
  public readonly onDidChangeTreeData = this._onDidChangeTreeData.event;
  private readonly disposables: vscode.Disposable[] = [];

  constructor(private readonly processManager: ProcessManager) {
    this.disposables.push(
      this._onDidChangeTreeData,
      this.processManager.onDidChangeProcesses(() => this._onDidChangeTreeData.fire()),
    );
  }

  public getTreeItem(element: RunningProcessTreeNode): vscode.TreeItem {
    return element;
  }

  public getChildren(): RunningProcessTreeNode[] {
    return this.processManager
      .getRunningProcesses()
      .map((proc) => new RunningProcessTreeNode(proc));
  }

  public dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
