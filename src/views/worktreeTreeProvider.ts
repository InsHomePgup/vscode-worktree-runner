import * as path from 'node:path';
import * as vscode from 'vscode';
import { getConfig } from '../config';
import { getRunScriptCommand } from '../pm/packageManagerDetector';
import { makeProcessKey, ProcessManager } from '../runner/processManager';
import { WorktreeStateStore } from '../state/worktreeStateStore';
import type { RepoGroup, ScriptInfo, WorktreeItemData } from '../types';
import type { WorkspaceSyncService } from '../workspace/workspaceSyncService';

export type WorktreeTreeElement =
  | ActionTreeNode
  | RepoTreeNode
  | WorktreeTreeNode
  | ScriptTreeNode
  | InfoTreeNode;

export class ActionTreeNode extends vscode.TreeItem {
  public readonly kind = 'action';

  constructor(activeWorkspacePath: string | undefined, autoSyncEnabled: boolean) {
    super('Sync .code-workspace', vscode.TreeItemCollapsibleState.None);
    this.id = 'action:syncCodeWorkspace';
    this.contextValue = 'action:syncCodeWorkspace';
    this.iconPath = new vscode.ThemeIcon(
      'folder-library',
      new vscode.ThemeColor('textLink.foreground'),
    );

    if (activeWorkspacePath) {
      const fileName = path.basename(activeWorkspacePath);
      this.description = autoSyncEnabled ? `${fileName} · auto` : fileName;
    } else {
      this.description = 'Select .code-workspace...';
    }

    const md = new vscode.MarkdownString();
    md.appendMarkdown('**Sync .code-workspace Folders**\n\n');
    md.appendMarkdown('Click to sync Git worktree folders into your `.code-workspace` file.\n');
    if (activeWorkspacePath) {
      md.appendMarkdown(`\n- **Active file**: \`${activeWorkspacePath}\`\n`);
      md.appendMarkdown(`- **Auto-sync**: ${autoSyncEnabled ? 'Enabled' : 'Disabled'}\n`);
    }
    this.tooltip = md;

    this.command = {
      command: 'worktreeRunner.syncCodeWorkspace',
      title: 'Sync .code-workspace Folders',
    };
  }
}

export class RepoTreeNode extends vscode.TreeItem {
  public readonly kind = 'repo';

  constructor(public readonly repo: RepoGroup) {
    super(repo.name, vscode.TreeItemCollapsibleState.Expanded);
    this.id = `repo:${repo.commonDir}`;
    this.contextValue = 'repo';
    this.description = `${repo.worktrees.length} worktree(s)`;
    this.iconPath = new vscode.ThemeIcon('repo');
    this.tooltip = new vscode.MarkdownString(
      `**${repo.name}**\n\nCommon Git Dir: \`${repo.commonDir}\``,
    );
  }
}

export class WorktreeTreeNode extends vscode.TreeItem {
  public readonly kind = 'worktree';

  constructor(
    public readonly worktree: WorktreeItemData,
    runningCount: number,
    expanded: boolean,
  ) {
    super(
      worktree.label,
      expanded
        ? vscode.TreeItemCollapsibleState.Expanded
        : vscode.TreeItemCollapsibleState.Collapsed,
    );

    this.id = `worktree:${worktree.path}`;
    this.contextValue = worktree.isMain ? 'worktree:main' : 'worktree';

    const folderName = path.basename(worktree.path);
    const descParts = [worktree.packageManager.name, folderName];
    if (runningCount > 0) {
      descParts.push(`${runningCount} running`);
    }
    if (!worktree.hasNodeModules && worktree.packageJson.exists) {
      descParts.push('no node_modules');
    }
    if (worktree.locked) {
      descParts.push('locked');
    }
    if (worktree.prunable) {
      descParts.push('prunable');
    }
    this.description = descParts.join(' · ');

    if (runningCount > 0) {
      this.iconPath = new vscode.ThemeIcon(
        'git-branch',
        new vscode.ThemeColor('testing.iconPassed'),
      );
    } else if (worktree.isMain) {
      this.iconPath = new vscode.ThemeIcon('home');
    } else {
      this.iconPath = new vscode.ThemeIcon('git-branch');
    }

    const md = new vscode.MarkdownString();
    md.appendMarkdown(`**${worktree.label}**${worktree.isMain ? ' *(main)*' : ''}\n\n`);
    md.appendMarkdown(`- **Path**: \`${worktree.path}\`\n`);
    md.appendMarkdown(
      `- **Package Manager**: \`${worktree.packageManager.name}\` (${worktree.packageManager.detail})\n`,
    );
    md.appendMarkdown(
      `- **node_modules**: ${worktree.hasNodeModules ? 'Present' : 'Missing'}\n`,
    );
    if (worktree.head) {
      md.appendMarkdown(`- **HEAD**: \`${worktree.head.slice(0, 7)}\`\n`);
    }
    if (worktree.locked) {
      md.appendMarkdown(
        `- **Locked**: ${worktree.lockedReason ? worktree.lockedReason : 'yes'}\n`,
      );
    }
    if (worktree.prunable) {
      md.appendMarkdown(
        `- **Prunable**: ${worktree.prunableReason ? worktree.prunableReason : 'yes'}\n`,
      );
    }
    this.tooltip = md;
  }
}

export class ScriptTreeNode extends vscode.TreeItem {
  public readonly kind = 'script';
  public readonly processKey: string;

