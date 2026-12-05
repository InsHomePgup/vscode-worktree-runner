import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { parse } from 'jsonc-parser';
import { getConfig } from '../config';
import { normalizeFsPath, resolveGitCommonDir } from '../git/worktreeDiscovery';
import type { WorktreeStateStore } from '../state/worktreeStateStore';
import type { RepoGroup } from '../types';
import { computeSyncedWorkspaceContent, type SyncWorkspaceResult } from './workspaceSync';

const SYNCED_FOLDERS_STATE_KEY = 'worktreeRunner.syncedWorkspaceFolders';

/**
 * Coordinates interactive and automatic synchronization of `.code-workspace`
 * folders with discovered Git worktrees, remembering previously synced paths
 * so removed worktrees can be cleaned up without touching external folders.
 */
export class WorkspaceSyncService {
  private syncInFlight = false;

  constructor(
    private readonly workspaceState: vscode.Memento,
    private readonly output: vscode.OutputChannel,
  ) {}

  public getActiveCodeWorkspaceUri(): vscode.Uri | undefined {
    const current = vscode.workspace.workspaceFile;
    if (current && current.scheme === 'file' && current.fsPath.endsWith('.code-workspace')) {
      return current;
    }
    return undefined;
  }

  public async resolveWorkspaceFileForInteractiveSync(): Promise<vscode.Uri | undefined> {
    const activeUri = this.getActiveCodeWorkspaceUri();
    if (activeUri) {
      return activeUri;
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

  public async syncInteractive(store: WorktreeStateStore): Promise<void> {
    const repos = store.getRepositories();
    if (repos.length === 0) {
      void vscode.window.showInformationMessage('No Git repositories found to sync.');
      return;
    }

    const workspaceUri = await this.resolveWorkspaceFileForInteractiveSync();
    if (!workspaceUri) {
      return;
    }

    await this.syncWorkspaceFile(workspaceUri, repos, { silent: false });
  }

  public async syncActiveIfEnabled(store: WorktreeStateStore): Promise<void> {
    if (!getConfig().autoSyncCodeWorkspace) {
      return;
    }

    const workspaceUri = this.getActiveCodeWorkspaceUri();
    if (!workspaceUri) {
      return;
    }

    const repos = store.getRepositories();
    if (repos.length === 0) {
      return;
    }

    try {
      await this.syncWorkspaceFile(workspaceUri, repos, { silent: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.output.appendLine(`[workspace-sync] Auto-sync failed: ${message}`);
    }
  }

  public async syncWorkspaceFile(
    workspaceUri: vscode.Uri,
    repos: readonly RepoGroup[],
    options: { silent: boolean },
  ): Promise<SyncWorkspaceResult | undefined> {
    if (this.syncInFlight) {
      return undefined;
    }

    this.syncInFlight = true;
    try {
      const normalizedWorkspacePath = normalizeFsPath(workspaceUri.fsPath);
      const existingContent = await fs.readFile(workspaceUri.fsPath, 'utf8');
      const workspaceDir = path.dirname(workspaceUri.fsPath);
      const repoCommonDirs = new Set(repos.map((repo) => repo.commonDir));

      const managedFolderPaths = new Set<string>();
      for (const worktree of repos.flatMap((repo) => repo.worktrees)) {
        managedFolderPaths.add(normalizeFsPath(worktree.path));
      }

      for (const trackedPath of this.getTrackedFolderPaths(normalizedWorkspacePath)) {
        managedFolderPaths.add(trackedPath);
      }

      const parsed = (parse(existingContent) ?? {}) as {
        folders?: Array<{ path?: string }>;
      };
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
      const allWorktrees = repos.flatMap((repo) => repo.worktrees);
      const result = computeSyncedWorkspaceContent(
        existingContent,
        allWorktrees,
        workspaceUri.fsPath,
        {
          includeMain: config.workspaceSyncIncludeMain,
          managedFolderPaths,
        },
      );

      await this.saveTrackedFolderPaths(normalizedWorkspacePath, result.syncedFolderPaths);

      if (result.changed) {
        await fs.writeFile(workspaceUri.fsPath, result.content, 'utf8');
        const summary = `Synced ${path.basename(workspaceUri.fsPath)}: ${result.totalFolders} folder(s) total (+${result.addedCount} / -${result.removedCount}, kept ${result.keptExternalCount} external).`;
        this.output.appendLine(`[workspace-sync] ${summary}`);
        if (!options.silent) {
          void vscode.window.showInformationMessage(summary);
        }
      } else if (!options.silent) {
        void vscode.window.showInformationMessage(
          `${path.basename(workspaceUri.fsPath)} is already up to date (${result.totalFolders} folder(s)).`,
        );
      }

      return result;
    } finally {
      this.syncInFlight = false;
    }
  }

  private getTrackedFolderPaths(workspaceFilePath: string): string[] {
    const stateMap = this.workspaceState.get<Record<string, string[]>>(
      SYNCED_FOLDERS_STATE_KEY,
      {},
    );
    const entries = stateMap[workspaceFilePath];
    return Array.isArray(entries) ? entries : [];
  }

  private async saveTrackedFolderPaths(
    workspaceFilePath: string,
    folderPaths: string[],
  ): Promise<void> {
    const current = this.workspaceState.get<Record<string, string[]>>(
      SYNCED_FOLDERS_STATE_KEY,
      {},
    );
    const nextMap = {
      ...current,
      [workspaceFilePath]: folderPaths,
    };
    await this.workspaceState.update(SYNCED_FOLDERS_STATE_KEY, nextMap);
  }
}
