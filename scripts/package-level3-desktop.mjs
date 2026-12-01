import { desktopPackageIdentity } from './desktop-package-identity.mjs';
import { assertElectronLocaleFamilies } from './electron-locale-families.mjs';
import { sealMacApplication, signMacCarrier } from './macos-bundle-signature.mjs';
import { bundleWindowsPowerShell } from './bundle-windows-powershell.mjs';
import { bundleMacOSBash } from './bundle-macos-bash.mjs';
import { bundleMacOSBashInteractive } from './bundle-macos-bash-interactive.mjs';
import {
  cp,
  lstat,
  mkdir,
  readFile,
  readdir,
  realpath,
  symlink,
  writeFile,
  glob,
} from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(import.meta.dirname, '..');
const desktopRequire = createRequire(join(root, 'apps/desktop/package.json'));

/** Copy each dependency instance once and recreate links inside the copied closure. */
export async function copyRuntimeTree(source, destination) {
  source = await realpath(source);
  const links = [];
  await cp(source, destination, {
    recursive: true,
    async filter(path) {
      if (!(await lstat(path)).isSymbolicLink()) return true;
      const target = await realpath(path);
      if (!target.startsWith(source + sep))
        throw new Error('Packaged dependency escaped the runtime closure');
      links.push([relative(source, path), relative(source, target)]);
      return false;
    },
  });
  destination = await realpath(destination);
  for (const [location, target] of links) {
    const path = join(destination, location);
    const relocated = join(destination, target);
    await symlink(
      process.platform === 'win32' ? relocated : relative(dirname(path), relocated),
      path,
      process.platform === 'win32' ? 'junction' : 'dir',
    );
    if (!(await realpath(path)).startsWith(destination + sep))
      throw new Error('Packaged dependency escaped the runtime closure');
  }
}

