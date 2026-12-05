import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  discoverRepositories,
  discoverRepositoriesDetailed,
  isWslUncPath,
  normalizeFsPath,
  parseWorktreeListPorcelain,
  resolveGitCommonDir,
} from '../src/git/worktreeDiscovery';

const tempDirs: string[] = [];

function createTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('parseWorktreeListPorcelain', () => {
  it('parses main, linked, detached, bare, locked, and prunable entries including CRLF', () => {
    const sample = [
      'worktree /repo/main',
      'HEAD 1111111111111111111111111111111111111111',
      'branch refs/heads/main',
      '',
      'worktree /repo/feature with spaces',
      'HEAD 2222222222222222222222222222222222222222',
      'branch refs/heads/feat/my-branch',
      'locked on portable drive',
      '',
      'worktree /repo/detached-wt',
      'HEAD 3333333333333333333333333333333333333333',
      'detached',
      'prunable gitdir file points to non-existent location',
      '',
      'worktree /repo/bare.git',
      'bare',
    ].join('\r\n');

    const parsed = parseWorktreeListPorcelain(sample);
    expect(parsed).toHaveLength(4);

    expect(parsed[0]).toEqual({
      path: '/repo/main',
      head: '1111111111111111111111111111111111111111',
      branch: 'main',
      detached: false,
      bare: false,
      locked: false,
      prunable: false,
    });

    expect(parsed[1]).toEqual({
      path: '/repo/feature with spaces',
      head: '2222222222222222222222222222222222222222',
      branch: 'feat/my-branch',
      detached: false,
      bare: false,
      locked: true,
      lockedReason: 'on portable drive',
      prunable: false,
    });

    expect(parsed[2]).toEqual({
      path: '/repo/detached-wt',
      head: '3333333333333333333333333333333333333333',
      detached: true,
      bare: false,
      locked: false,
      prunable: true,
      prunableReason: 'gitdir file points to non-existent location',
    });

    expect(parsed[3]).toEqual({
      path: '/repo/bare.git',
      head: '',
      detached: false,
      bare: true,
      locked: false,
      prunable: false,
    });
  });

  it('handles locked and prunable flags without reasons', () => {
    const sample = [
      'worktree /repo/wt',
      'HEAD abcdef1234567890',
      'branch refs/heads/dev',
      'locked',
      'prunable',
      '',
    ].join('\n');

    const [wt] = parseWorktreeListPorcelain(sample);
    expect(wt.locked).toBe(true);
    expect(wt.lockedReason).toBeUndefined();
    expect(wt.prunable).toBe(true);
    expect(wt.prunableReason).toBeUndefined();
  });
});

describe('discoverRepositories with real git worktrees', () => {
  it('deduplicates main and linked worktrees sharing the same git-common-dir', async () => {
    const root = createTempDir('wtr-git-');
    const mainDir = path.join(root, 'repo-main');
    const featDir = path.join(root, 'repo-feat');
    const nonGitDir = path.join(root, 'not-a-repo');

    fs.mkdirSync(mainDir);
    fs.mkdirSync(nonGitDir);

    execFileSync('git', ['init', '-b', 'main'], { cwd: mainDir });
    execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: mainDir });
    execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: mainDir });
    fs.writeFileSync(path.join(mainDir, 'README.md'), '# test\n');
    execFileSync('git', ['add', 'README.md'], { cwd: mainDir });
    execFileSync('git', ['commit', '-m', 'init'], { cwd: mainDir });
    execFileSync('git', ['worktree', 'add', '-b', 'feat/demo', featDir], { cwd: mainDir });

    const mainCommon = await resolveGitCommonDir(mainDir);
    const featCommon = await resolveGitCommonDir(featDir);
    const nonGitCommon = await resolveGitCommonDir(nonGitDir);

    expect(mainCommon).toBeDefined();
    expect(mainCommon).toBe(featCommon);
    expect(nonGitCommon).toBeUndefined();

    const repos = await discoverRepositories([mainDir, featDir, nonGitDir]);
    expect(repos).toHaveLength(1);
    expect(repos[0].name).toBe('repo-main');
    expect(repos[0].worktrees).toHaveLength(2);

    const mainWt = repos[0].worktrees.find((w) => w.isMain);
    const featWt = repos[0].worktrees.find((w) => !w.isMain);
    expect(mainWt?.path).toBe(normalizeFsPath(mainDir));
    expect(mainWt?.label).toBe('main');
    expect(featWt?.path).toBe(normalizeFsPath(featDir));
    expect(featWt?.label).toBe('feat/demo');

    const detailed = await discoverRepositoriesDetailed([mainDir, featDir, nonGitDir]);
    expect(detailed.repos).toHaveLength(1);
    expect(detailed.emptyReason).toBe('none');
  });
});

