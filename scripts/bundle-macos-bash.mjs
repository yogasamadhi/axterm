import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { promisify } from 'node:util';
import { signMacHelper } from './macos-bundle-signature.mjs';

const run = promisify(execFile);
const version = '5.3.20';
const upstream = 'https://ftp.gnu.org/gnu/bash';
const executable = 'Helpers/bash';
const source = `Resources/licenses/gnu-bash-${version}-source.tar.gz`;
const license = 'Resources/licenses/gnu-bash-COPYING.txt';

/** Bundle the native executable and the exact corresponding source with its build script. */
export async function bundleMacOSBash(contents, localSources = process.env.AXTERM_BASH_SOURCE_DIR) {
  if (localSources !== undefined && !isAbsolute(localSources))
    throw new Error('AXTERM_BASH_SOURCE_DIR must be an absolute path');

  const sources = await mkdtemp(join(tmpdir(), 'axterm-bash-source-'));
  try {
    const sums = 'gnu-bash-SHA256SUMS';
    const checksums = await readFile(join(import.meta.dirname, sums), 'utf8');
    await writeFile(join(sources, sums), checksums);
    for (const line of checksums.trim().split('\n')) {
      const [, name] = line.split(/\s+/u);
      const destination = join(sources, name);
      if (localSources !== undefined) await copyFile(join(localSources, name), destination);
      else {
        const path = name.startsWith('bash53-') ? `bash-5.3-patches/${name}` : name;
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
          destination,
          `${upstream}/${path}`,
        ]);
      }
    }
    const recipe = join(sources, 'build-gnu-bash.sh');
    const binary = join(contents, executable);
    await copyFile(join(import.meta.dirname, 'build-gnu-bash.sh'), recipe);
    await mkdir(join(contents, 'Helpers'), { recursive: true });
    await run('/bin/sh', [recipe, binary], { maxBuffer: 4 * 1024 * 1024, timeout: 600_000 });
    const { stdout } = await run(binary, ['--version']);
    if (!stdout.startsWith(`GNU bash, version ${version}(`))
      throw new Error(`Expected GNU Bash ${version} in the macOS application`);
    await signMacHelper(binary);

    const copying = await run('/usr/bin/tar', [
      '-xOf',
      join(sources, 'bash-5.3.tar.gz'),
      'bash-5.3/COPYING',
    ]);
    await writeFile(join(contents, license), copying.stdout);
    await run('/usr/bin/tar', ['-czf', join(contents, source), '-C', sources, '.']);
    return {
      version,
      arch: process.arch,
      executable,
      source,
      license,
      sha256: createHash('sha256')
        .update(await readFile(binary))
        .digest('hex'),
    };
  } finally {
    await rm(sources, { recursive: true, force: true });
  }
}
