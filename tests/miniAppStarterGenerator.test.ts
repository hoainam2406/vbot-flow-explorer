// tests/miniAppStarterGenerator.test.ts
import { describe, expect, it } from 'vitest';
import { validateMiniAppManifestJson } from '../src/core/miniAppManifestValidator';
import {
  exportStarterKitMarkdown,
  generateMiniAppStarterKit,
} from '../src/core/miniAppStarterGenerator';

describe('miniAppStarterGenerator', () => {
  it('generates a complete 5-file starter kit whose manifest.json passes validation with 0 errors', () => {
    const kit = generateMiniAppStarterKit({
      appId: 'vb-ma-sample-tool',
      nameVi: 'Công cụ mẫu',
      nameEn: 'Sample Tool',
      category: 'Tiện ích (utility)',
      placement: 'features_hub',
      version: '0.1.0',
      moduleTokens: ['CRM'],
      permissions: { KHACH_HANG: ['XEM'], CUOC_GOI: ['DANG_DIEN_RA'] },
      capabilities: {
        calling: true,
        fileTransfer: true,
        socketBridge: true,
        hostFetch: true,
        i18n: true,
      },
    });

    expect(kit.files.map((f) => f.path)).toEqual([
      'manifest.json',
      'package.json',
      'src/lib/vbotBridge.ts',
      'src/App.svelte',
      'README-INTEGRATION.md',
    ]);

    const manifestFile = kit.files.find((f) => f.path === 'manifest.json')!;
    const report = validateMiniAppManifestJson(manifestFile.content);
    expect(report.issues.filter((i) => i.severity === 'error')).toEqual([]);

    const bridgeFile = kit.files.find((f) => f.path === 'src/lib/vbotBridge.ts')!;
    expect(bridgeFile.content).toContain('get_supported_actions');
    expect(bridgeFile.content).toContain('supportsNativeFileTransfer');
    expect(bridgeFile.content).toContain('sendSocketAction');

    const md = exportStarterKitMarkdown(kit);
    expect(md).toContain('# Starter Kit Blueprint');
    expect(md).toContain('vb-ma-sample-tool');
  });
});