describe('isWslUncPath', () => {
  it('detects wsl.localhost, wsl$, forward-slash, and extended UNC variants', () => {
    expect(isWslUncPath('\\\\wsl.localhost\\Debian\\home\\user\\project')).toBe(true);
    expect(isWslUncPath('\\\\wsl$\\Ubuntu\\home\\user')).toBe(true);
    expect(isWslUncPath('//wsl.localhost/Debian/home/user')).toBe(true);
    expect(isWslUncPath('//wsl$/Ubuntu-22.04/srv')).toBe(true);
    expect(isWslUncPath('\\\\?\\UNC\\WSL.LOCALHOST\\Debian\\home\\user')).toBe(true);
    expect(isWslUncPath('\\\\?\\unc\\wsl$\\Ubuntu\\home\\user')).toBe(true);
  });

  it('returns false for non-WSL UNC, Windows drive, POSIX, and empty paths', () => {
    expect(isWslUncPath('\\\\fileserver\\share\\repo')).toBe(false);
    expect(isWslUncPath('C:\\Users\\dev\\repo')).toBe(false);
    expect(isWslUncPath('/home/user/project')).toBe(false);
    expect(isWslUncPath('')).toBe(false);
  });
});

describe('discoverRepositoriesDetailed empty reasons', () => {
  it('returns wslUnc when WSL UNC folders or workspaceFilePath yield no repos', async () => {
    const logs: string[] = [];
    const result = await discoverRepositoriesDetailed(
      ['\\\\wsl.localhost\\Debian\\home\\user\\project\\xc-course-dashboard-vue'],
      {
        log: (msg) => logs.push(msg),
        runGit: async () => {
          throw Object.assign(new Error('Command failed'), {
            stderr: 'fatal: detected dubious ownership in repository',
          });
        },
      },
    );

    expect(result).toEqual({ repos: [], emptyReason: 'wslUnc' });
    expect(logs.some((line) => line.includes('dubious ownership'))).toBe(true);

    const viaWorkspaceFile = await discoverRepositoriesDetailed([], {
      workspaceFilePath: '\\\\wsl.localhost\\Debian\\home\\user\\project\\app.code-workspace',
    });
    expect(viaWorkspaceFile).toEqual({ repos: [], emptyReason: 'wslUnc' });
  });

  it('classifies dubiousOwnership, gitNotFound, gitError, and plain non-repo folders', async () => {
    const dubious = await discoverRepositoriesDetailed(['/some/repo'], {
      runGit: async () => {
        throw Object.assign(new Error('git failed'), {
          stderr: "fatal: detected dubious ownership in repository at '/some/repo'",
        });
      },
    });
    expect(dubious).toEqual({ repos: [], emptyReason: 'dubiousOwnership' });

    const missingGit = await discoverRepositoriesDetailed(['/some/repo'], {
      runGit: async () => {
        throw Object.assign(new Error('spawn git ENOENT'), { code: 'ENOENT' });
      },
    });
    expect(missingGit).toEqual({ repos: [], emptyReason: 'gitNotFound' });

    const genericError = await discoverRepositoriesDetailed(['/some/repo'], {
      runGit: async () => {
        throw Object.assign(new Error('unexpected git failure'), {
          stderr: 'fatal: unknown error',
        });
      },
    });
    expect(genericError).toEqual({ repos: [], emptyReason: 'gitError' });

    const notRepo = await discoverRepositoriesDetailed(['/plain/folder'], {
      runGit: async () => {
        throw Object.assign(new Error('not a repo'), {
          stderr: 'fatal: not a git repository (or any of the parent directories): .git',
        });
      },
    });
    expect(notRepo).toEqual({ repos: [], emptyReason: 'none' });
  });
});
