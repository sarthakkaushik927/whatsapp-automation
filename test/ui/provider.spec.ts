import { expect, test } from './fixtures.ts';

test('saves a pasted key, fetches models and uses the checked model', async ({ dashboard, modelRequests }) => {
  await dashboard.getByRole('button', { name: 'AI providers', exact: true }).click();
  const key = dashboard.getByLabel('API key', { exact: true });
  await key.fill('demo-key');
  await dashboard.getByRole('button', { name: 'Save key and fetch models' }).click();
  await expect(dashboard.getByRole('status')).toContainText('API key saved and models fetched');
  await expect(key).toHaveValue('');
  await expect(dashboard.getByLabel('model-one', { exact: true })).toBeVisible();
  await expect(dashboard.getByLabel('model-embedding', { exact: true })).toHaveCount(0);
  await dashboard.getByLabel('model-two', { exact: true }).check();
  await dashboard.getByRole('button', { name: 'Save model selection' }).click();
  await expect(dashboard.getByRole('status')).toContainText('Model selection saved');
  await dashboard.reload();
  await dashboard.getByRole('button', { name: 'AI providers', exact: true }).click();
  await expect(dashboard.getByLabel('model-two', { exact: true })).toBeChecked();
  const message = dashboard.getByRole('textbox', { name: 'Message', exact: true });
  await message.fill('Hello there');
  await dashboard.getByRole('button', { name: 'Test reply', exact: true }).click();
  await expect(dashboard.getByText('Reply from model-two')).toBeVisible();
  expect(modelRequests).toEqual(['model-two']);
  await message.fill('Are you actually a bot?');
  await dashboard.getByRole('button', { name: 'Test reply', exact: true }).click();
  await expect(dashboard.getByText(/I’m an automated AI assistant/)).toBeVisible();
  expect(modelRequests).toEqual(['model-two']);
});
