import { expect, test } from '@playwright/test';
import { attachErrorCollector, INTERNAL_URL } from './helpers';

test('miniapp UI Kit playground loads live @vbotma/ui iframe sandbox without errors', async ({
  page,
}) => {
  const errors = attachErrorCollector(page);

  await page.goto(INTERNAL_URL);

  await expect(
    page.getByRole('region', { name: 'Mini App Studio — Cầu nối Host App và Mini App' }),
  ).toBeVisible();

  const uiKitTab = page.getByRole('tab', { name: /UI Kit \(@vbotma\/ui\)/ });
  await expect(uiKitTab).toBeVisible();
  await uiKitTab.click();

  const iframe = page.locator('iframe[src*="internal-ma-ui-sandbox"]');
  await expect(iframe).toBeVisible();
  await expect(page.getByTitle('Live Preview @vbotma/ui')).toBeVisible();

  const sandboxFrame = page.frameLocator('iframe[src*="internal-ma-ui-sandbox"]');
  await expect(sandboxFrame.locator('#app')).not.toBeEmpty();

  errors.assertClean();
});
