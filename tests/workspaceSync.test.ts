import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { parse } from 'jsonc-parser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DiscoveredWorktree } from '../src/types';
import {
  computeSyncedWorkspaceContent,
  directoryExists,
  inspectExistingWorkspaceFolders,
} from '../src/workspace/workspaceSync';

describe('computeSyncedWorkspaceContent', () => {
  it('updates folders while preserving JSONC comments, tasks, settings, and external folders', () => {
    const existing = `{
  // Keep this comment
  "folders": [
    { "name": "main", "path": "./repo-main" },
    { "name": "stale-wt", "path": "./repo-stale" },
    { "name": "other-project", "path": "./other-project" }
  ],
  "tasks": {
    "version": "2.0.0",
    "tasks": [{ "label": "custom", "type": "shell", "command": "echo ok" }]
  },
  "settings": {
    "editor.formatOnSave": false
  }
}
`;

    const worktrees: DiscoveredWorktree[] = [
      {
        path: '/ws/repo-main',
        head: '111',
        branch: 'main',
        detached: false,
        bare: false,
        locked: false,
        prunable: false,
        isMain: true,
        label: 'main',
      },
      {
        path: '/ws/repo-new-feat',
        head: '222',
        branch: 'feat/new',
        detached: false,
        bare: false,
        locked: false,
        prunable: false,
        isMain: false,
        label: 'feat/new',
      },
    ];

    const result = computeSyncedWorkspaceContent(
      existing,
      worktrees,
      '/ws/my.code-workspace',
      {
        includeMain: true,
        managedFolderPaths: new Set(['/ws/repo-main', '/ws/repo-stale']),
      },
    );

    expect(result.content).toContain('// Keep this comment');
    expect(result.changed).toBe(true);
    expect(result.addedCount).toBe(1);
    expect(result.removedCount).toBe(1);
    expect(result.keptExternalCount).toBe(1);
    expect(result.totalFolders).toBe(3);
    expect(result.syncedFolderPaths).toEqual(['/ws/repo-main', '/ws/repo-new-feat']);

    const parsed = parse(result.content) as {
      folders: Array<{ name: string; path: string }>;
      tasks: { tasks: Array<{ label: string }> };
      settings: Record<string, unknown>;
    };

    expect(parsed.folders).toEqual([
      { name: 'main', path: './repo-main' },
      { name: 'feat/new', path: './repo-new-feat' },
      { name: 'other-project', path: './other-project' },
    ]);
    expect(parsed.tasks.tasks[0].label).toBe('custom');
    expect(parsed.settings['editor.formatOnSave']).toBe(false);
  });

  it('excludes main worktree when includeMain is false', () => {
    const existing = `{ "folders": [{ "name": "main", "path": "./repo-main" }] }\n`;
    const worktrees: DiscoveredWorktree[] = [
      {
        path: '/ws/repo-main',
        head: '111',
        branch: 'main',
        detached: false,
        bare: false,
        locked: false,
        prunable: false,
        isMain: true,
        label: 'main',
      },
      {
        path: '/ws/repo-feat',
        head: '222',
        branch: 'feat/a',
        detached: false,
        bare: false,
        locked: false,
        prunable: false,
        isMain: false,
        label: 'feat/a',
      },
    ];

    const result = computeSyncedWorkspaceContent(
      existing,
      worktrees,
      '/ws/my.code-workspace',
      {
        includeMain: false,
        managedFolderPaths: new Set(['/ws/repo-main']),
      },
    );

    expect(result.changed).toBe(true);
    expect(result.addedCount).toBe(1);
    expect(result.removedCount).toBe(1);
    expect(result.syncedFolderPaths).toEqual(['/ws/repo-feat']);

    const parsed = parse(result.content) as {
      folders: Array<{ name: string; path: string }>;
    };
    expect(parsed.folders).toEqual([{ name: 'feat/a', path: './repo-feat' }]);
  });

  it('is a no-op when folders are already in sync even with custom formatting', () => {
    const existing = `{
  // Preserve inline layout
  "folders": [{ "name": "main", "path": "./repo-main" }, { "name": "other", "path": "./other" }],
  "settings": {}
}
`;
    const worktrees: DiscoveredWorktree[] = [
      {
        path: '/ws/repo-main',
        head: '111',
        branch: 'main',
        detached: false,
        bare: false,
        locked: false,
        prunable: false,
        isMain: true,
        label: 'main',
      },
    ];

    const result = computeSyncedWorkspaceContent(
      existing,
      worktrees,
      '/ws/my.code-workspace',
      {
        includeMain: true,
        managedFolderPaths: new Set(['/ws/repo-main']),
      },
    );

    expect(result.changed).toBe(false);
    expect(result.content).toBe(existing);
    expect(result.addedCount).toBe(0);
    expect(result.removedCount).toBe(0);
    expect(result.keptExternalCount).toBe(1);
    expect(result.totalFolders).toBe(2);
    expect(result.syncedFolderPaths).toEqual(['/ws/repo-main']);
  });

  it('prunes removed, prunable, and bare worktrees while keeping external folders', () => {
    const existing = `{
  "folders": [
    { "name": "main", "path": "./repo-main" },
    { "name": "deleted-wt", "path": "./repo-deleted" },
    { "name": "prunable-wt", "path": "./repo-prunable" },
    { "name": "external-app", "path": "./external-app" }
  ]
}
`;
    const worktrees: DiscoveredWorktree[] = [
      {
        path: '/ws/repo-bare',
        head: '',
        detached: false,
        bare: true,
        locked: false,
        prunable: false,
        isMain: false,
        label: 'bare',
      },
      {
        path: '/ws/repo-main',
        head: '111',
        branch: 'main',
        detached: false,
        bare: false,
        locked: false,
        prunable: false,
        isMain: true,
        label: 'main',
      },
      {
        path: '/ws/repo-prunable',
        head: '222',
        branch: 'feat/prunable',
        detached: false,
        bare: false,
        locked: false,
        prunable: true,
        prunableReason: 'gitdir file points to non-existent location',
        isMain: false,
        label: 'feat/prunable',
      },
      {
        path: '/ws/repo-added',
        head: '333',
        branch: 'feat/added',
        detached: false,
        bare: false,
        locked: false,
        prunable: false,
        isMain: false,
        label: 'feat/added',
      },
    ];

    const result = computeSyncedWorkspaceContent(
      existing,
      worktrees,
      '/ws/my.code-workspace',
      {
        includeMain: true,
        managedFolderPaths: new Set(['/ws/repo-main', '/ws/repo-deleted', '/ws/repo-prunable']),
      },
    );

    expect(result.changed).toBe(true);
    expect(result.addedCount).toBe(1);
    expect(result.removedCount).toBe(2);
    expect(result.keptExternalCount).toBe(1);
    expect(result.syncedFolderPaths).toEqual(['/ws/repo-main', '/ws/repo-added']);

    const parsed = parse(result.content) as {
      folders: Array<{ name: string; path: string }>;
    };
    expect(parsed.folders).toEqual([
      { name: 'main', path: './repo-main' },
      { name: 'feat/added', path: './repo-added' },
      { name: 'external-app', path: './external-app' },
    ]);
  });

  it('prunes missing untracked folders while keeping existing external folders', () => {
    const existing = `{
  "folders": [
    { "name": "main", "path": "./repo-main" },
    { "name": "legacy-deleted", "path": "./repo-legacy-deleted" },
    { "name": "tracked-deleted", "path": "./repo-tracked-deleted" },
    { "name": "external-app", "path": "./external-app" }
  ]
}
`;
    const worktrees: DiscoveredWorktree[] = [
      {
        path: '/ws/repo-main',
        head: '111',
        branch: 'main',
        detached: false,
        bare: false,
        locked: false,
        prunable: false,
        isMain: true,
        label: 'main',
      },
    ];

    const result = computeSyncedWorkspaceContent(
      existing,
      worktrees,
      '/ws/my.code-workspace',
      {
        includeMain: true,
        managedFolderPaths: new Set(['/ws/repo-main', '/ws/repo-tracked-deleted']),
        missingFolderPaths: new Set(['/ws/repo-legacy-deleted', '/ws/repo-tracked-deleted']),
      },
    );

    expect(result.changed).toBe(true);
    expect(result.addedCount).toBe(0);
    expect(result.removedCount).toBe(2);
    expect(result.keptExternalCount).toBe(1);
    expect(result.totalFolders).toBe(2);
    expect(result.syncedFolderPaths).toEqual(['/ws/repo-main']);

    const parsed = parse(result.content) as {
      folders: Array<{ name: string; path: string }>;
    };
    expect(parsed.folders).toEqual([
      { name: 'main', path: './repo-main' },
      { name: 'external-app', path: './external-app' },
    ]);
  });

  it('keeps untracked missing folders when missingFolderPaths is not provided', () => {
    const existing = `{
  "folders": [
    { "name": "main", "path": "./repo-main" },
    { "name": "legacy-deleted", "path": "./repo-legacy-deleted" },
    { "name": "external-app", "path": "./external-app" }
  ]
}
`;
    const worktrees: DiscoveredWorktree[] = [
      {
        path: '/ws/repo-main',
        head: '111',
        branch: 'main',
        detached: false,
        bare: false,
        locked: false,
        prunable: false,
        isMain: true,
        label: 'main',
      },
    ];

    const result = computeSyncedWorkspaceContent(
      existing,
      worktrees,
      '/ws/my.code-workspace',
      {
        includeMain: true,
        managedFolderPaths: new Set(['/ws/repo-main']),
      },
    );

    expect(result.changed).toBe(false);
    expect(result.addedCount).toBe(0);
    expect(result.removedCount).toBe(0);
    expect(result.keptExternalCount).toBe(2);
    expect(result.totalFolders).toBe(3);
  });
});

