import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const BUNDLE_PATH = path.join(ROOT_DIR, 'dist', 'extension.js');

describe('production extension bundle', () => {
  beforeAll(() => {
    execFileSync(process.execPath, [path.join(ROOT_DIR, 'esbuild.config.mjs'), '--production'], {
      cwd: ROOT_DIR,
      encoding: 'utf8',
    });
  });

  it('does not leave unbundled jsonc-parser relative imports in dist/extension.js', () => {
    const content = fs.readFileSync(BUNDLE_PATH, 'utf8');
    expect(content).not.toContain('./impl/format');
    expect(content).not.toContain('./impl/edit');
    expect(content).not.toContain('./impl/scanner');
    expect(content).not.toContain('./impl/parser');
  });

  it('loads cleanly in Node with vscode stubbed', () => {
    const script = `
      const Module = require('node:module');
      const origLoad = Module._load;
      Module._load = function (request, parent, isMain) {
        if (request === 'vscode') {
          return { TreeItem: class {} };
        }
        return origLoad.call(this, request, parent, isMain);
      };
      const ext = require(process.argv[1]);
      if (typeof ext.activate !== 'function' || typeof ext.deactivate !== 'function') {
        throw new Error('Missing activate/deactivate exports');
      }
      console.log(JSON.stringify({
        activate: typeof ext.activate,
        deactivate: typeof ext.deactivate,
      }));
    `;

    const output = execFileSync(process.execPath, ['-e', script, BUNDLE_PATH], {
      cwd: ROOT_DIR,
      encoding: 'utf8',
    });

    expect(JSON.parse(output.trim())).toEqual({
      activate: 'function',
      deactivate: 'function',
    });
  });
});
