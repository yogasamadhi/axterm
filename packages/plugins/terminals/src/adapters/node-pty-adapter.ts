import { homedir } from 'node:os';
import { basename, delimiter, dirname, join, resolve } from 'node:path';
import type { SubprocessService, SubprocessTerminalHandle } from '@axterm/plugin-api/host';
import type {
  PtyPort,
  LocalTerminalChannel,
  ShellIntegrationKind,
} from '../ports/terminal-channel.ts';
import { SHELL_INTEGRATION_SENTINEL_VARIABLE } from '../ports/terminal-channel.ts';
import { bundledMacOSBash, defaultShellCandidates } from './default-shell.ts';
import { windowsPowerShellFontFamily } from '../windows-powershell-font.ts';
import { windowsPiStartup } from './windows-pi-startup.ts';

const windowsPowerShellStartup = [
  "Import-Module (Join-Path $PSHOME 'Modules/PSReadLine/PSReadLine.psd1')",
  'Set-PSReadLineOption -EditMode Windows -PredictionSource History -PredictionViewStyle InlineView -HistoryNoDuplicates',
  'if ($env:AXTERM_PWSH_HISTORY_PATH) { Set-PSReadLineOption -HistorySavePath $env:AXTERM_PWSH_HISTORY_PATH -HistorySaveStyle SaveIncrementally } else { Set-PSReadLineOption -HistorySaveStyle SaveNothing }',
  "$poshDirectory = Join-Path $PSHOME 'oh-my-posh'",
  '$env:PATH = $poshDirectory + [IO.Path]::PathSeparator + $env:PATH',
  "$poshInit = & (Join-Path $poshDirectory 'oh-my-posh.exe') init pwsh --config (Join-Path $poshDirectory 'ys.omp.json') --print",
  'if ($LASTEXITCODE -eq 0 -and $poshInit) { Invoke-Expression ($poshInit -join [Environment]::NewLine) }',
  'Remove-Variable poshDirectory, poshInit',
  windowsPiStartup,
].join('; ');

