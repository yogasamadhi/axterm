import { describe, expect, it } from 'vitest';
import { defaultShellCandidates, openFirstAvailableShell } from './default-shell.ts';

describe('defaultShellCandidates', () => {
  it('uses the bundled Bash for an unconfigured packaged macOS terminal', () => {
    const bundled = '/Applications/Axterm Preview.app/Contents/Helpers/bash';
    expect(
      defaultShellCandidates('darwin', { SHELL: '/bin/zsh', AXTERM_BUNDLED_BASH: bundled }),
    ).toEqual([bundled]);
  });

  it('keeps normal shell selection outside the macOS bundle', () => {
    expect(defaultShellCandidates('darwin', { SHELL: '/bin/zsh' })).toEqual(['/bin/zsh']);
    expect(
      defaultShellCandidates('darwin', { SHELL: '/bin/zsh', AXTERM_BUNDLED_BASH: './bash' }),
    ).toEqual(['/bin/zsh']);
    expect(
      defaultShellCandidates('linux', { SHELL: '/bin/bash', AXTERM_BUNDLED_BASH: '/app/bash' }),
    ).toEqual(['/bin/bash']);
  });

  it('uses only the bundled PowerShell for an unconfigured packaged Windows terminal', () => {
    const bundled = 'C:\\Program Files\\Axterm\\resources\\app\\powershell\\pwsh.exe';
    expect(
      defaultShellCandidates('win32', {
        AXTERM_BUNDLED_PWSH: bundled,
        ProgramFiles: 'C:\\Program Files',
        ComSpec: 'C:\\Windows\\System32\\cmd.exe',
      }),
    ).toEqual([bundled]);
  });

  it('ignores relative paths for the bundled executable', () => {
    expect(defaultShellCandidates('win32', { AXTERM_BUNDLED_PWSH: '.\\pwsh.exe' })).not.toContain(
      '.\\pwsh.exe',
    );
  });

  it('prefers standard PowerShell 7 locations independently of PATH', () => {
    expect(
      defaultShellCandidates(
        'win32',
        {
          ProgramFiles: 'C:\\Program Files',
          LOCALAPPDATA: 'C:\\Users\\tester\\AppData\\Local',
          PATH: 'C:\\Windows\\System32',
        },
        'C:\\Users\\tester',
      ),
    ).toEqual([
      'C:\\Program Files\\PowerShell\\7\\pwsh.exe',
      'C:\\Users\\tester\\AppData\\Local\\Microsoft\\WindowsApps\\pwsh.exe',
      'pwsh.exe',
      'powershell.exe',
    ]);
  });

  it('derives the WindowsApps alias from the home directory when LOCALAPPDATA is absent', () => {
    expect(defaultShellCandidates('win32', {}, 'C:\\Users\\tester')).toContain(
      'C:\\Users\\tester\\AppData\\Local\\Microsoft\\WindowsApps\\pwsh.exe',
    );
  });

  it('keeps the configured POSIX shell', () => {
    expect(
      defaultShellCandidates(
        'linux',
        { SHELL: '/bin/zsh', AXTERM_BUNDLED_PWSH: 'C:\\Axterm\\pwsh.exe' },
        '/home/tester',
      ),
    ).toEqual(['/bin/zsh']);
  });
});

describe('openFirstAvailableShell', () => {
  it('tries the next candidate when a shell cannot be spawned', () => {
    const attempted: string[] = [];
    const result = openFirstAvailableShell(['missing.exe', 'pwsh.exe'], (shell) => {
      attempted.push(shell);
      if (shell === 'missing.exe') throw new Error('not found');
      return { pid: 42 };
    });

    expect(attempted).toEqual(['missing.exe', 'pwsh.exe']);
    expect(result).toEqual({ shell: 'pwsh.exe', value: { pid: 42 } });
  });
});
