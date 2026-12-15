// vite.config.ts
import { createHash } from 'node:crypto';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import tailwindcss from '@tailwindcss/vite';
import { flowDataPlugin } from './plugins/flowDataPlugin';

export const ADMIN_PASSCODE_SALT = 'vbot-flow-admin-v1:';
const DEFAULT_ADMIN_PASSCODE = 'vbot-admin';

export function resolveAdminPasscodeHash(
  buildTarget: 'public' | 'internal',
  env: Record<string, string | undefined> = process.env,
): string {
  if (buildTarget !== 'internal') return '';
  const explicitHash = env.VITE_ADMIN_PASSCODE_HASH?.trim();
  if (explicitHash && /^[a-f0-9]{64}$/i.test(explicitHash)) {
    return explicitHash.toLowerCase();
  }
  const passcode = env.VITE_ADMIN_PASSCODE?.trim() || DEFAULT_ADMIN_PASSCODE;
  return createHash('sha256').update(`${ADMIN_PASSCODE_SALT}${passcode}`).digest('hex');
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
