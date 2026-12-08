import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { parseEntryYaml, type PatchOptions } from '@deepseek-ai/cordis-plugin-include';
import { renderConfigDump } from '../../packages/infra/app-boot/src/index.ts';
import { composeEntries } from '../../packages/infra/app-boot/src/profile.ts';

it('composes and dumps patches that target children supplied by a group replacement', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'axterm-app-boot-patches-'));
  try {
    const file = join(directory, 'cordis.yml');
    await writeFile(file, '[]\n');
    const layers: PatchOptions[][] = [
      [{ insert: [{ id: 'group', name: 'cordis:group', group: true, config: [] }] }],
      [{ id: 'group', config: [{ id: 'child', name: 'fixture', config: 'initial' }] }],
      [{ id: 'child', config: 'updated' }],
    ];
    const composed = composeEntries(layers);
    expect(composed[0]?.config).toEqual([{ id: 'child', name: 'fixture', config: 'updated' }]);
    const dump = renderConfigDump(
      'axterm',
      file,
      layers.map((patches, index) => ({ label: `layer ${index + 1}`, patches })),
    );
    expect(parseEntryYaml(dump)).toEqual(composed);
    expect(layers[1]?.[0]?.config).toEqual([{ id: 'child', name: 'fixture', config: 'initial' }]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
