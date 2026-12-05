import { execFile } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { promisify } from 'node:util';
import type {
  DiscoveredRepo,
  DiscoveredWorktree,
  DiscoveryResult,
  EmptyDiscoveryReason,
  WorktreeRaw,
} from '../types';

const execFileAsync = promisify(execFile);

const WSL_UNC_PATH_RE =
  /^(?:(?:\\\\|\/\/)\?(?:\\|\/)UNC(?:\\|\/)|(?:\\\\|\/\/))(?:wsl\.localhost|wsl\$)(?:\\|\/)[^\\/]+/i;

export type GitRunner = (cwd: string, args: string[]) => Promise<string>;

export interface GitDiscoveryOptions {
  log?: (message: string) => void;
  runGit?: GitRunner;
  workspaceFilePath?: string;
}

type GitErrorKind = 'notRepo' | 'dubiousOwnership' | 'gitNotFound' | 'gitError';

/**
 * Return true if `targetPath` points into a WSL distribution via a Windows UNC path
 * (`\\wsl.localhost\...`, `\\wsl$\...`, forward-slash, or `\\?\UNC\...` variants).
 */
export function isWslUncPath(targetPath: string): boolean {
  return Boolean(targetPath) && WSL_UNC_PATH_RE.test(targetPath);
}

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

function extractExecErrorText(error: unknown): { code?: string; text: string } {
  if (error && typeof error === 'object') {
    const err = error as { code?: unknown; stderr?: unknown; message?: unknown };
    const parts: string[] = [];
    if (typeof err.stderr === 'string' && err.stderr.trim()) {
      parts.push(err.stderr.trim());
    } else if (Buffer.isBuffer(err.stderr)) {
      const stderrText = err.stderr.toString('utf8').trim();
      if (stderrText) {
        parts.push(stderrText);
      }
    }
    if (typeof err.message === 'string' && err.message.trim()) {
      parts.push(err.message.trim());
    }
    return {
      code: typeof err.code === 'string' ? err.code : undefined,
      text: parts.join(' | ') || String(error),
    };
  }
  return { text: String(error) };
}

function classifyGitError(error: unknown): GitErrorKind {
  const { code, text } = extractExecErrorText(error);
  if (code === 'ENOENT' || /\bENOENT\b/.test(text)) {
    return 'gitNotFound';
  }
  if (/dubious ownership/i.test(text)) {
    return 'dubiousOwnership';
  }
  if (/not a git repository/i.test(text)) {
    return 'notRepo';
  }
  return 'gitError';
}

async function runGit(
  cwd: string,
  args: string[],
  options?: GitDiscoveryOptions,
): Promise<string> {
  if (options?.runGit) {
    return options.runGit(cwd, args);
  }

  const { stdout } = await execFileAsync('git', args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 4 * 1024 * 1024,
    windowsHide: true,
  });
  return stdout;
}

async function resolveGitCommonDirDetailed(
  cwd: string,
  options?: GitDiscoveryOptions,
): Promise<{ commonDir?: string; errorKind?: GitErrorKind }> {
  try {
    const raw = (await runGit(cwd, ['rev-parse', '--git-common-dir'], options)).trim();
    if (!raw) {
      return {};
    }
    // Git returns relative '.git' in the main worktree and an absolute path in linked worktrees.
    const resolved = path.resolve(cwd, raw);
    return { commonDir: normalizeFsPath(resolved) };
  } catch (error) {
    const errorKind = classifyGitError(error);
    if (errorKind !== 'notRepo') {
      const { text } = extractExecErrorText(error);
      options?.log?.(`[discovery] Git error in "${cwd}": ${text}`);
    }
    return { errorKind };
  }
}

/**
 * Resolve the canonical shared `.git` directory for a folder, returning undefined
 * if the folder is not inside a Git repository.
 */
export async function resolveGitCommonDir(
  cwd: string,
  options?: GitDiscoveryOptions,
): Promise<string | undefined> {
  const result = await resolveGitCommonDirDetailed(cwd, options);
  return result.commonDir;
}

/**
 * List all Git worktrees for the repository containing `cwd`.
 */
export async function listGitWorktrees(
  cwd: string,
  options?: GitDiscoveryOptions,
): Promise<WorktreeRaw[]> {
  const stdout = await runGit(cwd, ['worktree', 'list', '--porcelain'], options);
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

function resolveEmptyDiscoveryReason(
  folderPaths: string[],
  errorKinds: Set<GitErrorKind>,
  workspaceFilePath?: string,
): EmptyDiscoveryReason {
  if (
    (workspaceFilePath && isWslUncPath(workspaceFilePath)) ||
    folderPaths.some((folderPath) => isWslUncPath(folderPath))
  ) {
    return 'wslUnc';
  }
  if (errorKinds.has('gitNotFound')) {
    return 'gitNotFound';
  }
  if (errorKinds.has('dubiousOwnership')) {
    return 'dubiousOwnership';
  }
  if (errorKinds.has('gitError')) {
    return 'gitError';
  }
  return 'none';
}

/**
 * Discover and deduplicate Git repositories across workspace folder paths,
 * returning an empty-state diagnostic reason if no repositories are found.
 */
export async function discoverRepositoriesDetailed(
  folderPaths: string[],
  options?: GitDiscoveryOptions,
): Promise<DiscoveryResult> {
  const seenCommonDirs = new Map<string, string>();
  const errorKinds = new Set<GitErrorKind>();

  for (const folderPath of folderPaths) {
    if (!folderPath) {
      continue;
    }
    const result = await resolveGitCommonDirDetailed(folderPath, options);
    if (result.commonDir && !seenCommonDirs.has(result.commonDir)) {
      seenCommonDirs.set(result.commonDir, folderPath);
    } else if (result.errorKind) {
      errorKinds.add(result.errorKind);
    }
  }

  const repos: DiscoveredRepo[] = [];

  for (const [commonDir, sampleFolder] of seenCommonDirs.entries()) {
    let rawWorktrees: WorktreeRaw[];
    try {
      rawWorktrees = await listGitWorktrees(sampleFolder, options);
    } catch (error) {
      const errorKind = classifyGitError(error);
      errorKinds.add(errorKind);
      const { text } = extractExecErrorText(error);
      options?.log?.(`[discovery] Failed to list worktrees for "${sampleFolder}": ${text}`);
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

  const emptyReason =
    repos.length > 0
      ? 'none'
      : resolveEmptyDiscoveryReason(folderPaths, errorKinds, options?.workspaceFilePath);

  return { repos, emptyReason };
}

/**
 * Discover and deduplicate Git repositories across a list of workspace folder paths.
 */
export async function discoverRepositories(
  folderPaths: string[],
  options?: GitDiscoveryOptions,
): Promise<DiscoveredRepo[]> {
  const { repos } = await discoverRepositoriesDetailed(folderPaths, options);
  return repos;
}