/** Maps the owned subprocess capability to the application's binary terminal port. */
export class NodePtyAdapter implements PtyPort {
  constructor(private readonly subprocess: SubprocessService) {}
  async open(input: Parameters<PtyPort['open']>[0]): Promise<LocalTerminalChannel> {
    const cwd = resolve(input.cwd || homedir());
    const bundledBash = bundledMacOSBash();
    const configuredShell = input.shell;
    const candidates = bundledBash
      ? [bundledBash]
      : configuredShell
        ? [configuredShell]
        : defaultShellCandidates();
    const replacesConfiguredShell =
      bundledBash && configuredShell && basename(configuredShell) !== 'bash';
    const args = [
      ...(input.loginShell && process.platform !== 'win32' ? ['-l'] : []),
      ...(replacesConfiguredShell ? [] : input.args),
    ];
    let terminal: SubprocessTerminalHandle | undefined;
    let selected: string | undefined;
    let lastError: unknown;
    let defaultFontFamily: string | undefined;
    for (const shell of candidates) {
      input.signal?.throwIfAborted();
      const bundled =
        process.platform === 'win32' && !input.shell && shell === process.env.AXTERM_BUNDLED_PWSH;
      const defaultInteractive = bundled && args.length === 0;
      const argv = defaultInteractive
        ? [shell, '-NoLogo', '-NoProfile', '-NoExit', '-Command', windowsPowerShellStartup]
        : [shell, ...(bundledBash ? ['--noprofile', '--norc'] : []), ...args];
      const env = sanitizeEnvironment(input.env);
      if (bundledBash) {
        const terminalPath = env.PATH ?? process.env.PATH ?? '/usr/bin:/bin:/usr/sbin:/sbin';
        env.PATH = [dirname(bundledBash), terminalPath].filter(Boolean).join(delimiter);
        env.SHELL = bundledBash;
        env.HISTFILE = '/dev/null';
        env.HISTCONTROL = 'ignorespace';
        if (process.env.AXTERM_HOME) env.AXTERM_HOME = process.env.AXTERM_HOME;
      }
      if (bundled) {
        env.POWERSHELL_TELEMETRY_OPTOUT = '1';
        env.POWERSHELL_UPDATECHECK = 'Off';
      }
      if (defaultInteractive && process.env.AXTERM_HOME) {
        env.OMP_CACHE_DIR = process.env.AXTERM_HOME;
        env.AXTERM_PWSH_HISTORY_PATH = join(process.env.AXTERM_HOME, 'powershell-history.txt');
      }
      try {
        terminal = await this.subprocess.spawnTerminal({
          argv,
          cwd,
          env,
          terminalType: input.term,
          cols: input.cols,
          rows: input.rows,
          binary: process.platform !== 'win32',
          graceMs: 1000,
          ...(input.signal ? { signal: input.signal } : {}),
        });
        selected = shell;
        if (defaultInteractive) defaultFontFamily = windowsPowerShellFontFamily;
        break;
      } catch (error) {
        lastError = error;
      }
    }
    if (!terminal || !selected) throw lastError ?? new Error('TERMINAL_SHELL_UNAVAILABLE');
    const handle = terminal;
    let closed = false;
    let exitCode: number | null | undefined;
    const exits = new Set<(exitCode: number | null) => void>();
    const operations = new Set<Promise<void>>();
    let queuedBytes = 0;
    let closing: Promise<void> | undefined;
    const publishExit = (code: number | null) => {
      if (exitCode !== undefined) return;
      closed = true;
      exitCode = code;
      for (const listener of [...exits]) listener(code);
      exits.clear();
    };
    const close = (): Promise<void> =>
      (closing ??= (async () => {
        closed = true;
        const results = await Promise.allSettled([
          Promise.resolve().then(() => handle.terminate()),
          ...operations,
        ]);
        if (results[0]?.status === 'rejected') throw new Error('TERMINAL_DRAIN_FAILED');
        handle.output.destroy();
        exits.clear();
      })());
    const submit = (operation: () => Promise<void>, bytes = 0): void => {
      if (closed) return;
      if (operations.size >= 256 || queuedBytes + bytes > 1024 * 1024)
        throw new Error('TERMINAL_IO_CAPACITY');
      queuedBytes += bytes;
      const work = Promise.resolve().then(operation);
      operations.add(work);
      const release = () => {
        operations.delete(work);
        queuedBytes -= bytes;
      };
      void work.then(release, () => {
        release();
        publishExit(null);
        void close().catch(() => {});
      });
    };
    void handle.done.then(
      (outcome) => publishExit(outcome.exitCode),
      () => publishExit(null),
    );
    return {
      pid: handle.pid,
      cwd,
      ...(defaultFontFamily ? { defaultFontFamily } : {}),
      ...(bundledBash
        ? {
            shellStartupFile: resolve(
              dirname(bundledBash),
              '../Resources/app/bash-interactive/axterm.bashrc',
            ),
          }
        : {}),
      shellIntegrationKind: detectShellIntegrationKind(selected),
      write: (bytes) => {
        const copy = Buffer.from(bytes);
        submit(() => handle.write(copy), copy.length);
      },
      resize: (cols, rows) => submit(() => handle.resize(cols, rows)),
      signal: (signal) =>
        submit(async () => {
          await handle.signalForeground(signal);
        }),
      onData: (listener) => {
        handle.output.on('data', listener);
        return () => {
          handle.output.off('data', listener);
        };
      },
      onExit: (listener) => {
        if (exitCode !== undefined) queueMicrotask(() => listener(exitCode!));
        else exits.add(listener);
        return () => {
          exits.delete(listener);
        };
      },
      pause: () => {
        handle.output.pause();
      },
      resume: () => {
        handle.output.resume();
      },
      close,
    };
  }
}

/**
 * The shell integration sentinel only means "this shell was already injected".
 * An inherited value would make every spawned shell skip the injection, so the
 * Runtime never forwards it and lets each shell set its own copy.
 */
export function sanitizeEnvironment(environment: NodeJS.ProcessEnv): Record<string, string> {
  const blocked = /^(ELECTRON_|AXTERM_.*TOKEN|AXTERM_PWSH_HISTORY_PATH$|NODE_OPTIONS$)/i;
  const sanitized = Object.fromEntries(
    Object.entries(environment).filter(
      (entry): entry is [string, string] =>
        typeof entry[1] === 'string' &&
        !blocked.test(entry[0]) &&
        entry[0].toUpperCase() !== SHELL_INTEGRATION_SENTINEL_VARIABLE,
    ),
  );
  if (process.platform !== 'win32' && !sanitized.LANG?.trim())
    sanitized.LANG =
      [sanitized.LC_ALL, sanitized.LC_CTYPE].find((value) => value?.trim()) ?? 'C.UTF-8';
  return sanitized;
}

export function detectShellIntegrationKind(executable: string): ShellIntegrationKind {
  if (process.platform === 'win32') return 'unsupported';
  const normalized = executable.trim().toLowerCase().split(/[/\\]/u).at(-1) ?? '';
  if (normalized === 'bash') return 'bash';
  if (normalized === 'zsh') return 'zsh';
  if (normalized === 'fish') return 'fish';
  return 'unsupported';
}
