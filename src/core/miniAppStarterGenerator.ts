// src/core/miniAppStarterGenerator.ts
import type { MiniAppPlacementSchema } from '../data/miniAppRegistrySchema';
import type { z } from 'zod';

export type MiniAppStarterPlacement = z.infer<typeof MiniAppPlacementSchema>;

export interface MiniAppStarterOptions {
  appId: string;
  nameVi: string;
  nameEn: string;
  category: string;
  placement: MiniAppStarterPlacement;
  version?: string;
  moduleTokens: string[];
  permissions: Record<string, string[]>;
  capabilities: {
    calling?: boolean;
    fileTransfer?: boolean;
    socketBridge?: boolean;
    hostFetch?: boolean;
    i18n?: boolean;
  };
}

export interface GeneratedStarterFile {
  path: string;
  language: 'json' | 'typescript' | 'svelte' | 'markdown';
  content: string;
}

export interface GeneratedStarterKit {
  appId: string;
  files: GeneratedStarterFile[];
}

export function generateMiniAppStarterKit(
  options: MiniAppStarterOptions,
): GeneratedStarterKit {
  const appId = options.appId.trim() || 'vb-ma-new-app';
  const version = options.version?.trim() || '0.1.0';
  const minWebSdk = options.capabilities.fileTransfer
    ? '1.3.3'
    : options.capabilities.socketBridge
      ? '1.3.0'
      : '1.3.0';

  const manifestObj: Record<string, unknown> = {
    schemaVersion: 1,
    appId,
    name: options.nameVi.trim() || appId,
    version,
    entry: 'index.html',
    ...(options.placement === 'hidden_setting' || options.placement === 'inline_tab'
      ? { hidden: true }
      : {}),
    sdk: {
      package: '@vbotma/sdk',
      minVersion: minWebSdk,
    },
    capabilities: {
      moduleTokens: options.moduleTokens,
      hostFetch: options.capabilities.hostFetch ? ['/api/'] : [],
      permissions: options.permissions,
    },
  };

  const packageObj = {
    name: appId,
    private: true,
    version,
    type: 'module',
    scripts: {
      dev: 'vite dev',
      build: 'vite build',
      check: 'svelte-check --tsconfig ./tsconfig.json',
      test: 'vitest run',
    },
    dependencies: {
      '@vbotma/sdk': `https://vb-ma.vbplatform.workers.dev/sdks/vbotma-sdk-${minWebSdk}.tgz`,
      '@vbotma/ui': 'github:VBotDevTeam/vb-ma-ui#v1.8.3',
    },
    devDependencies: {
      '@sveltejs/vite-plugin-svelte': '^5.0.3',
      '@tailwindcss/vite': '^4.2.2',
      ...(options.capabilities.i18n ? { '@inlang/paraglide-js': '^2.28.0' } : {}),
      svelte: '^5.54.1',
      tailwindcss: '^4.2.2',
      typescript: '^5.9.3',
      vite: '^8.0.1',
    },
  };

  const bridgeLines = [
    `// src/lib/vbotBridge.ts — Typed bridge wrapper cho ${appId}`,
    `import {`,
    `  ready,`,
    `  retrieveLaunchParams,`,
    `  requestMiniAppToken,`,
    `  requestModuleToken,`,
    ...(options.capabilities.calling ? [`  makeCall,`] : []),
    `} from '@vbotma/sdk';`,
    ``,
    `export type AppLocale = 'vi' | 'en' | 'my';`,
    ``,
    `export function initVBotApp() {`,
    `  const params = retrieveLaunchParams();`,
    `  ready();`,
    `  const langRaw = String((params as { language?: string })?.language ?? 'vi');`,
    `  const locale: AppLocale = langRaw.startsWith('my') ? 'my' : langRaw.startsWith('en') ? 'en' : 'vi';`,
    `  return { params, locale };`,
    `}`,
    ``,
    `export async function fetchTokenWithRecovery(moduleName?: string) {`,
    `  try {`,
    `    return moduleName ? await requestModuleToken(moduleName) : await requestMiniAppToken();`,
    `  } catch (err) {`,
    `    // Recover-First 3 tầng: retry force=true 1 lần trước khi xử lý session_invalidated`,
    `    return moduleName ? await requestModuleToken(moduleName, 5000, true) : await requestMiniAppToken(5000);`,
    `  }`,
    `}`,
    ``,
    `export async function getHostSupportedActions(): Promise<string[]> {`,
    `  return new Promise((resolve) => {`,
    `    const w = window as unknown as { VbMA?: { post?: (e: string, d: unknown) => void; on?: (e: string, cb: (d: { actions?: string[] }) => void) => void } };`,
    `    if (!w.VbMA?.post || !w.VbMA?.on) return resolve([]);`,
    `    const timer = setTimeout(() => resolve([]), 3000);`,
    `    w.VbMA.on('supported_actions_result', (data) => {`,
    `      clearTimeout(timer);`,
    `      resolve(Array.isArray(data?.actions) ? data.actions : []);`,
    `    });`,
    `    w.VbMA.post('get_supported_actions', { request_id: 'cap_' + Date.now() });`,
    `  });`,
    `}`,
  ];

  if (options.capabilities.fileTransfer) {
    bridgeLines.push(
      ``,
      `export async function supportsNativeFileTransfer(): Promise<boolean> {`,
      `  const actions = await getHostSupportedActions();`,
      `  return actions.includes('choose_file') && actions.includes('upload_file');`,
      `}`,
    );
  }

  if (options.capabilities.calling) {
    bridgeLines.push(
      ``,
      `export function dialCustomer(phoneNumber: string, displayName?: string) {`,
      `  return makeCall({ phoneNumber, displayName, typeCall: 'app_to_phone' });`,
      `}`,
    );
  }

  if (options.capabilities.socketBridge) {
    bridgeLines.push(
      ``,
      `export function sendSocketAction(rawPayload: string) {`,
      `  const w = window as unknown as { VbMA?: { post?: (e: string, d: unknown) => void } };`,
      `  w.VbMA?.post?.('request_host_action', {`,
      `    request_id: 'ws_' + Date.now(),`,
      `    action: 'user_state_socket_send',`,
      `    payload: { method: 'vbot.state', raw_payload: rawPayload },`,
      `  });`,
      `}`,
    );
  }

  const svelteCode = `<script lang="ts">
  import { onMount } from 'svelte';
  import { Button } from '@vbotma/ui';
  import { initVBotApp, type AppLocale } from './lib/vbotBridge';

  let locale = $state<AppLocale>('vi');
  let statusText = $state('Đang khởi tạo...');

  onMount(() => {
    const ctx = initVBotApp();
    locale = ctx.locale;
    statusText = locale === 'en' ? 'Ready' : locale === 'my' ? 'အသင့်ဖြစ်ပြီ' : 'Sẵn sàng';
  });
</script>

<main class="flex min-h-screen flex-col gap-4 bg-background p-4 text-foreground">
  <header class="rounded-xl border border-border bg-card p-4">
    <h1 class="text-base font-bold">${options.nameVi || appId}</h1>
    <p class="text-xs text-muted-foreground">${appId} · v${version} · {statusText}</p>
  </header>
  <Button onclick={() => (statusText = 'Clicked!')}>Bắt đầu</Button>
</main>
`;

  const readme = `# ${options.nameVi || appId} (\`${appId}\`)

## Checklist tích hợp Host App & Explorer
- [ ] **Web SDK**: \`@vbotma/sdk >= ${minWebSdk}\`
- [ ] **UI Kit**: \`@vbotma/ui >= 1.8.3\`
- [ ] **iOS Host**: Kiểm tra \`MiniAppService.swift\` & \`VbMaSDK >= ${options.capabilities.fileTransfer || options.capabilities.socketBridge ? '0.1.0-31a4302' : '0.1.0-a865c87'}\`
- [ ] **Android Host**: Kiểm tra \`MiniAppHelper.kt\` & \`VbMaSDK >= ${options.capabilities.fileTransfer || options.capabilities.socketBridge ? '1.5.0' : '0.1.0-6eeebb5'}\`
- [ ] **Flow Explorer**: Đăng ký \`${appId}\` vào \`data/miniapps.json\`, \`src/data/miniAppBridgeCatalog.ts\` và \`src/data/miniAppPermissionMatrix.ts\`
- [ ] **i18n**: ${options.capabilities.i18n ? 'Đã bật cấu trúc vi / en / my' : 'Chưa bật đa ngôn ngữ'}
`;

  return {
    appId,
    files: [
      { path: 'manifest.json', language: 'json', content: JSON.stringify(manifestObj, null, 2) },
      { path: 'package.json', language: 'json', content: JSON.stringify(packageObj, null, 2) },
      { path: 'src/lib/vbotBridge.ts', language: 'typescript', content: bridgeLines.join('\n') },
      { path: 'src/App.svelte', language: 'svelte', content: svelteCode },
      { path: 'README-INTEGRATION.md', language: 'markdown', content: readme },
    ],
  };
}

export function exportStarterKitMarkdown(kit: GeneratedStarterKit): string {
  return [
    `# Starter Kit Blueprint · \`${kit.appId}\``,
    '',
    ...kit.files.flatMap((f) => [
      `## \`${f.path}\``,
      '```' + f.language,
      f.content,
      '```',
      '',
    ]),
  ].join('\n');
}
