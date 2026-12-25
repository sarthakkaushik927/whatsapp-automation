import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { failedUpdate, leftoverStages } from '../../src/main/leftovers.ts';

describe('Interrupted update leftovers', () => {
  let parent = '';
  beforeEach(async () => { parent = await mkdtemp(join(tmpdir(), 'standin-leftovers-')); });
  afterEach(() => rm(parent, { recursive: true, force: true }));

  async function stage(name: string, file?: string, plan?: string) {
    await mkdir(join(parent, name, 'previous'), { recursive: true });
    if (file) await writeFile(join(parent, name, file), plan ?? '');
  }

  it('finds folders of this install, whether or not a helper started', async () => {
    const current = join(parent, 'stand-in');
    const plan = JSON.stringify({ current });
    await stage('.standin-stage-waiting', 'update.json', plan);
    await stage('.standin-stage-claimed', 'claimed.json', plan);
    await stage('.standin-stage-partial');
    expect((await leftoverStages(parent, current)).toSorted()).toEqual(
      ['claimed', 'partial', 'waiting'].map(name => join(parent, '.standin-stage-' + name)));
  });

  it('keeps folders of another install, unreadable plans and unrelated names', async () => {
    await stage('.standin-stage-other', 'update.json', JSON.stringify({ current: join(parent, 'another-copy') }));
    await stage('.standin-stage-damaged', 'claimed.json', '{');
    await stage('stand-in');
    await writeFile(join(parent, '.standin-stage-file'), '');
    expect(await leftoverStages(parent, join(parent, 'stand-in'))).toEqual([]);
  });

  it('returns nothing when the folder cannot be read', async () => {
    expect(await leftoverStages(join(parent, 'missing'), join(parent, 'missing', 'stand-in'))).toEqual([]);
  });
});

describe('Update result', () => {
  it('shows why an update failed', () => {
    expect(failedUpdate('failed 0.1.8\r\nThe updated app exited with code 7.\r\n', '0.1.7')).toEqual({
      version: '0.1.8',
      message: 'The update to 0.1.8 failed and the installed version was kept. The updated app exited with code 7.',
    });
    expect(failedUpdate('failed 0.1.8', '0.1.7')?.message).toBe('The update to 0.1.8 failed and the installed version was kept.');
  });

  it('ignores a success and a failure that a later install has fixed', () => {
    expect(failedUpdate('installed 0.1.8', '0.1.8')).toBeNull();
    expect(failedUpdate('failed 0.1.8\nreason', '0.1.8')).toBeNull();
    expect(failedUpdate('', '0.1.8')).toBeNull();
  });
});
