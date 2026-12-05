import { parse } from 'jsonc-parser';
import { describe, expect, it } from 'vitest';
import type { DiscoveredWorktree } from '../src/types';
import { computeSyncedWorkspaceContent } from '../src/workspace/workspaceSync';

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
});
