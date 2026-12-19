import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'test/ui',
  timeout: 90_000,
  workers: process.env.CI ? 2 : 1,
  expect: { timeout: 8000 },
  use: { trace: 'retain-on-failure' },
  reporter: process.env.CI ? 'github' : 'list',
});
