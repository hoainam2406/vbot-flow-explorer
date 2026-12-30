// tests/miniAppManifestValidator.test.ts
import { describe, expect, it } from 'vitest';
import {
  exportManifestReadinessMarkdown,
  validateMiniAppManifestJson,
} from '../src/core/miniAppManifestValidator';

describe('miniAppManifestValidator', () => {
  it('passes valid real manifest and computes file transfer host compatibility', () => {
    const manifest = JSON.stringify({
      schemaVersion: 1,
      appId: 'vb-ma-user-status',
      name: 'Trạng thái tài khoản',
      version: '0.1.11',
      entry: 'index.html',
      hidden: true,
      sdk: { package: '@vbotma/sdk', minVersion: '1.3.0' },
      capabilities: { moduleTokens: [], hostFetch: [], permissions: {} },
    });
    const report = validateMiniAppManifestJson(manifest, {
      usedActions: ['choose_file', 'user_state_socket_send'],
    });
    expect(report.status).toBe('ready');
    expect(report.readinessScore).toBe(100);
    expect(report.compatibility.minAndroidSdk).toBe('1.5.0');
    expect(report.compatibility.minIosSdk).toBe('0.1.0-31a4302');
    expect(report.compatibility.requiresSupportedActionsCheck).toBe(true);

    const md = exportManifestReadinessMarkdown(report);
    expect(md).toContain('vb-ma-user-status');
    expect(md).toContain('get_supported_actions');
  });

  it('flags invalid JSON, unknown module errors, and legacy alias warnings', () => {
    const badJson = validateMiniAppManifestJson('{ broken');
    expect(badJson.status).toBe('blocked');
    expect(badJson.validJson).toBe(false);

    const aliased = validateMiniAppManifestJson(
      JSON.stringify({
        schemaVersion: 1,
        appId: 'vb-ma-crm',
        name: 'CRM',
        version: '1.0.0',
        entry: 'index.html',
        sdk: { package: '@vbotma/sdk', minVersion: '1.3.0' },
        capabilities: {
          permissions: {
            CRM: ['VIEW'],
            UNKNOWN_MOD: ['XEM'],
          },
        },
      }),
    );
    expect(aliased.status).toBe('blocked');
    expect(aliased.issues.some((i) => i.code === 'MODULE_ALIAS_USED')).toBe(true);
    expect(aliased.issues.some((i) => i.code === 'ACTION_ALIAS_USED')).toBe(true);
    expect(aliased.issues.some((i) => i.code === 'UNKNOWN_PERMISSION_MODULE')).toBe(true);
  });
});
