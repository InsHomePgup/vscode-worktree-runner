import * as fs from 'node:fs';
import * as path from 'node:path';
import type {
  PackageManagerInfo,
  PackageManagerName,
  PackageManagerOverride,
} from '../types';

const KNOWN_PMS: ReadonlySet<PackageManagerName> = new Set([
  'npm',
  'pnpm',
  'yarn',
  'bun',
  'deno',
]);

const LOCKFILE_PRIORITY: ReadonlyArray<{ file: string; pm: PackageManagerName }> = [
  { file: 'pnpm-lock.yaml', pm: 'pnpm' },
  { file: 'bun.lock', pm: 'bun' },
  { file: 'bun.lockb', pm: 'bun' },
  { file: 'yarn.lock', pm: 'yarn' },
  { file: 'package-lock.json', pm: 'npm' },
  { file: 'npm-shrinkwrap.json', pm: 'npm' },
  { file: 'deno.lock', pm: 'deno' },
];

/**
 * Extract a known package manager name from a Corepack `packageManager` field,
 * e.g. `pnpm@12.15.0+sha512...` -> `pnpm`.
 */
export function parsePackageManagerField(raw?: string): PackageManagerName | undefined {
  if (!raw || typeof raw !== 'string') {
    return undefined;
  }
  const trimmed = raw.trim().toLowerCase();
  const atIndex = trimmed.indexOf('@');
  const candidate = (atIndex === -1 ? trimmed : trimmed.slice(0, atIndex)) as PackageManagerName;
  return KNOWN_PMS.has(candidate) ? candidate : undefined;
}

function collectAncestorDirs(targetDir: string, stopDir?: string): string[] {
  const resolvedStart = path.resolve(targetDir);
  const resolvedStop = stopDir ? path.resolve(stopDir) : resolvedStart;
  const dirs: string[] = [];

  let current = resolvedStart;
  while (true) {
    dirs.push(current);
    if (current === resolvedStop) {
      break;
    }
    const parent = path.dirname(current);
    if (parent === current) {
      break;
    }
    // Prevent walking above stopDir if targetDir is not inside stopDir.
    if (stopDir && !current.startsWith(resolvedStop + path.sep)) {
      break;
    }
    current = parent;
  }

  return dirs;
}

function readPackageManagerFromDir(dir: string): { pm: PackageManagerName; raw: string } | undefined {
  const pkgPath = path.join(dir, 'package.json');
  try {
    if (!fs.existsSync(pkgPath)) {
      return undefined;
    }
    const parsed = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
      packageManager?: unknown;
    };
    if (typeof parsed.packageManager === 'string') {
      const pm = parsePackageManagerField(parsed.packageManager);
      if (pm) {
        return { pm, raw: parsed.packageManager };
      }
    }
  } catch {
    // Ignore malformed package.json during PM detection; PackageJsonReader surfaces parse errors.
  }
  return undefined;
}

export interface DetectPackageManagerOptions {
  targetDir: string;
  stopDir?: string;
  override: PackageManagerOverride;
  defaultPm: PackageManagerName;
}

/**
 * Detect which package manager should be used for a directory using strict priority:
 * 1. Explicit configuration override
 * 2. `packageManager` field in `package.json` (walking up to `stopDir`)
 * 3. Lockfiles (walking up to `stopDir`)
 * 4. Configured default fallback
 */
export function detectPackageManager(options: DetectPackageManagerOptions): PackageManagerInfo {
  const { targetDir, stopDir, override, defaultPm } = options;

  if (override !== 'auto') {
    return {
      name: override,
      source: 'override',
      detail: `Configured via worktreeRunner.packageManagerOverride (${override})`,
      rootDir: targetDir,
    };
  }

  const dirs = collectAncestorDirs(targetDir, stopDir);

  for (const dir of dirs) {
    const fieldResult = readPackageManagerFromDir(dir);
    if (fieldResult) {
      return {
        name: fieldResult.pm,
        source: 'packageManagerField',
        detail: `package.json "packageManager": "${fieldResult.raw}"`,
        rootDir: dir,
      };
    }
  }

  for (const dir of dirs) {
    for (const entry of LOCKFILE_PRIORITY) {
      if (fs.existsSync(path.join(dir, entry.file))) {
        return {
          name: entry.pm,
          source: 'lockfile',
          detail: `Detected lockfile ${entry.file}`,
          rootDir: dir,
        };
      }
    }
  }

  return {
    name: defaultPm,
    source: 'default',
    detail: `Fallback default (${defaultPm})`,
    rootDir: targetDir,
  };
}

/**
 * Quote a script name only when it contains whitespace or shell-special characters.
 */
export function formatScriptArg(scriptName: string): string {
  if (/[\s"'`$\\;&|<>()]/.test(scriptName)) {
    const escaped = scriptName.replace(/"/g, '\\"');
    return `"${escaped}"`;
  }
  return scriptName;
}

/**
 * Build the shell command to run a script with the specified package manager.
 */
export function getRunScriptCommand(pm: PackageManagerName, scriptName: string): string {
  const arg = formatScriptArg(scriptName);
  switch (pm) {
    case 'yarn':
      return `yarn ${arg}`;
    case 'deno':
      return `deno task ${arg}`;
    case 'pnpm':
      return `pnpm run ${arg}`;
    case 'bun':
      return `bun run ${arg}`;
    case 'npm':
      return `npm run ${arg}`;
  }
}

/**
 * Build the shell command to install dependencies with the specified package manager.
 */
export function getInstallCommand(pm: PackageManagerName): string {
  return `${pm} install`;
}

/**
 * Check whether a `node_modules` directory exists in `targetDir` or any ancestor up to `stopDir`.
 */
export function hasNodeModules(targetDir: string, stopDir?: string): boolean {
  for (const dir of collectAncestorDirs(targetDir, stopDir)) {
    const nmPath = path.join(dir, 'node_modules');
    try {
      if (fs.statSync(nmPath).isDirectory()) {
        return true;
      }
    } catch {
      // Not present in this directory
    }
  }
  return false;
}
