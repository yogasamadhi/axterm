import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, cp, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const assets = [
  {
    name: 'Oh My Bash',
    version: '94c2977eda06f230aafa9628fcd869123f01896b',
    license: 'MIT',
    file: 'oh-my-bash-94c2977.tar.gz',
    url: 'https://codeload.github.com/ohmybash/oh-my-bash/tar.gz/94c2977eda06f230aafa9628fcd869123f01896b',
    sha256: '2d50a7eb5573d3611e9fe46e4c56b27e230cb6941c8fe88f695d71bfefaffff9',
    directory: 'oh-my-bash',
    files: ['oh-my-bash.sh', 'LICENSE.md', 'lib', 'themes/axin', 'tools/git-prompt.sh'],
  },
  {
    name: 'ble.sh',
    version: '0.4.0-nightly+1529427',
    license: 'BSD-3-Clause',
    file: 'ble-nightly-20261031+1529427.tar.xz',
    url: 'https://github.com/akinomyoga/ble.sh/releases/download/nightly/ble-nightly-20261031%2B1529427.tar.xz',
    sha256: 'd80197ac0733872d1795134df8cd252d07f49813996312da0e40827e9abc451c',
    directory: 'ble',
    files: ['ble.sh', 'lib', 'contrib', 'licenses'],
  },
  {
    name: 'bash-completion',
    version: '2.18.0',
    license: 'GPL-2.0-or-later',
    file: 'bash-completion-2.18.0.tar.xz',
    url: 'https://github.com/scop/bash-completion/releases/download/2.18.0/bash-completion-2.18.0.tar.xz',
    sha256: '88bcf85124f77f74f2f2f8bcd16ac4382d807a827ede742a64940c7116aea33f',
    directory: 'bash-completion',
    files: [
      'bash_completion',
      'AUTHORS',
      'COPYING',
      'completions',
      'completions-core',
      'completions-fallback',
      'helpers',
      'helpers-core',
      'startup',
      'startup-core',
    ],
  },
  {
    name: 'Git Bash completion',
    version: '2.56.1',
    license: 'GPL-2.0-only',
    file: 'git-completion-2.56.1.bash',
    url: 'https://raw.githubusercontent.com/git/git/v2.56.1/contrib/completion/git-completion.bash',
    sha256: '3b1018983d1ca279967403e65d1dac8b4afd30baafdf104f057a652c199015a6',
  },
];

export async function bundleMacOSBashInteractive(
  app,
  legal,
  cache = process.env.AXTERM_BASH_INTERACTIVE_ASSETS,
) {
  if (cache !== undefined && !isAbsolute(cache))
    throw new Error('AXTERM_BASH_INTERACTIVE_ASSETS must be an absolute path');
  const scratch = await mkdtemp(join(tmpdir(), 'axterm-bash-interactive-'));
  try {
    const destination = join(app, 'bash-interactive');
    for (const asset of assets) {
      const archive = join(scratch, asset.file);
      if (cache !== undefined) await copyFile(join(cache, asset.file), archive);
      else
        await run('/usr/bin/curl', [
          '--fail',
          '--silent',
          '--show-error',
          '--location',
          '--retry',
          '2',
          '--max-time',
          '90',
          '--output',
          archive,
          asset.url,
        ]);
      if (
        createHash('sha256')
          .update(await readFile(archive))
          .digest('hex') !== asset.sha256
      )
        throw new Error(`${asset.file} SHA-256 mismatch`);
      if (asset.directory) {
        const unpacked = join(scratch, asset.directory);
        await mkdir(unpacked);
        await run('/usr/bin/tar', ['-xf', archive, '-C', unpacked, '--strip-components', '1']);
        for (const file of asset.files) {
          const target = join(destination, asset.directory, file);
          await mkdir(dirname(target), { recursive: true });
          await cp(join(unpacked, file), target, { recursive: true });
        }
      } else {
        await copyFile(archive, join(destination, 'bash-completion/completions/git.bash'));
      }
    }
    await copyFile(
      join(import.meta.dirname, 'macos-bash-interactive.bash'),
      join(destination, 'axterm.bashrc'),
    );
    for (const [source, target] of [
      ['oh-my-bash/LICENSE.md', 'oh-my-bash-LICENSE.md'],
      ['ble/licenses/LICENSE.md', 'ble-sh-LICENSE.md'],
      ['ble/licenses/contrib/LICENSE', 'ble-sh-contrib-LICENSE.txt'],
      ['bash-completion/COPYING', 'bash-completion-COPYING.txt'],
    ]) {
      await copyFile(join(destination, source), join(legal, 'licenses', target));
    }
    return assets.map(({ name, version, license, url, sha256 }) => ({
      name,
      version,
      license,
      url,
      sha256,
    }));
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
