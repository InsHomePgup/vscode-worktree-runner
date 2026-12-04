import * as vscode from 'vscode';
import { getConfig } from '../config';
import {
  getInstallCommand,
  getRunScriptCommand,
  hasNodeModules,
} from '../pm/packageManagerDetector';
import type { RunningProcessInfo, WorktreeItemData } from '../types';

interface ManagedTerminalEntry {
  key: string;
  terminal: vscode.Terminal;
  info?: RunningProcessInfo;
  runToken: number;
  activeExecution?: vscode.TerminalShellExecution;
}

export function makeProcessKey(worktreePath: string, scriptName: string): string {
  return `${worktreePath}::${scriptName}`;
}

/**
 * Manages dedicated VS Code terminals and running process state per `(worktree, script)`.
 */
export class ProcessManager implements vscode.Disposable {
  private readonly _onDidChangeProcesses = new vscode.EventEmitter<void>();
  public readonly onDidChangeProcesses = this._onDidChangeProcesses.event;

  private readonly entries = new Map<string, ManagedTerminalEntry>();
  private readonly terminalToKey = new Map<vscode.Terminal, string>();
  private readonly disposables: vscode.Disposable[] = [];
  private nextRunToken = 1;

  constructor(private readonly output: vscode.OutputChannel) {
    this.disposables.push(
      this._onDidChangeProcesses,
      vscode.window.onDidCloseTerminal((terminal) => this.handleTerminalClosed(terminal)),
    );

    if (typeof vscode.window.onDidStartTerminalShellExecution === 'function') {
      this.disposables.push(
        vscode.window.onDidStartTerminalShellExecution((event) => {
          const key = this.terminalToKey.get(event.terminal);
          if (!key) {
            return;
          }
          const entry = this.entries.get(key);
          if (entry && entry.info) {
            entry.activeExecution = event.execution;
          }
        }),
      );
    }

    if (typeof vscode.window.onDidEndTerminalShellExecution === 'function') {
      this.disposables.push(
        vscode.window.onDidEndTerminalShellExecution((event) => {
          const key = this.terminalToKey.get(event.terminal);
          if (!key) {
            return;
          }
          const entry = this.entries.get(key);
          if (!entry || !entry.info) {
            return;
          }
          if (entry.activeExecution && entry.activeExecution !== event.execution) {
            return;
          }
          entry.activeExecution = undefined;
          entry.info = undefined;
          this.output.appendLine(
            `[runner] Process ended: ${key} (exit code: ${event.exitCode ?? 'unknown'})`,
          );
          this._onDidChangeProcesses.fire();
        }),
      );
    }
  }

  public isRunning(worktreePath: string, scriptName: string): boolean {
    const entry = this.entries.get(makeProcessKey(worktreePath, scriptName));
    return Boolean(entry?.info);
  }

  public getRunningCountForWorktree(worktreePath: string): number {
    let count = 0;
    for (const entry of this.entries.values()) {
      if (entry.info && entry.info.worktreePath === worktreePath) {
        count += 1;
      }
    }
    return count;
  }

  public getRunningProcesses(): RunningProcessInfo[] {
    const result: RunningProcessInfo[] = [];
    for (const entry of this.entries.values()) {
      if (entry.info) {
        result.push(entry.info);
      }
    }
    result.sort((a, b) => a.startedAt - b.startedAt);
    return result;
  }

  /**
   * Run a script for a worktree in its dedicated terminal, checking `node_modules` first if enabled.
   */
  public async runScript(worktree: WorktreeItemData, scriptName: string): Promise<void> {
    const config = getConfig();
    const pm = worktree.packageManager.name;
    const baseRunCommand = getRunScriptCommand(pm, scriptName);
    let commandToRun = baseRunCommand;

    if (
      config.checkNodeModulesBeforeRun &&
      pm !== 'deno' &&
      !hasNodeModules(worktree.path, worktree.path)
    ) {
      const choice = await vscode.window.showWarningMessage(
        `Dependencies (node_modules) appear to be missing in "${worktree.label}".`,
        'Install & Run',
        'Run Anyway',
        'Cancel',
      );
      if (!choice || choice === 'Cancel') {
        return;
      }
      if (choice === 'Install & Run') {
        commandToRun = `${getInstallCommand(pm)} && ${baseRunCommand}`;
      }
    }

    const key = makeProcessKey(worktree.path, scriptName);
    const entry = this.getOrCreateTerminalEntry(key, worktree, scriptName);
    const token = this.nextRunToken++;

    entry.runToken = token;
    entry.activeExecution = undefined;
    entry.info = {
      key,
      worktreePath: worktree.path,
      worktreeLabel: worktree.label,
      scriptName,
      command: baseRunCommand,
      packageManager: pm,
      startedAt: Date.now(),
    };

    if (config.revealTerminalOnRun) {
      entry.terminal.show(false);
    }
    entry.terminal.sendText(commandToRun, true);
    this.output.appendLine(`[runner] Started [${worktree.label}] ${scriptName}: ${commandToRun}`);
    this._onDidChangeProcesses.fire();
  }

