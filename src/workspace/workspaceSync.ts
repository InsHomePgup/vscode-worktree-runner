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
  addedCount: number;
  removedCount: number;
  keptExternalCount: number;
  totalFolders: number;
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
  let previousManagedCount = 0;

  for (const folder of existingFolders) {
    if (!folder || typeof folder.path !== 'string') {
      continue;
    }
    const resolved = normalizeFsPath(path.resolve(workspaceDir, folder.path));
    if (options.managedFolderPaths.has(resolved)) {
      previousManagedCount += 1;
    } else {
      externalFolders.push(folder);
    }
  }

  const targetWorktrees = worktrees.filter(
    (wt) => !wt.bare && (options.includeMain || !wt.isMain),
  );

  const syncedFolders: WorkspaceFolderEntry[] = targetWorktrees.map((wt) => ({
    name: wt.label,
    path: formatRelativeFolderPath(workspaceDir, wt.path),
  }));

  const nextFolders: WorkspaceFolderEntry[] = [...syncedFolders, ...externalFolders];

  const edits = modify(existingContent, ['folders'], nextFolders, {
    formattingOptions: {
      insertSpaces: true,
      tabSize: 2,
      eol: existingContent.includes('\r\n') ? '\r\n' : '\n',
    },
  });

  const updatedContent = applyEdits(existingContent, edits);
  const delta = syncedFolders.length - previousManagedCount;

  return {
    content: updatedContent,
    addedCount: delta > 0 ? delta : 0,
    removedCount: delta < 0 ? -delta : 0,
    keptExternalCount: externalFolders.length,
    totalFolders: nextFolders.length,
  };
}
