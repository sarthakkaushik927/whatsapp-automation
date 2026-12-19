import { expect, test } from './fixtures.ts';

test('gates initial setup and persists reply rules', async ({ dashboard }) => {
  await expect(dashboard.getByRole('heading', { name: 'Overview' })).toBeVisible();
  await expect(dashboard.getByLabel('Enable replies')).toBeDisabled();
  await dashboard.getByRole('button', { name: 'Accept and continue' }).click();
  await expect(dashboard.getByLabel('Enable replies')).toBeEnabled();
  await dashboard.getByRole('button', { name: 'Reply rules', exact: true }).click();
  await dashboard.getByRole('tab', { name: 'Timing & delivery' }).click();
  await dashboard.getByLabel('Default delivery mode').selectOption('auto');
  await expect(dashboard.getByRole('status')).toContainText('Settings saved');
  await dashboard.reload();
  await dashboard.getByRole('button', { name: 'Reply rules', exact: true }).click();
  await dashboard.getByRole('tab', { name: 'Timing & delivery' }).click();
  await expect(dashboard.getByLabel('Default delivery mode')).toHaveValue('auto');
});

test('creates and activates a local persona', async ({ dashboard }) => {
  await dashboard.getByRole('button', { name: 'Agents', exact: true }).click();
  await dashboard.getByRole('button', { name: 'New agent' }).click();
  await dashboard.getByLabel('Agent name').fill('Weekend support');
  await dashboard.getByLabel('Style rules (one per line)').fill('Keep it brief.');
  await dashboard.getByRole('button', { name: 'Save agent' }).click();
  const card = dashboard.locator('section').filter({ has: dashboard.getByRole('heading', { name: 'Weekend support' }) });
  await card.getByRole('button', { name: 'Set active' }).click();
  await expect(card.getByText('Active persona')).toBeVisible();
});

test('uses the configured key for agent edits and previews before saving', async ({ dashboard, modelRequests }) => {
  await dashboard.getByRole('button', { name: 'AI providers', exact: true }).click();
  await dashboard.getByLabel('API key', { exact: true }).fill('demo-key');
  await dashboard.getByRole('button', { name: 'Save key and fetch models' }).click();
  await expect(dashboard.getByRole('status')).toContainText('API key saved and models fetched');
  await dashboard.getByRole('button', { name: 'Agents', exact: true }).click();
  await dashboard.getByRole('button', { name: 'New agent' }).click();
  await dashboard.getByRole('textbox', { name: 'Agent name' }).fill('Edited assistant');
  await dashboard.getByRole('textbox', { name: 'Describe your changes' }).fill('Give this agent a friendly greeting rule.');
  await dashboard.getByRole('button', { name: 'Ask AI to modify' }).click();
  await expect(dashboard.getByText('I added a concise greeting rule.')).toBeVisible();
  const instructions = dashboard.getByRole('textbox', { name: 'Agent instructions' });
  await expect(instructions).toHaveValue('');
  await dashboard.getByRole('button', { name: 'Apply to draft' }).click();
  await expect(instructions).toHaveValue('Open with a friendly hello.');
  await dashboard.getByRole('textbox', { name: 'Sample incoming message' }).fill('Hi there');
  await dashboard.getByRole('button', { name: 'Preview reply' }).click();
  await expect(dashboard.getByText('Hello from the draft agent.')).toBeVisible();
  await dashboard.getByRole('button', { name: 'Save agent' }).click();
  await expect(dashboard.getByRole('heading', { name: 'Edited assistant' })).toBeVisible();
  expect(modelRequests).toEqual(['model-one', 'model-two']);
});
