import { expect, test } from '@playwright/test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';

test('local server serves the dashboard and writes authenticated settings', async ({ playwright }) => {
  const portProbe = createServer();
  portProbe.listen(0, '127.0.0.1');
  await once(portProbe, 'listening');
  const address = portProbe.address();
  if (!address || typeof address === 'string') throw new Error('Could not reserve server test port.');
  const port = address.port;
  await new Promise<void>(done => portProbe.close(() => done()));
  const root = resolve('test-results');
  await mkdir(root, { recursive: true });
  const dataDir = await mkdtemp(join(root, 'server-profile-'));
  const server = spawn(process.execPath, ['dist/server/index.cjs'], {
    env: { ...process.env, DATA_DIR: dataDir, DISABLE_WHATSAPP: 'true', PORT: String(port),
      HOST: '127.0.0.1', DATABASE_URL: '', ADMIN_KEY: 'server-test-key', ADMIN_COOKIE_SECURE: 'false' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let diagnostics = '';
  server.stderr?.on('data', value => { diagnostics += String(value); });
  const exited = once(server, 'exit').catch(() => []);
  const request = await playwright.request.newContext({ baseURL: 'http://127.0.0.1:' + port });
  const headers = { 'X-StandIn-Request': '1' };
  try {
    await expect.poll(() => request.get('/health').then(response => response.status(), () => -1), {
      message: 'Wait for the built server to start', timeout: 30_000,
    }).toBe(200);
    expect(await (await request.get('/')).text()).toContain('<title>Stand-In</title>');
    expect((await request.post('/api/rpc/getState', { headers, data: [] })).status()).toBe(401);
    expect((await request.post('/api/login', { data: { key: 'server-test-key' } })).status()).toBe(403);
    const login = await request.post('/api/login', { headers, data: { key: 'server-test-key' } });
    expect(login.status()).toBe(200);
    expect(login.headers()['set-cookie']).toContain('HttpOnly');
    expect((await request.post('/api/rpc/constructor', { headers, data: [] })).status()).toBe(404);
    const save = await request.post('/api/rpc/updateSettings', { headers, data: [{ sendMode: 'auto' }] });
    expect(save.status()).toBe(200);
    const snapshot = await request.post('/api/rpc/getState', { headers, data: [] });
    const { result } = await snapshot.json();
    expect(result.app.mode).toBe('server');
    expect(result.whatsapp.status).toBe('disabled');
    expect(result.settings.sendMode).toBe('auto');
    const signOut = await request.post('/api/logout', { headers, data: {} });
    expect(signOut.status()).toBe(200);
    expect((await request.post('/api/rpc/getState', { headers, data: [] })).status()).toBe(401);
  } catch (error) {
    if (diagnostics) console.error(diagnostics);
    throw error;
  } finally {
    await request.dispose();
    if (server.exitCode === null) server.kill();
    await exited;
    await rm(dataDir, { recursive: true, force: true, maxRetries: 3 });
  }
});
