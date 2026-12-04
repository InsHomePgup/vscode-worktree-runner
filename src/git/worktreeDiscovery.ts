import { execFile } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { promisify } from 'node:util';
import type { DiscoveredRepo, DiscoveredWorktree, WorktreeRaw } from '../types';

const execFileAsync = promisify(execFile);

/**
 * Normalize a filesystem path to its canonical realpath where possible,
 * stripping any trailing path separator (except filesystem roots).
 */
export function normalizeFsPath(targetPath: string): string {
  let resolved: string;
  try {
    resolved = fs.realpathSync(targetPath);
  } catch {
    resolved = path.resolve(targetPath);
  }

  const root = path.parse(resolved).root;
  if (resolved.length > root.length && resolved.endsWith(path.sep)) {
    return resolved.slice(0, -1);
  }
  return resolved;
}

/**
 * Parse `git worktree list --porcelain` stdout into structured worktree entries.
 */
export function parseWorktreeListPorcelain(output: string): WorktreeRaw[] {
  const entries: WorktreeRaw[] = [];
  const normalized = output.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');

  let current: WorktreeRaw | undefined;

  const flush = () => {
    if (current && current.path) {
      entries.push(current);
    }
    current = undefined;
  };

  for (const line of lines) {
    if (line.trim() === '') {
      flush();
      continue;
    }

    if (line.startsWith('worktree ')) {
      flush();
      current = {
        path: line.slice('worktree '.length),
        head: '',
        detached: false,
        bare: false,
        locked: false,
        prunable: false,
      };
      continue;
    }

    if (!current) {
      continue;
    }

    if (line.startsWith('HEAD ')) {
      current.head = line.slice('HEAD '.length).trim();
    } else if (line.startsWith('branch ')) {
      const ref = line.slice('branch '.length).trim();
      current.branch = ref.startsWith('refs/heads/') ? ref.slice('refs/heads/'.length) : ref;
    } else if (line === 'detached') {
      current.detached = true;
    } else if (line === 'bare') {
      current.bare = true;
    } else if (line === 'locked') {
      current.locked = true;
    } else if (line.startsWith('locked ')) {
      current.locked = true;
      current.lockedReason = line.slice('locked '.length).trim();
    } else if (line === 'prunable') {
      current.prunable = true;
    } else if (line.startsWith('prunable ')) {
      current.prunable = true;
      current.prunableReason = line.slice('prunable '.length).trim();
    }
  }

  flush();
  return entries;
}

async function runGit(cwd: string, args: string[]): Promise<string> {
  const { stdout } = await execFileAsync('git', args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 4 * 1024 * 1024,
  });
  return stdout;
}

/**
 * Resolve the canonical shared `.git` directory for a folder, returning undefined
 * if the folder is not inside a Git repository.
 */
export async function resolveGitCommonDir(cwd: string): Promise<string | undefined> {
  try {
    const raw = (await runGit(cwd, ['rev-parse', '--git-common-dir'])).trim();
    if (!raw) {
      return undefined;
    }
    // Git returns relative '.git' in the main worktree and an absolute path in linked worktrees.
    const resolved = path.resolve(cwd, raw);
    return normalizeFsPath(resolved);
  } catch {
    return undefined;
  }
}

/**
 * List all Git worktrees for the repository containing `cwd`.
 */
export async function listGitWorktrees(cwd: string): Promise<WorktreeRaw[]> {
  const stdout = await runGit(cwd, ['worktree', 'list', '--porcelain']);
  return parseWorktreeListPorcelain(stdout).map((entry) => ({
    ...entry,
    path: normalizeFsPath(entry.path),
  }));
}

function hasDirectoryGitEntry(worktreePath: string): boolean {
  try {
    return fs.statSync(path.join(worktreePath, '.git')).isDirectory();
  } catch {
    return false;
  }
}

function formatWorktreeLabel(wt: WorktreeRaw): string {
  if (wt.branch) {
    return wt.branch;
  }
  if (wt.detached) {
    const shortSha = wt.head ? wt.head.slice(0, 7) : 'HEAD';
    return `detached (${shortSha})`;
  }
  return path.basename(wt.path) || wt.path;
}

/**
 * Discover and deduplicate Git repositories across a list of workspace folder paths.
 */
export async function discoverRepositories(folderPaths: string[]): Promise<DiscoveredRepo[]> {
  const seenCommonDirs = new Map<string, string>();

  for (const folderPath of folderPaths) {
    if (!folderPath) {
      continue;
    }
    const commonDir = await resolveGitCommonDir(folderPath);
    if (commonDir && !seenCommonDirs.has(commonDir)) {
      seenCommonDirs.set(commonDir, folderPath);
    }
  }

  const repos: DiscoveredRepo[] = [];

  for (const [commonDir, sampleFolder] of seenCommonDirs.entries()) {
    let rawWorktrees: WorktreeRaw[];
    try {
      rawWorktrees = await listGitWorktrees(sampleFolder);
    } catch {
      continue;
    }

    const nonBare = rawWorktrees.filter((wt) => !wt.bare);
    if (nonBare.length === 0) {
      continue;
    }

    const commonParent = normalizeFsPath(path.dirname(commonDir));
    let mainIndex = nonBare.findIndex(
      (wt) => hasDirectoryGitEntry(wt.path) || wt.path === commonParent,
    );
    if (mainIndex === -1) {
      mainIndex = 0;
    }

    const worktrees: DiscoveredWorktree[] = nonBare.map((wt, index) => ({
      ...wt,
      isMain: index === mainIndex,
      label: formatWorktreeLabel(wt),
    }));

    const mainWorktreePath = worktrees[mainIndex].path;
    repos.push({
      commonDir,
      mainWorktreePath,
      name: path.basename(mainWorktreePath) || mainWorktreePath,
      worktrees,
    });
  }

  return repos;
}
