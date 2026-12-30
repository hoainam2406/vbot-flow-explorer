import { expect, test } from '@playwright/test';
import { attachErrorCollector, INTERNAL_URL, unlockAdminGate } from './helpers';

test('flow branch expand/collapse and omni-search deep-linking work after unlock', async ({
  page,
}) => {
  const errors = attachErrorCollector(page);

  await page.goto(INTERNAL_URL);
  await unlockAdminGate(page);

  // Expand and collapse a branch node on the Flow Explorer canvas
  const expandButton = page.getByRole('button', { name: 'Bung nhánh con' }).first();
  await expect(expandButton).toBeVisible();
  await expandButton.click();

  const collapseButton = page.getByRole('button', { name: 'Thu gọn nhánh' }).first();
  await expect(collapseButton).toBeVisible();
  await collapseButton.click();
  await expect(page.getByRole('button', { name: 'Bung nhánh con' }).first()).toBeVisible();

  // Open SearchModal with ControlOrMeta+K
  await page.keyboard.press('ControlOrMeta+K');
  const searchDialog = page.getByRole('dialog', { name: 'Tìm kiếm nhanh và bảng lệnh' });
  await expect(searchDialog).toBeVisible();
  const input = searchDialog.locator('input[type="text"]');

  // @ma autodial
  await input.fill('@ma autodial');
  await expect(searchDialog.getByText(/Mini App \(\d+\)/)).toBeVisible();
  await expect(searchDialog.getByText(/vb-ma-autodial/)).toBeVisible();

  // @ui button
  await input.fill('@ui button');
  await expect(searchDialog.getByText(/UI Kit \(\d+\)/)).toBeVisible();
  await expect(searchDialog.getByRole('button', { name: /^Button\b/i }).first()).toBeVisible();

  // @sdk
  await input.fill('@sdk');
  await expect(searchDialog.getByText(/SDK \(\d+\)/)).toBeVisible();

  // @code
  await input.fill('@code');
  await expect(searchDialog.getByText(/Source Map \(\d+\)/)).toBeVisible();

  // Select a Mini App result and verify URL hash deep-link updates
  await input.fill('@ma autodial');
  const autodialHit = searchDialog.getByRole('button', { name: /vb-ma-autodial/ }).first();
  await expect(autodialHit).toBeVisible();
  await autodialHit.click();

  await expect(searchDialog).toBeHidden();
  await expect(page).toHaveURL(/#\/\?.*bridge=sandbox/);
  await expect(page).toHaveURL(/app=vb-ma-autodial/);

  errors.assertClean();
});
