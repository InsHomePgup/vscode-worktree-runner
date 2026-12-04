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
    expect(result.keptExternalCount).toBe(1);
    expect(result.totalFolders).toBe(3);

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

    const parsed = parse(result.content) as {
      folders: Array<{ name: string; path: string }>;
    };
    expect(parsed.folders).toEqual([{ name: 'feat/a', path: './repo-feat' }]);
  });
});
