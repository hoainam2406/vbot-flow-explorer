// tests/miniAppRegistrySync.test.ts
import { describe, expect, it } from 'vitest';
import { loadMergedDataset } from '../plugins/flowDataPlugin';
import { auditMiniAppConsistency, type MiniAppApiSnapshotDiff } from '../src/core/auditSyncEngine';
import { ALL_SANDBOX_COMMANDS } from '../src/core/miniAppContractBuilder';
import {
  applyLocalScanToRegistry,
  applySnapshotDiffToRegistry,
  MiniAppApiSnapshotSchema,
} from '../src/core/miniAppRegistrySync';
import { CORE_BRIDGE_SPECS, type MiniAppCatalogEntry } from '../src/data/miniAppBridgeCatalog';
import {
  validateMiniAppRegistry,
  type MiniAppLocalScanReport,
  type MiniAppRegistryFile,
} from '../src/data/miniAppRegistrySchema';

function makeBaseRegistry(): MiniAppRegistryFile {
  return {
    schemaVersion: '1.0',
    updatedAt: '2026-01-10',
    targetSdkVersions: {
      webSdk: '1.3.3',
      uiKit: '1.8.3',
      iosSdk: '0.1.0-31a4302',
      androidSdk: '1.5.0',
    },
    apps: [
      {
        id: 'vb-ma-existing',
        nameVi: 'App hiện có',
        nameEn: 'Existing App',
        category: 'Tiện ích (utility)',
        placement: 'features_hub',
        accessLevel: 'member_perm',
        bridgeTier: 'custom_bridge',
        lifecycle: 'active',
        version: '1.0.0',
        repoName: 'vb-ma-existing',
        owner: 'Platform Team',
        devUrl: 'http://localhost:5173',
        signatureStatus: 'signed',
        iosPermissionRule: 'Quyền iOS chuẩn',
        androidPermissionRule: 'Quyền Android chuẩn',
        customActions: ['custom_ping'],
        parityNote: 'Đã đồng bộ iOS/Android',
        branchNotes: { 'Nam-dev': 'Ghi chú nhánh chính' },
        lastVerifiedAt: '2026-01-05',
      },
      {
        id: 'vb-ma-untouched',
        nameVi: 'App không đổi',
        nameEn: 'Untouched App',
        category: 'Cuộc gọi',
        placement: 'inline_tab',
        accessLevel: 'everyone',
        bridgeTier: 'core_sdk',
        lifecycle: 'active',
        version: '2.1.0',
        repoName: 'vb-ma-untouched',
        signatureStatus: 'signed',
        iosPermissionRule: 'Mọi user',
        androidPermissionRule: 'Mọi user',
        customActions: [],
        branchNotes: {},
        lastVerifiedAt: '2026-01-01',
      },
    ],
  };
}

