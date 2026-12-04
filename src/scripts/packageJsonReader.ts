import * as fs from 'node:fs';
import * as path from 'node:path';
import type { PackageJsonInfo, ScriptInfo } from '../types';

/**
 * Safely read and parse `<dir>/package.json` without throwing on missing or malformed files.
 */
export function readPackageJson(dir: string): PackageJsonInfo {
  const pkgPath = path.join(dir, 'package.json');
  if (!fs.existsSync(pkgPath)) {
    return {
      path: pkgPath,
      exists: false,
      scripts: {},
    };
  }

  let raw: string;
  try {
    raw = fs.readFileSync(pkgPath, 'utf8');
  } catch (error) {
    return {
      path: pkgPath,
      exists: true,
      scripts: {},
      error: error instanceof Error ? error.message : String(error),
    };
  }

  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const scripts: Record<string, string> = {};

    if (parsed.scripts && typeof parsed.scripts === 'object' && !Array.isArray(parsed.scripts)) {
      for (const [key, value] of Object.entries(parsed.scripts)) {
        if (typeof value === 'string') {
          scripts[key] = value;
        }
      }
    }

    return {
      path: pkgPath,
      exists: true,
      name: typeof parsed.name === 'string' ? parsed.name : undefined,
      packageManager:
        typeof parsed.packageManager === 'string' ? parsed.packageManager : undefined,
      scripts,
    };
  } catch (error) {
    return {
      path: pkgPath,
      exists: true,
      scripts: {},
      error: error instanceof Error ? `Invalid JSON: ${error.message}` : 'Invalid JSON',
    };
  }
}

export interface SortScriptsOptions {
  preferredScripts: string[];
  pinnedScripts: string[];
}

/**
 * Sort scripts by priority:
 * 1. Pinned scripts (in configured order)
 * 2. Preferred scripts (in configured order)
 * 3. Remaining scripts sorted alphabetically
 */
export function sortScripts(
  scripts: Record<string, string>,
  options: SortScriptsOptions,
): ScriptInfo[] {
  const pinnedOrder = new Map<string, number>();
  options.pinnedScripts.forEach((name, idx) => {
    if (!pinnedOrder.has(name)) {
      pinnedOrder.set(name, idx);
    }
  });

  const preferredOrder = new Map<string, number>();
  options.preferredScripts.forEach((name, idx) => {
    if (!preferredOrder.has(name)) {
      preferredOrder.set(name, idx);
    }
  });

  const items: ScriptInfo[] = Object.entries(scripts).map(([name, command]) => ({
    name,
    command,
    isPinned: pinnedOrder.has(name),
    isPreferred: preferredOrder.has(name),
  }));

  items.sort((a, b) => {
    const aPinned = pinnedOrder.get(a.name);
    const bPinned = pinnedOrder.get(b.name);
    if (aPinned !== undefined && bPinned !== undefined) {
      return aPinned - bPinned;
    }
    if (aPinned !== undefined) {
      return -1;
    }
    if (bPinned !== undefined) {
      return 1;
    }

    const aPref = preferredOrder.get(a.name);
    const bPref = preferredOrder.get(b.name);
    if (aPref !== undefined && bPref !== undefined) {
      return aPref - bPref;
    }
    if (aPref !== undefined) {
      return -1;
    }
    if (bPref !== undefined) {
      return 1;
    }

    return a.name.localeCompare(b.name);
  });

  return items;
}
