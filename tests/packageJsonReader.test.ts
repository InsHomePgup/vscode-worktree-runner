import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { readPackageJson, sortScripts } from '../src/scripts/packageJsonReader';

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

describe('readPackageJson', () => {
  it('handles missing package.json cleanly', () => {
    const dir = createTempDir('wtr-pkg-missing-');
    const info = readPackageJson(dir);
    expect(info.exists).toBe(false);
    expect(info.scripts).toEqual({});
    expect(info.error).toBeUndefined();
  });

  it('reports invalid JSON without throwing', () => {
    const dir = createTempDir('wtr-pkg-bad-');
    fs.writeFileSync(path.join(dir, 'package.json'), '{ invalid json');
    const info = readPackageJson(dir);
    expect(info.exists).toBe(true);
    expect(info.scripts).toEqual({});
    expect(info.error).toMatch(/Invalid JSON/);
  });

  it('extracts name, packageManager, and string scripts', () => {
    const dir = createTempDir('wtr-pkg-ok-');
    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({
        name: 'demo-app',
        packageManager: 'pnpm@12.15.0',
        scripts: {
          dev: 'vite',
          build: 'vite build',
          invalid: 123,
        },
      }),
    );

    const info = readPackageJson(dir);
    expect(info.exists).toBe(true);
    expect(info.name).toBe('demo-app');
    expect(info.packageManager).toBe('pnpm@12.15.0');
    expect(info.scripts).toEqual({
      dev: 'vite',
      build: 'vite build',
    });
  });
});

describe('sortScripts', () => {
  it('sorts pinned first, then preferred in order, then alphabetical', () => {
    const sorted = sortScripts(
      {
        zebra: 'echo z',
        test: 'vitest',
        alpha: 'echo a',
        build: 'vite build',
        dev: 'vite',
        lint: 'eslint',
      },
      {
        preferredScripts: ['dev', 'build', 'test'],
        pinnedScripts: ['lint'],
      },
    );

    expect(sorted.map((s) => s.name)).toEqual([
      'lint',
      'dev',
      'build',
      'test',
      'alpha',
      'zebra',
    ]);
    expect(sorted[0].isPinned).toBe(true);
    expect(sorted[1].isPreferred).toBe(true);
    expect(sorted[4].isPinned).toBe(false);
    expect(sorted[4].isPreferred).toBe(false);
  });
});