describe('miniAppRegistrySync', () => {
  describe('applyLocalScanToRegistry', () => {
    it('updates version and lastVerifiedAt only for changed apps, preserves curated fields, adds valid beta repos, and does not mutate input', () => {
      const input = makeBaseRegistry();
      const snapshotBefore = structuredClone(input);

      const report: MiniAppLocalScanReport = {
        parentDir: '/workspace',
        scannedAt: '2026-12-25T00:00:00.000Z',
        targetWebSdk: '1.3.3',
        targetUiKit: '1.8.3',
        issueCount: 0,
        items: [
          {
            repoName: 'vb-ma-existing',
            repoPath: '/workspace/vb-ma-existing',
            appId: 'vb-ma-existing',
            hasPackageJson: true,
            hasManifestJson: true,
            manifestVersion: '1.2.0-beta.1',
            moduleTokens: [],
            permissionModules: [],
            registeredInRegistry: true,
            driftIssues: [],
          },
          {
            repoName: 'vb-ma-untouched',
            repoPath: '/workspace/vb-ma-untouched',
            appId: 'vb-ma-untouched',
            hasPackageJson: true,
            hasManifestJson: true,
            manifestVersion: '2.1.0',
            moduleTokens: [],
            permissionModules: [],
            registeredInRegistry: true,
            driftIssues: [],
          },
          {
            repoName: 'vb-ma-new-beta',
            repoPath: '/workspace/vb-ma-new-beta',
            appId: 'vb-ma-new-beta',
            hasPackageJson: true,
            hasManifestJson: true,
            manifestVersion: '0.3.0',
            moduleTokens: [],
            permissionModules: [],
            registeredInRegistry: false,
            driftIssues: [],
          },
        ],
      };

      const result = applyLocalScanToRegistry(input, report, '2026-12-25');

      // Does not mutate input
      expect(input).toEqual(snapshotBefore);

      // Summary lists
      expect(result.updatedIds).toEqual(['vb-ma-existing']);
      expect(result.addedIds).toEqual(['vb-ma-new-beta']);
      expect(result.skippedIds).toEqual([]);
      expect(result.warnings).toEqual([]);

      // Updated app keeps curated fields and updates version + lastVerifiedAt
      const updated = result.registry.apps.find((a) => a.id === 'vb-ma-existing');
      expect(updated?.version).toBe('1.2.0-beta.1');
      expect(updated?.lastVerifiedAt).toBe('2026-12-25');
      expect(updated?.owner).toBe('Platform Team');
      expect(updated?.lifecycle).toBe('active');
      expect(updated?.devUrl).toBe('http://localhost:5173');
      expect(updated?.branchNotes).toEqual({ 'Nam-dev': 'Ghi chú nhánh chính' });
      expect(updated?.parityNote).toBe('Đã đồng bộ iOS/Android');
      expect(updated?.customActions).toEqual(['custom_ping']);

      // Untouched app retains original lastVerifiedAt
      const untouched = result.registry.apps.find((a) => a.id === 'vb-ma-untouched');
      expect(untouched?.lastVerifiedAt).toBe('2026-01-01');

      // Newly discovered app gets beta + pending placeholder
      const added = result.registry.apps.find((a) => a.id === 'vb-ma-new-beta');
      expect(added).toBeDefined();
      expect(added?.lifecycle).toBe('beta');
      expect(added?.signatureStatus).toBe('pending');
      expect(added?.version).toBe('0.3.0');
      expect(added?.lastVerifiedAt).toBe('2026-12-25');

      // Registry updatedAt bumps when changes occur
      expect(result.registry.updatedAt).toBe('2026-12-25');

      // Always valid
      expect(validateMiniAppRegistry(result.registry).ok).toBe(true);
    });

    it('skips repos with invalid IDs or invalid semver versions and records warnings', () => {
      const input = makeBaseRegistry();
      const report: MiniAppLocalScanReport = {
        parentDir: '/workspace',
        scannedAt: '2026-12-25T00:00:00.000Z',
        issueCount: 0,
        items: [
          {
            repoName: 'vb-ma-BAD_ID',
            repoPath: '/workspace/vb-ma-BAD_ID',
            appId: 'INVALID_APP_ID',
            hasPackageJson: true,
            hasManifestJson: true,
            manifestVersion: '1.0.0',
            moduleTokens: [],
            permissionModules: [],
            registeredInRegistry: false,
            driftIssues: [],
          },
          {
            repoName: 'vb-ma-bad-ver',
            repoPath: '/workspace/vb-ma-bad-ver',
            appId: 'vb-ma-bad-ver',
            hasPackageJson: true,
            hasManifestJson: true,
            manifestVersion: 'not-a-semver',
            moduleTokens: [],
            permissionModules: [],
            registeredInRegistry: false,
            driftIssues: [],
          },
          {
            repoName: 'vb-ma-existing',
            repoPath: '/workspace/vb-ma-existing',
            appId: 'vb-ma-existing',
            hasPackageJson: true,
            hasManifestJson: true,
            manifestVersion: 'v1.2',
            moduleTokens: [],
            permissionModules: [],
            registeredInRegistry: true,
            driftIssues: [],
          },
        ],
      };

      const result = applyLocalScanToRegistry(input, report, '2026-12-25');

      expect(result.updatedIds).toEqual([]);
      expect(result.addedIds).toEqual([]);
      expect(result.skippedIds).toEqual(['INVALID_APP_ID', 'vb-ma-bad-ver', 'vb-ma-existing']);
      expect(result.warnings.length).toBeGreaterThanOrEqual(3);
      // No changes applied -> updatedAt and lastVerifiedAt untouched
      expect(result.registry.updatedAt).toBe('2026-01-10');
      expect(result.registry.apps.find((a) => a.id === 'vb-ma-existing')?.version).toBe('1.0.0');
      expect(result.registry.apps.find((a) => a.id === 'vb-ma-existing')?.lastVerifiedAt).toBe(
        '2026-01-05',
      );
      expect(validateMiniAppRegistry(result.registry).ok).toBe(true);
    });

    it('deduplicates duplicate appIds in report.items and omits whitespace repoName on new placeholders', () => {
      const input = makeBaseRegistry();
      const report: MiniAppLocalScanReport = {
        parentDir: '/workspace',
        scannedAt: '2026-12-25T00:00:00.000Z',
        issueCount: 0,
        items: [
          {
            repoName: 'vb-ma-dup-one',
            repoPath: '/workspace/vb-ma-dup-one',
            appId: 'vb-ma-dup',
            hasPackageJson: true,
            hasManifestJson: true,
            manifestVersion: '0.2.0',
            moduleTokens: [],
            permissionModules: [],
            registeredInRegistry: false,
            driftIssues: [],
          },
          {
            repoName: 'vb-ma-dup-two',
            repoPath: '/workspace/vb-ma-dup-two',
            appId: 'vb-ma-dup',
            hasPackageJson: true,
            hasManifestJson: true,
            manifestVersion: '9.9.9',
            moduleTokens: [],
            permissionModules: [],
            registeredInRegistry: false,
            driftIssues: [],
          },
          {
            repoName: '   ',
            repoPath: '/workspace/blank',
            appId: 'vb-ma-blank-repo',
            hasPackageJson: true,
            hasManifestJson: true,
            manifestVersion: '0.4.0',
            moduleTokens: [],
            permissionModules: [],
            registeredInRegistry: false,
            driftIssues: [],
          },
        ],
      };

      const result = applyLocalScanToRegistry(input, report, '2026-12-25');

      expect(result.addedIds).toEqual(['vb-ma-dup', 'vb-ma-blank-repo']);
      expect(result.skippedIds).toEqual(['vb-ma-dup']);
      expect(
        result.warnings.some(
          (w) => w.includes('vb-ma-dup-one') && w.includes('vb-ma-dup-two'),
        ),
      ).toBe(true);

      const dupApp = result.registry.apps.find((a) => a.id === 'vb-ma-dup');
      expect(dupApp?.version).toBe('0.2.0');
      expect(dupApp?.repoName).toBe('vb-ma-dup-one');

      const blankRepoApp = result.registry.apps.find((a) => a.id === 'vb-ma-blank-repo');
      expect(blankRepoApp).toBeDefined();
      expect(blankRepoApp?.repoName).toBeUndefined();

      expect(validateMiniAppRegistry(result.registry).ok).toBe(true);
    });
  });

  describe('applySnapshotDiffToRegistry', () => {
    it('adds new valid apps as beta, updates changed categories, skips invalid IDs, preserves removed and untouched apps', () => {
      const input = makeBaseRegistry();
      const snapshotBefore = structuredClone(input);

      const diff: MiniAppApiSnapshotDiff = {
        matchedCount: 1,
        added: [
          { id: 'vb-ma-ai-bot', name: 'AI Bot', category: 'AI' },
          { id: 'not-valid-id!', name: 'Broken App', category: 'Other' },
        ],
        removed: [{ id: 'vb-ma-untouched', nameVi: 'App không đổi', category: 'Cuộc gọi' }],
        categoryChanged: [
          {
            id: 'vb-ma-existing',
            catalogCategory: 'Tiện ích (utility)',
            apiCategory: 'CRM',
          },
        ],
      };

      const result = applySnapshotDiffToRegistry(input, diff, '2026-12-25');

      expect(input).toEqual(snapshotBefore);
      expect(result.addedIds).toEqual(['vb-ma-ai-bot']);
      expect(result.updatedIds).toEqual(['vb-ma-existing']);
      expect(result.skippedIds).toEqual(['not-valid-id!']);
      expect(result.warnings.length).toBeGreaterThanOrEqual(1);

      const added = result.registry.apps.find((a) => a.id === 'vb-ma-ai-bot');
      expect(added).toBeDefined();
      expect(added?.lifecycle).toBe('beta');
      expect(added?.signatureStatus).toBe('pending');
      expect(added?.nameVi).toBe('AI Bot');
      expect(added?.category).toBe('AI');
      expect(added?.lastVerifiedAt).toBe('2026-12-25');

      const updated = result.registry.apps.find((a) => a.id === 'vb-ma-existing');
      expect(updated?.category).toBe('CRM');
      expect(updated?.lastVerifiedAt).toBe('2026-12-25');
      expect(updated?.owner).toBe('Platform Team');
      expect(updated?.devUrl).toBe('http://localhost:5173');

      // Removed app is preserved, untouched app keeps old lastVerifiedAt
      const untouched = result.registry.apps.find((a) => a.id === 'vb-ma-untouched');
      expect(untouched).toBeDefined();
      expect(untouched?.lastVerifiedAt).toBe('2026-01-01');

      expect(result.registry.updatedAt).toBe('2026-12-25');
      expect(validateMiniAppRegistry(result.registry).ok).toBe(true);
    });

    it('deduplicates duplicate appIds in report.items and omits whitespace repoName on new placeholders', () => {
      const input = makeBaseRegistry();
      const report: MiniAppLocalScanReport = {
        parentDir: '/workspace',
        scannedAt: '2026-12-25T00:00:00.000Z',
        issueCount: 0,
        items: [
          {
            repoName: 'vb-ma-dup-one',
            repoPath: '/workspace/vb-ma-dup-one',
            appId: 'vb-ma-dup',
            hasPackageJson: true,
            hasManifestJson: true,
            manifestVersion: '0.2.0',
            moduleTokens: [],
            permissionModules: [],
            registeredInRegistry: false,
            driftIssues: [],
          },
          {
            repoName: 'vb-ma-dup-two',
            repoPath: '/workspace/vb-ma-dup-two',
            appId: 'vb-ma-dup',
            hasPackageJson: true,
            hasManifestJson: true,
            manifestVersion: '9.9.9',
            moduleTokens: [],
            permissionModules: [],
            registeredInRegistry: false,
            driftIssues: [],
          },
          {
            repoName: '   ',
            repoPath: '/workspace/blank',
            appId: 'vb-ma-blank-repo',
            hasPackageJson: true,
            hasManifestJson: true,
            manifestVersion: '0.4.0',
            moduleTokens: [],
            permissionModules: [],
            registeredInRegistry: false,
            driftIssues: [],
          },
        ],
      };

      const result = applyLocalScanToRegistry(input, report, '2026-12-25');

      expect(result.addedIds).toEqual(['vb-ma-dup', 'vb-ma-blank-repo']);
      expect(result.skippedIds).toEqual(['vb-ma-dup']);
      expect(
        result.warnings.some(
          (w) => w.includes('vb-ma-dup-one') && w.includes('vb-ma-dup-two'),
        ),
      ).toBe(true);

      const dupApp = result.registry.apps.find((a) => a.id === 'vb-ma-dup');
      expect(dupApp?.version).toBe('0.2.0');
      expect(dupApp?.repoName).toBe('vb-ma-dup-one');

      const blankRepoApp = result.registry.apps.find((a) => a.id === 'vb-ma-blank-repo');
      expect(blankRepoApp).toBeDefined();
      expect(blankRepoApp?.repoName).toBeUndefined();

      expect(validateMiniAppRegistry(result.registry).ok).toBe(true);
    });
  });

  describe('MiniAppApiSnapshotSchema', () => {
    it('accepts valid array, { data }, and { apps } payloads, strips unknown keys, and rejects malformed shapes', () => {
      const stripped = MiniAppApiSnapshotSchema.safeParse([
        { id: 'vb-ma-test', name: 'Test', extra: 123 },
      ]);
      expect(stripped.success).toBe(true);
      if (stripped.success) {
        expect(stripped.data).toEqual([{ id: 'vb-ma-test', name: 'Test' }]);
      }
      expect(
        MiniAppApiSnapshotSchema.safeParse({ data: [{ app_id: 'vb-ma-test' }] }).success,
      ).toBe(true);
      expect(
        MiniAppApiSnapshotSchema.safeParse({ apps: [{ appId: 'vb-ma-test', category: 'AI' }] })
          .success,
      ).toBe(true);

      expect(MiniAppApiSnapshotSchema.safeParse([{}]).success).toBe(false);
      expect(MiniAppApiSnapshotSchema.safeParse([{ foo: 'bar' }]).success).toBe(false);
      expect(MiniAppApiSnapshotSchema.safeParse([{ id: '   ' }]).success).toBe(false);
      expect(MiniAppApiSnapshotSchema.safeParse([{ id: 'a'.repeat(129) }]).success).toBe(false);
      expect(MiniAppApiSnapshotSchema.safeParse('bad').success).toBe(false);
      expect(MiniAppApiSnapshotSchema.safeParse({ foo: 'bar' }).success).toBe(false);
      expect(MiniAppApiSnapshotSchema.safeParse({ data: 'not-array' }).success).toBe(false);
      expect(MiniAppApiSnapshotSchema.safeParse({ apps: [123] }).success).toBe(false);
    });
  });

  describe('auditMiniAppConsistency beta handling', () => {
    const dataset = loadMergedDataset(process.cwd());

    const betaCatalog: MiniAppCatalogEntry[] = [
      {
        id: 'vb-ma-beta-draft',
        nameVi: 'Beta Draft',
        nameEn: 'Beta Draft',
        category: 'Tiện ích (utility)',
        placement: 'features_hub',
        accessLevel: 'member_perm',
        iosPermissionRule: 'Pending',
        androidPermissionRule: 'Pending',
        bridgeTier: 'core_sdk',
      },
    ];

    it('emits warning instead of error for beta apps lacking permission profile', () => {
      const report = auditMiniAppConsistency(
        dataset,
        betaCatalog,
        {},
        ALL_SANDBOX_COMMANDS,
        CORE_BRIDGE_SPECS,
        new Set(['vb-ma-beta-draft']),
      );

      expect(
        report.errors.filter((e) => e.includes('vb-ma-beta-draft')),
      ).toEqual([]);
      expect(
        report.warnings.some((w) => w.includes('vb-ma-beta-draft')),
      ).toBe(true);
    });

    it('keeps error for non-beta apps lacking permission profile and references data/miniapps.json', () => {
      const report = auditMiniAppConsistency(
        dataset,
        betaCatalog,
        {
          'vb-ma-orphan-profile': {
            appId: 'vb-ma-orphan-profile',
            iosRuleSummary: 'x',
            androidRuleSummary: 'y',
            iosModuleKeys: [],
            androidModuleKeys: [],
            requiresAdmin: false,
            requiresRootBypass: false,
            hiddenInHub: false,
            hasParityGap: false,
          } as never,
        },
        ALL_SANDBOX_COMMANDS,
        CORE_BRIDGE_SPECS,
        new Set(),
      );

      expect(report.errors.some((e) => e.includes('vb-ma-beta-draft'))).toBe(true);
      expect(report.errors.some((e) => e.includes('data/miniapps.json'))).toBe(true);
      expect(report.errors.some((e) => e.includes('MINI_APP_CATALOG'))).toBe(false);
    });
  });
});