/** Directory-only engineering artifact; local macOS signing needs no credentials. */
export async function packageLevel3Desktop(stage, output) {
  for (const path of [stage, output]) {
    if (
      !isAbsolute(path) ||
      !(await lstat(path)).isDirectory() ||
      (await lstat(path)).isSymbolicLink()
    )
      throw new Error('Package inputs require absolute non-symlink directories');
  }
  stage = await realpath(stage);
  output = await realpath(output);
  if ((await readdir(output)).length) throw new Error('Package output must be empty');
  if (stage === output || stage.startsWith(output + sep) || output.startsWith(stage + sep))
    throw new Error('Package input and output cannot contain one another');
  const inventory = JSON.parse(await readFile(join(stage, 'LEVEL3_PACKAGE.json'), 'utf8'));
  const identity = desktopPackageIdentity(inventory);
  const native = inventory.nativePreparation;
  if (
    !native ||
    native.electron !== inventory.electron ||
    native.platform !== process.platform ||
    native.arch !== process.arch ||
    native.modules?.length !== 2 ||
    !['node-pty', '@serialport/bindings-cpp'].every((name) => native.modules.includes(name)) ||
    native.files?.length < 2 ||
    !native.files?.length
  )
    throw new Error('Stage requires native preparation for this Electron/platform');
  for (const file of native.files) {
    const path = resolve(stage, file.path);
    if (
      !path.startsWith(stage + sep) ||
      createHash('sha256')
        .update(await readFile(path))
        .digest('hex') !== file.sha256
    )
      throw new Error('Prepared native artifact is missing or changed');
  }
  const carrier = join(output, 'carrier');
  await mkdir(carrier);
  const manifest = JSON.parse(await readFile(join(stage, 'package.json'), 'utf8'));
  desktopPackageIdentity(inventory, manifest);
  await writeFile(
    join(carrier, 'package.json'),
    JSON.stringify({
      ...manifest,
      dependencies: {},
      main: 'entry.cjs',
    }),
  );
  await writeFile(
    join(carrier, 'entry.cjs'),
    "throw new Error('MIGRATION_PACKAGE_ASSEMBLY_INCOMPLETE');\n",
  );
  const { build } = desktopRequire('electron-builder');
  // The complete already-resolved closure is copied below. A second dependency
  // collector must not flatten peer instances or omit optional/dynamic graph chunks.
  const previous = process.env.CSC_IDENTITY_AUTO_DISCOVERY;
  process.env.CSC_IDENTITY_AUTO_DISCOVERY = 'false';
  try {
    await build({
      projectDir: carrier,
      publish: 'never',
      dir: true,
      config: {
        appId: identity.appId,
        productName: identity.productName,
        electronVersion: inventory.electron,
        electronDist: join(dirname(desktopRequire.resolve('electron/package.json')), 'dist'),
        directories: { app: carrier, output: join(output, 'artifact') },
        asar: false,
        npmRebuild: false,
        protocols: [
          {
            name: 'Axterm session link',
            schemes: ['axterm', 'ssh', 'telnet', 'vnc', 'rdp', 'spice', 'serial', 'ftp'],
          },
        ],
        electronLanguages: ['en', 'ja', 'zh-CN', 'zh-TW'],
        files: ['entry.cjs', 'package.json'],
        mac: {
          identity: null,
          icon: join(stage, 'build/icon.icns'),
          target: 'dir',
          extendInfo: {
            NSLocalNetworkUsageDescription:
              'Axterm connects to SSH servers and other devices on your local network.',
          },
        },
        win: { icon: join(stage, 'build/icon.ico'), signExecutable: false, target: 'dir' },
        linux: {
          executableName: identity.executableName,
          icon: join(stage, 'build/icon.png'),
          target: 'dir',
        },
      },
    });
  } finally {
    if (previous === undefined) delete process.env.CSC_IDENTITY_AUTO_DISCOVERY;
    else process.env.CSC_IDENTITY_AUTO_DISCOVERY = previous;
  }
  const locations = [];
  for await (const path of glob('**/resources/app/package.json', { cwd: join(output, 'artifact') }))
    locations.push(path);
  for await (const path of glob('**/Resources/app/package.json', { cwd: join(output, 'artifact') }))
    locations.push(path);
  if (locations.length !== 1) throw new Error('Cannot identify the packaged application directory');
  const app = dirname(join(output, 'artifact', locations[0]));
  const resources = dirname(app);
  const artifactRoot = dirname(resources);
  const macBundle = process.platform === 'darwin' ? dirname(artifactRoot) : null;
  await assertElectronLocaleFamilies(macBundle ?? artifactRoot);
  if (macBundle) await signMacCarrier(macBundle);
  await copyRuntimeTree(stage, app);
  if (process.platform === 'win32' && process.arch === 'x64') {
    const web = createRequire(join(app, 'package.json')).resolve('@axterm/web/dist');
    inventory.bundledPowerShell = await bundleWindowsPowerShell(app, join(dirname(web), 'assets'));
  }
  await cp(join(stage, 'AXTERM_UPDATE_FEED.json'), join(dirname(app), 'AXTERM_UPDATE_FEED.json'));
  if (process.platform === 'linux')
    await cp(join(stage, 'build/icon.png'), join(dirname(app), 'axterm-icon.png'));
  const legalDirectory = macBundle ? resources : artifactRoot;
  const electronDist = join(dirname(desktopRequire.resolve('electron/package.json')), 'dist');
  for (const [source, target] of [
    ['LICENSE', 'LICENSE.electron.txt'],
    ['LICENSES.chromium.html', 'LICENSES.chromium.html'],
  ]) {
    await cp(join(electronDist, source), join(legalDirectory, target));
    if (macBundle) await symlink(join('Resources', target), join(artifactRoot, target));
  }
  for (const [source, target] of [
    ['LICENSE', 'LICENSE.axterm'],
    ...[
      'THIRD_PARTY_NOTICES.txt',
      'THIRD_PARTY_COMPONENTS.json',
      'THIRD_PARTY_LICENSE_TEXTS.json',
      'AXTERM_PRODUCTION_DEPENDENCIES.spdx.json',
      'licenses',
    ].map((name) => [name, name]),
  ]) {
    await cp(join(stage, source), join(legalDirectory, target), { recursive: true });
    if (macBundle) await symlink(join('Resources', target), join(artifactRoot, target));
  }
  if (macBundle) {
    inventory.bundledBash = await bundleMacOSBash(artifactRoot);
    inventory.bundledBash.interactive = await bundleMacOSBashInteractive(app, resources);
  }
  if (inventory.bundledPowerShell || inventory.bundledBash) {
    await cp(join(root, 'scripts/terminal-pi'), join(app, 'terminal-pi'), { recursive: true });
    await writeFile(join(app, 'LEVEL3_PACKAGE.json'), JSON.stringify(inventory, null, 2) + '\n');
  }
  if (macBundle) await sealMacApplication(macBundle, identity.appId);
  await writeFile(
    join(output, 'LEVEL3_PACKAGE_RESULT.json'),
    JSON.stringify(
      {
        purpose: identity.purpose,
        productCutover: identity.productCutover,
        app,
        inventory,
      },
      null,
      2,
    ) + '\n',
  );
  return app;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 4)
    throw new Error(
      'Usage: node scripts/package-level3-desktop.mjs <absolute-prepared-stage> <absolute-empty-output>',
    );
  console.info(
    `Packaged migration application at ${await packageLevel3Desktop(process.argv[2], process.argv[3])}`,
  );
}
