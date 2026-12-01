import { execFile } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const desktopRequire = createRequire(new URL('../apps/desktop/package.json', import.meta.url));
const codesign = '/usr/bin/codesign';

/** Sign the Electron frameworks and helpers before adding the runtime dependency tree. */
export async function signMacCarrier(bundle) {
  const builderRequire = createRequire(desktopRequire.resolve('electron-builder'));
  const { signAsync } = builderRequire('@electron/osx-sign');
  await signAsync({
    app: bundle,
    identity: '-',
    identityValidation: false,
    preAutoEntitlements: false,
    preEmbedProvisioningProfile: false,
    optionsForFile: () => ({ hardenedRuntime: false, entitlements: [] }),
  });
}

export async function signMacHelper(executable) {
  await run(codesign, ['--force', '--sign', '-', executable]);
}

/** Seal the final resources without rewriting the already hashed native addons. */
export async function sealMacApplication(bundle, appId) {
  await run(codesign, ['--force', '--sign', '-', '--identifier', appId, bundle]);
  await verifyMacBundleSignature(bundle, appId);
}

export async function verifyMacBundleSignature(bundle, appId) {
  const { stdout } = await run('/usr/bin/plutil', [
    '-extract',
    'CFBundleIdentifier',
    'raw',
    '-o',
    '-',
    join(bundle, 'Contents/Info.plist'),
  ]);
  if (stdout.trim() !== appId) throw new Error(`Unexpected macOS bundle identifier in ${bundle}`);
  await run(codesign, ['--verify', '--deep', '--strict', bundle]);
  await run(codesign, ['--verify', `-R=identifier ${JSON.stringify(appId)}`, bundle]);
}
