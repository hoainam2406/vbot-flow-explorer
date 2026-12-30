import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  expect: {
    timeout: 10_000,
  },
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? [['html', { open: 'never' }], ['github']]
    : [['list'], ['html', { open: 'never' }]],
  use: {
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [
    {
      url: 'http://127.0.0.1:4173',
      command:
        'pnpm exec vite preview --outDir dist-internal --host 127.0.0.1 --port 4173 --strictPort',
      reuseExistingServer: !process.env.CI,
    },
    {
      url: 'http://127.0.0.1:4174',
      command:
        'pnpm exec vite preview --outDir dist-public --host 127.0.0.1 --port 4174 --strictPort',
      reuseExistingServer: !process.env.CI,
    },
  ],
});
