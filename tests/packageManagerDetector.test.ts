import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  detectPackageManager,
  formatScriptArg,
  getInstallCommand,
  getRunScriptCommand,
  hasNodeModules,
  parsePackageManagerField,
} from '../src/pm/packageManagerDetector';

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

describe('parsePackageManagerField', () => {
  it('parses Corepack packageManager strings', () => {
    expect(
      parsePackageManagerField(
        'pnpm@12.15.0+sha512.b3951d6d6ff4a9f13dc7cf56cd28d2b8eb37dbcc9c68e52e1e1191873ea9f82a',
      ),
    ).toBe('pnpm');
    expect(parsePackageManagerField('yarn@4.5.0')).toBe('yarn');
    expect(parsePackageManagerField('npm@10.9.0')).toBe('npm');
    expect(parsePackageManagerField('bun@1.2.0')).toBe('bun');
    expect(parsePackageManagerField('deno@2.1.0')).toBe('deno');
    expect(parsePackageManagerField('unknown@1.0.0')).toBeUndefined();
    expect(parsePackageManagerField(undefined)).toBeUndefined();
  });
});

describe('detectPackageManager', () => {
  it('respects override over packageManager field and lockfiles', () => {
    const dir = createTempDir('wtr-pm-');
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ packageManager: 'pnpm@12.0.0' }));
    fs.writeFileSync(path.join(dir, 'yarn.lock'), '');

    const result = detectPackageManager({
      targetDir: dir,
      override: 'bun',
      defaultPm: 'npm',
    });

    expect(result.name).toBe('bun');
    expect(result.source).toBe('override');
  });

  it('prefers packageManager field over lockfiles', () => {
    const dir = createTempDir('wtr-pm-');
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ packageManager: 'pnpm@12.15.0' }));
    fs.writeFileSync(path.join(dir, 'package-lock.json'), '{}');

    const result = detectPackageManager({
      targetDir: dir,
      override: 'auto',
      defaultPm: 'npm',
    });

    expect(result.name).toBe('pnpm');
    expect(result.source).toBe('packageManagerField');
  });

  it('walks up to stopDir to detect monorepo root lockfile and node_modules', () => {
    const root = createTempDir('wtr-mono-');
    const pkgDir = path.join(root, 'packages', 'web');
    fs.mkdirSync(pkgDir, { recursive: true });
    fs.mkdirSync(path.join(root, 'node_modules'));
    fs.writeFileSync(path.join(root, 'pnpm-lock.yaml'), 'lockfileVersion: 9.0\n');
    fs.writeFileSync(path.join(pkgDir, 'package.json'), JSON.stringify({ name: 'web' }));

    const pm = detectPackageManager({
      targetDir: pkgDir,
      stopDir: root,
      override: 'auto',
      defaultPm: 'npm',
    });

    expect(pm.name).toBe('pnpm');
    expect(pm.source).toBe('lockfile');
    expect(pm.rootDir).toBe(root);
    expect(hasNodeModules(pkgDir, root)).toBe(true);
    expect(hasNodeModules(pkgDir, pkgDir)).toBe(false);
  });

  it('checks lockfile priority order and falls back to defaultPm', () => {
    const dir = createTempDir('wtr-fallback-');
    const fallback = detectPackageManager({
      targetDir: dir,
      override: 'auto',
      defaultPm: 'yarn',
    });
    expect(fallback.name).toBe('yarn');
    expect(fallback.source).toBe('default');

    fs.writeFileSync(path.join(dir, 'deno.lock'), '{}');
    expect(detectPackageManager({ targetDir: dir, override: 'auto', defaultPm: 'npm' }).name).toBe(
      'deno',
    );

    fs.writeFileSync(path.join(dir, 'bun.lock'), '');
    expect(detectPackageManager({ targetDir: dir, override: 'auto', defaultPm: 'npm' }).name).toBe(
      'bun',
    );
  });
});

describe('command builders', () => {
  it('formats run and install commands accurately across package managers', () => {
    expect(getRunScriptCommand('pnpm', 'dev')).toBe('pnpm run dev');
    expect(getRunScriptCommand('yarn', 'dev')).toBe('yarn dev');
    expect(getRunScriptCommand('npm', 'test:e2e')).toBe('npm run test:e2e');
    expect(getRunScriptCommand('bun', 'build')).toBe('bun run build');
    expect(getRunScriptCommand('deno', 'start')).toBe('deno task start');
    expect(formatScriptArg('build:prod')).toBe('build:prod');
    expect(formatScriptArg('my script')).toBe('"my script"');
    expect(getInstallCommand('pnpm')).toBe('pnpm install');
  });
});
