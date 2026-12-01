import { execFileSync } from 'node:child_process';
import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { expect, it } from 'vitest';
import { createBundledPowerShellOperations } from '../../scripts/terminal-pi/powershell.mjs';

it.skipIf(process.platform === 'win32')(
  'adds a scoped Pi extension and preserves CLI arguments',
  async () => {
    const directory = await mkdtemp(join(tmpdir(), 'axterm terminal pi '));
    const startup = resolve('scripts/terminal-pi/pi.bash');
    try {
      const cli = join(directory, 'pi');
      await writeFile(cli, '#!/bin/sh\nprintf "%s\\n" "$@"\n');
      await chmod(cli, 0o755);
      const invoke = (...args: string[]) =>
        execFileSync(
          '/bin/bash',
          ['--noprofile', '--norc', '-c', 'source "$1"; shift; pi "$@"', '_', startup, ...args],
          {
            env: { PATH: [directory, '/usr/bin', '/bin'].join(delimiter) },
            encoding: 'utf8',
          },
        );
      expect(invoke('--mode', 'rpc', '--', 'contains spaces')).toBe(
        [
          '--extension',
          join(dirname(startup), 'extension.mjs'),
          '--mode',
          'rpc',
          '--',
          'contains spaces',
          '',
        ].join('\n'),
      );
      expect(invoke('install', 'npm:example')).toBe('install\nnpm:example\n');
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  },
);

it.skipIf(process.platform === 'win32')(
  'streams both outputs and returns the bundled process exit code',
  async () => {
    const directory = await mkdtemp(join(tmpdir(), 'axterm pwsh '));
    try {
      const executable = join(directory, 'pwsh.exe');
      await writeFile(
        executable,
        '#!/bin/sh\nprintf "%s\\n" "$1 $2 $3 $4"\nprintf "%s\\n" "$5" >&2\nexit 37\n',
        { mode: 0o755 },
      );
      const output: string[] = [];
      const operations = createBundledPowerShellOperations(executable);
      await expect(
        operations.exec('Write-Output $PSHOME', directory, {
          onData: (data: Buffer) => output.push(data.toString('utf8')),
        }),
      ).resolves.toEqual({ exitCode: 37 });
      expect(output.join('')).toContain('-NoLogo -NoProfile -NonInteractive -Command');
      expect(output.join('')).toContain('Write-Output $PSHOME');

      const signal = AbortSignal.abort();
      await expect(
        operations.exec('Write-Output $PSHOME', directory, { signal, onData() {} }),
      ).rejects.toThrow('aborted');
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  },
);
