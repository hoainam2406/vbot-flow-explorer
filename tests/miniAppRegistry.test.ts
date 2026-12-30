// tests/miniAppRegistry.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { scanLocalMiniAppRepos } from '../plugins/devWorkspaceMiddleware';
import { loadMiniAppRegistry } from '../plugins/flowDataPlugin';
import {
  buildMiniAppCatalogFromRegistry,
  deleteMiniAppRegistryRecord,
  saveMiniAppRegistryToWorkspace,
  toMiniAppCatalogEntry,
  upsertMiniAppRegistryRecord,
} from '../src/core/miniAppRegistryStore';
import {
  buildDevBridgeShimSnippet,
  validateIframeDevUrl,
} from '../src/core/miniAppSandboxEngine';
import { MINI_APP_CATALOG } from '../src/data/miniAppBridgeCatalog';
import {
  isSafeDevUrl,
  MiniAppRegistryRecordSchema,
  SEMVER_LIKE_RE,
  validateMiniAppRegistry,
} from '../src/data/miniAppRegistrySchema';

describe('miniAppRegistry & Drift Radar', () => {
  it('validates data/miniapps.json and covers all 43 catalog entries', () => {
    const reg = loadMiniAppRegistry(process.cwd());
    expect(reg).not.toBeNull();
    const validation = validateMiniAppRegistry(reg);
    expect(validation.ok).toBe(true);
    if (!validation.ok) return;
    expect(validation.data.apps).toHaveLength(MINI_APP_CATALOG.length);
    const ids = new Set(validation.data.apps.map((a) => a.id));
    for (const c of MINI_APP_CATALOG) {
      expect(ids.has(c.id)).toBe(true);
    }
    const statusApp = validation.data.apps.find((a) => a.id === 'vb-ma-user-status');
    expect(statusApp?.branchNotes['Nam-dev']).toBeDefined();
    expect(statusApp?.branchNotes['Nam-dev-SBSI']).toBeDefined();
  });

  it('supports CRUD upsert/delete on registry file', () => {
    const reg = loadMiniAppRegistry(process.cwd())!;
    const updated = upsertMiniAppRegistryRecord(reg, {
      ...reg.apps[0]!,
      id: 'vb-ma-custom-test',
      nameVi: 'Custom Test',
      version: '0.2.0',
    });
    expect(updated.apps.length).toBe(reg.apps.length + 1);
    const removed = deleteMiniAppRegistryRecord(updated, 'vb-ma-custom-test');
    expect(removed.apps.length).toBe(reg.apps.length);
  });

  it('scans local vb-ma-* repos and detects version/SDK/UI drift safely', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vbot-ma-scan-'));
    try {
      fs.mkdirSync(path.join(tmpRoot, 'vb-ma-sdk'), { recursive: true });
      fs.writeFileSync(path.join(tmpRoot, 'vb-ma-sdk', 'package.json'), JSON.stringify({ version: '1.3.3' }));
      fs.mkdirSync(path.join(tmpRoot, 'vb-ma-ui'), { recursive: true });
      fs.writeFileSync(path.join(tmpRoot, 'vb-ma-ui', 'package.json'), JSON.stringify({ version: '1.8.3' }));

      const appDir = path.join(tmpRoot, 'vb-ma-sample');
      fs.mkdirSync(appDir, { recursive: true });
      fs.writeFileSync(
        path.join(appDir, 'package.json'),
        JSON.stringify({
          version: '0.1.2',
          dependencies: {
            '@vbotma/sdk': 'https://example.com/vbotma-sdk-1.2.0.tgz',
            '@vbotma/ui': 'github:VBotDevTeam/vb-ma-ui#v1.7.0',
          },
        }),
      );
      fs.writeFileSync(
        path.join(appDir, 'manifest.json'),
        JSON.stringify({
          schemaVersion: 1,
          appId: 'vb-ma-sample',
          version: '0.1.1',
          sdk: { package: '@vbotma/sdk', minVersion: '1.2.0' },
          capabilities: { moduleTokens: ['CRM'], permissions: { KHACH_HANG: ['XEM'] } },
        }),
      );

      const report = scanLocalMiniAppRepos({ parentDir: tmpRoot });
      expect(report.items).toHaveLength(1);
      const item = report.items[0]!;
      expect(item.webSdkVersion).toBe('1.2.0');
      expect(item.uiKitVersion).toBe('1.7.0');
      expect(item.driftIssues.length).toBeGreaterThanOrEqual(3);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates safe devUrl and rejects unsafe URLs, credentials, and self-framing', () => {
    expect(isSafeDevUrl('http://localhost:5174').ok).toBe(true);
    expect(isSafeDevUrl('http://127.0.0.1:3000').ok).toBe(true);
    expect(isSafeDevUrl('http://[::1]:5173').ok).toBe(true);
    expect(isSafeDevUrl('http://app.local:8080').ok).toBe(true);

    const localHttps = isSafeDevUrl('https://localhost:5174');
    expect(localHttps.ok).toBe(true);
    if (localHttps.ok) expect(localHttps.isRemoteHttps).toBe(false);

    const remoteHttps = isSafeDevUrl('https://dev.vbot.vn');
    expect(remoteHttps.ok).toBe(true);
    if (remoteHttps.ok) expect(remoteHttps.isRemoteHttps).toBe(true);

    expect(isSafeDevUrl('http://attacker.example').ok).toBe(false);
    expect(isSafeDevUrl('http://10.0.0.1').ok).toBe(false);
    expect(isSafeDevUrl('javascript:alert(1)').ok).toBe(false);
    expect(isSafeDevUrl('data:text/html,<script>alert(1)</script>').ok).toBe(false);
    expect(isSafeDevUrl('http://user:pass@localhost:5174').ok).toBe(false);
    expect(isSafeDevUrl('https://user:pass@dev.vbot.vn').ok).toBe(false);
    expect(isSafeDevUrl('http://localhost:5173/app', 'http://localhost:5173').ok).toBe(false);

    // validateIframeDevUrl shares the same rule
    expect(validateIframeDevUrl('http://localhost:5174').valid).toBe(true);
    expect(validateIframeDevUrl('http://user:pass@localhost:5174').valid).toBe(false);
    expect(validateIframeDevUrl('https://user:pass@dev.vbot.vn').valid).toBe(false);
    expect(validateIframeDevUrl('http://localhost:5173', 'http://localhost:5173').valid).toBe(false);
    expect(validateIframeDevUrl('https://dev.vbot.vn').isRemoteHttps).toBe(true);

    const reg = loadMiniAppRegistry(process.cwd())!;
    const base = reg.apps[0]!;
    expect(
      MiniAppRegistryRecordSchema.safeParse({ ...base, devUrl: 'http://localhost:5174' }).success,
    ).toBe(true);
    expect(
      MiniAppRegistryRecordSchema.safeParse({ ...base, devUrl: 'http://attacker.example' }).success,
    ).toBe(false);
    expect(
      MiniAppRegistryRecordSchema.safeParse({ ...base, devUrl: 'http://user:pass@localhost:5174' }).success,
    ).toBe(false);
  });

  it('enforces semver-like format on version and min*Sdk while accepting existing commit tags', () => {
    expect(SEMVER_LIKE_RE.test('1.0.0')).toBe(true);
    expect(SEMVER_LIKE_RE.test('0.1.0-31a4302')).toBe(true);
    expect(SEMVER_LIKE_RE.test('not-a-semver')).toBe(false);

    const reg = loadMiniAppRegistry(process.cwd())!;
    const base = reg.apps[0]!;
    expect(
      MiniAppRegistryRecordSchema.safeParse({ ...base, minIosSdk: '0.1.0-31a4302' }).success,
    ).toBe(true);
    expect(
      MiniAppRegistryRecordSchema.safeParse({ ...base, version: 'not-a-semver' }).success,
    ).toBe(false);
    expect(
      MiniAppRegistryRecordSchema.safeParse({ ...base, minWebSdk: 'not-a-semver' }).success,
    ).toBe(false);
    expect(
      MiniAppRegistryRecordSchema.safeParse({ ...base, minIosSdk: 'not-a-semver' }).success,
    ).toBe(false);
    expect(
      MiniAppRegistryRecordSchema.safeParse({ ...base, minAndroidSdk: 'not-a-semver' }).success,
    ).toBe(false);
  });

  it('adapts registry records to MiniAppCatalogEntry via adapter helpers', () => {
    const reg = loadMiniAppRegistry(process.cwd())!;
    const sample = reg.apps.find((a) => a.id === 'vb-ma-user-status')!;
    const entry = toMiniAppCatalogEntry(sample);
    expect(entry).toEqual({
      id: sample.id,
      nameVi: sample.nameVi,
      nameEn: sample.nameEn,
      category: sample.category,
      placement: sample.placement,
      accessLevel: sample.accessLevel,
      bridgeTier: sample.bridgeTier,
      iosPermissionRule: sample.iosPermissionRule,
      androidPermissionRule: sample.androidPermissionRule,
      customActions: sample.customActions,
      simulatorFlowId: sample.simulatorFlowId,
      relatedNodeId: sample.relatedNodeId,
      parityNote: sample.parityNote,
    });

    const catalog = buildMiniAppCatalogFromRegistry(reg);
    expect(catalog).toHaveLength(reg.apps.length);
    expect(catalog.map((c) => c.id)).toEqual(reg.apps.map((a) => a.id));
  });

  it('deletes record and persists to disk via saveMiniAppRegistryToWorkspace, preserving draft on failure', async () => {
    const reg = loadMiniAppRegistry(process.cwd())!;
    const targetId = 'vb-ma-custom-to-delete';
    const withAdded = upsertMiniAppRegistryRecord(reg, {
      ...reg.apps[0]!,
      id: targetId,
      nameVi: 'Delete Me',
      version: '0.1.0',
    });
    const afterDelete = deleteMiniAppRegistryRecord(withAdded, targetId);
    expect(afterDelete.apps.some((a) => a.id === targetId)).toBe(false);

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true, updatedAt: afterDelete.updatedAt }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const okRes = await saveMiniAppRegistryToWorkspace(afterDelete);
    expect(okRes.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      '/__vbot-dev/save-miniapps',
      expect.objectContaining({ method: 'POST' }),
    );
    const sentBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(sentBody.apps.some((a: { id: string }) => a.id === targetId)).toBe(false);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: false, error: 'disk read-only' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const failRes = await saveMiniAppRegistryToWorkspace(afterDelete);
    expect(failRes.ok).toBe(false);
    if (!failRes.ok) {
      expect(failRes.error).toContain('disk read-only');
    }
    // Draft object remains intact for retry
    expect(afterDelete.apps).toHaveLength(reg.apps.length);
  });

  it('generates dev bridge shim scoped to STUDIO_ORIGIN without wildcard and checks event source/origin', () => {
    const snippet = buildDevBridgeShimSnippet('https://studio.local');
    expect(snippet).toContain('const STUDIO_ORIGIN = "https://studio.local";');
    expect(snippet).toContain(', STUDIO_ORIGIN);');
    expect(snippet).not.toContain("'*'");
    expect(snippet).toContain('event.source !== window.parent || event.origin !== STUDIO_ORIGIN');
  });
});
