import { expect, type Page } from '@playwright/test';

export const INTERNAL_URL = 'http://127.0.0.1:4173/';
export const PUBLIC_URL = 'http://127.0.0.1:4174/';
export const ADMIN_PASSCODE = process.env.E2E_ADMIN_PASSCODE ?? 'test-passcode-e2e';

export interface ErrorCollector {
  consoleErrors: string[];
  pageErrors: string[];
  assertClean: () => void;
}

export function attachErrorCollector(page: Page): ErrorCollector {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  return {
    consoleErrors,
    pageErrors,
    assertClean: () => {
      expect(consoleErrors, `Unexpected console errors: ${consoleErrors.join('\n')}`).toEqual([]);
      expect(pageErrors, `Unexpected page errors: ${pageErrors.join('\n')}`).toEqual([]);
    },
  };
}

export async function unlockAdminGate(page: Page): Promise<void> {
  const standaloneStudio = page.getByRole('region', {
    name: 'Mini App Studio — Cầu nối Host App và Mini App',
  });
  await expect(standaloneStudio).toBeVisible();

  const brandTrigger = page.locator('aside').getByText('Mini App Studio', { exact: true });
  await expect(brandTrigger).toBeVisible();

  for (let i = 0; i < 5; i += 1) {
    await brandTrigger.click();
  }

  const modal = page.getByRole('dialog', { name: 'Mở chế độ quản lý' });
  await expect(modal).toBeVisible();

  await modal.locator('#admin-unlock-passcode').fill(ADMIN_PASSCODE);
  await modal.getByRole('button', { name: 'Mở khóa' }).click();

  await expect(modal).toBeHidden();
  await expect(page.getByRole('group', { name: 'Chuyển đổi Workspace' })).toBeVisible();
}
