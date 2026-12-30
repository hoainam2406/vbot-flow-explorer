import { expect, test } from '@playwright/test';
import { attachErrorCollector, PUBLIC_URL } from './helpers';

const FORBIDDEN_INTERNAL_LABELS = [
  'Mini App Studio',
  'Quản lý SDK',
  'Source Map',
  'Dev Tools',
  'Chênh lệch',
  'Kỹ thuật',
] as const;

const FORBIDDEN_LEAK_TOKENS = [
  'INTERNAL_PASSCODE',
  'vbotWorkSync',
  'crossEntityImpactEngine',
  'codebaseAutoDraft',
  'vbot-miniapp-repro/v1',
  'repoConfig',
] as const;

test('public bundle renders flow explorer with no internal UI or leaked tokens', async ({
  page,
}) => {
  const errors = attachErrorCollector(page);

  await page.goto(PUBLIC_URL);

  // Public Flow Explorer renders normally
  await expect(page.getByText('VBot App', { exact: true })).toBeVisible();

  // No internal/tech workspace tabs or admin buttons exist
  await expect(page.getByRole('group', { name: 'Chuyển đổi Workspace' })).toHaveCount(0);
  for (const label of FORBIDDEN_INTERNAL_LABELS) {
    await expect(page.getByRole('button', { name: label })).toHaveCount(0);
    await expect(page.getByRole('tab', { name: label })).toHaveCount(0);
  }

  // No leaked internal tokens in visible DOM text or HTML
  const domText = await page.locator('body').innerText();
  const html = await page.content();
  for (const token of FORBIDDEN_LEAK_TOKENS) {
    expect(domText, `Visible DOM leaked token: ${token}`).not.toContain(token);
    expect(html, `HTML leaked token: ${token}`).not.toContain(token);
  }

  errors.assertClean();
});
