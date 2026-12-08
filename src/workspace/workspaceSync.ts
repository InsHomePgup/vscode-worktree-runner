import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { applyEdits, modify, parse } from 'jsonc-parser';
import { normalizeFsPath, resolveGitCommonDir } from '../git/worktreeDiscovery';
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
  /**
   * Optional canonical normalized paths of existing `.code-workspace` folders
   * whose directories no longer exist on disk and should be pruned during sync.
   */
  missingFolderPaths?: ReadonlySet<string>;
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

export interface InspectWorkspaceFoldersOptions {
  existingContent: string;
  workspaceFilePath: string;
  repoCommonDirs: ReadonlySet<string>;
  initialManagedPaths: ReadonlySet<string>;
  pruneMissingFolders: boolean;
  resolveCommonDir?: (dirPath: string) => Promise<string | undefined>;
  checkDirectoryExists?: (dirPath: string) => Promise<boolean>;
}

/**
 * Return whether `dirPath` exists and is a directory, conservatively preserving
 * folders on transient permission or I/O errors (only treating `ENOENT`/`ENOTDIR` as missing).
 */
export async function directoryExists(
  dirPath: string,
  statFn: typeof fs.stat = fs.stat,
): Promise<boolean> {
  try {
    const stat = await statFn(dirPath);
    return stat.isDirectory();
  } catch (error) {
    const code = (error as NodeJS.ErrnoException | undefined)?.code;
    if (code === 'ENOENT' || code === 'ENOTDIR') {
      return false;
    }
    // Conservatively preserve folders on transient permission or I/O errors.
    return true;
  }
}

/**
 * Inspect existing `.code-workspace` `folders` entries to classify managed repository
 * folders and missing non-existent directories without spawning `git` on missing paths.
 */
export async function inspectExistingWorkspaceFolders(
  options: InspectWorkspaceFoldersOptions,
): Promise<{ managedFolderPaths: Set<string>; missingFolderPaths: Set<string> }> {
  const managedFolderPaths = new Set<string>(options.initialManagedPaths);
  const missingFolderPaths = new Set<string>();

  const parsed = (parse(options.existingContent) ?? {}) as {
    folders?: Array<{ path?: unknown }>;
  };
  if (!Array.isArray(parsed.folders)) {
    return { managedFolderPaths, missingFolderPaths };
  }

  const workspaceDir = path.dirname(options.workspaceFilePath);
  const checkDirectoryExists = options.checkDirectoryExists ?? directoryExists;
  const resolveCommonDir = options.resolveCommonDir ?? resolveGitCommonDir;

  for (const folder of parsed.folders) {
    if (!folder || typeof folder.path !== 'string' || !folder.path) {
      continue;
    }

    const absPath = normalizeFsPath(path.resolve(workspaceDir, folder.path));
    if (managedFolderPaths.has(absPath)) {
      continue;
    }

    const exists = await checkDirectoryExists(absPath);
    if (!exists) {
      if (options.pruneMissingFolders) {
        missingFolderPaths.add(absPath);
      }
      continue;
    }

    const commonDir = await resolveCommonDir(absPath);
    if (commonDir && options.repoCommonDirs.has(commonDir)) {
      managedFolderPaths.add(absPath);
    }
  }

  return { managedFolderPaths, missingFolderPaths };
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
  let prunedMissingCount = 0;

  for (const folder of existingFolders) {
    if (!folder || typeof folder.path !== 'string') {
      continue;
    }
    const resolved = normalizeFsPath(path.resolve(workspaceDir, folder.path));
    if (options.managedFolderPaths.has(resolved)) {
      previousManagedPaths.add(resolved);
    } else if (options.missingFolderPaths?.has(resolved)) {
      prunedMissingCount += 1;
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

  let removedCount = prunedMissingCount;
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
