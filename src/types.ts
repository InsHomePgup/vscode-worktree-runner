export type PackageManagerName = 'npm' | 'pnpm' | 'yarn' | 'bun' | 'deno';

export type PackageManagerOverride = 'auto' | PackageManagerName;

export type PackageManagerDetectionSource =
  | 'override'
  | 'packageManagerField'
  | 'lockfile'
  | 'default';

export interface PackageManagerInfo {
  name: PackageManagerName;
  source: PackageManagerDetectionSource;
  detail: string;
  rootDir: string;
}

export interface WorktreeRaw {
  path: string;
  head: string;
  branch?: string;
  detached: boolean;
  bare: boolean;
  locked: boolean;
  lockedReason?: string;
  prunable: boolean;
  prunableReason?: string;
}

export interface DiscoveredWorktree extends WorktreeRaw {
  isMain: boolean;
  label: string;
}

export interface DiscoveredRepo {
  commonDir: string;
  mainWorktreePath: string;
  name: string;
  worktrees: DiscoveredWorktree[];
}

export interface PackageJsonInfo {
  path: string;
  exists: boolean;
  name?: string;
  packageManager?: string;
  scripts: Record<string, string>;
  error?: string;
}

export interface ScriptInfo {
  name: string;
  command: string;
  isPinned: boolean;
  isPreferred: boolean;
}

export interface WorktreeItemData extends DiscoveredWorktree {
  repoCommonDir: string;
  repoName: string;
  packageJson: PackageJsonInfo;
  packageManager: PackageManagerInfo;
  hasNodeModules: boolean;
  scripts: ScriptInfo[];
}

export interface RepoGroup {
  commonDir: string;
  mainWorktreePath: string;
  name: string;
  worktrees: WorktreeItemData[];
}

export type ProcessStatus = 'running' | 'idle';

export interface RunningProcessInfo {
  key: string;
  worktreePath: string;
  worktreeLabel: string;
  scriptName: string;
  command: string;
  packageManager: PackageManagerName;
  startedAt: number;
}

export type EmptyDiscoveryReason =
  | 'none'
  | 'wslUnc'
  | 'dubiousOwnership'
  | 'gitNotFound'
  | 'gitError';

export interface DiscoveryResult {
  repos: DiscoveredRepo[];
  emptyReason: EmptyDiscoveryReason;
}

export interface WorktreeRunnerConfig {
  defaultPackageManager: PackageManagerName;
  packageManagerOverride: PackageManagerOverride;
  preferredScripts: string[];
  pinnedScripts: Record<string, string[]>;
  checkNodeModulesBeforeRun: boolean;
  revealTerminalOnRun: boolean;
  workspaceSyncIncludeMain: boolean;
  workspaceSyncPruneMissingFolders: boolean;
  autoSyncCodeWorkspace: boolean;
}
