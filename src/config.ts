import * as vscode from 'vscode';
import type {
  PackageManagerName,
  PackageManagerOverride,
  WorktreeRunnerConfig,
} from './types';

const SECTION = 'worktreeRunner';

const DEFAULT_PREFERRED_SCRIPTS = ['dev', 'serve', 'start', 'preview', 'build', 'test'];

/**
 * Read the current `worktreeRunner.*` configuration from VS Code settings.
 */
export function getConfig(): WorktreeRunnerConfig {
  const cfg = vscode.workspace.getConfiguration(SECTION);
  return {
    defaultPackageManager: cfg.get<PackageManagerName>('defaultPackageManager', 'npm'),
    packageManagerOverride: cfg.get<PackageManagerOverride>('packageManagerOverride', 'auto'),
    preferredScripts: cfg.get<string[]>('preferredScripts', DEFAULT_PREFERRED_SCRIPTS),
    pinnedScripts: cfg.get<Record<string, string[]>>('pinnedScripts', {}),
    checkNodeModulesBeforeRun: cfg.get<boolean>('checkNodeModulesBeforeRun', true),
    revealTerminalOnRun: cfg.get<boolean>('revealTerminalOnRun', true),
    workspaceSyncIncludeMain: cfg.get<boolean>('workspaceSyncIncludeMain', true),
    workspaceSyncPruneMissingFolders: cfg.get<boolean>('workspaceSyncPruneMissingFolders', true),
    autoSyncCodeWorkspace: cfg.get<boolean>('autoSyncCodeWorkspace', false),
  };
}

/**
 * Resolve all pinned script names for a worktree, merging global (`*`),
 * label-based, and path-based entries in order.
 */
export function getPinnedScriptsForWorktree(
  config: WorktreeRunnerConfig,
  worktreePath: string,
  worktreeLabel: string,
): string[] {
  const result: string[] = [];
  const seen = new Set<string>();

  for (const key of ['*', worktreeLabel, worktreePath]) {
    const entries = config.pinnedScripts[key];
    if (!Array.isArray(entries)) {
      continue;
    }
    for (const item of entries) {
      if (typeof item === 'string' && !seen.has(item)) {
        seen.add(item);
        result.push(item);
      }
    }
  }

  return result;
}

/**
 * Pin or unpin a script for a worktree key (defaults to branch/worktree label for portability).
 */
export async function togglePinScript(
  worktreeKey: string,
  scriptName: string,
  pin: boolean,
  worktreePathFallback?: string,
): Promise<void> {
  const cfg = vscode.workspace.getConfiguration(SECTION);
  const current = { ...cfg.get<Record<string, string[]>>('pinnedScripts', {}) };

  const targetKeys = new Set<string>([worktreeKey]);
  if (!pin && worktreePathFallback) {
    targetKeys.add(worktreePathFallback);
  }

  if (pin) {
    const existing = Array.isArray(current[worktreeKey]) ? [...current[worktreeKey]] : [];
    if (!existing.includes(scriptName)) {
      existing.push(scriptName);
    }
    current[worktreeKey] = existing;
  } else {
    for (const key of targetKeys) {
      const existing = current[key];
      if (!Array.isArray(existing)) {
        continue;
      }
      const next = existing.filter((s) => s !== scriptName);
      if (next.length === 0) {
        delete current[key];
      } else {
        current[key] = next;
      }
    }
  }

  const target =
    vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders.length > 0
      ? vscode.ConfigurationTarget.Workspace
      : vscode.ConfigurationTarget.Global;

  await cfg.update('pinnedScripts', current, target);
}
