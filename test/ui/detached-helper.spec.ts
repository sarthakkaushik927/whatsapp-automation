import { test, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { access, mkdtemp, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

// Regression: the Windows update helper was spawned directly and died when Stand-In quit, so updates
// never installed and the app never restarted. It is now launched through `cmd start`.
test('the Windows update helper outlives Electron quitting', async () => {
  test.skip(process.platform !== 'win32', 'Windows update helper only');
  const dir = await mkdtemp(join(resolve('test-results'), 'helper-'));
  try {
    const electron = (await import('electron')).default as unknown as string;
    const child = spawn(electron, ['--disable-gpu', resolve('test/ui/electron/detached-helper.cjs')],
      { env: { ...process.env, STANDIN_HELPER_TEST_DIR: dir }, stdio: 'ignore' });
    const [code] = await once(child, 'exit');
    expect(code).toBe(0);
    let survived = false;
    for (let i = 0; i < 30 && !survived; i++) {
      survived = await access(join(dir, 'survived.txt')).then(() => true, () => false);
      if (!survived) await sleep(500);
    }
    expect(survived).toBe(true);
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 3 });
  }
});
