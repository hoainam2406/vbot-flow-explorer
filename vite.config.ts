// vite.config.ts
import { createHash } from 'node:crypto';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import tailwindcss from '@tailwindcss/vite';
import { flowDataPlugin } from './plugins/flowDataPlugin.ts';

export const ADMIN_PASSCODE_SALT = 'vbot-flow-admin-v1:';
const DEFAULT_ADMIN_PASSCODE = 'vbot-admin';
const MIN_ADMIN_PASSCODE_LENGTH = 8;

export function resolveAdminPasscodeHash(
  buildTarget: 'public' | 'internal',
  env: Record<string, string | undefined> = process.env,
  warn: (message: string) => void = console.warn,
): string {
  if (buildTarget !== 'internal') return '';

  const explicitHash = env.VITE_ADMIN_PASSCODE_HASH?.trim();
  if (explicitHash) {
    if (!/^[a-f0-9]{64}$/i.test(explicitHash)) {
      throw new Error(
        'Invalid VITE_ADMIN_PASSCODE_HASH: expected a 64-character hexadecimal SHA-256 hash.',
      );
    }
    return explicitHash.toLowerCase();
  }

  const isCi = env.CI === 'true';
  const isStrict = env.STRICT_ADMIN_PASSCODE === '1';
  const rawPasscode = env.VITE_ADMIN_PASSCODE?.trim();

  if (!rawPasscode) {
    if (isStrict) {
      throw new Error(
        'Missing required ADMIN_PASSCODE: set VITE_ADMIN_PASSCODE or VITE_ADMIN_PASSCODE_HASH when STRICT_ADMIN_PASSCODE=1.',
      );
    }
    if (isCi) {
      warn(
        '[security] ADMIN_PASSCODE is not configured (VITE_ADMIN_PASSCODE / VITE_ADMIN_PASSCODE_HASH missing); falling back to default passcode for internal build.',
      );
    }
    return createHash('sha256')
      .update(`${ADMIN_PASSCODE_SALT}${DEFAULT_ADMIN_PASSCODE}`)
      .digest('hex');
  }

  if (isCi && rawPasscode.length < MIN_ADMIN_PASSCODE_LENGTH) {
    warn(
      `[security] VITE_ADMIN_PASSCODE is shorter than ${MIN_ADMIN_PASSCODE_LENGTH} characters; consider using a stronger passcode.`,
    );
  }

  return createHash('sha256').update(`${ADMIN_PASSCODE_SALT}${rawPasscode}`).digest('hex');
}

export function normalizeBasePath(raw?: string): string {
  const value = raw?.trim();
  if (!value || value === '/') return '/';
  if (value === './') return './';
  const trimmed = value.replace(/^\/+|\/+$/g, '');
  return trimmed ? `/${trimmed}/` : '/';
}

const buildTarget = process.env.BUILD_TARGET === 'public' ? 'public' : 'internal';

export default defineConfig({
  base: normalizeBasePath(process.env.VITE_BASE_PATH),
  plugins: [vue(), tailwindcss(), flowDataPlugin(buildTarget)],
  define: {
    __ENABLE_TECH_MODE__: JSON.stringify(buildTarget === 'internal'),
    __BUILD_TARGET__: JSON.stringify(buildTarget),
    __ADMIN_PASSCODE_HASH__: JSON.stringify(resolveAdminPasscodeHash(buildTarget)),
  },
});
