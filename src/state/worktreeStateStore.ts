import * as vscode from 'vscode';
import { getConfig, getPinnedScriptsForWorktree } from '../config';
import { discoverRepositories } from '../git/worktreeDiscovery';
import { detectPackageManager, hasNodeModules } from '../pm/packageManagerDetector';
import { readPackageJson, sortScripts } from '../scripts/packageJsonReader';
import type { RepoGroup, WorktreeItemData } from '../types';

const REFRESH_DEBOUNCE_MS = 300;

/**
 * Coordinates Git worktree discovery, package.json reading, package manager detection,
 * and filesystem / workspace watchers.
 */
export class WorktreeStateStore implements vscode.Disposable {
  private readonly _onDidChangeData = new vscode.EventEmitter<void>();
  public readonly onDidChangeData = this._onDidChangeData.event;

  private repos: RepoGroup[] = [];
  private refreshTimer: ReturnType<typeof setTimeout> | undefined;
  private refreshInFlight: Promise<void> | undefined;
  private pendingRefresh = false;

  private readonly disposables: vscode.Disposable[] = [];
  private readonly repoWatchers = new Map<string, vscode.Disposable>();

  constructor(private readonly output: vscode.OutputChannel) {
    this.disposables.push(
      this._onDidChangeData,
      vscode.workspace.onDidChangeWorkspaceFolders(() => this.scheduleRefresh()),
      vscode.workspace.onDidChangeConfiguration((e) => {
        if (e.affectsConfiguration('worktreeRunner')) {
          this.scheduleRefresh();
        }
      }),
    );

    const pkgWatcher = vscode.workspace.createFileSystemWatcher('**/package.json');
    const onPkgChange = (uri: vscode.Uri) => {
      if (uri.fsPath.includes('/node_modules/') || uri.fsPath.includes('\\node_modules\\')) {
        return;
      }
      this.scheduleRefresh();
    };
    this.disposables.push(
      pkgWatcher,
      pkgWatcher.onDidCreate(onPkgChange),
      pkgWatcher.onDidChange(onPkgChange),
      pkgWatcher.onDidDelete(onPkgChange),
    );
  }

  public getRepositories(): readonly RepoGroup[] {
    return this.repos;
  }

  public getAllWorktrees(): WorktreeItemData[] {
    return this.repos.flatMap((repo) => repo.worktrees);
  }

  public scheduleRefresh(): void {
    if (this.refreshTimer) {
      clearTimeout(this.refreshTimer);
    }
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = undefined;
      void this.refresh();
    }, REFRESH_DEBOUNCE_MS);
  }

  public async refresh(): Promise<void> {
    if (this.refreshInFlight) {
      this.pendingRefresh = true;
      return this.refreshInFlight;
    }

    this.refreshInFlight = this.doRefresh().finally(() => {
      this.refreshInFlight = undefined;
      if (this.pendingRefresh) {
        this.pendingRefresh = false;
        void this.refresh();
      }
    });

    return this.refreshInFlight;
  }

  private async doRefresh(): Promise<void> {
    const folders = (vscode.workspace.workspaceFolders ?? [])
      .filter((f) => f.uri.scheme === 'file')
      .map((f) => f.uri.fsPath);

    const config = getConfig();
    const discoveredRepos = await discoverRepositories(folders);

    this.reconcileRepoWatchers(discoveredRepos.map((r) => r.commonDir));

    const nextRepos: RepoGroup[] = discoveredRepos.map((repo) => {
      const worktrees: WorktreeItemData[] = repo.worktrees.map((wt) => {
        const packageJson = readPackageJson(wt.path);
        const packageManager = detectPackageManager({
          targetDir: wt.path,
          stopDir: wt.path,
          override: config.packageManagerOverride,
          defaultPm: config.defaultPackageManager,
        });
        const nodeModulesPresent =
          packageManager.name === 'deno' ? true : hasNodeModules(wt.path, wt.path);
        const pinnedScripts = getPinnedScriptsForWorktree(config, wt.path, wt.label);
        const scripts = sortScripts(packageJson.scripts, {
          preferredScripts: config.preferredScripts,
          pinnedScripts,
        });

        return {
          ...wt,
          repoCommonDir: repo.commonDir,
          repoName: repo.name,
          packageJson,
          packageManager,
          hasNodeModules: nodeModulesPresent,
          scripts,
        };
      });

      return {
        commonDir: repo.commonDir,
        mainWorktreePath: repo.mainWorktreePath,
        name: repo.name,
        worktrees,
      };
    });

    this.repos = nextRepos;
    this.output.appendLine(
      `[discovery] Found ${nextRepos.length} repo(s), ${this.getAllWorktrees().length} worktree(s).`,
    );
    this._onDidChangeData.fire();
  }

  private reconcileRepoWatchers(commonDirs: string[]): void {
    const activeSet = new Set(commonDirs);

    for (const [dir, watcher] of this.repoWatchers.entries()) {
      if (!activeSet.has(dir)) {
        watcher.dispose();
        this.repoWatchers.delete(dir);
      }
    }

    for (const dir of commonDirs) {
      if (this.repoWatchers.has(dir)) {
        continue;
      }
      const pattern = new vscode.RelativePattern(vscode.Uri.file(dir), '{HEAD,worktrees/**}');
      const watcher = vscode.workspace.createFileSystemWatcher(pattern);
      const onGitChange = () => this.scheduleRefresh();
      const combined = vscode.Disposable.from(
        watcher,
        watcher.onDidCreate(onGitChange),
        watcher.onDidChange(onGitChange),
        watcher.onDidDelete(onGitChange),
      );
      this.repoWatchers.set(dir, combined);
    }
  }

  public dispose(): void {
    if (this.refreshTimer) {
      clearTimeout(this.refreshTimer);
      this.refreshTimer = undefined;
    }
    for (const watcher of this.repoWatchers.values()) {
      watcher.dispose();
    }
    this.repoWatchers.clear();
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
