import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { bundleWindowsPowerShell } from '../../scripts/bundle-windows-powershell.mjs';

it('rejects an unpinned PowerShell archive before extracting and removes its temporary copy', async () => {
  const root = await mkdtemp(join(tmpdir(), 'axterm-powershell-'));
  try {
    const app = join(root, 'app');
    const archive = join(root, 'unverified.zip');
    await mkdir(app);
    await writeFile(archive, 'unexpected payload');

    await expect(bundleWindowsPowerShell(app, app, archive)).rejects.toThrow(
      'PowerShell-7.6.9-win-x64.zip SHA-256 mismatch',
    );
    expect((await readdir(root)).sort()).toEqual(['app', 'unverified.zip']);
    expect(await readdir(app)).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