  constructor(
    public readonly worktree: WorktreeItemData,
    public readonly script: ScriptInfo,
    public readonly running: boolean,
  ) {
    super(script.name, vscode.TreeItemCollapsibleState.None);
    this.processKey = makeProcessKey(worktree.path, script.name);
    this.id = `script:${this.processKey}`;

    const stateTag = running ? 'running' : 'idle';
    const pinTag = script.isPinned ? 'pinned' : 'unpinned';
    this.contextValue = `script:${stateTag}:${pinTag}`;

    const fullCommand = getRunScriptCommand(worktree.packageManager.name, script.name);
    this.description = running ? `running · ${script.command}` : script.command;

    if (running) {
      this.iconPath = new vscode.ThemeIcon(
        'sync~spin',
        new vscode.ThemeColor('testing.iconPassed'),
      );
      this.command = {
        command: 'worktreeRunner.focusTerminal',
        title: 'Focus Script Terminal',
        arguments: [this],
      };
    } else if (script.isPinned) {
      this.iconPath = new vscode.ThemeIcon(
        'pin',
        new vscode.ThemeColor('charts.yellow'),
      );
    } else {
      this.iconPath = new vscode.ThemeIcon('terminal');
    }

    const md = new vscode.MarkdownString();
    md.appendMarkdown(`**${script.name}** (${worktree.label})\n\n`);
    md.appendMarkdown(`- **Execute**: \`${fullCommand}\`\n`);
    md.appendMarkdown(`- **Script**: \`${script.command}\`\n`);
    md.appendMarkdown(`- **Working Dir**: \`${worktree.path}\`\n`);
    md.appendMarkdown(`- **PM Detection**: ${worktree.packageManager.detail}`);
    this.tooltip = md;
  }
}

export class InfoTreeNode extends vscode.TreeItem {
  public readonly kind = 'info';

  constructor(id: string, label: string, description: string, iconId = 'info') {
    super(label, vscode.TreeItemCollapsibleState.None);
    this.id = id;
    this.description = description;
    this.contextValue = 'info';
    this.iconPath = new vscode.ThemeIcon(iconId);
  }
}

/**
 * TreeDataProvider for the `Worktrees & Scripts` sidebar view.
 */
export class WorktreeTreeProvider
  implements vscode.TreeDataProvider<WorktreeTreeElement>, vscode.Disposable
{
  private readonly _onDidChangeTreeData = new vscode.EventEmitter<
    WorktreeTreeElement | undefined | void
  >();
  public readonly onDidChangeTreeData = this._onDidChangeTreeData.event;
  private readonly disposables: vscode.Disposable[] = [];

  constructor(
    private readonly store: WorktreeStateStore,
    private readonly processManager: ProcessManager,
    private readonly workspaceSyncService: WorkspaceSyncService,
  ) {
    this.disposables.push(
      this._onDidChangeTreeData,
      this.store.onDidChangeData(() => this._onDidChangeTreeData.fire()),
      this.processManager.onDidChangeProcesses(() => this._onDidChangeTreeData.fire()),
    );
  }

  public getTreeItem(element: WorktreeTreeElement): vscode.TreeItem {
    return element;
  }

  public getChildren(element?: WorktreeTreeElement): WorktreeTreeElement[] {
    const repos = this.store.getRepositories();

    if (!element) {
      if (repos.length === 0) {
        return [];
      }
      const actionNode = new ActionTreeNode(
        this.workspaceSyncService.getActiveCodeWorkspaceUri()?.fsPath,
        getConfig().autoSyncCodeWorkspace,
      );
      if (repos.length === 1) {
        const onlyRepo = repos[0];
        const autoExpand = onlyRepo.worktrees.length === 1;
        return [
          actionNode,
          ...onlyRepo.worktrees.map(
            (wt) =>
              new WorktreeTreeNode(
                wt,
                this.processManager.getRunningCountForWorktree(wt.path),
                autoExpand,
              ),
          ),
        ];
      }
      return [actionNode, ...repos.map((repo) => new RepoTreeNode(repo))];
    }

    if (element.kind === 'repo') {
      const autoExpand = element.repo.worktrees.length === 1;
      return element.repo.worktrees.map(
        (wt) =>
          new WorktreeTreeNode(
            wt,
            this.processManager.getRunningCountForWorktree(wt.path),
            autoExpand,
          ),
      );
    }

    if (element.kind === 'worktree') {
      const wt = element.worktree;
      if (!wt.packageJson.exists) {
        return [
          new InfoTreeNode(
            `info:${wt.path}:missing-pkg`,
            'No package.json found',
            wt.path,
            'warning',
          ),
        ];
      }
      if (wt.packageJson.error) {
        return [
          new InfoTreeNode(
            `info:${wt.path}:pkg-error`,
            'Failed to parse package.json',
            wt.packageJson.error,
            'error',
          ),
        ];
      }
      if (wt.scripts.length === 0) {
        return [
          new InfoTreeNode(
            `info:${wt.path}:no-scripts`,
            'No scripts defined in package.json',
            '',
            'info',
          ),
        ];
      }

      return wt.scripts.map(
        (script) =>
          new ScriptTreeNode(
            wt,
            script,
            this.processManager.isRunning(wt.path, script.name),
          ),
      );
    }

    return [];
  }

  public dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