describe('directoryExists', () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    await Promise.all(
      tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })),
    );
  });

  it('returns true for an existing directory and false for a regular file or ENOENT', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'wtr-dir-exists-'));
    tempDirs.push(tmpDir);
    const filePath = path.join(tmpDir, 'file.txt');
    await fs.writeFile(filePath, 'hello', 'utf8');

    await expect(directoryExists(tmpDir)).resolves.toBe(true);
    await expect(directoryExists(filePath)).resolves.toBe(false);
    await expect(directoryExists(path.join(tmpDir, 'missing'))).resolves.toBe(false);
  });

  it('conservatively returns true on non-ENOENT/ENOTDIR stat errors such as EACCES', async () => {
    const eacces = Object.assign(new Error('permission denied'), { code: 'EACCES' });
    const statFn = vi.fn().mockRejectedValue(eacces);

    await expect(directoryExists('/ws/protected-dir', statFn as unknown as typeof fs.stat)).resolves.toBe(true);
  });
});

describe('inspectExistingWorkspaceFolders', () => {
  it('skips non-string/empty paths and short-circuits initialManagedPaths', async () => {
    const existingContent = `{
  "folders": [
    { "uri": "ssh://host/dir" },
    { "path": 123 },
    { "path": "" },
    { "path": "./repo-main" }
  ]
}`;
    const checkDirectoryExists = vi.fn().mockResolvedValue(true);
    const resolveCommonDir = vi.fn().mockResolvedValue('/ws/repo-main/.git');

    const result = await inspectExistingWorkspaceFolders({
      existingContent,
      workspaceFilePath: '/ws/my.code-workspace',
      repoCommonDirs: new Set(['/ws/repo-main/.git']),
      initialManagedPaths: new Set(['/ws/repo-main']),
      pruneMissingFolders: true,
      checkDirectoryExists,
      resolveCommonDir,
    });

    expect(checkDirectoryExists).not.toHaveBeenCalled();
    expect(resolveCommonDir).not.toHaveBeenCalled();
    expect(result.managedFolderPaths).toEqual(new Set(['/ws/repo-main']));
    expect(result.missingFolderPaths.size).toBe(0);
  });

  it('skips resolveCommonDir for missing directories and respects pruneMissingFolders', async () => {
    const existingContent = `{
  "folders": [
    { "path": "./missing-wt" }
  ]
}`;
    const checkDirectoryExists = vi.fn().mockResolvedValue(false);
    const resolveCommonDir = vi.fn();

    const pruned = await inspectExistingWorkspaceFolders({
      existingContent,
      workspaceFilePath: '/ws/my.code-workspace',
      repoCommonDirs: new Set(['/ws/repo-main/.git']),
      initialManagedPaths: new Set(),
      pruneMissingFolders: true,
      checkDirectoryExists,
      resolveCommonDir,
    });

    expect(resolveCommonDir).not.toHaveBeenCalled();
    expect(pruned.missingFolderPaths).toEqual(new Set(['/ws/missing-wt']));
    expect(pruned.managedFolderPaths.size).toBe(0);

    const kept = await inspectExistingWorkspaceFolders({
      existingContent,
      workspaceFilePath: '/ws/my.code-workspace',
      repoCommonDirs: new Set(['/ws/repo-main/.git']),
      initialManagedPaths: new Set(),
      pruneMissingFolders: false,
      checkDirectoryExists,
      resolveCommonDir,
    });

    expect(resolveCommonDir).not.toHaveBeenCalled();
    expect(kept.missingFolderPaths.size).toBe(0);
    expect(kept.managedFolderPaths.size).toBe(0);
  });

  it('classifies repo folders as managed and keeps unrelated existing external folders untouched', async () => {
    const existingContent = `{
  "folders": [
    { "path": "./repo-feat" },
    { "path": "./external-app" }
  ]
}`;
    const checkDirectoryExists = vi.fn().mockResolvedValue(true);
    const resolveCommonDir = vi.fn(async (dirPath: string) => {
      if (dirPath === '/ws/repo-feat') {
        return '/ws/repo-main/.git';
      }
      return '/ws/external-app/.git';
    });

    const result = await inspectExistingWorkspaceFolders({
      existingContent,
      workspaceFilePath: '/ws/my.code-workspace',
      repoCommonDirs: new Set(['/ws/repo-main/.git']),
      initialManagedPaths: new Set(),
      pruneMissingFolders: true,
      checkDirectoryExists,
      resolveCommonDir,
    });

    expect(result.managedFolderPaths).toEqual(new Set(['/ws/repo-feat']));
    expect(result.missingFolderPaths.size).toBe(0);
  });
});
