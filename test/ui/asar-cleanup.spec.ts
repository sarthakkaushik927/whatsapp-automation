import { test, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';

// Regression: a staged update contains resources/app.asar. Electron's patched fs cannot delete it,
// so the updater removes staging folders with original-fs.
test('original-fs removes a staged package that contains app.asar', async () => {
  test.setTimeout(180_000);
  const dir = await mkdtemp(join(resolve('test-results'), 'asar-'));
  try {
    const electron = (await import('electron')).default as unknown as string;
    // CI Linux runners lack a configured SUID sandbox helper; this check only touches the file system.
    const args = [...(process.platform === 'linux' ? ['--no-sandbox'] : []), '--disable-gpu', resolve('test/ui/electron/asar-cleanup.cjs')];
    // Wait for the main process to exit, not for its output pipes: Electron's helpers can hold those open.
    const child = spawn(electron, args, { env: { ...process.env, STANDIN_ASAR_TEST_DIR: dir }, stdio: 'ignore' });
    const timer = setTimeout(() => child.kill('SIGKILL'), 120_000);
    await once(child, 'exit');
    clearTimeout(timer);
    const result = JSON.parse(await readFile(join(dir, 'result.json'), 'utf8'));
    expect(result.error).toBeUndefined();
    expect(result.originalFs).toBe('removed');
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 3 });
  }
});
