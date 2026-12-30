import { expect, test } from '@playwright/test';
import { attachErrorCollector, INTERNAL_URL, unlockAdminGate } from './helpers';

test('internal bundle starts gated in Mini App Studio and unlocks after 5 clicks + passcode', async ({
  page,
}) => {
  const errors = attachErrorCollector(page);

  await page.goto(INTERNAL_URL);

  // Lands in standalone Mini App Studio mode with Flow Explorer hidden/gated
  await expect(
    page.getByRole('region', { name: 'Mini App Studio — Cầu nối Host App và Mini App' }),
  ).toBeVisible();
  await expect(page.getByRole('group', { name: 'Chuyển đổi Workspace' })).toHaveCount(0);
  await expect(page.getByText('VBot App', { exact: true })).toHaveCount(0);

  // 5 rapid clicks on the sidebar brand trigger -> passcode modal -> unlock
  await unlockAdminGate(page);

  // Full Flow Explorer and tech controls are now visible
  await expect(page.getByRole('button', { name: /Sơ đồ luồng/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Mini App Studio/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Quản lý SDK/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Source Map/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Dev Tools/ })).toBeVisible();
  await expect(page.getByText('VBot App', { exact: true })).toBeVisible();

  errors.assertClean();
});