  /**
   * Send SIGINT (`\u0003`) to stop the running script and mark it idle.
   */
  public async stopScript(key: string): Promise<void> {
    const entry = this.entries.get(key);
    if (!entry) {
      return;
    }

    entry.runToken = this.nextRunToken++;
    entry.activeExecution = undefined;

    if (entry.info) {
      entry.terminal.sendText('\u0003', false);
      entry.info = undefined;
      this.output.appendLine(`[runner] Stopped: ${key}`);
      this._onDidChangeProcesses.fire();
    }
  }

  /**
   * Stop an existing process (if running) and re-run the script in the same dedicated terminal.
   */
  public async restartScript(worktree: WorktreeItemData, scriptName: string): Promise<void> {
    const key = makeProcessKey(worktree.path, scriptName);
    const existing = this.entries.get(key);
    if (existing?.info) {
      await this.stopScript(key);
      await new Promise((resolve) => setTimeout(resolve, 350));
    }
    await this.runScript(worktree, scriptName);
  }

  public focusTerminal(key: string): void {
    const entry = this.entries.get(key);
    if (entry) {
      entry.terminal.show(false);
    }
  }

  public async stopAll(): Promise<void> {
    const runningKeys = this.getRunningProcesses().map((proc) => proc.key);
    for (const key of runningKeys) {
      await this.stopScript(key);
    }
  }

  public installDependencies(worktree: WorktreeItemData): void {
    const pm = worktree.packageManager.name;
    const installCmd = getInstallCommand(pm);
    const terminal = vscode.window.createTerminal({
      name: `[${worktree.label}] install`,
      cwd: worktree.path,
      iconPath: new vscode.ThemeIcon('cloud-download'),
    });
    terminal.show(false);
    terminal.sendText(installCmd, true);
    this.output.appendLine(`[runner] Installing dependencies in ${worktree.path}: ${installCmd}`);
  }

  public openTerminal(worktree: WorktreeItemData): void {
    const terminal = vscode.window.createTerminal({
      name: `[${worktree.label}]`,
      cwd: worktree.path,
      iconPath: new vscode.ThemeIcon('git-branch'),
    });
    terminal.show(false);
  }

  private getOrCreateTerminalEntry(
    key: string,
    worktree: WorktreeItemData,
    scriptName: string,
  ): ManagedTerminalEntry {
    const existing = this.entries.get(key);
    if (existing && existing.terminal.exitStatus === undefined) {
      return existing;
    }

    if (existing) {
      this.terminalToKey.delete(existing.terminal);
      this.entries.delete(key);
    }

    const terminal = vscode.window.createTerminal({
      name: `[${worktree.label}] ${scriptName}`,
      cwd: worktree.path,
      iconPath: new vscode.ThemeIcon('terminal'),
    });

    const entry: ManagedTerminalEntry = {
      key,
      terminal,
      runToken: this.nextRunToken++,
    };
    this.entries.set(key, entry);
    this.terminalToKey.set(terminal, key);
    return entry;
  }

  private handleTerminalClosed(terminal: vscode.Terminal): void {
    const key = this.terminalToKey.get(terminal);
    if (!key) {
      return;
    }
    this.terminalToKey.delete(terminal);
    const entry = this.entries.get(key);
    this.entries.delete(key);

    if (entry?.info) {
      this.output.appendLine(`[runner] Terminal closed for running script: ${key}`);
      this._onDidChangeProcesses.fire();
    }
  }

  public dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
    this.entries.clear();
    this.terminalToKey.clear();
  }
}
