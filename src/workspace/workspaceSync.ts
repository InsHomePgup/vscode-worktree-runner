import * as path from 'node:path';
import { applyEdits, modify, parse } from 'jsonc-parser';
import { normalizeFsPath } from '../git/worktreeDiscovery';
import type { DiscoveredWorktree } from '../types';

export interface WorkspaceFolderEntry {
  name?: string;
  path: string;
}

export interface SyncWorkspaceOptions {
  includeMain: boolean;
  /**
   * Canonical normalized paths of existing folders in the `.code-workspace`
   * that belong to the repositories being synced and should be replaced.
   */
  managedFolderPaths: ReadonlySet<string>;
}

export interface SyncWorkspaceResult {
  content: string;
  changed: boolean;
  addedCount: number;
  removedCount: number;
  keptExternalCount: number;
  totalFolders: number;
  syncedFolderPaths: string[];
}

function formatRelativeFolderPath(workspaceDir: string, targetPath: string): string {
  const rel = path.relative(workspaceDir, targetPath).split(path.sep).join('/');
  if (!rel) {
    return '.';
  }
  if (!rel.startsWith('.')) {
    return `./${rel}`;
  }
  return rel;
}

function areFolderListsEqual(
  existingFolders: WorkspaceFolderEntry[],
  nextFolders: WorkspaceFolderEntry[],
): boolean {
  if (existingFolders.length !== nextFolders.length) {
    return false;
  }

  for (let index = 0; index < existingFolders.length; index += 1) {
    const existingEntry = existingFolders[index];
    const nextEntry = nextFolders[index];
    if (existingEntry.path !== nextEntry.path || existingEntry.name !== nextEntry.name) {
      return false;
    }
  }

  return true;
}

/**
 * Compute updated `.code-workspace` JSONC content by updating only the `folders`
 * property while preserving comments, formatting, `tasks`, `settings`, and unrelated folders.
 */
export function computeSyncedWorkspaceContent(
  existingContent: string,
  worktrees: DiscoveredWorktree[],
  workspaceFilePath: string,
  options: SyncWorkspaceOptions,
): SyncWorkspaceResult {
  const workspaceDir = path.dirname(workspaceFilePath);
  const parsed = (parse(existingContent) ?? {}) as {
    folders?: WorkspaceFolderEntry[];
  };
  const existingFolders = Array.isArray(parsed.folders) ? parsed.folders : [];

  const externalFolders: WorkspaceFolderEntry[] = [];
  const previousManagedPaths = new Set<string>();

  for (const folder of existingFolders) {
    if (!folder || typeof folder.path !== 'string') {
      continue;
    }
    const resolved = normalizeFsPath(path.resolve(workspaceDir, folder.path));
    if (options.managedFolderPaths.has(resolved)) {
      previousManagedPaths.add(resolved);
    } else {
      externalFolders.push(folder);
    }
  }

  const targetWorktrees = worktrees.filter(
    (worktree) => !worktree.bare && !worktree.prunable && (options.includeMain || !worktree.isMain),
  );

  const syncedFolderPaths = targetWorktrees.map((worktree) => normalizeFsPath(worktree.path));
  const nextManagedPaths = new Set(syncedFolderPaths);

  let addedCount = 0;
  for (const folderPath of nextManagedPaths) {
    if (!previousManagedPaths.has(folderPath)) {
      addedCount += 1;
    }
  }

  let removedCount = 0;
  for (const folderPath of previousManagedPaths) {
    if (!nextManagedPaths.has(folderPath)) {
      removedCount += 1;
    }
  }

  const syncedFolders: WorkspaceFolderEntry[] = targetWorktrees.map((worktree) => ({
    name: worktree.label,
    path: formatRelativeFolderPath(workspaceDir, worktree.path),
  }));

  const nextFolders: WorkspaceFolderEntry[] = [...syncedFolders, ...externalFolders];

  if (areFolderListsEqual(existingFolders, nextFolders)) {
    return {
      content: existingContent,
      changed: false,
      addedCount: 0,
      removedCount: 0,
      keptExternalCount: externalFolders.length,
      totalFolders: nextFolders.length,
      syncedFolderPaths,
    };
  }

  const edits = modify(existingContent, ['folders'], nextFolders, {
    formattingOptions: {
      insertSpaces: true,
      tabSize: 2,
      eol: existingContent.includes('\r\n') ? '\r\n' : '\n',
    },
  });

  const updatedContent = applyEdits(existingContent, edits);

  return {
    content: updatedContent,
    changed: updatedContent !== existingContent,
    addedCount,
    removedCount,
    keptExternalCount: externalFolders.length,
    totalFolders: nextFolders.length,
    syncedFolderPaths,
  };
}
