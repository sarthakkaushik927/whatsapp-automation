import { _electron, test as base } from '@playwright/test';
import type { Page } from '@playwright/test';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { defaults } from '../../src/core/settings.ts';
import { writeJson } from '../../src/core/storage.ts';

export const test = base.extend<{ dashboard: Page; modelRequests: string[] }>({
  // Playwright fixtures must destructure the dependency argument.
  // oxlint-disable-next-line eslint/no-empty-pattern
  modelRequests: async ({}, use) => {
    await use([]);
  },
  dashboard: async ({ modelRequests }, use) => {
    const endpoint = createServer((req, res) => {
      res.setHeader('Content-Type', 'application/json');
      if (req.headers.authorization !== 'Bearer demo-key') {
        res.writeHead(401).end(JSON.stringify({ error: { message: 'Unauthorized' } }));
        return;
      }
      if (req.url === '/v1/models') {
        res.end(JSON.stringify({ object: 'list', data: ['model-one', 'model-two', 'model-embedding'].map(id => ({ id, object: 'model' })) }));
        return;
      }
      let body = '';
      req.setEncoding('utf8');
      req.on('data', chunk => { body += chunk; });
      req.on('end', () => {
        const { model, messages } = JSON.parse(body);
        modelRequests.push(model);
        const system = String(messages?.[0]?.content ?? '');
        const content = system.includes('JSON object containing message and patch')
          ? JSON.stringify({ message: 'I added a concise greeting rule.', patch: { instructions: 'Open with a friendly hello.' } })
          : system.includes('Open with a friendly hello.') ? 'Hello from the draft agent.' : 'Reply from ' + model;
        res.end(JSON.stringify({ choices: [{ message: { content } }] }));
      });
    });
    endpoint.listen(0, '127.0.0.1');
    await once(endpoint, 'listening');
    const address = endpoint.address();
    if (!address || typeof address === 'string') throw new Error('Test provider did not bind.');
    const dir = resolve('test-results');
    await mkdir(dir, { recursive: true });
    const directory = await mkdtemp(join(dir, 'standin-profile-'));
    const provider = {
      id: 'test-provider', kind: 'custom', name: 'Test provider', baseUrl: 'http://127.0.0.1:' + address.port + '/v1', models: [],
    };
    await writeJson(join(directory, 'settings.json'), {
      ...defaults, providers: [provider], activeProviderId: provider.id,
    });
    try {
      const electron = await _electron.launch({
        args: ['.'], env: { ...process.env, STANDIN_TEST_MODE: '1', STANDIN_TEST_DATA_DIR: directory },
      });
      try {
        const window = await electron.firstWindow();
        await use(window);
      } finally {
        await electron.close();
      }
    } finally {
      endpoint.closeAllConnections();
      endpoint.close();
      await rm(directory, { recursive: true, force: true, maxRetries: 3 });
    }
  },
});
export { expect } from '@playwright/test';
