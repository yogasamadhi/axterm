import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { copyFile, lstat, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { dirname, isAbsolute, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';

const run = promisify(execFile);
const powerShell = {
  version: '7.6.9',
  arch: 'x64',
  name: 'PowerShell-7.6.9-win-x64.zip',
  url: 'https://github.com/PowerShell/PowerShell/releases/download/v7.6.9/PowerShell-7.6.9-win-x64.zip',
  sha256: 'ce7484804c0f0ad4dda10c958e71acdaf7eebfb22505c1b480f89e0e9f1da94d',
};
const ohMyPosh = {
  version: '33.4.1',
  name: 'posh-windows-amd64.exe',
  url: 'https://github.com/JanDeDobbeleer/oh-my-posh/releases/download/v33.4.1/posh-windows-amd64.exe',
  sha256: '3ae87ffa0b0f0126baf3f0d176fb4e326cb6ec082b13a9cdd10d6cf8aa2f73fc',
};
const theme = {
  name: 'ys.omp.json',
  url: 'https://raw.githubusercontent.com/JanDeDobbeleer/oh-my-posh/v33.4.1/themes/ys.omp.json',
  sha256: 'e3e265f8f7ed4994be65a896347187b0f0c199f2360cf017033d08fc3f1ae7a6',
};
const poshLicense = {
  name: 'oh-my-posh-LICENSE',
  url: 'https://raw.githubusercontent.com/JanDeDobbeleer/oh-my-posh/v33.4.1/COPYING',
  sha256: 'a5308c4e51268229a039ec4ec9a251a4cdb89d9380383e6e13aeba64a74f19ad',
};
const meslo = {
  version: '3.5.1',
  name: 'Meslo.tar.xz',
  url: 'https://github.com/ryanoasis/nerd-fonts/releases/download/v3.5.1/Meslo.tar.xz',
  sha256: '6b6624632dc6873dfb7681c3f818e7c01ab601ab707690b6440933bbe57e2b11',
};

async function stageAsset(asset, destination, localFile) {
  if (localFile !== undefined) await copyFile(localFile, destination);
  else {
    const response = await globalThis.fetch(asset.url, {
      signal: globalThis.AbortSignal.timeout(5 * 60_000),
    });
    if (!response.ok || !response.body)
      throw new Error(`Could not download ${asset.name} (HTTP ${response.status})`);
    await pipeline(response.body, createWriteStream(destination, { flags: 'wx' }));
  }
  const digest = createHash('sha256');
  for await (const chunk of createReadStream(destination)) digest.update(chunk);
  if (digest.digest('hex') !== asset.sha256) throw new Error(`${asset.name} SHA-256 mismatch`);
}

/** Install the self-contained Windows terminal and its private prompt and font. */
export async function bundleWindowsPowerShell(
  app,
  webAssets,
  localArchive = process.env.AXTERM_POWERSHELL_ARCHIVE,
) {
  if (localArchive !== undefined && !isAbsolute(localArchive))
    throw new Error('AXTERM_POWERSHELL_ARCHIVE must be an absolute path');
  const localAssets = process.env.AXTERM_WINDOWS_TERMINAL_ASSETS;
  if (localAssets !== undefined && !isAbsolute(localAssets))
    throw new Error('AXTERM_WINDOWS_TERMINAL_ASSETS must be an absolute path');
  const cached = (asset) => (localAssets === undefined ? undefined : join(localAssets, asset.name));

  const scratch = await mkdtemp(join(dirname(app), 'powershell-archive-'));
  try {
    const archive = join(scratch, powerShell.name);
    await stageAsset(powerShell, archive, localArchive ?? cached(powerShell));

    const directory = join(app, 'powershell');
    await mkdir(directory);
    const tar = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
    const extract = (args) => run(tar, args, { windowsHide: true, timeout: 120_000 });
    await extract(['-xf', archive, '-C', directory]);
    for (const file of [
      'pwsh.exe',
      'hostfxr.dll',
      'LICENSE.txt',
      'ThirdPartyNotices.txt',
      'Modules/PSReadLine/PSReadLine.psd1',
    ]) {
      if (!(await lstat(join(directory, file))).isFile())
        throw new Error(`PowerShell ${powerShell.version} archive is missing ${file}`);
    }

    const prompt = join(directory, 'oh-my-posh');
    await mkdir(prompt);
    await stageAsset(ohMyPosh, join(prompt, 'oh-my-posh.exe'), cached(ohMyPosh));
    await stageAsset(theme, join(prompt, theme.name), cached(theme));
    await stageAsset(poshLicense, join(prompt, 'LICENSE.txt'), cached(poshLicense));

    const fontArchive = join(scratch, meslo.name);
    const font = 'MesloLGMNerdFontMono-Regular.ttf';
    await stageAsset(meslo, fontArchive, cached(meslo));
    await extract(['-xf', fontArchive, '-C', scratch, font, 'LICENSE.txt', 'README.md']);
    await copyFile(join(scratch, font), join(webAssets, 'axterm-meslo.ttf'));
    const fontNotices = join(directory, 'meslo');
    await mkdir(fontNotices);
    for (const name of ['LICENSE.txt', 'README.md'])
      await copyFile(join(scratch, name), join(fontNotices, name));

    return { ...powerShell, ohMyPosh: { ...ohMyPosh, theme, license: poshLicense }, meslo };
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
